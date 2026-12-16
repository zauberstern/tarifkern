<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

final readonly class StartedSearch
{
    /**
     * @param array<string, bool|int|string> $risk the risk as it was understood, rounded to the grid
     */
    public function __construct(public string $searchId, public string $topic, public bool $complete, public array $risk)
    {
    }
}
