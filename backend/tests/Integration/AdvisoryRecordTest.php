<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use App\Application\Advisory\AdvisoryRecord;
use App\Application\Shared\Failure;
use App\Domain\Advisory\AdvisoryEventType;
use App\Infrastructure\Postgres\PgAdvisoryLog;
use App\Infrastructure\Postgres\PostgresConnection;
use App\Tests\Support\FixedClock;
use App\Tests\Support\InMemorySearch;
use PHPUnit\Framework\Attributes\Group;

#[Group('integration')]
final class AdvisoryRecordTest extends DatabaseTestCase
{
    private const string SESSION = '0198c0de-5e55-7000-8000-0000000000aa';
    private const string SEARCH = 'abababababababababababababababababababababababababababababababab';

    private InMemorySearch $searches;
    private AdvisoryRecord $record;

    protected function setUp(): void
    {
        parent::setUp();
        $this->searches = new InMemorySearch();
        $this->record = new AdvisoryRecord(new PgAdvisoryLog($this->service(PostgresConnection::class)), $this->searches, new FixedClock());
    }

    private function refused(string $code, \Closure $act): void
    {
        try {
            $act();
            self::fail("Expected {$code}.");
        } catch (Failure $failure) {
            self::assertSame($code, $failure->errorCode);
        }
    }

    public function testReportedStepsFormAChainThatReadsBackUnbrokenFromTheDatabase(): void
    {
        $first = $this->record->report(self::SESSION, 'TRAP_WARNING_SHOWN', ['tariffId' => 'nordlicht-hausrat-basis', 'code' => 'UNDERINSURANCE']);
        $second = $this->record->report(self::SESSION, 'DEDUCTIBLE_ADVICE', ['tariffId' => 'nordlicht-hausrat-basis', 'chosenCents' => 15_000, 'recommendedCents' => 30_000]);

        $receipt = $this->record->receipt(self::SESSION);

        self::assertNull($receipt['brokenAt']);
        // The database returns JSON keys in its own order; the hash is over the canonical form, so order is irrelevant.
        self::assertEquals([$first->toPayload(), $second->toPayload()], $receipt['events']);
        self::assertSame([1, 2], array_column($receipt['events'], 'seq'));
        self::assertSame($first->eventHashHex, $second->prevHashHex);
    }

    public function testAChangeMadeDirectlyInTheDatabaseIsReportedWhereItWasMade(): void
    {
        foreach (['A', 'B', 'C'] as $code) {
            $this->record->report(self::SESSION, 'TRAP_WARNING_SHOWN', ['tariffId' => 't', 'code' => $code]);
        }

        $this->pdo()->exec("UPDATE advisory_audit_events SET payload_json = jsonb_set(payload_json, '{data,code}', '\"X\"') WHERE session_id = '".self::SESSION."' AND seq_no = 2");
        self::assertSame(2, $this->record->receipt(self::SESSION)['brokenAt']);

        $this->pdo()->exec("UPDATE advisory_audit_events SET payload_json = jsonb_set(payload_json, '{data,code}', '\"B\"') WHERE session_id = '".self::SESSION."' AND seq_no = 2");
        self::assertNull($this->record->receipt(self::SESSION)['brokenAt']);

        $this->pdo()->exec("UPDATE advisory_audit_events SET payload_json = jsonb_set(payload_json, '{data,code}', '7') WHERE session_id = '".self::SESSION."' AND seq_no = 3");
        self::assertSame(3, $this->record->receipt(self::SESSION)['brokenAt']);

        $this->pdo()->exec("DELETE FROM advisory_audit_events WHERE session_id = '".self::SESSION."' AND seq_no = 1");
        self::assertSame(1, $this->record->receipt(self::SESSION)['brokenAt']);
    }

    public function testWhatASearchShowedIsTakenFromOurOwnLogNotFromTheBrowser(): void
    {
        $this->searches->append(self::SEARCH, 'quote', ['tariffId' => 'b', 'grossCents' => 200]);
        $this->searches->append(self::SEARCH, 'carrier_degraded', ['carrier' => 'x', 'reason' => 'timeout']);
        $this->searches->append(self::SEARCH, 'quote', ['tariffId' => 'a', 'grossCents' => 100]);
        $this->searches->append(self::SEARCH, 'quote_complete', ['degraded' => [['carrier' => 'x', 'reason' => 'timeout']]]);

        $event = $this->record->report(self::SESSION, 'QUOTES_PRESENTED', ['searchId' => self::SEARCH, 'quoted' => 999, 'digest' => 'made up']);

        self::assertSame(
            ['searchId' => self::SEARCH, 'quoted' => 2, 'degraded' => 1, 'digest' => hash('sha256', '{"quotes":[["a",100],["b",200]]}')],
            $event->data,
        );
    }

    public function testASearchThatIsUnknownOrStillRunningCannotBeRecordedAsPresented(): void
    {
        $this->searches->append(self::SEARCH, 'quote', ['tariffId' => 'a', 'grossCents' => 100]);

        $this->refused('INVALID_ADVISORY_EVENT', fn () => $this->record->report(self::SESSION, 'QUOTES_PRESENTED', ['searchId' => self::SEARCH]));
        $this->refused('INVALID_ADVISORY_EVENT', fn () => $this->record->report(self::SESSION, 'QUOTES_PRESENTED', ['searchId' => 'nope']));
        $this->refused('INVALID_ADVISORY_EVENT', fn () => $this->record->report(self::SESSION, 'QUOTES_PRESENTED', []));
    }

    public function testABrowserCannotReportServerSideStepsOrUnknownTypesOrFreeText(): void
    {
        $this->refused('INVALID_ADVISORY_EVENT', fn () => $this->record->report(self::SESSION, 'BIND_DECISION', ['attemptId' => '0198c0de-0000-7000-8000-00000000000a', 'tariffId' => 't', 'grossCents' => 1, 'quoteTokenHash' => self::SEARCH]));
        $this->refused('INVALID_ADVISORY_EVENT', fn () => $this->record->report(self::SESSION, 'RISK_INTAKE', []));
        $this->refused('INVALID_ADVISORY_EVENT', fn () => $this->record->report(self::SESSION, 'SOMETHING_ELSE', []));
        $this->refused('INVALID_ADVISORY_EVENT', fn () => $this->record->report('not-a-session', 'TRAP_WARNING_SHOWN', ['tariffId' => 't', 'code' => 'C']));
        $this->refused('INVALID_ADVISORY_EVENT', fn () => $this->record->report(self::SESSION, 'TRAP_WARNING_SHOWN', ['tariffId' => 't', 'code' => 'Erika Mustermann, Musterstraße 5']));

        $this->refused('UNKNOWN_ADVISORY_SESSION', fn () => $this->record->receipt(self::SESSION));
        $this->refused('UNKNOWN_ADVISORY_SESSION', fn () => $this->record->receipt('not-a-session'));
    }

    public function testASessionHoldsAtMostTwoHundredEvents(): void
    {
        for ($i = 0; $i < AdvisoryRecord::MAX_EVENTS; ++$i) {
            $this->record->report(self::SESSION, 'TRAP_WARNING_SHOWN', ['tariffId' => 't', 'code' => 'C'.$i]);
        }

        $this->refused('ADVISORY_SESSION_FULL', fn () => $this->record->report(self::SESSION, 'TRAP_WARNING_SHOWN', ['tariffId' => 't', 'code' => 'ONE_MORE']));
        self::assertNull($this->record->receipt(self::SESSION)['brokenAt']);
        self::assertCount(200, $this->record->receipt(self::SESSION)['events']);
    }

    public function testAFullSessionNeverStandsInTheWayOfASearchOrAContract(): void
    {
        for ($i = 0; $i < AdvisoryRecord::MAX_EVENTS; ++$i) {
            $this->record->report(self::SESSION, 'TRAP_WARNING_SHOWN', ['tariffId' => 't', 'code' => 'C'.$i]);
        }

        // Another search is simply not recorded: the cap bounds what a browser can make us store.
        $this->record->noteRiskIntake(self::SESSION, self::SEARCH, ['line' => 'hausrat', 'plz' => '60311', 'area' => 60, 'sum' => 3_900_000, 'deductible' => 0, 'claims' => 0, 'elementar' => true, 'variant' => '']);
        self::assertCount(200, $this->record->receipt(self::SESSION)['events']);

        // The decision to take out a contract always is.
        $decision = $this->record->note(self::SESSION, AdvisoryEventType::BindDecision, ['attemptId' => '0198c0de-0000-7000-8000-00000000000a', 'tariffId' => 't', 'grossCents' => 1, 'quoteTokenHash' => self::SEARCH]);
        self::assertSame(201, $decision?->seqNo);
        self::assertNull($this->record->receipt(self::SESSION)['brokenAt']);
    }

    public function testSessionsDoNotShareAChain(): void
    {
        $other = '0198c0de-5e55-7000-8000-0000000000bb';
        $this->record->report(self::SESSION, 'TRAP_WARNING_SHOWN', ['tariffId' => 't', 'code' => 'C']);
        $first = $this->record->report($other, 'TRAP_WARNING_SHOWN', ['tariffId' => 't', 'code' => 'C']);

        self::assertSame(1, $first->seqNo);
        self::assertSame(str_repeat('0', 64), $first->prevHashHex);
        self::assertNotSame($this->record->receipt(self::SESSION)['events'][0]['hash'], $first->eventHashHex, 'the session is part of what is hashed');
    }
}
