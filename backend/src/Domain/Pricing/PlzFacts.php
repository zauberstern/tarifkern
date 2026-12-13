<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

use App\Domain\Shared\Plz;

/**
 * What public data says about a postal code area. Classes are relative
 * ranks within Germany, not hazard zones.
 */
final readonly class PlzFacts
{
    public function __construct(
        public Plz $plz,
        public int $rainClass,
        public int $burglaryQuintile,
        public ?int $pre1949Permille,
        /** Reported domestic burglaries per 100,000 inhabitants and year in the district (BKA PKS), rounded. */
        public int $burglariesPer100k,
    ) {
        if ($rainClass < 1 || $rainClass > 4) {
            throw new \InvalidArgumentException('Rain class is 1 to 4.');
        }
        if ($burglaryQuintile < 1 || $burglaryQuintile > 5) {
            throw new \InvalidArgumentException('Burglary quintile is 1 to 5.');
        }
        if ($burglariesPer100k < 0) {
            throw new \InvalidArgumentException('A burglary rate cannot be negative.');
        }
        if (null !== $pre1949Permille && ($pre1949Permille < 0 || $pre1949Permille > 1000)) {
            throw new \InvalidArgumentException('Share of pre-1949 buildings is 0 to 1000 per mille.');
        }
    }
}
