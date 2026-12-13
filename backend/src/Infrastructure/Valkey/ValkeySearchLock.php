<?php

declare(strict_types=1);

namespace App\Infrastructure\Valkey;

use App\Application\QuoteSearch\SearchLock;

/**
 * Singleflight on the canonical risk key. While the run waits in the queue
 * the lock lives for QUEUED_MS; once a consumer starts it, for RUNNING_MS,
 * which outlives the carrier time budget by a margin. Either way a crashed
 * consumer cannot block a search for long.
 */
final readonly class ValkeySearchLock implements SearchLock
{
    private const int QUEUED_MS = 30_000;
    private const int RUNNING_MS = 6_000;
    private const string CONFIRM = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('PEXPIRE', KEYS[1], ARGV[2]) end return 0";
    private const string RELEASE = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0";

    public function __construct(private ValkeyConnection $connection)
    {
    }

    public function acquire(string $searchId): ?string
    {
        $token = bin2hex(random_bytes(16));

        return true === $this->connection->client()->set(self::key($searchId), $token, ['nx', 'px' => self::QUEUED_MS]) ? $token : null;
    }

    public function confirm(string $searchId, string $token): bool
    {
        return 1 === $this->connection->client()->eval(self::CONFIRM, [self::key($searchId), $token, (string) self::RUNNING_MS], 1);
    }

    public function release(string $searchId, string $token): void
    {
        $this->connection->client()->eval(self::RELEASE, [self::key($searchId), $token], 1);
    }

    private static function key(string $searchId): string
    {
        return 'quotes:lock:'.$searchId;
    }
}
