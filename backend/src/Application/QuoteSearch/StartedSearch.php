<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

final readonly class StartedSearch
{
    public function __construct(public string $searchId, public string $topic, public bool $complete)
    {
    }
}
