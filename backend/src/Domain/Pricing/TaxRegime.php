<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

use App\Domain\Shared\BasisPoints;

/**
 * How the tax on a premium is set and split (VersStG § 6, FeuerschStG §§ 3, 4).
 * `totalRate` is the tax on the net premium; `fireShare` is the part of that
 * tax which is fire-protection tax. The statutes express the split as shares
 * of the taxable base; splitting the total tax gives the same result up to
 * rounding, which is why insurance tax is taken as the remainder.
 */
enum TaxRegime: string
{
    case Standard = 'standard';
    case Hausrat = 'hausrat';
    case Gebaeude = 'gebaeude';
    case Feuer = 'feuer';

    public function totalRate(): BasisPoints
    {
        return BasisPoints::of(match ($this) {
            self::Standard, self::Hausrat, self::Gebaeude => 1_900,
            self::Feuer => 2_200,
        });
    }

    public function fireShare(): BasisPoints
    {
        return BasisPoints::of(match ($this) {
            self::Standard => 0,
            self::Hausrat => 1_500,
            self::Gebaeude => 1_400,
            self::Feuer => 4_000,
        });
    }
}
