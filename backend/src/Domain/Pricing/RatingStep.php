<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

use App\Domain\Shared\BasisPoints;

/**
 * One factor a carrier applied to the base premium, e.g. `rain_class` × 1.08.
 */
final readonly class RatingStep
{
    public const string DEDUCTIBLE = 'deductible';

    public function __construct(public string $code, public BasisPoints $factor)
    {
        if (1 !== preg_match('/\A[a-z_]{1,40}\z/', $code)) {
            throw new \InvalidArgumentException('A rating step code is lowercase letters and underscores.');
        }
    }
}
