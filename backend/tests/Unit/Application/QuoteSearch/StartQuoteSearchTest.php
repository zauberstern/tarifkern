<?php

declare(strict_types=1);

namespace App\Tests\Unit\Application\QuoteSearch;

use App\Application\Chaos\ChaosProfile;
use App\Application\QuoteSearch\RunQuoteSearch;
use App\Application\QuoteSearch\StartQuoteSearch;
use App\Application\Shared\Failure;
use App\Application\Shared\FailureKind;
use App\Tests\Support\InMemorySearch;
use App\Tests\Support\StubCatalogue;
use App\Tests\Unit\Domain\Pricing\Sample;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class StartQuoteSearchTest extends TestCase
{
    private InMemorySearch $search;
    private StartQuoteSearch $start;

    protected function setUp(): void
    {
        $this->search = new InMemorySearch();
        $this->start = new StartQuoteSearch(new StubCatalogue(), $this->search, $this->search, $this->search, $this->search);
    }

    public function testAFirstSearchDispatchesOneFanOut(): void
    {
        $started = ($this->start)(Sample::hausratRisk()->toPayload(), ChaosProfile::none());

        self::assertSame(Sample::hausratRisk()->canonicalKey(), $started->searchId);
        self::assertSame('https://tarifkern.invalid/searches/'.$started->searchId, $started->topic);
        self::assertFalse($started->complete);
        self::assertCount(1, $this->search->dispatched);
        self::assertInstanceOf(RunQuoteSearch::class, $this->search->dispatched[0]);
        self::assertSame(Sample::hausratRisk()->toPayload(), $this->search->dispatched[0]->risk);
        self::assertSame([], $this->search->dispatched[0]->chaos, 'a search without switches carries none');
    }

    public function testASecondIdenticalSearchWhileTheFirstRunsJoinsIt(): void
    {
        ($this->start)(Sample::hausratRisk()->toPayload(), ChaosProfile::none());
        $second = ($this->start)(Sample::hausratRisk(area: 58)->toPayload(), ChaosProfile::none()); // same 60 m² bucket

        self::assertCount(1, $this->search->dispatched);
        self::assertFalse($second->complete);
    }

    public function testACleanFinishedSearchIsServedFromTheLog(): void
    {
        $id = Sample::hausratRisk()->canonicalKey();
        $this->search->append($id, 'quote', ['tariffId' => 't']);
        $this->search->append($id, 'quote_complete', ['degraded' => []]);

        $started = ($this->start)(Sample::hausratRisk()->toPayload(), ChaosProfile::none());

        self::assertTrue($started->complete);
        self::assertSame([], $this->search->dispatched);
        self::assertCount(2, $this->search->log[$id]);
    }

    public function testAFinishedSearchWithADegradedCarrierIsRunAgainFromAnEmptyLog(): void
    {
        $id = Sample::hausratRisk()->canonicalKey();
        $this->search->append($id, 'quote_complete', ['degraded' => [['carrier' => 'x', 'reason' => 'timeout']]]);

        $started = ($this->start)(Sample::hausratRisk()->toPayload(), ChaosProfile::none());

        self::assertFalse($started->complete);
        self::assertCount(1, $this->search->dispatched);
        self::assertArrayNotHasKey($id, $this->search->log);
    }

    public function testAnUnfinishedLogWithoutALockIsRunAgain(): void
    {
        $id = Sample::hausratRisk()->canonicalKey();
        $this->search->append($id, 'quote', ['tariffId' => 't']);

        ($this->start)(Sample::hausratRisk()->toPayload(), ChaosProfile::none());

        self::assertCount(1, $this->search->dispatched);
    }

    public function testAMalformedProfileIsRefusedWithAStableCode(): void
    {
        try {
            ($this->start)(['line' => 'hausrat', 'plz' => 'abcde'], ChaosProfile::none());
            self::fail('Accepted a malformed profile.');
        } catch (Failure $failure) {
            self::assertSame('INVALID_RISK_PROFILE', $failure->errorCode);
        }
        self::assertSame([], $this->search->dispatched);
    }

    public function testAPostalCodeThatIsNotInUseIsRefused(): void
    {
        try {
            ($this->start)(['plz' => '01001'] + Sample::hausratRisk()->toPayload(), ChaosProfile::none());
            self::fail('Accepted an unused postal code.');
        } catch (Failure $failure) {
            self::assertSame('UNKNOWN_PLZ', $failure->errorCode);
        }
    }

    public function testLiabilityNeedsNoPostalCode(): void
    {
        self::assertFalse(($this->start)(Sample::haftpflichtRisk()->toPayload(), ChaosProfile::none())->complete);
    }

    public function testTheDispatchedRunCarriesTheTokenOfTheLockItWasGiven(): void
    {
        $started = ($this->start)(Sample::hausratRisk()->toPayload(), ChaosProfile::none());

        $message = $this->search->dispatched[0] ?? null;
        self::assertInstanceOf(RunQuoteSearch::class, $message);
        self::assertSame($this->search->locks[$started->searchId], $message->lockToken);
        self::assertTrue($this->search->confirm($started->searchId, $message->lockToken));
    }

    public function testASearchWithFaultSwitchesOnIsTheVisitorsOwnAndAlwaysRunsFresh(): void
    {
        $id = Sample::hausratRisk()->canonicalKey();
        $this->search->append($id, 'quote_complete', ['degraded' => []]);
        $chaos = ChaosProfile::of(['nordlicht' => 'flaky', 'elbkiesel' => 'off']);

        $first = ($this->start)(Sample::hausratRisk()->toPayload(), $chaos);
        $second = ($this->start)(Sample::hausratRisk()->toPayload(), $chaos);

        self::assertFalse($first->complete);
        self::assertMatchesRegularExpression('/^[0-9a-f]{64}$/', $first->searchId);
        self::assertNotSame($id, $first->searchId);
        self::assertNotSame($first->searchId, $second->searchId);
        self::assertCount(2, $this->search->dispatched);
        $message = $this->search->dispatched[0];
        self::assertInstanceOf(RunQuoteSearch::class, $message);
        self::assertSame($first->searchId, $message->searchId);
        self::assertSame(['nordlicht' => 'flaky'], $message->chaos);
        self::assertCount(1, $this->search->log[$id], 'the shared result was touched');
    }

    public function testAChaoticSearchTakesASlotAndOneOverTheCapIsRefusedAsBusy(): void
    {
        $chaos = ChaosProfile::of(['nordlicht' => 'slow']);
        $first = ($this->start)(Sample::hausratRisk()->toPayload(), $chaos);
        $second = ($this->start)(Sample::hausratRisk()->toPayload(), $chaos);
        self::assertSame([$first->searchId => true, $second->searchId => true], $this->search->chaoticSlots);

        try {
            ($this->start)(Sample::hausratRisk()->toPayload(), $chaos);
            self::fail('A third chaotic search ran beside two others.');
        } catch (Failure $failure) {
            self::assertSame(['CHAOS_BUSY', FailureKind::Busy], [$failure->errorCode, $failure->kind]);
        }
        self::assertCount(2, $this->search->dispatched);

        self::assertFalse(($this->start)(Sample::hausratRisk()->toPayload(), ChaosProfile::none())->complete, 'a clean search was turned away');
        self::assertCount(3, $this->search->dispatched);
        self::assertCount(2, $this->search->chaoticSlots, 'a clean search took a chaotic slot');
    }
}
