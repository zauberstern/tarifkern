<?php

declare(strict_types=1);

namespace App\Infrastructure\Postgres;

use App\Application\Binding\AttemptView;
use App\Application\Binding\BindingEvents;
use App\Application\Binding\BindingLedger;
use App\Application\Binding\NewAttempt;
use App\Domain\Binding\AttemptStatus;
use App\Domain\Binding\CoverPeriod;
use App\Domain\Pricing\AuditedQuote;
use App\Domain\Pricing\ProductLine;
use App\Domain\Pricing\RiskProfile;
use App\Domain\Pricing\TrapWarning;

final readonly class PgBindingLedger implements BindingLedger
{
    private const int JSON = \JSON_THROW_ON_ERROR | \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES;

    public function __construct(private PostgresConnection $connection)
    {
    }

    public function transactional(\Closure $work): mixed
    {
        $pdo = $this->connection->pdo();
        // Inside a caller's transaction (tests) a savepoint gives the same all-or-nothing behaviour.
        $nested = $pdo->inTransaction();
        $nested ? $pdo->exec('SAVEPOINT binding_work') : $pdo->beginTransaction();
        try {
            $result = $work();
            $nested ? $pdo->exec('RELEASE SAVEPOINT binding_work') : $pdo->commit();

            return $result;
        } catch (\Throwable $failure) {
            $nested ? $pdo->exec('ROLLBACK TO SAVEPOINT binding_work') : $pdo->rollBack();
            throw $failure;
        }
    }

    public function serialise(string $idempotencyKey): void
    {
        $this->run('SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))', ['key' => 'bind:'.$idempotencyKey]);
    }

    public function attemptByKey(string $idempotencyKey): ?AttemptView
    {
        $row = Rows::all($this->run(
            <<<'SQL'
                SELECT a.attempt_id, encode(a.payload_hash, 'hex') AS payload_hash, a.policyholder_id, a.status,
                       a.failure_reason, p.policy_number
                  FROM policy_binding_attempts a
                  LEFT JOIN active_policies p USING (attempt_id)
                 WHERE a.idempotency_key = :key
                SQL,
            ['key' => $idempotencyKey],
        ))[0] ?? null;

        return null === $row ? null : new AttemptView(
            Rows::string($row['attempt_id']),
            Rows::string($row['payload_hash']),
            Rows::string($row['policyholder_id']),
            AttemptStatus::from(Rows::string($row['status'])),
            null === $row['failure_reason'] ? null : Rows::string($row['failure_reason']),
            null === $row['policy_number'] ? null : Rows::string($row['policy_number']),
        );
    }

    public function savePolicyholder(?string $policyholderId, array $pii): string
    {
        $row = Rows::all($this->run(
            <<<'SQL'
                INSERT INTO policyholders (policyholder_id, pii_json)
                VALUES (COALESCE(CAST(:id AS uuid), uuidv7()), CAST(:pii AS jsonb))
                ON CONFLICT (policyholder_id) DO UPDATE SET pii_json = EXCLUDED.pii_json
                RETURNING policyholder_id
                SQL,
            ['id' => $policyholderId, 'pii' => json_encode($pii, self::JSON)],
        ))[0] ?? [];

        return Rows::string($row['policyholder_id'] ?? null);
    }

    public function overlaps(string $policyholderId, string $riskLocationHashHex, ProductLine $line, CoverPeriod $period): bool
    {
        return [] !== Rows::all($this->run(
            <<<'SQL'
                SELECT 1 FROM active_policies
                 WHERE policyholder_id = :holder AND risk_location_hash = decode(:location, 'hex')
                   AND coverage_line = :line AND valid_period && daterange(CAST(:from AS date), CAST(:until AS date))
                 LIMIT 1
                SQL,
            ['holder' => $policyholderId, 'location' => $riskLocationHashHex, 'line' => $line->value, 'from' => $period->from, 'until' => $period->until],
        ));
    }

    public function saveSnapshot(string $tokenHashHex, RiskProfile $risk, AuditedQuote $quote): string
    {
        $row = Rows::all($this->run(
            <<<'SQL'
                INSERT INTO quote_snapshots (quote_token_hash, tariff_id, risk_profile_json, net_cents, vers_tax_cents,
                        fire_tax_cents, gross_cents, deductible_cents, explain_tree_json, warnings_json)
                VALUES (decode(:hash, 'hex'), :tariff, CAST(:risk AS jsonb), :net, :vers, :fire, :gross, :deductible,
                        CAST(:explain AS jsonb), CAST(:warnings AS jsonb))
                ON CONFLICT (quote_token_hash) DO UPDATE SET quote_token_hash = EXCLUDED.quote_token_hash
                RETURNING snapshot_id
                SQL,
            [
                'hash' => $tokenHashHex,
                'tariff' => $quote->tariff->tariffId,
                'risk' => json_encode($risk->toPayload(), self::JSON),
                'net' => $quote->price->net->value,
                'vers' => $quote->price->insuranceTax->value,
                'fire' => $quote->price->fireTax->value,
                'gross' => $quote->price->gross->value,
                'deductible' => $quote->deductible->value,
                'explain' => json_encode($quote->explain->toPayload(), self::JSON),
                'warnings' => json_encode(array_map(static fn (TrapWarning $w): array => $w->toPayload(), $quote->warnings), self::JSON),
            ],
        ))[0] ?? [];

        return Rows::string($row['snapshot_id'] ?? null);
    }

    public function openAttempt(NewAttempt $attempt, string $carrierCode): string
    {
        $row = Rows::all($this->run(
            <<<'SQL'
                INSERT INTO policy_binding_attempts (idempotency_key, payload_hash, snapshot_id, policyholder_id, tariff_id,
                        coverage_line, valid_period, risk_location_hash, status)
                VALUES (:key, decode(:payload, 'hex'), :snapshot, :holder, :tariff, :line,
                        daterange(CAST(:from AS date), CAST(:until AS date)), decode(:location, 'hex'), 'INITIATED')
                RETURNING attempt_id
                SQL,
            [
                'key' => $attempt->idempotencyKey,
                'payload' => $attempt->payloadHashHex,
                'snapshot' => $attempt->snapshotId,
                'holder' => $attempt->policyholderId,
                'tariff' => $attempt->tariff->tariffId,
                'line' => $attempt->tariff->line->value,
                'from' => $attempt->period->from,
                'until' => $attempt->period->until,
                'location' => $attempt->riskLocationHashHex,
            ],
        ))[0] ?? [];
        $attemptId = Rows::string($row['attempt_id'] ?? null);

        $this->run(
            'INSERT INTO outbox_events (aggregate_id, event_type, payload_json) VALUES (:attempt, :type, CAST(:payload AS jsonb))',
            ['attempt' => $attemptId, 'type' => BindingEvents::SUBMIT, 'payload' => json_encode(['carrierCode' => $carrierCode], self::JSON)],
        );

        return $attemptId;
    }

    public function wallet(string $policyholderId): array
    {
        // Three queries, one snapshot: read one after the other, a carrier confirmation committing
        // in between showed an attempt as bound with no policy yet. Inside a caller's transaction
        // (tests) the caller's snapshot applies.
        $pdo = $this->connection->pdo();
        if ($pdo->inTransaction()) {
            return $this->readWallet($policyholderId);
        }
        $pdo->exec('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        try {
            $wallet = $this->readWallet($policyholderId);
            $pdo->exec('COMMIT');

            return $wallet;
        } catch (\Throwable $failure) {
            $pdo->exec('ROLLBACK');
            throw $failure;
        }
    }

    /**
     * @return array{personOnFile: bool, policies: list<array<string, mixed>>, attempts: list<array<string, mixed>>}
     */
    private function readWallet(string $policyholderId): array
    {
        $person = Rows::all($this->run('SELECT 1 FROM policyholders WHERE policyholder_id = :holder', ['holder' => $policyholderId]));
        $policies = Rows::all($this->run(
            <<<'SQL'
                SELECT p.policy_number AS "policyNumber", t.tariff_id AS "tariffId", t.carrier_name AS "carrierName",
                       p.coverage_line AS line, t.tier, to_char(lower(p.valid_period), 'YYYY-MM-DD') AS "validFrom",
                       to_char(upper(p.valid_period), 'YYYY-MM-DD') AS "validUntil", p.net_cents AS "netCents",
                       p.vers_tax_cents AS "insuranceTaxCents", p.fire_tax_cents AS "fireTaxCents",
                       p.gross_cents AS "grossCents", s.deductible_cents AS "deductibleCents",
                       (SELECT e.session_id FROM advisory_audit_events e
                         WHERE e.event_type = 'BIND_DECISION' AND e.payload_json->'data'->>'attemptId' = a.attempt_id::text
                         LIMIT 1) AS "advisorySession"
                  FROM active_policies p
                  JOIN policy_binding_attempts a USING (attempt_id)
                  JOIN quote_snapshots s USING (snapshot_id)
                  JOIN carrier_tariffs t ON t.tariff_id = a.tariff_id
                 WHERE p.policyholder_id = :holder
                 ORDER BY p.created_at DESC, p.policy_id
                SQL,
            ['holder' => $policyholderId],
        ));
        $attempts = Rows::all($this->run(
            <<<'SQL'
                SELECT a.attempt_id AS "attemptId", a.status, a.failure_reason AS "failureReason", a.tariff_id AS "tariffId",
                       t.carrier_name AS "carrierName", a.coverage_line AS line,
                       to_char(lower(a.valid_period), 'YYYY-MM-DD') AS "validFrom", s.gross_cents AS "grossCents",
                       p.policy_number AS "policyNumber",
                       (SELECT e.session_id FROM advisory_audit_events e
                         WHERE e.event_type = 'BIND_DECISION' AND e.payload_json->'data'->>'attemptId' = a.attempt_id::text
                         LIMIT 1) AS "advisorySession"
                  FROM policy_binding_attempts a
                  JOIN quote_snapshots s USING (snapshot_id)
                  JOIN carrier_tariffs t ON t.tariff_id = a.tariff_id
                  LEFT JOIN active_policies p USING (attempt_id)
                 WHERE a.policyholder_id = :holder
                 ORDER BY a.created_at DESC, a.attempt_id
                 LIMIT 50
                SQL,
            ['holder' => $policyholderId],
        ));

        return ['personOnFile' => [] !== $person, 'policies' => $policies, 'attempts' => $attempts];
    }

    public function erasePerson(string $policyholderId): void
    {
        $this->run('DELETE FROM policyholders WHERE policyholder_id = :holder', ['holder' => $policyholderId]);
    }

    /**
     * @param array<string, int|string|null> $parameters
     */
    private function run(string $sql, array $parameters): \PDOStatement
    {
        $statement = $this->connection->pdo()->prepare($sql);
        $statement->execute($parameters);

        return $statement;
    }
}
