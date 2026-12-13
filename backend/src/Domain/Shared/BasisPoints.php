<?php

declare(strict_types=1);

namespace App\Domain\Shared;

/**
 * A rate in hundredths of a percent (1900 = 19 %). Holds the one rounding
 * routine for money in the codebase.
 */
final readonly class BasisPoints
{
    private const int SCALE = 10_000;

    private function __construct(public int $value)
    {
    }

    public static function of(int $value): self
    {
        if ($value < 0) {
            throw new \InvalidArgumentException('Basis points must not be negative.');
        }

        return new self($value);
    }

    /**
     * amount × rate, rounded half-even to the cent, in integers only.
     */
    public function applyHalfEven(Cents $amount): Cents
    {
        if (0 === $this->value) {
            return Cents::of(0);
        }
        if ($amount->value > intdiv(\PHP_INT_MAX, $this->value)) {
            throw new \OverflowException('Rate application overflows.');
        }

        $product = $amount->value * $this->value;
        $quotient = intdiv($product, self::SCALE);
        $remainder = $product % self::SCALE;
        $half = intdiv(self::SCALE, 2);

        if ($remainder > $half || ($remainder === $half && 1 === $quotient % 2)) {
            ++$quotient;
        }

        return Cents::of($quotient);
    }
}
