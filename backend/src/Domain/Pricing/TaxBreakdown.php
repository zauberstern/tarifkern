<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

use App\Domain\Shared\Cents;

/**
 * A premium with its tax parts. `net + insuranceTax + fireTax = gross` always (INV-02).
 */
final readonly class TaxBreakdown
{
    public Cents $gross;

    public function __construct(
        public Cents $net,
        public Cents $insuranceTax,
        public Cents $fireTax,
    ) {
        $this->gross = $net->plus($insuranceTax)->plus($fireTax);
    }

    public function totalTax(): Cents
    {
        return $this->insuranceTax->plus($this->fireTax);
    }
}
