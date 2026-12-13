<?php

declare(strict_types=1);

namespace App\Simulator;

use App\Domain\Pricing\PlzFacts;
use App\Domain\Pricing\PricingKernel;
use App\Domain\Pricing\ProductLine;
use App\Domain\Pricing\RiskProfile;
use App\Domain\Pricing\TariffSpec;
use App\Domain\Shared\BasisPoints;
use App\Domain\Shared\Cents;

/**
 * How the fictional carriers price. Every factor here is invented for the
 * showcase; none is taken from a real tariff.
 */
final class Rating
{
    private const array RAIN = [1 => 9_700, 2 => 10_000, 3 => 10_400, 4 => 10_900];
    private const array ELEMENTAR = [1 => 11_000, 2 => 11_800, 3 => 12_800, 4 => 14_000];
    private const array BURGLARY = [1 => 9_400, 2 => 9_700, 3 => 10_000, 4 => 10_500, 5 => 11_200];
    private const array CLAIMS = [10_000, 11_000, 12_500, 15_000, 18_000];
    private const array BUILD_YEAR = ['vor1949' => 12_500, '1949bis1978' => 11_200, '1979bis2000' => 10_300, 'ab2001' => 9_500];
    private const array HOUSEHOLD = ['single' => 10_000, 'paar' => 11_500, 'familie' => 13_000];
    /** Carriers that turn a household away after three claims; everyone does after five. */
    private const array STRICT_CARRIERS = ['kranichfeld', 'elbkiesel'];

    /**
     * @return array{base: int, steps: list<array{string, int}>, net: int}|string an offer, or the reason code for declining
     */
    public static function rate(RiskProfile $risk, TariffSpec $tariff, ?PlzFacts $facts): array|string
    {
        $deductibleFactor = $tariff->factorFor($risk->deductible);
        if (null === $deductibleFactor) {
            return 'deductible_not_offered';
        }
        if ($risk->priorClaims >= 5 || ($risk->priorClaims >= 3 && \in_array($tariff->carrierCode, self::STRICT_CARRIERS, true))) {
            return 'claims_history';
        }

        $steps = match ($tariff->line) {
            ProductLine::Hausrat => [
                // Sum insured relative to 650 EUR/m², between 0.8 and 2.0.
                ['sum_insured', max(8_000, min(20_000, intdiv($risk->sumInsured->value * 10_000, 65_000 * $risk->livingAreaSqm)))],
                ['burglary', self::BURGLARY[$facts->burglaryQuintile ?? 3]],
            ],
            ProductLine::Wohngebaeude => [
                ['build_year', self::BUILD_YEAR[$risk->variant ?? ''] ?? 10_000],
                ['rain_class', self::RAIN[$facts->rainClass ?? 2]],
            ],
            ProductLine::Privathaftpflicht => [
                ['household', self::HOUSEHOLD[$risk->variant ?? ''] ?? 10_000],
                ['cover_sum', $risk->sumInsured->value >= 50_000_000_00 ? 11_000 : ($risk->sumInsured->value >= 20_000_000_00 ? 10_500 : 10_000)],
            ],
        };
        if ($risk->elementar && $tariff->includes('elementar')) {
            $steps[] = ['elementar', self::ELEMENTAR[$facts->rainClass ?? 2]];
        }
        $steps[] = ['claims', self::CLAIMS[$risk->priorClaims]];
        $steps = array_values(array_filter($steps, static fn (array $step): bool => 10_000 !== $step[1]));
        $steps[] = ['deductible', $deductibleFactor->value];

        $base = PricingKernel::catalogueBase($risk, $tariff);
        $net = $base;
        foreach ($steps as [, $factor]) {
            $net = BasisPoints::of($factor)->applyHalfEven($net);
        }

        return ['base' => $base->value, 'steps' => $steps, 'net' => self::atLeastOneCent($net)->value];
    }

    private static function atLeastOneCent(Cents $net): Cents
    {
        return 0 === $net->value ? Cents::of(1) : $net;
    }
}
