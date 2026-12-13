<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Pricing;

use App\Domain\Pricing\PremiumTax;
use App\Domain\Pricing\TaxRegime;
use App\Domain\Shared\Cents;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class PremiumTaxTest extends TestCase
{
    /**
     * Hand-computed. Columns: regime, net, insurance tax, fire tax, gross.
     *
     * @return iterable<string, array{TaxRegime, int, int, int, int}>
     */
    public static function handChecked(): iterable
    {
        yield 'standard 100.00' => [TaxRegime::Standard, 10_000, 1_900, 0, 11_900];
        yield 'standard tie 9.5 → 10' => [TaxRegime::Standard, 50, 10, 0, 60];
        yield 'standard tie 28.5 → 28' => [TaxRegime::Standard, 150, 28, 0, 178];
        yield 'hausrat 100.00' => [TaxRegime::Hausrat, 10_000, 1_615, 285, 11_900];
        yield 'hausrat fire tie 1.5 → 2' => [TaxRegime::Hausrat, 53, 8, 2, 63];          // total 10.07 → 10
        yield 'hausrat fire tie 4.5 → 4' => [TaxRegime::Hausrat, 158, 26, 4, 188];        // total 30.02 → 30
        yield 'hausrat 123.45' => [TaxRegime::Hausrat, 12_345, 1_994, 352, 14_691];       // total 2345.55 → 2346; fire 351.9 → 352
        yield 'gebaeude 100.00' => [TaxRegime::Gebaeude, 10_000, 1_634, 266, 11_900];
        yield 'gebaeude 487.31' => [TaxRegime::Gebaeude, 48_731, 7_963, 1_296, 57_990];   // total 9258.89 → 9259; fire 1296.26 → 1296
        yield 'feuer 100.00' => [TaxRegime::Feuer, 10_000, 1_320, 880, 12_200];
        yield 'feuer 0.99' => [TaxRegime::Feuer, 99, 13, 9, 121];                         // total 21.78 → 22; fire 8.8 → 9
        yield 'zero premium' => [TaxRegime::Feuer, 0, 0, 0, 0];
    }

    #[DataProvider('handChecked')]
    public function testMatchesHandComputedExamples(TaxRegime $regime, int $net, int $insurance, int $fire, int $gross): void
    {
        $tax = PremiumTax::of(Cents::of($net), $regime);

        self::assertSame([$net, $insurance, $fire, $gross], [$tax->net->value, $tax->insuranceTax->value, $tax->fireTax->value, $tax->gross->value]);
    }

    /**
     * @return iterable<string, array{TaxRegime, int, int}>
     */
    public static function regimes(): iterable
    {
        yield 'standard' => [TaxRegime::Standard, 1_900, 0];
        yield 'hausrat' => [TaxRegime::Hausrat, 1_900, 1_500];
        yield 'gebaeude' => [TaxRegime::Gebaeude, 1_900, 1_400];
        yield 'feuer' => [TaxRegime::Feuer, 2_200, 4_000];
    }

    /**
     * Every net amount from 0.01 to 999.99 EUR against an independently
     * written rounding rule (round half up, then step back on an odd tie).
     */
    #[DataProvider('regimes')]
    public function testNoCentIsCreatedOrLostForAnyPremium(TaxRegime $regime, int $rate, int $share): void
    {
        $halfEven = static function (int $product): int {
            $rounded = intdiv($product + 5_000, 10_000);

            return 5_000 === $product % 10_000 && 1 === $rounded % 2 ? $rounded - 1 : $rounded;
        };

        $wrong = 0;
        for ($net = 1; $net <= 99_999; ++$net) {
            $tax = PremiumTax::of(Cents::of($net), $regime);
            $total = $halfEven($net * $rate);
            $fire = $halfEven($total * $share);
            if ($tax->fireTax->value !== $fire
                || $tax->insuranceTax->value !== $total - $fire
                || $tax->totalTax()->value !== $total
                || $tax->gross->value !== $net + $total) {
                ++$wrong;
            }
        }

        self::assertSame(0, $wrong);
    }
}
