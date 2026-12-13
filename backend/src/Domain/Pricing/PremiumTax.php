<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

use App\Domain\Shared\Cents;

/**
 * Total tax is rounded half-even first, fire tax is rounded half-even from
 * the total, insurance tax is what remains. No cent is created or lost.
 */
final class PremiumTax
{
    public static function of(Cents $net, TaxRegime $regime): TaxBreakdown
    {
        $total = $regime->totalRate()->applyHalfEven($net);
        $fire = $regime->fireShare()->applyHalfEven($total);

        return new TaxBreakdown($net, $total->minus($fire), $fire);
    }
}
