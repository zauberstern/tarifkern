<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

use App\Domain\Pricing\CarrierOffer;
use App\Domain\Pricing\TariffSpec;

final readonly class Quoted implements CarrierOutcome
{
    public function __construct(public TariffSpec $tariff, public CarrierOffer $offer)
    {
    }
}
