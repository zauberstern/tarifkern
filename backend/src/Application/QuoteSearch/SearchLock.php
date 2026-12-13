<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

/**
 * At most one running fan-out per canonical risk key. The lock is taken
 * when the search is queued and belongs to the holder of its token, so a
 * run that waited too long in the queue cannot disturb the one that
 * replaced it.
 */
interface SearchLock
{
    /**
     * @return string|null the holder's token, or null if a search for this key is queued or running
     */
    public function acquire(string $searchId): ?string;

    /**
     * Called when the run starts: true if the token still holds the lock.
     * From here the lock only has to outlive the carrier time budget.
     */
    public function confirm(string $searchId, string $token): bool;

    /** Does nothing unless the token still holds the lock. */
    public function release(string $searchId, string $token): void;
}
