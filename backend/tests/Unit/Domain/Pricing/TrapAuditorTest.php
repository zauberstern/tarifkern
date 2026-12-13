<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Pricing;

use App\Domain\Pricing\PlzFacts;
use App\Domain\Pricing\RiskProfile;
use App\Domain\Pricing\TariffSpec;
use App\Domain\Pricing\TrapAuditor;
use App\Domain\Pricing\TrapWarning;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

/**
 * Base-choice design: the base case is a well-covered Hausrat household with
 * no warning; each further case changes one choice, plus the combinations
 * that interact (INV-05).
 */
#[Group('unit')]
final class TrapAuditorTest extends TestCase
{
    /**
     * @return iterable<string, array{RiskProfile, TariffSpec, PlzFacts|null, list<string>}>
     */
    public static function cases(): iterable
    {
        yield '01 base: fully covered Hausrat, nothing to flag' => [Sample::hausratRisk(), Sample::hausratTariff(), Sample::facts(), []];
        yield '02 sum insured one step under the waiver threshold' => [Sample::hausratRisk(sumCents: 38_000_00), Sample::hausratTariff(), Sample::facts(), ['UNDERINSURANCE']];
        yield '03 sum insured exactly at the threshold is fine' => [Sample::hausratRisk(sumCents: 39_000_00), Sample::hausratTariff(), Sample::facts(), []];
        yield '04 a lower tariff threshold forgives a lower sum' => [Sample::hausratRisk(sumCents: 36_000_00), Sample::hausratTariff(waiverPerSqm: 60_000), Sample::facts(), []];
        yield '05 no gross-negligence waiver' => [Sample::hausratRisk(), Sample::hausratTariff(features: ['glasbruch', 'elementar']), Sample::facts(), ['NO_GROSS_NEGLIGENCE_WAIVER']];
        yield '06 heavy rain, natural hazards not chosen' => [Sample::hausratRisk(elementar: false), Sample::hausratTariff(), Sample::facts(rainClass: 3), ['ELEMENTAR_GAP']];
        yield '07 heavy rain, chosen but the tariff does not offer it' => [Sample::hausratRisk(), Sample::hausratTariff(features: ['glasbruch', 'grobe_fahrlaessigkeit']), Sample::facts(rainClass: 4), ['ELEMENTAR_GAP']];
        yield '08 moderate rain, natural hazards not chosen: no flag' => [Sample::hausratRisk(elementar: false), Sample::hausratTariff(), Sample::facts(rainClass: 2), []];
        yield '09 heavy rain and covered: no flag' => [Sample::hausratRisk(), Sample::hausratTariff(), Sample::facts(rainClass: 4), []];
        yield '10 unknown area: no rain-based flag' => [Sample::hausratRisk(elementar: false), Sample::hausratTariff(), null, []];
        yield '11 everything wrong at once, in a fixed order' => [
            Sample::hausratRisk(sumCents: 20_000_00, elementar: false),
            Sample::hausratTariff(features: ['glasbruch']),
            Sample::facts(rainClass: 4),
            ['UNDERINSURANCE', 'NO_GROSS_NEGLIGENCE_WAIVER', 'ELEMENTAR_GAP'],
        ];
        yield '12 Wohngebäude always carries the renewal note, never underinsurance' => [Sample::gebaeudeRisk(), Sample::gebaeudeTariff(), Sample::facts(), ['RENEWAL_ADJUSTMENT']];
        yield '13 Wohngebäude without waiver and without natural hazards in heavy rain' => [Sample::gebaeudeRisk(elementar: false), Sample::gebaeudeTariff([]), Sample::facts(rainClass: 3), ['NO_GROSS_NEGLIGENCE_WAIVER', 'RENEWAL_ADJUSTMENT', 'ELEMENTAR_GAP']];
        yield '14 liability has none of these traps' => [Sample::haftpflichtRisk(), Sample::haftpflichtTariff(), null, []];
    }

    /**
     * @param list<string> $expected
     */
    #[DataProvider('cases')]
    public function testFlagsExactlyTheTrapsThatApply(RiskProfile $risk, TariffSpec $tariff, ?PlzFacts $facts, array $expected): void
    {
        $codes = array_map(static fn (TrapWarning $w): string => $w->code->value, TrapAuditor::audit($risk, $tariff, $facts));

        self::assertSame($expected, $codes);
    }

    public function testUnderinsuranceStatesTheRequiredSumAndThePayoutRatio(): void
    {
        // 60 m² × 650 EUR = 39,000 EUR required; 38,000 EUR insured → claims are paid at 97.43 % (97.4359 rounded down).
        [$warning] = TrapAuditor::audit(Sample::hausratRisk(sumCents: 38_000_00), Sample::hausratTariff(), Sample::facts());

        self::assertSame(['code' => 'UNDERINSURANCE', 'figures' => ['requiredSumCents' => 39_000_00, 'payoutRatioBp' => 9_743]], $warning->toPayload());
    }

    public function testTheRainGapStatesTheClass(): void
    {
        [$warning] = TrapAuditor::audit(Sample::hausratRisk(elementar: false), Sample::hausratTariff(), Sample::facts(rainClass: 4));

        self::assertSame(['rainClass' => 4], $warning->figures);
    }
}
