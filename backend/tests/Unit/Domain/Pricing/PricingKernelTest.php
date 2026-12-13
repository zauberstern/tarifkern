<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Pricing;

use App\Domain\Pricing\AuditedQuote;
use App\Domain\Pricing\CarrierOffer;
use App\Domain\Pricing\DeductibleOption;
use App\Domain\Pricing\InconsistentOffer;
use App\Domain\Pricing\MenuPrice;
use App\Domain\Pricing\PricingKernel;
use App\Domain\Pricing\RatingStep;
use App\Domain\Shared\BasisPoints;
use App\Domain\Shared\Cents;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class PricingKernelTest extends TestCase
{
    /**
     * 60 m² × 1.50 EUR = 90.00; × 1.08 rain = 97.20; × 0.93 deductible = 90.396 → 90.40.
     *
     * @param list<array{string, int}> $steps
     */
    private static function offer(int $base = 9_000, array $steps = [['rain_class', 10_800], ['deductible', 9_300]], int $net = 9_040, ?int $gross = null): CarrierOffer
    {
        return new CarrierOffer(
            Cents::of($base),
            array_map(static fn (array $s): RatingStep => new RatingStep($s[0], BasisPoints::of($s[1])), $steps),
            Cents::of($net),
            null === $gross ? null : Cents::of($gross),
        );
    }

    public function testAConsistentOfferBecomesAQuoteWithOurTax(): void
    {
        $quote = PricingKernel::priceAndAudit(Sample::hausratRisk(deductible: 15_000), Sample::hausratTariff(), Sample::facts(), self::offer());

        // tax 19 % of 90.40 = 17.176 → 17.18; fire share 15 % = 2.577 → 2.58
        self::assertSame([9_040, 1_460, 258, 10_758], [$quote->price->net->value, $quote->price->insuranceTax->value, $quote->price->fireTax->value, $quote->price->gross->value]);
        self::assertSame(15_000, $quote->deductible->value);
        self::assertTrue($quote->elementarCovered);
        self::assertSame([], $quote->warnings);
    }

    public function testTheExplainTreeReplaysEveryStepWithItsSource(): void
    {
        $tree = PricingKernel::priceAndAudit(Sample::hausratRisk(deductible: 15_000), Sample::hausratTariff(), Sample::facts(), self::offer())->explain->toPayload();

        self::assertSame(['gross', 10_758, 'statute'], [$tree['code'], $tree['amount'], $tree['source']]);
        self::assertSame(['net', 'insurance_tax', 'fire_tax'], array_column($tree['children'], 'code'));
        self::assertSame([9_040, 1_460, 258], array_column($tree['children'], 'amount'));
        self::assertSame(['carrier', 'verstg', 'feuerschstg'], array_column($tree['children'], 'source'));
        self::assertSame(
            [
                ['code' => 'base', 'amount' => 9_000, 'factorBp' => null, 'source' => 'tariff', 'children' => []],
                ['code' => 'rain_class', 'amount' => 9_720, 'factorBp' => 10_800, 'source' => 'dwd_kostra_2020', 'children' => []],
                ['code' => 'deductible', 'amount' => 9_040, 'factorBp' => 9_300, 'source' => 'carrier', 'children' => []],
            ],
            $tree['children'][0]['children'],
        );
    }

    public function testALineWithoutFireTaxHasNoFireTaxLine(): void
    {
        $quote = PricingKernel::priceAndAudit(Sample::haftpflichtRisk(), Sample::haftpflichtTariff(), null, self::offer(6_480, [['deductible', 10_000]], 6_480));

        self::assertSame(['net', 'insurance_tax'], array_column($quote->explain->toPayload()['children'], 'code'));
        self::assertSame(7_711, $quote->price->gross->value);
    }

    public function testNaturalHazardCoverNeedsBothTheWishAndTheTariff(): void
    {
        $offer = self::offer(9_000, [['deductible', 10_000]], 9_000);

        self::assertFalse(PricingKernel::priceAndAudit(Sample::hausratRisk(elementar: false), Sample::hausratTariff(), Sample::facts(), $offer)->elementarCovered);
        self::assertFalse(PricingKernel::priceAndAudit(Sample::hausratRisk(), Sample::hausratTariff(features: ['glasbruch']), Sample::facts(), $offer)->elementarCovered);
    }

    public function testAStatedGrossThatAgreesIsAccepted(): void
    {
        $quote = PricingKernel::priceAndAudit(Sample::hausratRisk(deductible: 15_000), Sample::hausratTariff(), Sample::facts(), self::offer(gross: 10_758));

        self::assertSame(10_758, $quote->price->gross->value);
    }

    /**
     * @return iterable<string, array{CarrierOffer, int}>
     */
    public static function inconsistent(): iterable
    {
        yield 'base differs from the catalogue' => [self::offer(base: 9_001), 15_000];
        yield 'net does not follow from the factors' => [self::offer(net: 9_041), 15_000];
        yield 'stated gross is off by a cent' => [self::offer(gross: 10_759), 15_000];
        yield 'deductible factor is not the menu factor' => [self::offer(steps: [['rain_class', 10_800], ['deductible', 9_200]], net: 8_942), 15_000];
        yield 'deductible step is not last' => [self::offer(steps: [['deductible', 9_300], ['rain_class', 10_800]], net: 9_040), 15_000];
        yield 'no steps at all' => [self::offer(steps: [], net: 9_000), 15_000];
        yield 'deductible not on the menu' => [self::offer(), 20_000];
    }

    #[DataProvider('inconsistent')]
    public function testAnOfferThatDoesNotAddUpIsRefused(CarrierOffer $offer, int $deductible): void
    {
        $this->expectException(InconsistentOffer::class);
        PricingKernel::priceAndAudit(Sample::hausratRisk(deductible: $deductible), Sample::hausratTariff(), Sample::facts(), $offer);
    }

    public function testATariffOfAnotherLineIsRefused(): void
    {
        $this->expectException(InconsistentOffer::class);
        PricingKernel::priceAndAudit(Sample::hausratRisk(), Sample::haftpflichtTariff(), null, self::offer(6_480, [['deductible', 10_000]], 6_480));
    }

    public function testAHigherDeductibleNeverRaisesTheNetPremium(): void
    {
        mt_srand(7);
        for ($round = 0; $round < 200; ++$round) {
            $tariff = Sample::hausratTariff(ratePerSqm: mt_rand(80, 300));
            $loading = BasisPoints::of(mt_rand(8_000, 14_000));
            $area = mt_rand(10, 300);
            $previous = \PHP_INT_MAX;
            foreach ($tariff->deductibleMenu as $option) {
                $risk = Sample::hausratRisk(area: $area, sumCents: 200_000_00, deductible: $option->deductible->value);
                $base = PricingKernel::catalogueBase($risk, $tariff);
                $net = $option->factor->applyHalfEven($loading->applyHalfEven($base));
                $quote = PricingKernel::priceAndAudit($risk, $tariff, Sample::facts(), new CarrierOffer($base, [new RatingStep('loading', $loading), new RatingStep('deductible', $option->factor)], $net));

                self::assertLessThanOrEqual($previous, $quote->price->net->value);
                $previous = $quote->price->net->value;
            }
        }
    }

    public function testPropertyBaseIsRatePerSquareMetreAndLiabilityIsFlat(): void
    {
        self::assertSame(150 * 60, PricingKernel::catalogueBase(Sample::hausratRisk(), Sample::hausratTariff())->value);
        self::assertSame(6_480, PricingKernel::catalogueBase(Sample::haftpflichtRisk(), Sample::haftpflichtTariff())->value);
    }

    public function testTheQuotePayloadCarriesEverythingTheScreenShows(): void
    {
        $payload = PricingKernel::priceAndAudit(Sample::hausratRisk(sumCents: 26_000_00, deductible: 15_000), Sample::hausratTariff(), Sample::facts(), self::offer())->toPayload();

        unset($payload['explain']);
        self::assertSame([
            'tariffId' => 'sample-hausrat',
            'carrierCode' => 'sample',
            'carrierName' => 'Sample Carrier',
            'line' => 'hausrat',
            'tier' => 'komfort',
            'netCents' => 9_040,
            'insuranceTaxCents' => 1_460,
            'fireTaxCents' => 258,
            'grossCents' => 10_758,
            'deductibleCents' => 15_000,
            'coverageScore' => 50,
            'elementarCovered' => true,
            'features' => ['glasbruch', 'grobe_fahrlaessigkeit', 'elementar'],
            'exclusions' => [],
            'warnings' => [['code' => 'UNDERINSURANCE', 'figures' => ['requiredSumCents' => 39_000_00, 'payoutRatioBp' => 6_666]]],
            'deductibleMenu' => [
                ['deductibleCents' => 0, 'grossCents' => 11_567],
                ['deductibleCents' => 15_000, 'grossCents' => 10_758],
                ['deductibleCents' => 30_000, 'grossCents' => 10_179],
            ],
        ], $payload);
    }

    public function testEveryMenuPriceIsWhatTheSameOfferWouldCostWithThatDeductible(): void
    {
        mt_srand(11);
        for ($round = 0; $round < 100; ++$round) {
            $tariff = Sample::hausratTariff(ratePerSqm: mt_rand(80, 300));
            $loading = BasisPoints::of(mt_rand(8_000, 14_000));
            $area = mt_rand(10, 300);
            $quoteFor = static function (int $deductible) use ($tariff, $loading, $area): AuditedQuote {
                $risk = Sample::hausratRisk(area: $area, sumCents: 200_000_00, deductible: $deductible);
                $factor = $tariff->factorFor($risk->deductible);
                self::assertNotNull($factor);
                $base = PricingKernel::catalogueBase($risk, $tariff);
                $net = $factor->applyHalfEven($loading->applyHalfEven($base));

                return PricingKernel::priceAndAudit($risk, $tariff, Sample::facts(), new CarrierOffer($base, [new RatingStep('loading', $loading), new RatingStep('deductible', $factor)], $net));
            };

            $chosen = $tariff->deductibleMenu[$round % \count($tariff->deductibleMenu)]->deductible->value;
            $menu = $quoteFor($chosen)->menu;

            self::assertSame(array_map(static fn (DeductibleOption $o): int => $o->deductible->value, $tariff->deductibleMenu), array_map(static fn (MenuPrice $m): int => $m->deductible->value, $menu));
            foreach ($menu as $entry) {
                self::assertEquals($quoteFor($entry->deductible->value)->price, $entry->price);
            }
        }
    }
}
