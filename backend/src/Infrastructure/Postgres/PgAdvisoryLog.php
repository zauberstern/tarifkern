<?php

declare(strict_types=1);

namespace App\Infrastructure\Postgres;

use App\Application\Advisory\AdvisoryLog;
use App\Domain\Advisory\AdvisoryEvent;

final readonly class PgAdvisoryLog implements AdvisoryLog
{
    public function __construct(private PostgresConnection $connection)
    {
    }

    public function append(string $sessionId, \Closure $next): AdvisoryEvent
    {
        $pdo = $this->connection->pdo();
        $own = !$pdo->inTransaction();
        if ($own) {
            $pdo->beginTransaction();
        }
        try {
            // Held until the transaction ends: appends to one session take turns.
            $this->run('SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))', ['key' => 'advisory:'.$sessionId]);
            $events = $this->events($sessionId);
            $event = $next($events[\count($events) - 1] ?? null, \count($events));
            $this->run(
                <<<'SQL'
                    INSERT INTO advisory_audit_events (session_id, seq_no, event_type, payload_json, prev_hash, event_hash)
                    VALUES (:session, :seq, :type, CAST(:payload AS jsonb), decode(:prev, 'hex'), decode(:hash, 'hex'))
                    SQL,
                [
                    'session' => $sessionId,
                    'seq' => $event->seqNo,
                    'type' => $event->type,
                    'payload' => json_encode(['at' => $event->at, 'data' => $event->data], \JSON_THROW_ON_ERROR | \JSON_UNESCAPED_UNICODE),
                    'prev' => $event->prevHashHex,
                    'hash' => $event->eventHashHex,
                ],
            );
            if ($own) {
                $pdo->commit();
            }

            return $event;
        } catch (\Throwable $failure) {
            if ($own) {
                $pdo->rollBack();
            }
            throw $failure;
        }
    }

    public function events(string $sessionId): array
    {
        $rows = Rows::all($this->run(
            <<<'SQL'
                SELECT seq_no, event_type, payload_json, encode(prev_hash, 'hex') AS prev_hash, encode(event_hash, 'hex') AS event_hash
                  FROM advisory_audit_events WHERE session_id = :session ORDER BY seq_no
                SQL,
            ['session' => $sessionId],
        ));

        return array_map(static function (array $row): AdvisoryEvent {
            $payload = Rows::json($row['payload_json']);
            $data = [];
            foreach (\is_array($payload['data'] ?? null) ? $payload['data'] : [] as $key => $value) {
                // A value of any other kind cannot have been written by us; keeping it out makes the hash check fail.
                if (\is_bool($value) || \is_int($value) || \is_string($value)) {
                    $data[(string) $key] = $value;
                }
            }

            return new AdvisoryEvent(
                Rows::int($row['seq_no']),
                Rows::string($row['event_type']),
                Rows::string($payload['at'] ?? null),
                [] === $data ? ['' => ''] : $data,
                Rows::string($row['prev_hash']),
                Rows::string($row['event_hash']),
            );
        }, $rows);
    }

    /**
     * @param array<string, int|string> $parameters
     */
    private function run(string $sql, array $parameters): \PDOStatement
    {
        $statement = $this->connection->pdo()->prepare($sql);
        $statement->execute($parameters);

        return $statement;
    }
}
