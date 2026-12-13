<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

use App\Domain\Shared\Cents;

/**
 * What a carrier answered: its base premium, the factors it applied in
 * order, and the net premium it arrived at. `statedGross` is optional;
 * when present it must agree with our own tax arithmetic.
 */
final readonly class CarrierOffer
{
    /**
     * @param list<RatingStep> $steps
     */
    public function __construct(
        public Cents $base,
        public array $steps,
        public Cents $net,
        public ?Cents $statedGross = null,
    ) {
    }
}
