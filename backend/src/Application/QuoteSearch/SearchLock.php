<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

/**
 * At most one running fan-out per canonical risk key.
 */
interface SearchLock
{
    public function acquire(string $searchId): bool;

    public function release(string $searchId): void;
}
