<?php

declare(strict_types=1);

namespace App\Infrastructure\Postgres;

use App\Application\Binding\BindingEvents;
use App\Application\Binding\BindingQueue;
use App\Application\Binding\ClaimedWork;
use App\Application\Binding\Settlement;

/**
 * Outbox and attempt state transitions. Workers never wait for each other:
 * rows are taken with FOR UPDATE SKIP LOCKED, and a claim is a lease that
 * runs out if its worker dies.
 */
final readonly class PgBindingQueue implements BindingQueue
{
    private const string TIME = 'Y-m-d\TH:i:s.uP';
    /** PostgreSQL's code for a violated exclusion or WITHOUT OVERLAPS constraint. */
    private const string EXCLUSION_VIOLATION = '23P01';

    public function __construct(private PostgresConnection $connection)
    {
    }

    public function claim(\DateTimeImmutable $now, \DateTimeImmutable $leaseUntil): ?ClaimedWork
    {
        return $this->transactional(function () use ($now, $leaseUntil): ?ClaimedWork {
            // An event whose attempt is already final is closed and the next one tried.
            while (true) {
                $event = Rows::all($this->run(
                    <<<'SQL'
                        UPDATE outbox_events SET attempts = attempts + 1, next_attempt_at = :lease
                         WHERE outbox_id = (
                                SELECT outbox_id FROM outbox_events
                                 WHERE status = 'PENDING' AND next_attempt_at <= :now
                                 ORDER BY next_attempt_at, outbox_id
                                 LIMIT 1 FOR UPDATE SKIP LOCKED)
                        RETURNING outbox_id, aggregate_id, event_type, attempts, payload_json
                        SQL,
                    ['now' => $now->format(self::TIME), 'lease' => $leaseUntil->format(self::TIME)],
                ))[0] ?? null;
                if (null === $event) {
                    return null;
                }

                $outboxId = Rows::string($event['outbox_id']);
                $attemptId = Rows::string($event['aggregate_id']);
                $type = Rows::string($event['event_type']);
                $payload = Rows::json($event['payload_json']);
                $submit = BindingEvents::SUBMIT === $type;

                $attempt = Rows::all($submit
                    ? $this->run(
                        <<<'SQL'
                            WITH fence AS (SELECT nextval('binding_fencing_seq') AS token)
                            UPDATE policy_binding_attempts a
                               SET status = 'CARRIER_PENDING', fencing_token = fence.token, version = a.version + 1, updated_at = :now
                              FROM fence
                             WHERE a.attempt_id = :attempt AND a.status IN ('INITIATED', 'CARRIER_PENDING')
                               AND a.fencing_token < fence.token
                            RETURNING a.fencing_token, a.policyholder_id, a.tariff_id
                            SQL,
                        ['attempt' => $attemptId, 'now' => $now->format(self::TIME)],
                    )
                    : $this->run(
                        'SELECT fencing_token, policyholder_id, tariff_id FROM policy_binding_attempts WHERE attempt_id = :attempt',
                        ['attempt' => $attemptId],
                    ))[0] ?? null;
                if (null === $attempt) {
                    $this->run("UPDATE outbox_events SET status = 'PROCESSED' WHERE outbox_id = :id", ['id' => $outboxId]);
                    continue;
                }

                return new ClaimedWork(
                    $outboxId,
                    $type,
                    $attemptId,
                    Rows::string($attempt['policyholder_id']),
                    Rows::string($payload['carrierCode'] ?? null),
                    Rows::string($attempt['tariff_id']),
                    \is_string($payload['carrierReference'] ?? null) ? $payload['carrierReference'] : null,
                    Rows::int($attempt['fencing_token']),
                    Rows::int($event['attempts']),
                );
            }
        });
    }

    public function settle(ClaimedWork $work, string $carrierReference, string $policyNumber, \DateTimeImmutable $now): Settlement
    {
        return $this->transactional(function () use ($work, $carrierReference, $policyNumber, $now): Settlement {
            $pdo = $this->connection->pdo();
            $mine = ['attempt' => $work->attemptId, 'token' => $work->fencingToken];
            $held = Rows::all($this->run(
                "SELECT 1 FROM policy_binding_attempts WHERE attempt_id = :attempt AND fencing_token = :token AND status = 'CARRIER_PENDING' FOR UPDATE",
                $mine,
            ));
            if ([] === $held) {
                return Settlement::Stale;
            }

            $pdo->exec('SAVEPOINT ledger_insert');
            try {
                $this->run(
                    <<<'SQL'
                        INSERT INTO active_policies (attempt_id, policyholder_id, risk_location_hash, coverage_line, valid_period,
                                policy_number, net_cents, vers_tax_cents, fire_tax_cents, gross_cents)
                        SELECT a.attempt_id, a.policyholder_id, a.risk_location_hash, a.coverage_line, a.valid_period,
                               :number, s.net_cents, s.vers_tax_cents, s.fire_tax_cents, s.gross_cents
                          FROM policy_binding_attempts a JOIN quote_snapshots s USING (snapshot_id)
                         WHERE a.attempt_id = :attempt
                        SQL,
                    ['attempt' => $work->attemptId, 'number' => $policyNumber],
                );
                $pdo->exec('RELEASE SAVEPOINT ledger_insert');
                $settlement = Settlement::Bound;
            } catch (\PDOException $refused) {
                if (self::EXCLUSION_VIOLATION !== $refused->getCode()) {
                    throw $refused;
                }
                // The ledger is the final word on § 78 VVG: undo the insert, fail the attempt, withdraw from the carrier.
                $pdo->exec('ROLLBACK TO SAVEPOINT ledger_insert');
                $settlement = Settlement::Overlap;
                $this->run(
                    'INSERT INTO outbox_events (aggregate_id, event_type, payload_json) VALUES (:attempt, :type, CAST(:payload AS jsonb))',
                    [
                        'attempt' => $work->attemptId,
                        'type' => BindingEvents::CANCEL,
                        'payload' => json_encode(['carrierCode' => $work->carrierCode, 'carrierReference' => $carrierReference], \JSON_THROW_ON_ERROR),
                    ],
                );
            }

            $this->run(
                <<<'SQL'
                    UPDATE policy_binding_attempts
                       SET status = :status, failure_reason = :reason, carrier_reference = :reference, version = version + 1, updated_at = :now
                     WHERE attempt_id = :attempt AND fencing_token = :token
                    SQL,
                $mine + [
                    'status' => Settlement::Bound === $settlement ? 'BOUND' : 'FAILED',
                    'reason' => Settlement::Bound === $settlement ? null : 'DOUBLE_INSURANCE_OVERLAP',
                    'reference' => $carrierReference,
                    'now' => $now->format(self::TIME),
                ],
            );
            $this->run("UPDATE outbox_events SET status = 'PROCESSED' WHERE outbox_id = :id", ['id' => $work->outboxId]);

            return $settlement;
        });
    }

    public function retryAt(ClaimedWork $work, \DateTimeImmutable $when): void
    {
        $this->run(
            "UPDATE outbox_events SET next_attempt_at = :at WHERE outbox_id = :id AND status = 'PENDING'",
            ['id' => $work->outboxId, 'at' => $when->format(self::TIME)],
        );
    }

    public function giveUp(ClaimedWork $work, string $reason, \DateTimeImmutable $now): void
    {
        $this->transactional(function () use ($work, $reason, $now): void {
            if (BindingEvents::SUBMIT === $work->type) {
                $failed = $this->run(
                    <<<'SQL'
                        UPDATE policy_binding_attempts
                           SET status = 'FAILED', failure_reason = :reason, version = version + 1, updated_at = :now
                         WHERE attempt_id = :attempt AND fencing_token = :token AND status = 'CARRIER_PENDING'
                        SQL,
                    ['attempt' => $work->attemptId, 'token' => $work->fencingToken, 'reason' => $reason, 'now' => $now->format(self::TIME)],
                );
                if (0 === $failed->rowCount()) {
                    // Another worker has taken the attempt over; the event is theirs to finish or retry.
                    return;
                }
            }
            $this->run("UPDATE outbox_events SET status = 'DEAD_LETTER' WHERE outbox_id = :id AND status = 'PENDING'", ['id' => $work->outboxId]);
        });
    }

    public function done(ClaimedWork $work): void
    {
        $this->run("UPDATE outbox_events SET status = 'PROCESSED' WHERE outbox_id = :id", ['id' => $work->outboxId]);
    }

    /**
     * @template T
     *
     * @param \Closure(): T $work
     *
     * @return T
     */
    private function transactional(\Closure $work): mixed
    {
        $pdo = $this->connection->pdo();
        $nested = $pdo->inTransaction();
        $nested ? $pdo->exec('SAVEPOINT queue_work') : $pdo->beginTransaction();
        try {
            $result = $work();
            $nested ? $pdo->exec('RELEASE SAVEPOINT queue_work') : $pdo->commit();

            return $result;
        } catch (\Throwable $failure) {
            $nested ? $pdo->exec('ROLLBACK TO SAVEPOINT queue_work') : $pdo->rollBack();
            throw $failure;
        }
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
