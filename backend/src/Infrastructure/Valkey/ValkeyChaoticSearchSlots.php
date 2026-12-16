<?php

declare(strict_types=1);

namespace App\Infrastructure\Valkey;

use App\Application\Chaos\ChaoticSearchSlots;

/**
 * At most CAP chaotic searches in flight, across all visitors: a sorted set of
 * search ids scored by when their slot lapses. A slot is freed when its run
 * ends; one whose consumer died lapses after LAPSE_MS, as long as a search
 * may wait in the queue (ValkeySearchLock). Valkey's clock decides, so the
 * containers' clocks need not agree.
 */
final readonly class ValkeyChaoticSearchSlots implements ChaoticSearchSlots
{
    private const string KEY = 'chaos:inflight';
    private const int CAP = 2;
    private const int LAPSE_MS = 30_000;
    private const string TAKE = <<<'LUA'
        local t = redis.call('TIME')
        local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
        redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now)
        if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2]) then return 0 end
        redis.call('ZADD', KEYS[1], now + tonumber(ARGV[3]), ARGV[1])
        redis.call('PEXPIRE', KEYS[1], ARGV[3])
        return 1
        LUA;

    public function __construct(private ValkeyConnection $connection)
    {
    }

    public function take(string $searchId): bool
    {
        return 1 === $this->connection->client()->eval(self::TAKE, [self::KEY, $searchId, (string) self::CAP, (string) self::LAPSE_MS], 1);
    }

    public function free(string $searchId): void
    {
        $this->connection->client()->zRem(self::KEY, $searchId);
    }
}
