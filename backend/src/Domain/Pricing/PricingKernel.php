<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

use App\Domain\Shared\Cents;

/**
 * Turns a carrier's answer into a quote we stand behind. The carrier sets
 * the net premium; we replay its arithmetic, compute the tax ourselves,
 * audit the terms and record how the price came about.
 */
final class PricingKernel
{
    private const array SOURCES = ['rain_class' => 'dwd_kostra_2020', 'burglary' => 'bka_pks_2025', 'build_year' => 'zensus_2022'];

    /**
     * @throws InconsistentOffer when the offer does not follow from the catalogue and its own stated factors
     */
    public static function priceAndAudit(RiskProfile $risk, TariffSpec $tariff, ?PlzFacts $facts, CarrierOffer $offer): AuditedQuote
    {
        if ($risk->line !== $tariff->line) {
            throw new InconsistentOffer('Tariff and risk are for different lines.');
        }

        $base = self::catalogueBase($risk, $tariff);
        if (!$offer->base->equals($base)) {
            throw new InconsistentOffer('Base premium differs from the catalogue.');
        }

        $menuFactor = $tariff->factorFor($risk->deductible) ?? throw new InconsistentOffer('Deductible is not on the tariff menu.');
        $last = $offer->steps[\count($offer->steps) - 1] ?? null;
        if (null === $last || RatingStep::DEDUCTIBLE !== $last->code || $last->factor->value !== $menuFactor->value) {
            throw new InconsistentOffer('The last rating step must be the menu factor of the chosen deductible.');
        }

        $amount = $base;
        $beforeDeductible = $base;
        $steps = [new ExplainNode('base', $base, null, 'tariff')];
        foreach ($offer->steps as $step) {
            $beforeDeductible = $amount;
            $amount = $step->factor->applyHalfEven($amount);
            $steps[] = new ExplainNode($step->code, $amount, $step->factor->value, self::SOURCES[$step->code] ?? 'carrier');
        }
        if (!$amount->equals($offer->net)) {
            throw new InconsistentOffer('Net premium does not follow from the stated factors.');
        }

        $price = PremiumTax::of($offer->net, $tariff->taxRegime);
        if (null !== $offer->statedGross && !$offer->statedGross->equals($price->gross)) {
            throw new InconsistentOffer('Stated gross premium disagrees with the statutory tax.');
        }

        $children = [new ExplainNode('net', $price->net, null, 'carrier', $steps), new ExplainNode('insurance_tax', $price->insuranceTax, null, 'verstg')];
        if ($price->fireTax->value > 0) {
            $children[] = new ExplainNode('fire_tax', $price->fireTax, null, 'feuerschstg');
        }

        return new AuditedQuote(
            $tariff,
            $price,
            $risk->deductible,
            $risk->elementar && $tariff->includes('elementar'),
            TrapAuditor::audit($risk, $tariff, $facts),
            new ExplainNode('gross', $price->gross, null, 'statute', $children),
            // The deductible is the last step, so every other option is the same chain with another last factor.
            array_map(
                static fn (DeductibleOption $option): MenuPrice => new MenuPrice($option->deductible, PremiumTax::of($option->factor->applyHalfEven($beforeDeductible), $tariff->taxRegime)),
                $tariff->deductibleMenu,
            ),
        );
    }

    /**
     * Property lines are rated per m² of living area; liability is a flat yearly rate.
     */
    public static function catalogueBase(RiskProfile $risk, TariffSpec $tariff): Cents
    {
        return $tariff->line->insuresProperty()
            ? Cents::of($tariff->baseRate->value * $risk->livingAreaSqm)
            : $tariff->baseRate;
    }
}
