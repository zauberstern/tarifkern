<?php

declare(strict_types=1);

namespace App\Infrastructure\Valkey;

use Symfony\Component\RateLimiter\LimiterStateInterface;
use Symfony\Component\RateLimiter\Policy\SlidingWindow;
use Symfony\Component\RateLimiter\Storage\StorageInterface;

/**
 * Rate-limit windows in Valkey, shared by every app thread. The id already
 * holds a keyed hash of the client address, never the address itself. Read
 * and write are not atomic: two requests racing can each count once less,
 * which a per-minute abuse limit can afford.
 */
final readonly class ValkeyRateLimitStorage implements StorageInterface
{
    public function __construct(private ValkeyConnection $connection)
    {
    }

    public function save(LimiterStateInterface $limiterState): void
    {
        $ttl = $limiterState->getExpirationTime();
        $this->connection->client()->set(
            self::key($limiterState->getId()),
            serialize($limiterState),
            null === $ttl ? null : ['EX' => max(1, $ttl)],
        );
    }

    public function fetch(string $limiterStateId): ?LimiterStateInterface
    {
        $stored = $this->connection->client()->get(self::key($limiterStateId));
        if (!\is_string($stored)) {
            return null;
        }
        $state = unserialize($stored, ['allowed_classes' => [SlidingWindow::class]]);

        return $state instanceof LimiterStateInterface ? $state : null;
    }

    public function delete(string $limiterStateId): void
    {
        $this->connection->client()->del(self::key($limiterStateId));
    }

    private static function key(string $limiterStateId): string
    {
        return 'ratelimit:'.$limiterStateId;
    }
}
