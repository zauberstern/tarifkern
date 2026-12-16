<?php

declare(strict_types=1);

namespace App\Application\Chaos;

/**
 * Room for searches with fault switches on, shared by all visitors. Such a
 * search holds a consumer and its slow carriers for the whole time budget,
 * so only a few may run at once; clean searches always find room.
 */
interface ChaoticSearchSlots
{
    /**
     * @return bool whether a slot was free; if so, it is now this search's until freed (or it lapses)
     */
    public function take(string $searchId): bool;

    public function free(string $searchId): void;
}
