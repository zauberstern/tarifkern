<?php

declare(strict_types=1);

namespace App\Infrastructure\Valkey;

use App\Application\QuoteSearch\QuoteEventLog;

/**
 * One Valkey list per search. The list length after a push is the sequence
 * number, so numbering is atomic. Lives as long as a cached quote: 300 s.
 */
final readonly class ValkeyQuoteEventLog implements QuoteEventLog
{
    private const int TTL_SECONDS = 300;

    public function __construct(private ValkeyConnection $connection)
    {
    }

    public function reset(string $searchId): void
    {
        $this->connection->client()->del(self::key($searchId));
    }

    public function append(string $searchId, string $type, array $data): int
    {
        $client = $this->connection->client();
        $seq = $client->rPush(self::key($searchId), json_encode(['type' => $type, 'data' => $data], \JSON_THROW_ON_ERROR | \JSON_UNESCAPED_UNICODE));
        if (!\is_int($seq)) {
            throw new \RuntimeException('Could not append to the quote event log.');
        }
        $client->expire(self::key($searchId), self::TTL_SECONDS);

        return $seq;
    }

    public function read(string $searchId, int $after = 0): array
    {
        $entries = $this->connection->client()->lRange(self::key($searchId), max(0, $after), -1);
        $events = [];
        foreach (\is_array($entries) ? array_values($entries) : [] as $i => $entry) {
            $decoded = \is_string($entry) ? json_decode($entry, true, 64, \JSON_THROW_ON_ERROR) : null;
            if (!\is_array($decoded) || !\is_string($decoded['type'] ?? null) || !\is_array($decoded['data'] ?? null)) {
                throw new \UnexpectedValueException('Corrupt quote event log entry.');
            }
            $data = [];
            foreach ($decoded['data'] as $key => $value) {
                $data[(string) $key] = $value;
            }
            $events[] = ['seq' => max(0, $after) + $i + 1, 'type' => $decoded['type'], 'data' => $data];
        }

        return $events;
    }

    private static function key(string $searchId): string
    {
        return 'quotes:log:'.$searchId;
    }
}
