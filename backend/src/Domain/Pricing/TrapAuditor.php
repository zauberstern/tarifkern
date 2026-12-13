<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

final class TrapAuditor
{
    /** Rain classes 3 and 4 are the upper half of German postal codes by 60-minute, 100-year rainfall. */
    private const int HEAVY_RAIN_FROM_CLASS = 3;

    /**
     * @return list<TrapWarning> in the order of TrapCode
     */
    public static function audit(RiskProfile $risk, TariffSpec $tariff, ?PlzFacts $facts): array
    {
        if (!$tariff->line->insuresProperty()) {
            return [];
        }

        $warnings = [];

        if (ProductLine::Hausrat === $tariff->line) {
            $required = $tariff->underinsuranceWaiverPerSqm->value * $risk->livingAreaSqm;
            if ($risk->sumInsured->value < $required) {
                $warnings[] = new TrapWarning(TrapCode::Underinsurance, [
                    'requiredSumCents' => $required,
                    'payoutRatioBp' => intdiv($risk->sumInsured->value * 10_000, $required),
                ]);
            }
        }

        if (!$tariff->includes('grobe_fahrlaessigkeit')) {
            $warnings[] = new TrapWarning(TrapCode::NoGrossNegligenceWaiver);
        }

        if (ProductLine::Wohngebaeude === $tariff->line) {
            $warnings[] = new TrapWarning(TrapCode::RenewalAdjustment);
        }

        $covered = $risk->elementar && $tariff->includes('elementar');
        if (!$covered && null !== $facts && $facts->rainClass >= self::HEAVY_RAIN_FROM_CLASS) {
            $warnings[] = new TrapWarning(TrapCode::ElementarGap, ['rainClass' => $facts->rainClass]);
        }

        return $warnings;
    }
}
