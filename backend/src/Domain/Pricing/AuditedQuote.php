<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

use App\Domain\Shared\Cents;

/**
 * A carrier offer after our own tax arithmetic and trap audit: the only
 * form in which a price reaches a customer.
 */
final readonly class AuditedQuote
{
    /**
     * @param list<TrapWarning> $warnings
     * @param list<MenuPrice>   $menu     the price under every deductible of the tariff, ascending
     */
    public function __construct(
        public TariffSpec $tariff,
        public TaxBreakdown $price,
        public Cents $deductible,
        public bool $elementarCovered,
        public array $warnings,
        public ExplainNode $explain,
        public array $menu,
    ) {
    }

    /**
     * @return array<string, mixed>
     */
    public function toPayload(): array
    {
        return [
            'tariffId' => $this->tariff->tariffId,
            'carrierCode' => $this->tariff->carrierCode,
            'carrierName' => $this->tariff->carrierName,
            'line' => $this->tariff->line->value,
            'tier' => $this->tariff->tier,
            'netCents' => $this->price->net->value,
            'insuranceTaxCents' => $this->price->insuranceTax->value,
            'fireTaxCents' => $this->price->fireTax->value,
            'grossCents' => $this->price->gross->value,
            'deductibleCents' => $this->deductible->value,
            'coverageScore' => $this->tariff->coverageScore,
            'elementarCovered' => $this->elementarCovered,
            'features' => $this->tariff->features,
            'exclusions' => $this->tariff->exclusions,
            'warnings' => array_map(static fn (TrapWarning $w): array => $w->toPayload(), $this->warnings),
            'explain' => $this->explain->toPayload(),
            'deductibleMenu' => array_map(static fn (MenuPrice $m): array => $m->toPayload(), $this->menu),
        ];
    }
}
