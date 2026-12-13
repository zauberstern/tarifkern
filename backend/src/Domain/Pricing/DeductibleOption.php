<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

use App\Domain\Shared\BasisPoints;
use App\Domain\Shared\Cents;

/**
 * One entry of a tariff's deductible menu: the deductible and the premium factor it earns.
 */
final readonly class DeductibleOption
{
    public function __construct(public Cents $deductible, public BasisPoints $factor)
    {
    }
}
