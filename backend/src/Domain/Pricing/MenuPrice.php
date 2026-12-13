<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

use App\Domain\Shared\Cents;

/**
 * What a quote would cost under another deductible of the same tariff:
 * the carrier's own steps with the menu factor exchanged.
 */
final readonly class MenuPrice
{
    public function __construct(public Cents $deductible, public TaxBreakdown $price)
    {
    }

    /**
     * @return array{deductibleCents: int, grossCents: int}
     */
    public function toPayload(): array
    {
        return ['deductibleCents' => $this->deductible->value, 'grossCents' => $this->price->gross->value];
    }
}
