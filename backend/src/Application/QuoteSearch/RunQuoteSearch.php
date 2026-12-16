<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

/**
 * Asks a consumer to fan a risk out to the carriers.
 */
final readonly class RunQuoteSearch
{
    /**
     * @param array<string, mixed>  $risk      RiskProfile::toPayload()
     * @param string                $lockToken the singleflight lock this run was queued under
     * @param array<string, string> $chaos     ChaosProfile::$modes of the visitor who asked; empty for none
     */
    public function __construct(public string $searchId, public array $risk, public string $lockToken, public array $chaos = [])
    {
    }
}
