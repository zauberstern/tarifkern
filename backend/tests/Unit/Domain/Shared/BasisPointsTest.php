<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Shared;

use App\Domain\Shared\BasisPoints;
use App\Domain\Shared\Cents;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class BasisPointsTest extends TestCase
{
    public function testNegativeRatesCannotExist(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        BasisPoints::of(-1);
    }

    public function testZeroRateIsAllowedAndYieldsZero(): void
    {
        self::assertSame(0, BasisPoints::of(0)->applyHalfEven(Cents::of(\PHP_INT_MAX))->value);
    }

    /**
     * @return iterable<string, array{int, int, int}>
     */
    public static function roundingCases(): iterable
    {
        yield 'exact' => [10_000, 1_900, 1_900];
        yield 'below half rounds down' => [2, 1_900, 0];          // 0.38
        yield 'above half rounds up' => [3, 1_900, 1];            // 0.57
        yield 'just above half rounds up' => [5_001, 1, 1];        // 0.5001
        yield 'just below half rounds down' => [4_999, 1, 0];      // 0.4999
        yield 'tie with even quotient stays' => [5_000, 1, 0];     // 0.5 → 0
        yield 'tie with odd quotient goes up' => [15_000, 1, 2];   // 1.5 → 2
        yield 'tie 9.5 goes to 10' => [50, 1_900, 10];
        yield 'tie 28.5 stays at 28' => [150, 1_900, 28];
        yield 'tie 2.5 stays at 2' => [25_000, 1, 2];
        yield 'full rate is identity' => [12_345, 10_000, 12_345];
    }

    #[DataProvider('roundingCases')]
    public function testRoundsHalfEvenToTheCent(int $amount, int $rate, int $expected): void
    {
        self::assertSame($expected, BasisPoints::of($rate)->applyHalfEven(Cents::of($amount))->value);
    }

    public function testLargestAmountThatFitsIsComputed(): void
    {
        // 4,854,406,335,186,724 × 1900 = 9,223,372,036,854,775,600 ÷ 10,000 = 922,337,203,685,477.56 → …478
        self::assertSame(
            922_337_203_685_478,
            BasisPoints::of(1_900)->applyHalfEven(Cents::of(intdiv(\PHP_INT_MAX, 1_900)))->value,
        );
    }

    public function testRefusesToOverflow(): void
    {
        $this->expectException(\OverflowException::class);
        BasisPoints::of(1_900)->applyHalfEven(Cents::of(intdiv(\PHP_INT_MAX, 1_900) + 1));
    }
}
