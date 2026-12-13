<?php

declare(strict_types=1);

namespace App\Tests\Support;

use App\Application\Catalogue\PlzFactsProvider;
use App\Application\Catalogue\TariffCatalogue;
use App\Domain\Pricing\PlzFacts;
use App\Domain\Pricing\ProductLine;
use App\Domain\Pricing\TariffSpec;
use App\Domain\Shared\Plz;

final readonly class StubCatalogue implements TariffCatalogue, PlzFactsProvider
{
    /**
     * @param list<TariffSpec> $tariffs
     * @param list<string>     $knownPlz
     */
    public function __construct(private array $tariffs = [], private array $knownPlz = ['60311'])
    {
    }

    public function forLine(ProductLine $line): array
    {
        return array_values(array_filter($this->tariffs, static fn (TariffSpec $t): bool => $t->line === $line));
    }

    public function byId(string $tariffId): ?TariffSpec
    {
        foreach ($this->tariffs as $tariff) {
            if ($tariff->tariffId === $tariffId) {
                return $tariff;
            }
        }

        return null;
    }

    public function for(Plz $plz): ?PlzFacts
    {
        return \in_array($plz->value, $this->knownPlz, true) ? new PlzFacts($plz, 2, 3, 323, 176) : null;
    }
}
