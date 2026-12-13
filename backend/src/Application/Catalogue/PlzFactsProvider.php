<?php

declare(strict_types=1);

namespace App\Application\Catalogue;

use App\Domain\Pricing\PlzFacts;
use App\Domain\Shared\Plz;

interface PlzFactsProvider
{
    /**
     * Null when the postal code is well-formed but not in use.
     */
    public function for(Plz $plz): ?PlzFacts;
}
