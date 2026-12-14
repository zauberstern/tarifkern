<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Pricing;

use App\Domain\Pricing\RenewalAdjustment;
use App\Domain\Shared\Cents;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class RenewalAdjustmentTest extends TestCase
{
    /**
     * @return iterable<string, array{int, int, int, int, int}>
     */
    public static function cases(): iterable
    {
        // premium, from, to, renewed, change in basis points
        yield '2026 to 2027' => [50_000, 2763, 2895, 52_389, 478];
        yield 'unchanged factor' => [50_000, 2763, 2763, 50_000, 0];
        yield 'a falling factor' => [52_389, 2895, 2763, 50_000, -456];
        yield 'doubling' => [12_345, 100, 200, 24_690, 10_000];
        yield 'a half on an odd quotient rounds up' => [3, 2, 1, 2, -3333];
        yield 'a half on an even quotient stays' => [5, 2, 1, 2, -6000];
        yield 'a half on an even quotient stays, upwards' => [3, 2, 3, 4, 3333];
        yield 'just above a half rounds up' => [100, 1_000, 1_006, 101, 100];
        yield 'just below a half rounds down' => [100, 1_000, 1_004, 100, 0];
        yield 'zero premium' => [0, 2763, 2895, 0, 0];
        yield 'one cent' => [1, 2763, 2895, 1, 0];
        yield 'smallest factors' => [777, 1, 1, 777, 0];
        yield 'largest factors' => [777, RenewalAdjustment::MAX_FACTOR, RenewalAdjustment::MAX_FACTOR, 777, 0];
        yield 'a change of exactly half a basis point rounds to even' => [20_000, 20_000, 20_001, 20_001, 0];
        yield 'a change of one and a half basis points rounds to even' => [20_000, 20_000, 20_003, 20_003, 2];
    }

    #[DataProvider('cases')]
    public function testTheRenewedPremiumFollowsTheFactor(int $premium, int $from, int $to, int $renewed, int $change): void
    {
        $adjustment = RenewalAdjustment::of(Cents::of($premium), $from, $to);

        self::assertSame([$premium, $renewed, $from, $to], [$adjustment->current->value, $adjustment->renewed->value, $adjustment->factorFrom, $adjustment->factorTo]);
        self::assertSame($change, $adjustment->changeBasisPoints());
    }

    /**
     * @return iterable<string, array{int, int, int}>
     */
    public static function invalid(): iterable
    {
        $max = RenewalAdjustment::MAX_FACTOR;

        yield 'zero old factor' => [100, 0, 100];
        yield 'zero new factor' => [100, 100, 0];
        yield 'old factor too large' => [100, $max + 1, 100];
        yield 'new factor too large' => [100, 100, $max + 1];
        yield 'premium too large' => [RenewalAdjustment::MAX_PREMIUM_CENTS + 1, 100, 100];
    }

    #[DataProvider('invalid')]
    public function testOutOfRangeInputIsRefused(int $premium, int $from, int $to): void
    {
        $this->expectException(\InvalidArgumentException::class);
        RenewalAdjustment::of(Cents::of($premium), $from, $to);
    }

    public function testTheExtremesStayWithinIntegerRange(): void
    {
        $premium = RenewalAdjustment::MAX_PREMIUM_CENTS;
        $max = RenewalAdjustment::MAX_FACTOR;

        self::assertSame($premium, RenewalAdjustment::of(Cents::of($premium), $max, $max)->renewed->value);
        $up = RenewalAdjustment::of(Cents::of($premium), 1, $max);
        self::assertSame($premium * $max, $up->renewed->value);
        self::assertSame(($max - 1) * 10_000, $up->changeBasisPoints());
        self::assertSame(-9_999, RenewalAdjustment::of(Cents::of($premium), $max, 10)->changeBasisPoints());
    }
}
