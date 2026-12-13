<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Pricing;

use App\Domain\Pricing\DeductibleOption;
use App\Domain\Pricing\PlzFacts;
use App\Domain\Pricing\ProductLine;
use App\Domain\Pricing\RiskProfile;
use App\Domain\Pricing\TariffSpec;
use App\Domain\Pricing\TaxRegime;
use App\Domain\Shared\BasisPoints;
use App\Domain\Shared\Cents;
use App\Domain\Shared\Plz;

/**
 * Small, readable test data. Not a fixture loader: every figure is visible here.
 */
final class Sample
{
    /**
     * @return non-empty-list<DeductibleOption>
     */
    public static function menu(): array
    {
        return [
            new DeductibleOption(Cents::of(0), BasisPoints::of(10_000)),
            new DeductibleOption(Cents::of(15_000), BasisPoints::of(9_300)),
            new DeductibleOption(Cents::of(30_000), BasisPoints::of(8_800)),
        ];
    }

    /**
     * @param list<string> $features
     */
    public static function hausratTariff(string $id = 'sample-hausrat', int $ratePerSqm = 150, array $features = ['glasbruch', 'grobe_fahrlaessigkeit', 'elementar'], int $waiverPerSqm = 65_000): TariffSpec
    {
        return new TariffSpec($id, 'sample', 'Sample Carrier', ProductLine::Hausrat, 'komfort', TaxRegime::Hausrat, Cents::of($ratePerSqm), self::menu(), Cents::of($waiverPerSqm), $features, []);
    }

    /**
     * @param list<string> $features
     */
    public static function gebaeudeTariff(array $features = ['grobe_fahrlaessigkeit', 'elementar']): TariffSpec
    {
        return new TariffSpec('sample-gebaeude', 'sample', 'Sample Carrier', ProductLine::Wohngebaeude, 'komfort', TaxRegime::Gebaeude, Cents::of(290), self::menu(), Cents::of(65_000), $features, []);
    }

    public static function haftpflichtTariff(): TariffSpec
    {
        return new TariffSpec('sample-phv', 'sample', 'Sample Carrier', ProductLine::Privathaftpflicht, 'basis', TaxRegime::Standard, Cents::of(6_480), self::menu(), Cents::of(65_000), ['mietsachschaeden'], []);
    }

    /** 60 m², 39,000 EUR (exactly 650 EUR/m²), no deductible, natural-hazard cover wanted. */
    public static function hausratRisk(int $area = 60, int $sumCents = 39_000_00, int $deductible = 0, bool $elementar = true): RiskProfile
    {
        return RiskProfile::hausrat(Plz::of('60311'), $area, Cents::of($sumCents), Cents::of($deductible), 0, $elementar);
    }

    public static function gebaeudeRisk(bool $elementar = true): RiskProfile
    {
        return RiskProfile::wohngebaeude(Plz::of('60311'), 140, '1979bis2000', Cents::of(0), 0, $elementar);
    }

    public static function haftpflichtRisk(): RiskProfile
    {
        return RiskProfile::privathaftpflicht('paar', Cents::of(10_000_000_00), Cents::of(0), 0);
    }

    public static function facts(int $rainClass = 2, int $burglaryQuintile = 3): PlzFacts
    {
        return new PlzFacts(Plz::of('60311'), $rainClass, $burglaryQuintile, 323, 176);
    }
}
