<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

/**
 * Asks a consumer to fan a risk out to the carriers.
 */
final readonly class RunQuoteSearch
{
    /**
     * @param array<string, mixed> $risk RiskProfile::toPayload()
     */
    public function __construct(public string $searchId, public array $risk)
    {
    }
}
