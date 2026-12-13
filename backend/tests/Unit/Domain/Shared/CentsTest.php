<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Shared;

use App\Domain\Shared\Cents;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class CentsTest extends TestCase
{
    public function testZeroIsAllowed(): void
    {
        self::assertSame(0, Cents::of(0)->value);
    }

    public function testNegativeAmountsCannotExist(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        Cents::of(-1);
    }

    public function testPlusAddsExactly(): void
    {
        self::assertSame(1_999, Cents::of(1_680)->plus(Cents::of(319))->value);
    }

    public function testPlusReachesTheIntegerCeiling(): void
    {
        self::assertSame(\PHP_INT_MAX, Cents::of(\PHP_INT_MAX - 1)->plus(Cents::of(1))->value);
    }

    public function testPlusRefusesToOverflow(): void
    {
        $this->expectException(\OverflowException::class);
        Cents::of(\PHP_INT_MAX)->plus(Cents::of(1));
    }

    public function testMinusSubtractsExactly(): void
    {
        self::assertSame(0, Cents::of(500)->minus(Cents::of(500))->value);
        self::assertSame(181, Cents::of(500)->minus(Cents::of(319))->value);
    }

    public function testMinusCannotGoNegative(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        Cents::of(1)->minus(Cents::of(2));
    }

    public function testEqualityIsByValue(): void
    {
        self::assertTrue(Cents::of(42)->equals(Cents::of(42)));
        self::assertFalse(Cents::of(42)->equals(Cents::of(43)));
    }
}
