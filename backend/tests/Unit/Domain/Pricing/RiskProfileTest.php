<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Pricing;

use App\Domain\Pricing\RiskProfile;
use App\Domain\Shared\Cents;
use App\Domain\Shared\Plz;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class RiskProfileTest extends TestCase
{
    public function testHausratRoundsAreaAndSumUpToTheGrid(): void
    {
        $risk = RiskProfile::hausrat(Plz::of('60311'), 61, Cents::of(39_000_01), Cents::of(15_000), 1, true);

        self::assertSame(
            ['line' => 'hausrat', 'plz' => '60311', 'area' => 65, 'sum' => 39_001_00 + 99_900, 'deductible' => 15_000, 'claims' => 1, 'elementar' => true, 'variant' => ''],
            $risk->toPayload(),
        );
    }

    public function testValuesAlreadyOnTheGridStay(): void
    {
        $risk = RiskProfile::hausrat(Plz::of('60311'), 65, Cents::of(40_000_00), Cents::of(0), 0, false);

        self::assertSame([65, 40_000_00], [$risk->livingAreaSqm, $risk->sumInsured->value]);
    }

    public function testHouseholdsThatGetTheSameQuoteShareOneKey(): void
    {
        $a = RiskProfile::hausrat(Plz::of('60311'), 61, Cents::of(39_200_00), Cents::of(0), 0, true);
        $b = RiskProfile::hausrat(Plz::of('60311'), 65, Cents::of(40_000_00), Cents::of(0), 0, true);
        $other = RiskProfile::hausrat(Plz::of('60311'), 66, Cents::of(40_000_00), Cents::of(0), 0, true);

        self::assertSame($a->canonicalKey(), $b->canonicalKey());
        self::assertNotSame($a->canonicalKey(), $other->canonicalKey());
        self::assertMatchesRegularExpression('/\A[0-9a-f]{64}\z/', $a->canonicalKey());
    }

    public function testChangingTheDeductibleKeepsEverythingElse(): void
    {
        $risk = Sample::hausratRisk()->withDeductible(Cents::of(30_000));

        self::assertSame(['deductible' => 30_000] + Sample::hausratRisk()->toPayload(), ['deductible' => 30_000] + $risk->toPayload());
        self::assertSame(30_000, $risk->deductible->value);
    }

    public function testWohngebaeudeIsRatedOnAreaAndBuildYear(): void
    {
        $risk = RiskProfile::wohngebaeude(Plz::of('80331'), 141, 'vor1949', Cents::of(50_000), 2, true);

        self::assertSame(
            ['line' => 'wohngebaeude', 'plz' => '80331', 'area' => 145, 'sum' => 0, 'deductible' => 50_000, 'claims' => 2, 'elementar' => true, 'variant' => 'vor1949'],
            $risk->toPayload(),
        );
    }

    public function testLiabilityHasNoPlaceAndNoNaturalHazards(): void
    {
        $risk = RiskProfile::privathaftpflicht('familie', Cents::of(50_000_000_00), Cents::of(0), 0);

        self::assertSame(
            ['line' => 'privathaftpflicht', 'plz' => '', 'area' => 0, 'sum' => 50_000_000_00, 'deductible' => 0, 'claims' => 0, 'elementar' => false, 'variant' => 'familie'],
            $risk->toPayload(),
        );
        self::assertNull($risk->plz);
    }

    /**
     * @return iterable<string, array{\Closure(): RiskProfile}>
     */
    public static function refused(): iterable
    {
        $plz = Plz::of('60311');
        $c = Cents::of(...);

        yield 'hausrat area below 10' => [static fn () => RiskProfile::hausrat($plz, 9, $c(40_000_00), $c(0), 0, false)];
        yield 'hausrat area above 1000' => [static fn () => RiskProfile::hausrat($plz, 1_001, $c(40_000_00), $c(0), 0, false)];
        yield 'hausrat sum below 1,000 EUR' => [static fn () => RiskProfile::hausrat($plz, 60, $c(999_99), $c(0), 0, false)];
        yield 'hausrat sum above 5 million EUR' => [static fn () => RiskProfile::hausrat($plz, 60, $c(5_000_000_01), $c(0), 0, false)];
        yield 'deductible above 10,000 EUR' => [static fn () => RiskProfile::hausrat($plz, 60, $c(40_000_00), $c(10_000_01), 0, false)];
        yield 'negative prior claims' => [static fn () => RiskProfile::hausrat($plz, 60, $c(40_000_00), $c(0), -1, false)];
        yield 'ten prior claims' => [static fn () => RiskProfile::hausrat($plz, 60, $c(40_000_00), $c(0), 10, false)];
        yield 'building area below 30' => [static fn () => RiskProfile::wohngebaeude($plz, 29, 'ab2001', $c(0), 0, false)];
        yield 'building area above 1000' => [static fn () => RiskProfile::wohngebaeude($plz, 1_001, 'ab2001', $c(0), 0, false)];
        yield 'unknown build-year class' => [static fn () => RiskProfile::wohngebaeude($plz, 140, '1850', $c(0), 0, false)];
        yield 'building deductible too high' => [static fn () => RiskProfile::wohngebaeude($plz, 140, 'ab2001', $c(10_000_01), 0, false)];
        yield 'unknown household' => [static fn () => RiskProfile::privathaftpflicht('wg', $c(10_000_000_00), $c(0), 0)];
        yield 'cover sum below 5 million' => [static fn () => RiskProfile::privathaftpflicht('single', $c(4_999_999_99), $c(0), 0)];
        yield 'cover sum above 100 million' => [static fn () => RiskProfile::privathaftpflicht('single', $c(100_000_000_01), $c(0), 0)];
        yield 'liability with ten prior claims' => [static fn () => RiskProfile::privathaftpflicht('single', $c(10_000_000_00), $c(0), 10)];
    }

    /**
     * @param \Closure(): RiskProfile $build
     */
    #[DataProvider('refused')]
    public function testOutOfRangeInputsCannotBecomeARiskProfile(\Closure $build): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $build();
    }

    public function testTheLimitsThemselvesAreAccepted(): void
    {
        $plz = Plz::of('60311');

        self::assertSame(10, RiskProfile::hausrat($plz, 10, Cents::of(1_000_00), Cents::of(10_000_00), 9, false)->livingAreaSqm);
        self::assertSame(1_000, RiskProfile::hausrat($plz, 1_000, Cents::of(5_000_000_00), Cents::of(0), 0, false)->livingAreaSqm);
        self::assertSame(30, RiskProfile::wohngebaeude($plz, 30, 'ab2001', Cents::of(10_000_00), 9, false)->livingAreaSqm);
        self::assertSame(1_000, RiskProfile::wohngebaeude($plz, 1_000, 'vor1949', Cents::of(0), 0, false)->livingAreaSqm);
        self::assertSame(5_000_000_00, RiskProfile::privathaftpflicht('single', Cents::of(5_000_000_00), Cents::of(10_000_00), 9)->sumInsured->value);
        self::assertSame(100_000_000_00, RiskProfile::privathaftpflicht('paar', Cents::of(100_000_000_00), Cents::of(0), 0)->sumInsured->value);
    }

    /**
     * @return iterable<string, array{RiskProfile}>
     */
    public static function everyLine(): iterable
    {
        yield 'hausrat' => [Sample::hausratRisk(deductible: 15_000)];
        yield 'wohngebaeude' => [Sample::gebaeudeRisk()];
        yield 'privathaftpflicht' => [Sample::haftpflichtRisk()];
    }

    #[DataProvider('everyLine')]
    public function testAPayloadReadsBackAsTheSameProfile(RiskProfile $risk): void
    {
        self::assertSame($risk->toPayload(), RiskProfile::fromPayload($risk->toPayload())->toPayload());
    }

    /**
     * @return iterable<string, array{array<string, mixed>}>
     */
    public static function malformedPayloads(): iterable
    {
        $good = Sample::hausratRisk()->toPayload();

        yield 'unknown line' => [['line' => 'kfz'] + $good];
        yield 'line missing' => [array_diff_key($good, ['line' => 0])];
        yield 'area as text' => [['area' => '60'] + $good];
        yield 'area as fraction' => [['area' => 60.5] + $good];
        yield 'sum missing' => [array_diff_key($good, ['sum' => 0])];
        yield 'negative deductible' => [['deductible' => -1] + $good];
        yield 'claims as text' => [['claims' => 'none'] + $good];
        yield 'elementar as number' => [['elementar' => 1] + $good];
        yield 'plz as number' => [['plz' => 60311] + $good];
        yield 'plz with control character' => [['plz' => "6031\x00"] + $good];
        yield 'building without build-year class' => [['line' => 'wohngebaeude', 'variant' => ''] + $good];
        yield 'liability without household' => [['line' => 'privathaftpflicht', 'sum' => 10_000_000_00, 'variant' => 7] + $good];
    }

    /**
     * @param array<string, mixed> $payload
     */
    #[DataProvider('malformedPayloads')]
    public function testAMalformedPayloadIsRefused(array $payload): void
    {
        $this->expectException(\InvalidArgumentException::class);
        RiskProfile::fromPayload($payload);
    }
}
