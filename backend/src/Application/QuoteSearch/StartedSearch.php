<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

final readonly class StartedSearch
{
    public function __construct(public string $searchId, public string $topic, public bool $complete,
        /** @var array<string, bool|int|string> the risk as it was understood, bucketed */
        public array $risk = [])
    {
    }
}
