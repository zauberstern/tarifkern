<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use App\Application\Catalogue\PlzFactsProvider;
use App\Application\Chaos\ChaosSwitchboard;
use App\Application\Chaos\ChaoticSearchSlots;
use App\Application\QuoteSearch\QuoteEventLog;
use App\Application\QuoteSearch\RunQuoteSearch;
use App\Application\QuoteSearch\RunQuoteSearchHandler;
use App\Application\QuoteSearch\SearchEvents;
use App\Application\QuoteSearch\SearchLock;
use App\Application\QuoteSearch\StartQuoteSearch;
use App\Application\Shared\CommandBus;
use App\Domain\Pricing\RiskProfile;
use App\Domain\Shared\Cents;
use App\Domain\Shared\Plz;
use App\Infrastructure\Valkey\ValkeyConnection;
use App\Presentation\Http\VisitorChaos;
use PHPUnit\Framework\Attributes\Group;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Needs the Compose stack including the `carriers` service, with APP_CHAOS=1.
 * A search with fault switches on holds a consumer and up to eight carrier
 * threads for the whole time budget, so only two may run at once across all
 * visitors; everyone else's clean searches always find room.
 */
#[Group('integration')]
final class ChaoticSearchCapTest extends KernelTestCase
{
    /** @var list<string> */
    private array $held = [];
    /** @var list<string> */
    private array $visitors = [];

    protected function setUp(): void
    {
        self::bootKernel();
    }

    protected function tearDown(): void
    {
        foreach ($this->held as $searchId) {
            $this->slots()->free($searchId);
        }
        foreach ($this->visitors as $visitor) {
            $this->service(ValkeyConnection::class)->client()->del('chaos:visitor:'.$visitor);
        }
        parent::tearDown();
    }

    public function testAtMostTwoChaoticSearchesRunAtOnce(): void
    {
        self::assertTrue($this->hold('first'));
        self::assertTrue($this->hold('second'));
        self::assertFalse($this->hold('third'), 'a third chaotic search got a slot');

        $this->slots()->free($this->held[0]);

        self::assertTrue($this->hold('fourth'), 'a freed slot was not given out again');
    }

    public function testASlotNobodyFreesLapsesWithinHalfAMinute(): void
    {
        self::assertTrue($this->hold('crashed'));

        $ttl = $this->service(ValkeyConnection::class)->client()->pttl('chaos:inflight');

        self::assertIsInt($ttl);
        self::assertGreaterThan(0, $ttl);
        self::assertLessThanOrEqual(30_000, $ttl);
    }

    public function testAChaoticSearchOverTheCapIsRefusedAsBusyWhileCleanSearchesGoOn(): void
    {
        $this->hold('first');
        $this->hold('second');
        $tinkerer = $this->visitorWith(['nordlicht' => 'slow']);

        $refused = $this->post($tinkerer);

        self::assertSame(429, $refused->getStatusCode());
        self::assertSame('application/problem+json', $refused->headers->get('Content-Type'));
        $problem = json_decode((string) $refused->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        self::assertIsArray($problem);
        self::assertSame('CHAOS_BUSY', $problem['errorCode']);
        self::assertGreaterThan(0, (int) $refused->headers->get('Retry-After'));

        self::assertContains($this->post(null)->getStatusCode(), [200, 202], 'a clean search was turned away');
    }

    public function testAFinishedChaoticSearchGivesItsSlotBack(): void
    {
        $this->hold('other');
        $tinkerer = $this->visitorWith(['nordlicht' => 'flaky']);

        $started = $this->runToTheEnd($tinkerer);

        self::assertTrue(SearchEvents::isComplete($this->service(QuoteEventLog::class)->read($started)));
        self::assertTrue($this->hold('next'), 'the finished search kept its slot');
    }

    private function hold(string $name): bool
    {
        $searchId = hash('sha256', $name.random_bytes(8));
        $taken = $this->slots()->take($searchId);
        if ($taken) {
            $this->held[] = $searchId;
        }

        return $taken;
    }

    /**
     * @param array<string, string> $modes
     */
    private function visitorWith(array $modes): string
    {
        $visitor = bin2hex(random_bytes(16));
        $this->visitors[] = $visitor;
        foreach ($modes as $carrier => $mode) {
            $this->service(ChaosSwitchboard::class)->set($visitor, $carrier, $mode);
        }

        return $visitor;
    }

    private function post(?string $visitor): Response
    {
        $risk = ['line' => 'hausrat', 'plz' => '60311', 'area' => 60, 'sum' => random_int(40, 4_000) * 100_000, 'deductible' => 0, 'claims' => 0, 'elementar' => false, 'variant' => ''];
        $request = Request::create(
            'http://localhost/api/v1/quotes/searches',
            'POST',
            cookies: null === $visitor ? [] : [VisitorChaos::COOKIE => $visitor],
            server: ['CONTENT_TYPE' => 'application/json', 'REMOTE_ADDR' => '2001:db8:'.implode(':', str_split(bin2hex(random_bytes(12)), 4))],
            content: json_encode($risk, \JSON_THROW_ON_ERROR),
        );
        $response = self::$kernel?->handle($request);
        self::assertInstanceOf(Response::class, $response);

        return $response;
    }

    /**
     * Starts a chaotic search and runs its fan-out here, to the end.
     *
     * @return string the search id
     */
    private function runToTheEnd(string $visitor): string
    {
        $handler = $this->service(RunQuoteSearchHandler::class);
        $bus = new class($handler) implements CommandBus {
            public function __construct(private readonly RunQuoteSearchHandler $handler)
            {
            }

            public function dispatch(object $message): void
            {
                \assert($message instanceof RunQuoteSearch);
                ($this->handler)($message);
            }
        };
        $start = new StartQuoteSearch($this->service(PlzFactsProvider::class), $this->service(QuoteEventLog::class), $this->service(SearchLock::class), $bus, $this->slots());
        $risk = RiskProfile::hausrat(Plz::of('60311'), 60, Cents::of(random_int(40, 4_000) * 100_000), Cents::of(0), 0, true);
        $request = Request::create('/api/v1/quotes/searches', 'POST', cookies: [VisitorChaos::COOKIE => $visitor]);

        return $start($risk->toPayload(), $this->service(VisitorChaos::class)->profileOf($request))->searchId;
    }

    private function slots(): ChaoticSearchSlots
    {
        return $this->service(ChaoticSearchSlots::class);
    }

    /**
     * @template T of object
     *
     * @param class-string<T> $class
     *
     * @return T
     */
    private function service(string $class): object
    {
        $service = self::getContainer()->get($class);
        self::assertInstanceOf($class, $service);

        return $service;
    }
}
