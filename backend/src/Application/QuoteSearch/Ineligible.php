<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

/**
 * The carrier answered and does not offer this tariff for this risk.
 */
final readonly class Ineligible implements CarrierOutcome
{
    public function __construct(public string $tariffId, public string $reason)
    {
    }
}
