<?php

declare(strict_types=1);

namespace App\Application\Catalogue;

use App\Domain\Pricing\ProductLine;
use App\Domain\Pricing\TariffSpec;

interface TariffCatalogue
{
    /**
     * @return list<TariffSpec> ascending by tariff id
     */
    public function forLine(ProductLine $line): array;

    public function byId(string $tariffId): ?TariffSpec;
}
