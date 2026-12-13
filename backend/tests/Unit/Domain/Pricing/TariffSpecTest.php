<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Pricing;

use App\Domain\Pricing\CoverageScore;
use App\Domain\Pricing\DeductibleOption;
use App\Domain\Pricing\PlzFacts;
use App\Domain\Pricing\ProductLine;
use App\Domain\Pricing\RatingStep;
use App\Domain\Pricing\TariffSpec;
use App\Domain\Pricing\TaxRegime;
use App\Domain\Shared\BasisPoints;
use App\Domain\Shared\Cents;
use App\Domain\Shared\Plz;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class TariffSpecTest extends TestCase
{
    /**
     * @param list<array{int, int}> $menu
     */
    private static function withMenu(array $menu): TariffSpec
    {
        $options = array_map(static fn (array $o): DeductibleOption => new DeductibleOption(Cents::of($o[0]), BasisPoints::of($o[1])), $menu);
        if ([] === $options) {
            self::fail('A menu needs at least one option.');
        }

        return new TariffSpec('t', 'c', 'C', ProductLine::Hausrat, 'basis', TaxRegime::Hausrat, Cents::of(100), $options, Cents::of(65_000), [], []);
    }

    public function testLooksUpTheFactorOfAMenuEntry(): void
    {
        $tariff = Sample::hausratTariff();

        self::assertSame(9_300, $tariff->factorFor(Cents::of(15_000))?->value);
        self::assertSame(8_800, $tariff->factorFor(Cents::of(30_000))?->value);
        self::assertNull($tariff->factorFor(Cents::of(20_000)));
    }

    public function testAFlatMenuIsAllowed(): void
    {
        self::assertSame(10_000, self::withMenu([[0, 10_000], [15_000, 10_000]])->factorFor(Cents::of(15_000))?->value);
    }

    public function testAMenuThatChargesMoreForAHigherDeductibleCannotExist(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        self::withMenu([[0, 10_000], [15_000, 9_000], [30_000, 9_001]]);
    }

    public function testAMenuOutOfOrderCannotExist(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        self::withMenu([[0, 10_000], [30_000, 9_000], [15_000, 9_000]]);
    }

    public function testAMenuWithARepeatedDeductibleCannotExist(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        self::withMenu([[0, 10_000], [0, 9_000]]);
    }

    public function testKnowsItsFeaturesAndScoresThem(): void
    {
        $tariff = Sample::hausratTariff(features: ['glasbruch', 'elementar']);

        self::assertTrue($tariff->includes('elementar'));
        self::assertFalse($tariff->includes('fahrraddiebstahl'));
        self::assertSame(30, $tariff->coverageScore);
    }

    /**
     * @return iterable<string, array{ProductLine, list<string>}>
     */
    public static function fullFeatureSets(): iterable
    {
        yield 'hausrat' => [ProductLine::Hausrat, ['grobe_fahrlaessigkeit', 'elementar', 'fahrraddiebstahl', 'ueberspannung', 'glasbruch', 'aussenversicherung', 'wertsachen_erhoeht']];
        yield 'wohngebaeude' => [ProductLine::Wohngebaeude, ['elementar', 'grobe_fahrlaessigkeit', 'ableitungsrohre', 'photovoltaik', 'mietausfall', 'aufraeumkosten', 'ueberspannung']];
        yield 'privathaftpflicht' => [ProductLine::Privathaftpflicht, ['mietsachschaeden', 'forderungsausfall', 'schluesselverlust', 'deliktunfaehige', 'gefaelligkeit', 'ehrenamt', 'drohnen']];
    }

    /**
     * @param list<string> $features
     */
    #[DataProvider('fullFeatureSets')]
    public function testEveryFeatureOfALineAddsUpToOneHundred(ProductLine $line, array $features): void
    {
        self::assertSame(100, CoverageScore::of($line, $features));
        self::assertSame(0, CoverageScore::of($line, []));
    }

    public function testAFeatureCountsOnce(): void
    {
        self::assertSame(10, CoverageScore::of(ProductLine::Hausrat, ['glasbruch', 'glasbruch']));
    }

    public function testAFeatureOfAnotherLineIsRefused(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        CoverageScore::of(ProductLine::Hausrat, ['drohnen']);
    }

    public function testOnlyLiabilityInsuresNoProperty(): void
    {
        self::assertSame([true, true, false], array_map(static fn (ProductLine $l): bool => $l->insuresProperty(), ProductLine::cases()));
    }

    /**
     * @return iterable<string, array{int, int, int|null}>
     */
    public static function impossibleFacts(): iterable
    {
        yield 'rain class 0' => [0, 3, 100];
        yield 'rain class 5' => [5, 3, 100];
        yield 'quintile 0' => [2, 0, 100];
        yield 'quintile 6' => [2, 6, 100];
        yield 'negative share' => [2, 3, -1];
        yield 'share above 1000 per mille' => [2, 3, 1_001];
        yield 'negative burglary rate' => [2, 3, 100, -1];
    }

    #[DataProvider('impossibleFacts')]
    public function testPlzFactsOutsideTheirScalesCannotExist(int $rain, int $quintile, ?int $share, int $burglaries = 176): void
    {
        $this->expectException(\InvalidArgumentException::class);
        new PlzFacts(Plz::of('60311'), $rain, $quintile, $share, $burglaries);
    }

    public function testPlzFactsAcceptTheEndsOfTheirScalesAndAMissingShare(): void
    {
        self::assertSame([1, 1, 0], (static fn (PlzFacts $f): array => [$f->rainClass, $f->burglaryQuintile, $f->pre1949Permille])(new PlzFacts(Plz::of('60311'), 1, 1, 0, 0)));
        self::assertSame(0, new PlzFacts(Plz::of('60311'), 1, 1, 0, 0)->burglariesPer100k);
        self::assertSame([4, 5, 1_000], (static fn (PlzFacts $f): array => [$f->rainClass, $f->burglaryQuintile, $f->pre1949Permille])(new PlzFacts(Plz::of('60311'), 4, 5, 1_000, 176)));
        self::assertNull(new PlzFacts(Plz::of('60311'), 2, 3, null, 176)->pre1949Permille);
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function badStepCodes(): iterable
    {
        yield 'empty' => [''];
        yield 'uppercase' => ['Rain'];
        yield 'digits' => ['rain2'];
        yield 'too long' => [str_repeat('a', 41)];
        yield 'trailing newline' => ["rain\n"];
        yield 'markup' => ['<b>'];
    }

    #[DataProvider('badStepCodes')]
    public function testRatingStepCodesAreShortLowercaseWords(string $code): void
    {
        $this->expectException(\InvalidArgumentException::class);
        new RatingStep($code, BasisPoints::of(10_000));
    }

    public function testALongestAllowedStepCodeIsAccepted(): void
    {
        self::assertSame(40, \strlen(new RatingStep(str_repeat('a', 40), BasisPoints::of(1))->code));
    }
}
