<?php

declare(strict_types=1);

namespace App\Infrastructure\Valkey;

use App\Application\QuoteSearch\SearchLock;

/**
 * Singleflight on the canonical risk key. The lock outlives the carrier
 * time budget by a margin, so a crashed consumer cannot block a search for long.
 */
final readonly class ValkeySearchLock implements SearchLock
{
    private const int TTL_MS = 6_000;

    public function __construct(private ValkeyConnection $connection)
    {
    }

    public function acquire(string $searchId): bool
    {
        return true === $this->connection->client()->set('quotes:lock:'.$searchId, '1', ['nx', 'px' => self::TTL_MS]);
    }

    public function release(string $searchId): void
    {
        $this->connection->client()->del('quotes:lock:'.$searchId);
    }
}
