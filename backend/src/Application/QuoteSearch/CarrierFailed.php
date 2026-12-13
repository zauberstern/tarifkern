<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

final readonly class CarrierFailed implements CarrierOutcome
{
    public function __construct(public string $carrierCode, public Degradation $why)
    {
    }
}
