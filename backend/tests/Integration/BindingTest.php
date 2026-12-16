<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use App\Application\Advisory\AdvisoryRecord;
use App\Application\Binding\BindingReceipt;
use App\Application\Binding\BindPolicy;
use App\Application\Binding\OutboxProcessor;
use App\Application\Binding\Settlement;
use App\Application\Binding\Wallet;
use App\Domain\Binding\QuoteTokenCodec;
use App\Domain\Binding\SigningKeys;
use App\Domain\Binding\WalletToken;
use App\Domain\Pricing\CarrierOffer;
use App\Domain\Pricing\PricingKernel;
use App\Domain\Pricing\RatingStep;
use App\Domain\Pricing\RiskProfile;
use App\Domain\Shared\BasisPoints;
use App\Domain\Shared\Cents;
use App\Domain\Shared\Plz;
use App\Infrastructure\Postgres\PgAdvisoryLog;
use App\Infrastructure\Postgres\PgBindingLedger;
use App\Infrastructure\Postgres\PgBindingQueue;
use App\Infrastructure\Postgres\PgPlzFactsProvider;
use App\Infrastructure\Postgres\PgTariffCatalogue;
use App\Infrastructure\Postgres\PostgresConnection;
use App\Infrastructure\Postgres\Rows;
use App\Infrastructure\Valkey\ValkeyChaosSwitchboard;
use App\Infrastructure\Valkey\ValkeyConnection;
use App\Simulator\Rating;
use App\Tests\Support\FixedClock;
use App\Tests\Support\InMemorySearch;
use App\Tests\Support\ScriptedCarriers;
use PHPUnit\Framework\Attributes\Group;

/**
 * INV-08 and INV-12 against the real schema. Each test runs in a
 * transaction that is rolled back; the bind path nests in it by savepoint.
 */
#[Group('integration')]
final class BindingTest extends DatabaseTestCase
{
    private const string KEY_A = '0198c0de-aaaa-7000-8000-000000000001';
    private const string KEY_B = '0198c0de-bbbb-7000-8000-000000000002';
    private const string KEY_C = '0198c0de-cccc-7000-8000-000000000003';
    private const array PERSON = ['firstName' => 'Erika', 'lastName' => 'Mustermann', 'birthDate' => '1990-04-12', 'email' => 'erika.mustermann@example.org'];
    private const array ADDRESS = ['street' => 'Musterstraße', 'houseNumber' => '5', 'plz' => '60311', 'city' => 'Frankfurt am Main'];

    private FixedClock $clock;
    private QuoteTokenCodec $tokens;
    private WalletToken $walletTokens;
    private PgBindingLedger $ledger;
    private PgBindingQueue $queue;
    private PgTariffCatalogue $catalogue;
    private PgPlzFactsProvider $facts;
    private AdvisoryRecord $advisory;
    private BindPolicy $bind;
    private ScriptedCarriers $carriers;
    private InMemorySearch $published;
    private OutboxProcessor $outbox;
    private ValkeyChaosSwitchboard $chaos;

    protected function setUp(): void
    {
        parent::setUp();
        $connection = $this->service(PostgresConnection::class);
        $keys = SigningKeys::parse('k1:integration-secret-integration-secret');
        $this->clock = new FixedClock();
        $this->tokens = new QuoteTokenCodec($keys);
        $this->walletTokens = new WalletToken($keys);
        $this->ledger = new PgBindingLedger($connection);
        $this->queue = new PgBindingQueue($connection);
        $this->catalogue = new PgTariffCatalogue($connection);
        $this->facts = new PgPlzFactsProvider($connection);
        $this->advisory = new AdvisoryRecord(new PgAdvisoryLog($connection), new InMemorySearch(), $this->clock);
        $this->bind = new BindPolicy($this->ledger, $this->catalogue, $this->facts, $this->tokens, $this->walletTokens, $this->clock, $this->advisory, 'integration-salt-0123456789');
        $this->carriers = new ScriptedCarriers();
        $this->published = new InMemorySearch();
        $this->chaos = new ValkeyChaosSwitchboard($this->service(ValkeyConnection::class));
        $this->outbox = new OutboxProcessor($this->queue, $this->carriers, $this->chaos, $this->published, $this->clock, static fn (): int => 250);
        // Work left pending by other runs is none of this test's business.
        $this->pdo()->exec("UPDATE outbox_events SET status = 'PROCESSED' WHERE status = 'PENDING'");
    }

    private static function hausrat(): RiskProfile
    {
        return RiskProfile::hausrat(Plz::of('60311'), 60, Cents::of(39_000_00), Cents::of(0), 0, true);
    }

    private function token(string $tariffId = 'nordlicht-hausrat-komfort', ?RiskProfile $risk = null, int $grossOffBy = 0): string
    {
        $risk ??= self::hausrat();
        $tariff = $this->catalogue->byId($tariffId);
        self::assertNotNull($tariff);
        $facts = null === $risk->plz ? null : $this->facts->for($risk->plz);
        $rated = Rating::rate($risk, $tariff, $facts);
        self::assertIsArray($rated);
        $offer = new CarrierOffer(
            Cents::of($rated['base']),
            array_map(static fn (array $step): RatingStep => new RatingStep($step[0], BasisPoints::of($step[1])), $rated['steps']),
            Cents::of($rated['net']),
        );
        $gross = PricingKernel::priceAndAudit($risk, $tariff, $facts, $offer)->price->gross;

        return $this->tokens->issue($tariffId, $risk, $offer, Cents::of($gross->value + $grossOffBy), $this->clock->now());
    }

    /**
     * @param array<string, mixed> $overrides
     *
     * @return array<string, mixed>
     */
    private function body(array $overrides = []): array
    {
        return $overrides + ['quoteToken' => $this->token(), 'person' => self::PERSON, 'address' => self::ADDRESS, 'startDate' => '2027-02-01'];
    }

    private function rows(string $table): int
    {
        $statement = $this->pdo()->query("SELECT count(*) FROM {$table}");
        self::assertNotFalse($statement);

        return (int) $statement->fetchColumn();
    }

    /**
     * @return array<string, mixed>
     */
    private function stored(string $attemptId): array
    {
        $statement = $this->pdo()->prepare('SELECT status, failure_reason, fencing_token, version, carrier_reference FROM policy_binding_attempts WHERE attempt_id = ?');
        $statement->execute([$attemptId]);
        $row = Rows::all($statement)[0] ?? null;
        self::assertNotNull($row);

        return $row;
    }

    public function testABindRecordsPersonSnapshotAttemptAndQueuedSubmissionAndCallsNoCarrier(): void
    {
        $before = [$this->rows('policyholders'), $this->rows('quote_snapshots'), $this->rows('active_policies')];

        $receipt = ($this->bind)(self::KEY_A, $this->body(), null);

        self::assertSame(['INITIATED', false, null, null], [$receipt->status, $receipt->replayed, $receipt->failureReason, $receipt->policyNumber]);
        self::assertSame([$before[0] + 1, $before[1] + 1, $before[2]], [$this->rows('policyholders'), $this->rows('quote_snapshots'), $this->rows('active_policies')]);
        self::assertSame('INITIATED', $this->stored($receipt->attemptId)['status']);
        self::assertSame([], $this->carriers->bound);
        $holder = $this->walletTokens->open($receipt->walletToken);
        self::assertNotNull($holder);
        self::assertSame('https://tarifkern.invalid/wallets/'.$holder, $receipt->walletTopic);
    }

    public function testTheSameKeyAndBodyReturnTheFirstResultEvenAfterTheQuoteExpired(): void
    {
        $body = $this->body();
        $first = ($this->bind)(self::KEY_A, $body, null);
        $rows = [$this->rows('policyholders'), $this->rows('policy_binding_attempts'), $this->rows('outbox_events')];

        $this->clock->advanceMs(20 * 60 * 1000);
        $again = ($this->bind)(strtoupper(self::KEY_A), $body, null);

        self::assertTrue($again->replayed);
        self::assertSame([$first->attemptId, $first->walletToken, 'INITIATED'], [$again->attemptId, $again->walletToken, $again->status]);
        self::assertSame($rows, [$this->rows('policyholders'), $this->rows('policy_binding_attempts'), $this->rows('outbox_events')]);
    }

    public function testARetryThatCarriesTheWalletFromTheFirstAnswerIsStillAReplay(): void
    {
        // The first answer sets the wallet cookie, so an honest retry arrives with it.
        $body = $this->body();
        $first = ($this->bind)(self::KEY_A, $body, null);

        $again = ($this->bind)(self::KEY_A, $body, $first->walletToken);

        self::assertTrue($again->replayed);
        self::assertSame($first->attemptId, $again->attemptId);
        self::assertSame(1, $this->countAttemptsFor(self::KEY_A));
    }

    public function testAReplayPresentedWithAnotherPersonsWalletIsAConflict(): void
    {
        $body = $this->body();
        ($this->bind)(self::KEY_A, $body, null);
        $other = ($this->bind)(self::KEY_B, $this->body(['address' => ['street' => 'Musterstraße', 'houseNumber' => '77', 'plz' => '60311', 'city' => 'Frankfurt am Main']]), null);

        self::assertRefused('IDEMPOTENCY_CONFLICT', fn () => ($this->bind)(self::KEY_A, $body, $other->walletToken));
    }

    public function testAReplayReportsTheOutcomeOnceTheAttemptIsBound(): void
    {
        $body = $this->body();
        ($this->bind)(self::KEY_A, $body, null);
        $this->outbox->processBatch(10);

        $again = ($this->bind)(self::KEY_A, $body, null);

        self::assertSame('BOUND', $again->status);
        self::assertMatchesRegularExpression('/^TK-[0-9A-F]{12}$/', (string) $again->policyNumber);
    }

    public function testTheSameKeyWithADifferentBodyIsAConflict(): void
    {
        ($this->bind)(self::KEY_A, $this->body(), null);

        self::assertRefused('IDEMPOTENCY_CONFLICT', fn () => ($this->bind)(self::KEY_A, $this->body(['startDate' => '2027-03-01']), null));
        self::assertSame(1, $this->countAttemptsFor(self::KEY_A));
    }

    private function countAttemptsFor(string $key): int
    {
        $statement = $this->pdo()->prepare('SELECT count(*) FROM policy_binding_attempts WHERE idempotency_key = ?');
        $statement->execute([$key]);

        return (int) $statement->fetchColumn();
    }

    public function testAQuoteThatWasChangedExpiredOrNoLongerAddsUpIsPriceDrift(): void
    {
        $people = $this->rows('policyholders');
        $token = $this->token();

        self::assertRefused('PRICE_DRIFT_DETECTED', fn () => ($this->bind)(self::KEY_A, $this->body(['quoteToken' => substr($token, 0, -2).'AA']), null));
        self::assertRefused('PRICE_DRIFT_DETECTED', fn () => ($this->bind)(self::KEY_A, $this->body(['quoteToken' => 'nonsense']), null));
        self::assertRefused('PRICE_DRIFT_DETECTED', fn () => ($this->bind)(self::KEY_A, $this->body(['quoteToken' => null]), null));
        // Signed by us, but one cent cheaper than the figures give: the catalogue or tax moved since it was issued.
        self::assertRefused('PRICE_DRIFT_DETECTED', fn () => ($this->bind)(self::KEY_A, $this->body(['quoteToken' => $this->token(grossOffBy: -1)]), null));

        $this->clock->advanceMs(15 * 60 * 1000);
        self::assertRefused('PRICE_DRIFT_DETECTED', fn () => ($this->bind)(self::KEY_A, $this->body(['quoteToken' => $token]), null));

        self::assertSame($people, $this->rows('policyholders'));
        self::assertSame(0, $this->countAttemptsFor(self::KEY_A), 'a refused request leaves the key free');
    }

    public function testIncompleteRequestsAreRefusedAndStoreNothing(): void
    {
        $people = $this->rows('policyholders');

        self::assertRefused('INVALID_IDEMPOTENCY_KEY', fn () => ($this->bind)('not-a-uuid', $this->body(), null));
        self::assertRefused('INVALID_IDEMPOTENCY_KEY', fn () => ($this->bind)('', $this->body(), null));
        self::assertRefused('INVALID_BINDING_REQUEST', fn () => ($this->bind)(self::KEY_A, $this->body(['person' => ['firstName' => 'Erika']]), null));
        self::assertRefused('INVALID_BINDING_REQUEST', fn () => ($this->bind)(self::KEY_A, $this->body(['person' => 'Erika']), null));
        self::assertRefused('INVALID_BINDING_REQUEST', fn () => ($this->bind)(self::KEY_A, $this->body(['address' => null]), null));
        self::assertRefused('INVALID_BINDING_REQUEST', fn () => ($this->bind)(self::KEY_A, $this->body(['startDate' => '2026-01-01']), null));
        self::assertRefused('INVALID_BINDING_REQUEST', fn () => ($this->bind)(self::KEY_A, $this->body(['startDate' => 20270201]), null));
        self::assertRefused('INVALID_BINDING_REQUEST', fn () => ($this->bind)(self::KEY_A, $this->body(['discount' => 0.5]), null));
        self::assertRefused('ADDRESS_RISK_MISMATCH', fn () => ($this->bind)(self::KEY_A, $this->body(['address' => ['plz' => '10115'] + self::ADDRESS]), null));

        self::assertSame($people, $this->rows('policyholders'));
    }

    public function testTheWorkerBindsAtTheCarrierThenWritesTheLedgerAndAnnouncesIt(): void
    {
        $receipt = ($this->bind)(self::KEY_A, $this->body(), null);
        $holder = (string) $this->walletTokens->open($receipt->walletToken);

        self::assertSame(1, $this->outbox->processBatch(10));

        $attempt = $this->stored($receipt->attemptId);
        self::assertSame(['BOUND', null, 3], [$attempt['status'], $attempt['failure_reason'], $attempt['version']]);
        self::assertGreaterThan(0, $attempt['fencing_token']);
        self::assertStringStartsWith('REF-', Rows::string($attempt['carrier_reference']));
        self::assertSame([$receipt->attemptId], $this->carriers->bound);

        $wallet = $this->ledger->wallet($holder);
        self::assertTrue($wallet['personOnFile']);
        self::assertCount(1, $wallet['policies']);
        $policy = $wallet['policies'][0];
        self::assertSame(['nordlicht-hausrat-komfort', 'hausrat', '2027-02-01', '2028-02-01'], [$policy['tariffId'], $policy['line'], $policy['validFrom'], $policy['validUntil']]);
        self::assertSame($policy['grossCents'], Rows::int($policy['netCents']) + Rows::int($policy['insuranceTaxCents']) + Rows::int($policy['fireTaxCents']));
        self::assertSame('BOUND', $wallet['attempts'][0]['status']);

        self::assertSame(
            [['topic' => $receipt->walletTopic, 'type' => 'binding_status', 'data' => ['attemptId' => $receipt->attemptId, 'status' => 'BOUND', 'failureReason' => null, 'policyNumber' => $policy['policyNumber']]]],
            $this->published->published,
        );
        self::assertSame(0, $this->outbox->processBatch(10), 'nothing is left to do');
    }

    public function testAReturningHolderCannotInsureTheSameRiskTwiceInOverlappingPeriods(): void
    {
        $first = ($this->bind)(self::KEY_A, $this->body(['startDate' => '2027-01-15']), null);
        $this->outbox->processBatch(10);
        $wallet = $first->walletToken;
        $otherCarrier = $this->token('elbkiesel-hausrat-basis');

        self::assertRefused('DOUBLE_INSURANCE_OVERLAP', fn () => ($this->bind)(self::KEY_B, $this->body(['quoteToken' => $otherCarrier, 'startDate' => '2027-06-01']), $wallet));
        // Same street spelled differently is still the same risk.
        self::assertRefused('DOUBLE_INSURANCE_OVERLAP', fn () => ($this->bind)(self::KEY_B, $this->body(['quoteToken' => $otherCarrier, 'address' => ['street' => 'musterstr.'] + self::ADDRESS]), $wallet));
        self::assertSame(0, $this->countAttemptsFor(self::KEY_B));

        // From the day the first contract ends, a new one is allowed.
        $later = ($this->bind)(self::KEY_B, $this->body(['quoteToken' => $otherCarrier, 'startDate' => '2028-01-15']), $wallet);
        self::assertSame('INITIATED', $later->status);
        self::assertSame($first->walletToken, $later->walletToken, 'the holder stays the same');
    }

    public function testAnotherLineOrAnotherAddressIsNotDoubleInsurance(): void
    {
        $first = ($this->bind)(self::KEY_A, $this->body(), null);
        $this->outbox->processBatch(10);

        $liability = $this->token('nordlicht-privathaftpflicht-basis', RiskProfile::privathaftpflicht('single', Cents::of(10_000_000_00), Cents::of(0), 0));
        $otherFlat = ($this->bind)(self::KEY_B, $this->body(['address' => ['houseNumber' => '7'] + self::ADDRESS]), $first->walletToken);
        $otherLine = ($this->bind)(self::KEY_C, $this->body(['quoteToken' => $liability]), $first->walletToken);
        self::assertSame(2, $this->outbox->processBatch(10));

        self::assertSame('BOUND', $this->stored($otherFlat->attemptId)['status']);
        self::assertSame('BOUND', $this->stored($otherLine->attemptId)['status']);
        self::assertCount(3, $this->ledger->wallet((string) $this->walletTokens->open($first->walletToken))['policies']);
    }

    public function testWithoutAWalletTwoBindsAreTwoHolders(): void
    {
        $first = ($this->bind)(self::KEY_A, $this->body(), null);
        $second = ($this->bind)(self::KEY_B, $this->body(), null);

        self::assertNotSame($first->walletToken, $second->walletToken);
        self::assertNotSame($first->walletToken, ($this->bind)(self::KEY_C, $this->body(), 'forged.k1.token')->walletToken);
    }

    public function testWhenTwoAttemptsForTheSameRiskRaceTheLedgerLetsExactlyOneThrough(): void
    {
        // Both pass the pre-check, because neither is bound yet.
        $first = ($this->bind)(self::KEY_A, $this->body(), null);
        $second = ($this->bind)(self::KEY_B, $this->body(['quoteToken' => $this->token('elbkiesel-hausrat-basis'), 'startDate' => '2027-06-01']), $first->walletToken);

        self::assertSame(3, $this->outbox->processBatch(10), 'two submissions and the cancellation of the loser');

        self::assertSame('BOUND', $this->stored($first->attemptId)['status']);
        $loser = $this->stored($second->attemptId);
        self::assertSame(['FAILED', 'DOUBLE_INSURANCE_OVERLAP'], [$loser['status'], $loser['failure_reason']]);
        self::assertSame([$loser['carrier_reference']], $this->carriers->cancelled, 'the carrier that had already accepted is told to withdraw');
        self::assertCount(1, $this->ledger->wallet((string) $this->walletTokens->open($first->walletToken))['policies']);
        self::assertSame(['BOUND', 'FAILED'], array_map(static fn (array $p): mixed => $p['data']['status'], $this->published->published));
    }

    public function testACarrierOutageIsRetriedWithBackoffAndTheAttemptSurvives(): void
    {
        $this->carriers->failuresLeft = 2;
        $receipt = ($this->bind)(self::KEY_A, $this->body(), null);

        self::assertSame(1, $this->outbox->processBatch(10));
        self::assertSame('CARRIER_PENDING', $this->stored($receipt->attemptId)['status']);
        self::assertSame(0, $this->outbox->processBatch(10), 'not due again yet');

        $this->clock->advanceMs(1_001);
        self::assertSame(1, $this->outbox->processBatch(10));
        self::assertSame('CARRIER_PENDING', $this->stored($receipt->attemptId)['status']);

        $this->clock->advanceMs(2_001);
        self::assertSame(1, $this->outbox->processBatch(10));
        self::assertSame('BOUND', $this->stored($receipt->attemptId)['status']);
        self::assertSame([], array_filter($this->published->published, static fn (array $p): bool => 'BOUND' !== $p['data']['status']));
    }

    public function testABindObeysTheFaultSwitchesOfItsVisitorUntilTheyTurnThemOff(): void
    {
        $visitor = 'test-'.bin2hex(random_bytes(8));
        $this->chaos->set($visitor, 'nordlicht', 'flaky');
        try {
            $theirs = ($this->bind)(self::KEY_A, $this->body(), null, $visitor);
            $someoneElses = ($this->bind)(self::KEY_B, $this->body(), null);

            self::assertSame(2, $this->outbox->processBatch(10));
            self::assertSame('CARRIER_PENDING', $this->stored($theirs->attemptId)['status']);
            self::assertSame('BOUND', $this->stored($someoneElses->attemptId)['status']);

            $this->chaos->set($visitor, 'nordlicht', 'off');
            $this->clock->advanceMs(1_001);
            self::assertSame(1, $this->outbox->processBatch(10));
            self::assertSame('BOUND', $this->stored($theirs->attemptId)['status']);
            self::assertSame([[]], $this->visitorsOnOutbox($theirs->attemptId), 'a finished event keeps no visitor id');
        } finally {
            $this->service(ValkeyConnection::class)->client()->del('chaos:visitor:'.$visitor);
        }
    }

    public function testADeadLetteredEventKeepsNoVisitorIdEither(): void
    {
        $visitor = 'test-'.bin2hex(random_bytes(8));
        $this->chaos->set($visitor, 'nordlicht', 'flaky');
        try {
            $receipt = ($this->bind)(self::KEY_A, $this->body(), null, $visitor);
            self::assertSame(1, $this->outbox->processBatch(10));
            self::assertSame([[$visitor]], $this->visitorsOnOutbox($receipt->attemptId), 'a pending event needs it for the retry');

            for ($try = 1; $try < 5; ++$try) {
                $this->clock->advanceMs(30_001);
                self::assertSame(1, $this->outbox->processBatch(10));
            }

            self::assertSame(['DEAD_LETTER'], $this->outboxStatuses($receipt->attemptId));
            self::assertSame([[]], $this->visitorsOnOutbox($receipt->attemptId));
        } finally {
            $this->service(ValkeyConnection::class)->client()->del('chaos:visitor:'.$visitor);
        }
    }

    /**
     * @return list<list<string>> per outbox event of the attempt, the visitor id it still holds (if any)
     */
    private function visitorsOnOutbox(string $attemptId): array
    {
        $statement = $this->pdo()->prepare("SELECT payload_json->>'chaosVisitor' FROM outbox_events WHERE aggregate_id = ? ORDER BY created_at, outbox_id");
        $statement->execute([$attemptId]);

        return array_values(array_map(static fn (mixed $visitor): array => \is_string($visitor) ? [$visitor] : [], $statement->fetchAll(\PDO::FETCH_COLUMN)));
    }

    public function testAfterFiveFailuresTheAttemptFailsAndANewAttemptForTheSameRiskStillWorks(): void
    {
        $this->carriers->failuresLeft = 5;
        $receipt = ($this->bind)(self::KEY_A, $this->body(), null);

        for ($try = 0; $try < 5; ++$try) {
            self::assertSame(1, $this->outbox->processBatch(10));
            $this->clock->advanceMs(30_001);
        }

        $failed = $this->stored($receipt->attemptId);
        self::assertSame(['FAILED', 'CARRIER_UNAVAILABLE'], [$failed['status'], $failed['failure_reason']]);
        self::assertSame(0, $this->outbox->processBatch(10), 'a dead letter is not retried');
        self::assertSame('FAILED', $this->published->published[0]['data']['status']);
        self::assertSame(['personOnFile' => true, 'policies' => []], array_diff_key($this->ledger->wallet((string) $this->walletTokens->open($receipt->walletToken)), ['attempts' => 0]));

        // INV-08: a failed attempt never blocks a new one for the same risk.
        $retry = ($this->bind)(self::KEY_B, $this->body(), $receipt->walletToken);
        self::assertSame(1, $this->outbox->processBatch(10));
        self::assertSame('BOUND', $this->stored($retry->attemptId)['status']);
    }

    public function testAWorkerWhoseLeaseRanOutCannotOverwriteTheWorkerThatTookOver(): void
    {
        $receipt = ($this->bind)(self::KEY_A, $this->body(), null);
        $now = $this->clock->now();

        $slow = $this->queue->claim($now, $now->modify('+10 seconds'));
        self::assertNotNull($slow);
        self::assertNull($this->queue->claim($now, $now->modify('+10 seconds')), 'the lease keeps others away');

        $later = $now->modify('+11 seconds');
        $fast = $this->queue->claim($later, $later->modify('+10 seconds'));
        self::assertNotNull($fast);
        self::assertSame($slow->attemptId, $fast->attemptId);
        self::assertGreaterThan($slow->fencingToken, $fast->fencingToken);
        self::assertSame([1, 2], [$slow->attempts, $fast->attempts]);

        self::assertSame(Settlement::Stale, $this->queue->settle($slow, 'REF-SLOW0001', 'TK-SLOW', $later));
        self::assertSame('CARRIER_PENDING', $this->stored($receipt->attemptId)['status']);
        self::assertSame(Settlement::Bound, $this->queue->settle($fast, 'REF-FAST0001', 'TK-FAST', $later));
        self::assertSame('REF-FAST0001', $this->stored($receipt->attemptId)['carrier_reference']);
        self::assertSame(Settlement::Stale, $this->queue->settle($fast, 'REF-FAST0001', 'TK-FAST', $later), 'settling twice changes nothing');

        // The slow worker giving up must not fail an attempt it no longer owns.
        $this->queue->giveUp($slow, 'CARRIER_UNAVAILABLE', $later);
        self::assertSame('BOUND', $this->stored($receipt->attemptId)['status']);
        self::assertSame(['PROCESSED'], $this->outboxStatuses($receipt->attemptId), 'nor reopen its finished event');
    }

    public function testAWorkerWhoseLeaseRanOutCannotDeadLetterTheEventTheNewWorkerIsStillOn(): void
    {
        $receipt = ($this->bind)(self::KEY_A, $this->body(), null);
        $now = $this->clock->now();
        $slow = $this->queue->claim($now, $now->modify('+10 seconds'));
        $later = $now->modify('+11 seconds');
        $fast = $this->queue->claim($later, $later->modify('+10 seconds'));
        self::assertNotNull($slow);
        self::assertNotNull($fast);

        $this->queue->giveUp($slow, 'CARRIER_UNAVAILABLE', $later);

        // Were the event dead now and the new worker to crash, nobody would ever retry the attempt.
        self::assertSame(['PENDING'], $this->outboxStatuses($receipt->attemptId));
        self::assertSame('CARRIER_PENDING', $this->stored($receipt->attemptId)['status']);

        $this->queue->giveUp($fast, 'CARRIER_UNAVAILABLE', $later);
        self::assertSame(['DEAD_LETTER'], $this->outboxStatuses($receipt->attemptId));
        self::assertSame(['FAILED', 'CARRIER_UNAVAILABLE'], [$this->stored($receipt->attemptId)['status'], $this->stored($receipt->attemptId)['failure_reason']]);
    }

    /**
     * @return list<string>
     */
    private function outboxStatuses(string $attemptId): array
    {
        $statement = $this->pdo()->prepare('SELECT status FROM outbox_events WHERE aggregate_id = ? ORDER BY created_at, outbox_id');
        $statement->execute([$attemptId]);

        return array_values(array_map(static fn (mixed $status): string => \is_string($status) ? $status : '', $statement->fetchAll(\PDO::FETCH_COLUMN)));
    }

    public function testErasingThePersonLeavesContractsAndKeepsNoPersonalDataAnywhereElse(): void
    {
        $receipt = ($this->bind)(self::KEY_A, $this->body(), null);
        $this->outbox->processBatch(10);
        $wallet = new Wallet($this->ledger, $this->walletTokens);

        // INV-12 part one: personal data never left `policyholders`.
        foreach (['quote_snapshots', 'policy_binding_attempts', 'active_policies', 'outbox_events', 'advisory_audit_events'] as $table) {
            $statement = $this->pdo()->query("SELECT count(*) FROM {$table} t WHERE to_jsonb(t)::text ~* 'mustermann|erika|musterstra|1990-04-12'");
            self::assertNotFalse($statement);
            self::assertSame(0, (int) $statement->fetchColumn(), $table);
        }

        $wallet->erasePerson($receipt->walletToken);
        $wallet->erasePerson('forged.k1.token');
        $wallet->erasePerson(null);

        $holder = (string) $this->walletTokens->open($receipt->walletToken);
        $statement = $this->pdo()->prepare('SELECT count(*) FROM policyholders WHERE policyholder_id = ?');
        $statement->execute([$holder]);
        self::assertSame(0, (int) $statement->fetchColumn());

        $contents = $wallet->contents($receipt->walletToken);
        self::assertFalse($contents['personOnFile']);
        self::assertCount(1, $contents['policies']);
        self::assertSame('BOUND', $this->stored($receipt->attemptId)['status']);
        self::assertSame($receipt->walletTopic, $wallet->topicFor($receipt->walletToken));
    }

    public function testTheBindDecisionGoesOnTheAdvisoryRecordAndSurvivesErasure(): void
    {
        $session = '0198c0de-5e55-7000-8000-000000000001';
        $this->advisory->noteRiskIntake($session, self::hausrat()->canonicalKey(), self::hausrat()->toPayload());
        $receipt = ($this->bind)(self::KEY_A, $this->body(['advisorySession' => $session]), null);
        ($this->bind)(self::KEY_A, $this->body(['advisorySession' => $session]), null);

        $record = $this->advisory->receipt($session);
        self::assertNull($record['brokenAt']);
        self::assertSame(['RISK_INTAKE', 'BIND_DECISION'], array_column($record['events'], 'type'), 'a replay adds nothing');
        $decision = $record['events'][1]['data'];
        self::assertIsArray($decision);
        self::assertSame([$receipt->attemptId, 'nordlicht-hausrat-komfort'], [$decision['attemptId'], $decision['tariffId']]);
        self::assertStringNotContainsStringIgnoringCase('mustermann', json_encode($record, \JSON_THROW_ON_ERROR));

        // The wallet leads from each contract to the record of the session it was taken out in.
        $this->outbox->processBatch(10);
        ($this->bind)(self::KEY_B, $this->body(['address' => ['houseNumber' => '77'] + self::ADDRESS]), $receipt->walletToken);
        $contents = new Wallet($this->ledger, $this->walletTokens)->contents($receipt->walletToken);
        $sessions = array_column($contents['attempts'], 'advisorySession', 'status');
        self::assertSame($session, $sessions['BOUND'] ?? 'missing');
        self::assertArrayHasKey('INITIATED', $sessions);
        self::assertNull($sessions['INITIATED']);
        self::assertSame([$session], array_column($contents['policies'], 'advisorySession'));

        // INV-12: the record names nobody, so erasing the person leaves it whole and verifiable.
        new Wallet($this->ledger, $this->walletTokens)->erasePerson($receipt->walletToken);
        self::assertSame($record, $this->advisory->receipt($session));
    }

    public function testARefusedBindLeavesNoDecisionOnTheRecord(): void
    {
        $session = '0198c0de-5e55-7000-8000-000000000002';
        $this->advisory->noteRiskIntake($session, self::hausrat()->canonicalKey(), self::hausrat()->toPayload());

        self::assertRefused('PRICE_DRIFT_DETECTED', fn () => ($this->bind)(self::KEY_A, $this->body(['advisorySession' => $session, 'quoteToken' => 'x']), null));
        $bound = ($this->bind)(self::KEY_B, $this->body(['advisorySession' => 'not-a-session']), null);

        self::assertSame('INITIATED', $bound->status, 'a malformed session id only means: no record wanted');
        self::assertSame(['RISK_INTAKE'], array_column($this->advisory->receipt($session)['events'], 'type'));
    }

    public function testAWalletWithoutAValidTokenIsEmptyAndHasNoTopic(): void
    {
        $wallet = new Wallet($this->ledger, $this->walletTokens);

        self::assertSame(['personOnFile' => false, 'policies' => [], 'attempts' => []], $wallet->contents(null));
        self::assertSame(['personOnFile' => false, 'policies' => [], 'attempts' => []], $wallet->contents('forged.k1.token'));
        self::assertNull($wallet->topicFor(null));
        self::assertNull($wallet->topicFor('forged.k1.token'));
    }

    public function testAHolderWhoWasErasedCanTakeOutANewContractInTheSameWallet(): void
    {
        $first = ($this->bind)(self::KEY_A, $this->body(), null);
        new Wallet($this->ledger, $this->walletTokens)->erasePerson($first->walletToken);

        $second = ($this->bind)(self::KEY_B, $this->body(['startDate' => '2027-03-01', 'address' => ['houseNumber' => '9'] + self::ADDRESS]), $first->walletToken);

        self::assertSame($first->walletToken, $second->walletToken);
        self::assertTrue($this->ledger->wallet((string) $this->walletTokens->open($first->walletToken))['personOnFile']);
        self::assertInstanceOf(BindingReceipt::class, $second);
    }
}
