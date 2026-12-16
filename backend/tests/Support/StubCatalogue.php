<?php

declare(strict_types=1);

namespace App\Tests\Support;

use App\Application\Catalogue\PlzFactsProvider;
use App\Application\Catalogue\TariffCatalogue;
use App\Domain\Pricing\PlzFacts;
use App\Domain\Pricing\ProductLine;
use App\Domain\Pricing\TariffSpec;
use App\Domain\Shared\Plz;

/**
 * An empty catalogue that knows one postal code, 60311.
 */
final readonly class StubCatalogue implements TariffCatalogue, PlzFactsProvider
{
    public function forLine(ProductLine $line): array
    {
        return [];
    }

    public function byId(string $tariffId): ?TariffSpec
    {
        return null;
    }

    public function for(Plz $plz): ?PlzFacts
    {
        return '60311' === $plz->value ? new PlzFacts($plz, 2, 3, 323, 176) : null;
    }
}
