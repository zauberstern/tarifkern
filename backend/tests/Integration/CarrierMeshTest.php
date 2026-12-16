<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use App\Application\Chaos\ChaosProfile;
use App\Application\Chaos\ChaosSwitchboard;
use App\Application\QuoteSearch\CarrierFailed;
use App\Application\QuoteSearch\CarrierOutcome;
use App\Application\QuoteSearch\Degradation;
use App\Application\QuoteSearch\Quoted;
use App\Domain\Pricing\ProductLine;
use App\Domain\Pricing\RiskProfile;
use App\Domain\Pricing\TariffSpec;
use App\Domain\Shared\Cents;
use App\Domain\Shared\Plz;
use App\Infrastructure\Clock\SystemClock;
use App\Infrastructure\Insurer\HttpCarrierGateway;
use App\Infrastructure\Postgres\PgTariffCatalogue;
use App\Infrastructure\Postgres\PostgresConnection;
use App\Infrastructure\Valkey\CarrierReplyCache;
use App\Infrastructure\Valkey\CircuitBreaker;
use App\Infrastructure\Valkey\ValkeyChaosSwitchboard;
use App\Infrastructure\Valkey\ValkeyConnection;
use App\Infrastructure\Valkey\ValkeyQuoteEventLog;
use App\Infrastructure\Valkey\ValkeySearchLock;
use App\Tests\Support\FaultyCarriers;
use App\Tests\Support\FixedClock;
use PHPUnit\Framework\Attributes\Group;
use Symfony\Component\HttpClient\HttpClient;

/**
 * Needs the Compose stack including the `carriers` service. Talks to the
 * simulated carriers over real HTTP with real timeouts.
 */
#[Group('integration')]
final class CarrierMeshTest extends DatabaseTestCase
{
    private ValkeyConnection $valkey;
    private ValkeyChaosSwitchboard $chaos;
    private FaultyCarriers $carriers;

    protected function setUp(): void
    {
        parent::setUp();
        $this->valkey = $this->service(ValkeyConnection::class);
        $this->chaos = new ValkeyChaosSwitchboard($this->valkey);
        $this->carriers = new FaultyCarriers(HttpClient::create());
        $this->wipe();
    }

    protected function tearDown(): void
    {
        $this->wipe();
        parent::tearDown();
    }

    private function wipe(): void
    {
        $client = $this->valkey->client();
        foreach (['quotes:reply:*', 'quotes:log:test-*', 'quotes:lock:test-*', 'cb:*', 'chaos:visitor:test-*'] as $pattern) {
            $keys = $client->keys($pattern);
            if (\is_array($keys) && [] !== $keys) {
                $client->del($keys);
            }
        }
    }

    private function gateway(): HttpCarrierGateway
    {
        return new HttpCarrierGateway($this->carriers, new CircuitBreaker($this->valkey, new SystemClock()), new CarrierReplyCache($this->valkey), 'http://carriers');
    }

    /**
     * @return array<string, non-empty-list<TariffSpec>>
     */
    private function hausratTariffs(): array
    {
        $byCarrier = [];
        foreach (new PgTariffCatalogue($this->service(PostgresConnection::class))->forLine(ProductLine::Hausrat) as $tariff) {
            $byCarrier[$tariff->carrierCode][] = $tariff;
        }

        return $byCarrier;
    }

    private static function risk(int $area = 60): RiskProfile
    {
        return RiskProfile::hausrat(Plz::of('60311'), $area, Cents::of(50_000_00), Cents::of(15_000), 0, true);
    }

    /**
     * @return array{array<string, list<CarrierOutcome>>, array<string, float>} outcomes and arrival time in seconds, by carrier
     */
    private function ask(RiskProfile $risk): array
    {
        $started = hrtime(true);
        $outcomes = [];
        $arrival = [];
        foreach ($this->gateway()->quoteAll($risk, $this->hausratTariffs(), ChaosProfile::none()) as $reply) {
            $first = $reply[0] ?? null;
            $carrier = $first instanceof Quoted ? $first->tariff->carrierCode : ($first instanceof CarrierFailed ? $first->carrierCode : '?');
            $outcomes[$carrier] = $reply;
            $arrival[$carrier] = (hrtime(true) - $started) / 1e9;
        }

        return [$outcomes, $arrival];
    }

    public function testAllEightCarriersAnswerInTheirFourFormats(): void
    {
        [$outcomes] = $this->ask(self::risk());

        self::assertCount(8, $outcomes);
        foreach ($outcomes as $carrier => $reply) {
            self::assertCount(3, $reply, $carrier);
            self::assertContainsOnlyInstancesOf(Quoted::class, $reply, $carrier);
        }
    }

    public function testASlowCarrierNeverDelaysTheOthersAndIsCutOffAtTheBudget(): void
    {
        $this->carriers->faults['nordlicht'] = 'slow';

        [$outcomes, $arrival] = $this->ask(self::risk(65));

        self::assertEquals([new CarrierFailed('nordlicht', Degradation::TimedOut)], $outcomes['nordlicht']);
        self::assertGreaterThan(2.4, $arrival['nordlicht']);
        self::assertLessThan(3.0, $arrival['nordlicht']);
        unset($arrival['nordlicht']);
        self::assertCount(7, $arrival);
        foreach ($arrival as $carrier => $seconds) {
            self::assertLessThan(1.0, $seconds, "{$carrier} waited for the slow carrier");
        }
    }

    public function testASlowCarrierAnswersJustAfterTheBudgetSoItsThreadIsSoonFree(): void
    {
        $started = hrtime(true);
        $response = HttpClient::create()->request('POST', 'http://carriers/sim/nordlicht/quote', [
            'headers' => [ChaosSwitchboard::HEADER => 'slow'],
            'json' => [],
            'timeout' => 10,
        ]);

        self::assertSame(400, $response->getStatusCode(), 'the slow carrier still read the request');
        $seconds = (hrtime(true) - $started) / 1e9;
        self::assertGreaterThan(2.5, $seconds, 'the slow carrier answered inside the budget');
        self::assertLessThan(3.0, $seconds, 'the slow carrier held its thread long past the budget');
    }

    public function testAFailingCarrierIsReportedThenNoLongerCalled(): void
    {
        $this->carriers->faults['fichtenmoor'] = 'flaky';

        for ($call = 0; $call < 3; ++$call) {
            [$outcomes] = $this->ask(self::risk(70 + 5 * $call));
            self::assertEquals([new CarrierFailed('fichtenmoor', Degradation::Unavailable)], $outcomes['fichtenmoor']);
            self::assertCount(8, $outcomes);
        }

        [$outcomes] = $this->ask(self::risk(90));
        self::assertEquals([new CarrierFailed('fichtenmoor', Degradation::CircuitOpen)], $outcomes['fichtenmoor']);
    }

    public function testATruncatedAnswerIsASchemaRejection(): void
    {
        $this->carriers->faults['silberdistel'] = 'dirty';

        [$outcomes] = $this->ask(self::risk(95));

        self::assertEquals([new CarrierFailed('silberdistel', Degradation::SchemaRejected)], $outcomes['silberdistel']);
    }

    public function testAGoodAnswerIsServedFromTheCacheAndAFailureNeverIs(): void
    {
        $this->carriers->faults['elbkiesel'] = 'flaky';
        [$first] = $this->ask(self::risk(100));
        self::assertInstanceOf(CarrierFailed::class, $first['elbkiesel'][0]);
        self::assertInstanceOf(Quoted::class, $first['nordlicht'][0]);

        // Now elbkiesel recovers and nordlicht breaks: the retry reaches elbkiesel, nordlicht comes from the cache.
        unset($this->carriers->faults['elbkiesel']);
        $this->carriers->faults['nordlicht'] = 'flaky';
        [$second] = $this->ask(self::risk(100));

        self::assertInstanceOf(Quoted::class, $second['elbkiesel'][0]);
        self::assertInstanceOf(Quoted::class, $second['nordlicht'][0]);
    }

    public function testAnAnswerTheKernelRefusedIsNotServedAgain(): void
    {
        [$first] = $this->ask(self::risk(105));
        self::assertInstanceOf(Quoted::class, $first['mainbogen'][0]);

        $this->gateway()->reject('mainbogen', self::risk(105));
        $this->carriers->faults['mainbogen'] = 'flaky';
        [$second] = $this->ask(self::risk(105));

        self::assertEquals([new CarrierFailed('mainbogen', Degradation::Unavailable)], $second['mainbogen'], 'the answer was still in the cache');
        self::assertInstanceOf(Quoted::class, $second['nordlicht'][0]);
    }

    public function testTheBreakerOpensAfterThreeFailuresAndClosesAfterASuccessfulProbe(): void
    {
        $clock = new FixedClock();
        $breaker = new CircuitBreaker($this->valkey, $clock);
        $second = new CircuitBreaker($this->valkey, $clock); // another consumer sharing the state

        self::assertTrue($breaker->allow('testcarrier'));
        $breaker->recordFailure('testcarrier');
        $breaker->recordFailure('testcarrier');
        self::assertTrue($second->allow('testcarrier'), 'two failures do not open it');
        $second->recordFailure('testcarrier');
        self::assertFalse($breaker->allow('testcarrier'), 'the third failure opens it for every consumer');

        $clock->advanceMs(9_999);
        self::assertFalse($breaker->allow('testcarrier'));
        $clock->advanceMs(2);
        self::assertTrue($breaker->allow('testcarrier'), 'after the open time one probe may pass');
        self::assertFalse($second->allow('testcarrier'), 'only one probe');

        $breaker->recordSuccess('testcarrier');
        self::assertTrue($second->allow('testcarrier'));
    }

    public function testAFailedProbeReopensTheBreaker(): void
    {
        $clock = new FixedClock();
        $breaker = new CircuitBreaker($this->valkey, $clock);
        for ($i = 0; $i < 3; ++$i) {
            $breaker->recordFailure('testcarrier');
        }
        $clock->advanceMs(10_001);
        self::assertTrue($breaker->allow('testcarrier'));

        $breaker->recordFailure('testcarrier');

        self::assertFalse($breaker->allow('testcarrier'));
        $clock->advanceMs(10_001);
        self::assertTrue($breaker->allow('testcarrier'));
    }

    public function testFailuresOutsideTheWindowAreForgotten(): void
    {
        $clock = new FixedClock();
        $breaker = new CircuitBreaker($this->valkey, $clock);
        $breaker->recordFailure('testcarrier');
        $breaker->recordFailure('testcarrier');
        $clock->advanceMs(30_001);
        $breaker->recordFailure('testcarrier');

        self::assertTrue($breaker->allow('testcarrier'));
    }

    public function testTheEventLogNumbersEventsAndExpires(): void
    {
        $log = new ValkeyQuoteEventLog($this->valkey);
        $log->reset('test-log');

        self::assertSame(1, $log->append('test-log', 'quote', ['tariffId' => 'a', 'text' => 'Wohngebäude']));
        self::assertSame(2, $log->append('test-log', 'quote_complete', ['degraded' => []]));

        self::assertSame(
            [['seq' => 1, 'type' => 'quote', 'data' => ['tariffId' => 'a', 'text' => 'Wohngebäude']], ['seq' => 2, 'type' => 'quote_complete', 'data' => ['degraded' => []]]],
            $log->read('test-log'),
        );
        self::assertSame([], $log->read('test-unknown'));
        self::assertGreaterThan(0, $this->valkey->client()->ttl('quotes:log:test-log'));

        $log->reset('test-log');
        self::assertSame([], $log->read('test-log'));
    }

    public function testOnlyOneCallerGetsTheSearchLockAndOnlyItsHolderCanConfirmOrReleaseIt(): void
    {
        $lock = new ValkeySearchLock($this->valkey);

        $first = $lock->acquire('test-lock');
        self::assertNotNull($first);
        self::assertNull($lock->acquire('test-lock'));
        // Long enough for a message to wait in the queue.
        self::assertGreaterThan(20_000, $this->valkey->client()->pttl('quotes:lock:test-lock'));

        self::assertFalse($lock->confirm('test-lock', 'someone-else'));
        $lock->release('test-lock', 'someone-else');
        self::assertNull($lock->acquire('test-lock'), 'a stranger cannot release it');

        // Once the run starts the lock only has to outlive the carrier budget.
        self::assertTrue($lock->confirm('test-lock', $first));
        $remaining = $this->valkey->client()->pttl('quotes:lock:test-lock');
        self::assertGreaterThan(3_000, $remaining);
        self::assertLessThanOrEqual(6_000, $remaining);

        $lock->release('test-lock', $first);
        self::assertFalse($lock->confirm('test-lock', $first));
        $second = $lock->acquire('test-lock');
        self::assertNotNull($second);
        self::assertNotSame($first, $second);
        $lock->release('test-lock', $second);
    }

    public function testChaosSwitchesAreSetListedAndClearedPerVisitor(): void
    {
        self::assertSame([], $this->chaos->modesFor('test-one'));
        $this->chaos->set('test-one', 'nordlicht', 'slow');
        $this->chaos->set('test-one', 'elbkiesel', 'dirty');
        self::assertSame(['elbkiesel' => 'dirty', 'nordlicht' => 'slow'], $this->chaos->modesFor('test-one'));
        self::assertSame([], $this->chaos->modesFor('test-other'));
        $this->chaos->set('test-one', 'nordlicht', 'off');
        self::assertSame(['elbkiesel' => 'dirty'], $this->chaos->modesFor('test-one'));

        $this->expectException(\InvalidArgumentException::class);
        $this->chaos->set('test-one', 'nordlicht', 'on-fire');
    }
}
