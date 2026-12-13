<?php

declare(strict_types=1);

namespace App\Domain\Binding;

use App\Domain\Pricing\CarrierOffer;
use App\Domain\Pricing\RiskProfile;

/**
 * What a verified quote token says: this risk was offered this tariff at
 * these figures. The offer carries the gross the customer saw, so pricing
 * it again fails if the catalogue has moved since.
 */
final readonly class SealedOffer
{
    public function __construct(
        public string $tariffId,
        public RiskProfile $risk,
        public CarrierOffer $offer,
        public string $tokenHashHex,
    ) {
    }
}
