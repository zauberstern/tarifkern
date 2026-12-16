<?php

declare(strict_types=1);

namespace App\Tests\Unit\Application\QuoteSearch;

use App\Application\Chaos\ChaosProfile;
use App\Application\QuoteSearch\CarrierFailed;
use App\Application\QuoteSearch\CarrierGateway;
use App\Application\QuoteSearch\CarrierOutcome;
use App\Application\QuoteSearch\Degradation;
use App\Application\QuoteSearch\Ineligible;
use App\Application\QuoteSearch\Quoted;
use App\Application\QuoteSearch\RunQuoteSearch;
use App\Application\QuoteSearch\RunQuoteSearchHandler;
use App\Domain\Binding\QuoteTokenCodec;
use App\Domain\Binding\SigningKeys;
use App\Domain\Pricing\CarrierOffer;
use App\Domain\Pricing\PricingKernel;
use App\Domain\Pricing\RatingStep;
use App\Domain\Pricing\RiskProfile;
use App\Domain\Pricing\TariffSpec;
use App\Domain\Shared\BasisPoints;
use App\Domain\Shared\Cents;
use App\Tests\Support\FixedClock;
use App\Tests\Support\InMemorySearch;
use App\Tests\Support\StubCatalogue;
use App\Tests\Unit\Domain\Pricing\Sample;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class RunQuoteSearchHandlerTest extends TestCase
{
    private const string ID = 'search-1';

    private InMemorySearch $search;
    private string $token;
    /** @var \ArrayObject<int, string> */
    private \ArrayObject $gatewayCalls;

    protected function setUp(): void
    {
        $this->search = new InMemorySearch();
        $this->token = (string) $this->search->acquire(self::ID);
        $this->gatewayCalls = new \ArrayObject();
    }

    /**
     * @param list<list<CarrierOutcome>> $replies one list per carrier, in order of arrival
     * @param array<string, string>      $chaos   the asking visitor's switches
     */
    private function search(array $replies, array $chaos = []): void
    {
        $gateway = new class($replies, $this->gatewayCalls) implements CarrierGateway {
            /**
             * @param list<list<CarrierOutcome>> $replies
             * @param \ArrayObject<int, string>  $calls
             */
            public function __construct(private readonly array $replies, private readonly \ArrayObject $calls)
            {
            }

            public function quoteAll(RiskProfile $risk, array $tariffsByCarrier, ChaosProfile $chaos): iterable
            {
                $this->calls->append('asked with '.json_encode($chaos->modes, \JSON_THROW_ON_ERROR));
                yield from $this->replies;
            }

            public function reject(string $carrierCode, RiskProfile $risk): void
            {
                $this->calls->append($carrierCode.'@'.$risk->canonicalKey());
            }
        };
        $catalogue = new StubCatalogue();

        (new RunQuoteSearchHandler($catalogue, $catalogue, $gateway, $this->search, $this->search, $this->search, self::tokens(), new FixedClock(), $this->search))(
            new RunQuoteSearch(self::ID, Sample::hausratRisk()->toPayload(), $this->token, $chaos),
        );
    }

    private static function tokens(): QuoteTokenCodec
    {
        return new QuoteTokenCodec(SigningKeys::parse('k1:unit-test-secret-unit-test-secret-01'));
    }

    private static function quoted(TariffSpec $tariff, int $netOffBy = 0): Quoted
    {
        $base = PricingKernel::catalogueBase(Sample::hausratRisk(), $tariff);

        return new Quoted($tariff, new CarrierOffer($base, [new RatingStep('deductible', BasisPoints::of(10_000))], Cents::of($base->value + $netOffBy)));
    }

    public function testQuotesAreLoggedAndPublishedInOrderOfArrivalThenCompleted(): void
    {
        $this->search([
            [self::quoted(Sample::hausratTariff('b-dear', 200))],
            [self::quoted(Sample::hausratTariff('a-cheap', 100))],
        ]);

        self::assertSame(['quote', 'pareto_leader_changed', 'quote', 'pareto_leader_changed', 'quote_complete'], $this->search->types(self::ID));
        self::assertSame(['b-dear', 'a-cheap'], [$this->search->log[self::ID][0]['data']['tariffId'], $this->search->log[self::ID][2]['data']['tariffId']]);
        self::assertSame(['tariffId' => 'a-cheap'], $this->search->log[self::ID][3]['data']);
        self::assertSame(
            ['quoted' => 2, 'declined' => [], 'degraded' => [], 'frontier' => ['a-cheap'], 'dominated' => [['tariffId' => 'b-dear', 'by' => 'a-cheap', 'betterOn' => ['price']]]],
            $this->search->log[self::ID][4]['data'],
        );
    }

    public function testEveryPublishedEventCarriesItsLogSequenceNumberOnTheSearchTopic(): void
    {
        $this->search([[self::quoted(Sample::hausratTariff('a', 100))]]);

        self::assertSame([1, 2, 3], array_map(static fn (array $p): mixed => $p['data']['seq'], $this->search->published));
        self::assertSame(['https://tarifkern.invalid/searches/'.self::ID], array_values(array_unique(array_column($this->search->published, 'topic'))));
        self::assertSame(array_column($this->search->log[self::ID], 'type'), array_column($this->search->published, 'type'));
    }

    public function testEveryQuoteCarriesATokenThatSealsItsRiskAndPrice(): void
    {
        $this->search([[self::quoted(Sample::hausratTariff('a', 100))]]);

        $quote = $this->search->log[self::ID][0]['data'];
        self::assertIsString($quote['token']);
        $sealed = self::tokens()->open($quote['token'], new FixedClock()->now()->modify('+14 minutes'));
        self::assertSame('a', $sealed->tariffId);
        self::assertSame(Sample::hausratRisk()->toPayload(), $sealed->risk->toPayload());
        self::assertSame([$quote['netCents'], $quote['grossCents']], [$sealed->offer->net->value, $sealed->offer->statedGross?->value]);
    }

    public function testTheLeaderIsAnnouncedOnlyWhenItChanges(): void
    {
        $this->search([
            [self::quoted(Sample::hausratTariff('a-cheap', 100))],
            [self::quoted(Sample::hausratTariff('b-dear', 200))],
        ]);

        self::assertSame(['quote', 'pareto_leader_changed', 'quote', 'quote_complete'], $this->search->types(self::ID));
    }

    public function testAFailedCarrierIsReportedAndTheOthersStillQuote(): void
    {
        $this->search([
            [new CarrierFailed('slowpoke', Degradation::TimedOut)],
            [self::quoted(Sample::hausratTariff('a', 100))],
            [new CarrierFailed('broken', Degradation::CircuitOpen)],
        ]);

        self::assertSame(['carrier_degraded', 'quote', 'pareto_leader_changed', 'carrier_degraded', 'quote_complete'], $this->search->types(self::ID));
        $complete = $this->search->log[self::ID][4]['data'];
        self::assertSame(1, $complete['quoted']);
        self::assertSame([['carrier' => 'slowpoke', 'reason' => 'timeout'], ['carrier' => 'broken', 'reason' => 'circuit_open']], $complete['degraded']);
    }

    public function testOneFigureThatDoesNotAddUpDiscreditsThatCarriersWholeAnswer(): void
    {
        $this->search([
            [self::quoted(Sample::hausratTariff('good-1', 100)), self::quoted(Sample::hausratTariff('bad-2', 120), netOffBy: 1)],
            [self::quoted(Sample::hausratTariff('other', 150))],
        ]);

        self::assertSame(['carrier_degraded', 'quote', 'pareto_leader_changed', 'quote_complete'], $this->search->types(self::ID));
        self::assertSame(['carrier' => 'sample', 'reason' => 'schema'], $this->search->log[self::ID][0]['data']);
        self::assertSame('other', $this->search->log[self::ID][1]['data']['tariffId']);
        self::assertSame(['asked with []', 'sample@'.Sample::hausratRisk()->canonicalKey()], $this->gatewayCalls->getArrayCopy());
    }

    public function testAnAnswerAVisitorMadeDirtyIsDegradedButNotHeldAgainstTheCarrier(): void
    {
        $this->search([[self::quoted(Sample::hausratTariff('bad-1', 120), netOffBy: 1)]], ['sample' => 'dirty']);

        self::assertSame(['carrier' => 'sample', 'reason' => 'schema'], $this->search->log[self::ID][0]['data']);
        self::assertSame(['asked with {"sample":"dirty"}'], $this->gatewayCalls->getArrayCopy());
    }

    public function testAnAnswerThatAddsUpIsNotRejected(): void
    {
        $this->search([[self::quoted(Sample::hausratTariff('a', 100))], [new CarrierFailed('slowpoke', Degradation::TimedOut)]]);

        self::assertSame(['asked with []'], $this->gatewayCalls->getArrayCopy());
    }

    public function testDeclinedTariffsAreListedAtTheEndAndAreNotDegradation(): void
    {
        $this->search([[self::quoted(Sample::hausratTariff('a', 100)), new Ineligible('a-premium', 'claims_history')]]);

        $complete = $this->search->log[self::ID][2]['data'];
        self::assertSame([['tariffId' => 'a-premium', 'reason' => 'claims_history']], $complete['declined']);
        self::assertSame([], $complete['degraded']);
    }

    public function testASearchWithNoAnswersStillCompletes(): void
    {
        $this->search([]);

        self::assertSame(['quote_complete'], $this->search->types(self::ID));
        self::assertSame(['quoted' => 0, 'declined' => [], 'degraded' => [], 'frontier' => [], 'dominated' => []], $this->search->log[self::ID][0]['data']);
    }

    public function testTheLockIsReleasedWhenTheSearchEndsEvenIfItFails(): void
    {
        $this->search([]);
        self::assertArrayNotHasKey(self::ID, $this->search->locks);

        $token = (string) $this->search->acquire(self::ID);
        $catalogue = new StubCatalogue();
        $failing = new class implements CarrierGateway {
            public function quoteAll(RiskProfile $risk, array $tariffsByCarrier, ChaosProfile $chaos): iterable
            {
                throw new \RuntimeException('boom');
            }

            public function reject(string $carrierCode, RiskProfile $risk): void
            {
            }
        };
        try {
            (new RunQuoteSearchHandler($catalogue, $catalogue, $failing, $this->search, $this->search, $this->search, self::tokens(), new FixedClock(), $this->search))(new RunQuoteSearch(self::ID, Sample::hausratRisk()->toPayload(), $token));
            self::fail('Expected the failure to surface.');
        } catch (\RuntimeException) {
            self::assertArrayNotHasKey(self::ID, $this->search->locks);
        }
    }

    public function testAChaoticSearchGivesItsSlotBackWhenItEndsAndACleanOneLeavesTheSlotsAlone(): void
    {
        $this->search->take(self::ID);
        $this->search->take('someone-else');

        $this->search([[new CarrierFailed('nordlicht', Degradation::TimedOut)]], ['nordlicht' => 'slow']);
        self::assertSame(['someone-else' => true], $this->search->chaoticSlots);

        $this->search->take(self::ID);
        $this->token = (string) $this->search->acquire(self::ID);
        $this->search([]);
        self::assertArrayHasKey(self::ID, $this->search->chaoticSlots, 'a clean run freed a slot it never took');
    }

    public function testAChaoticRunWhoseLockWasTakenOverStillGivesItsSlotBack(): void
    {
        $this->search->take(self::ID);
        $this->search->release(self::ID, $this->token);
        $this->search->acquire(self::ID);

        $this->search([], ['nordlicht' => 'slow']);

        self::assertSame([], $this->search->chaoticSlots);
    }

    public function testARunWhoseLockWasTakenOverDoesNothingAndLeavesTheNewHolderAlone(): void
    {
        // The message waited in the queue so long that its lock ran out and a second request started over.
        $this->search->release(self::ID, $this->token);
        $newHolder = (string) $this->search->acquire(self::ID);

        $this->search([[new CarrierFailed('slowpoke', Degradation::TimedOut)]]);

        self::assertSame([], $this->search->log);
        self::assertSame([], $this->search->published);
        self::assertSame([self::ID => $newHolder], $this->search->locks);
    }
}
