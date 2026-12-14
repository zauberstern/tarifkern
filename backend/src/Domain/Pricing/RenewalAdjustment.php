<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

use App\Domain\Shared\Cents;

/**
 * Next year's premium of a building policy whose cover slides with building
 * costs (VGB A 13.1.3, A 15): the premium moves with the adjustment factor.
 * Factors are in hundredths, as published (27,63 → 2763).
 */
final readonly class RenewalAdjustment
{
    public const int MAX_FACTOR = 100_000;
    /** Keeps every product below in 64 bits, including the change in basis points. */
    public const int MAX_PREMIUM_CENTS = 1_000_000_000;

    private function __construct(
        public Cents $current,
        public Cents $renewed,
        public int $factorFrom,
        public int $factorTo,
    ) {
    }

    public static function of(Cents $current, int $factorFrom, int $factorTo): self
    {
        if ($factorFrom < 1 || $factorTo < 1 || $factorFrom > self::MAX_FACTOR || $factorTo > self::MAX_FACTOR) {
            throw new \InvalidArgumentException('An adjustment factor is between 0.01 and 1000.00.');
        }
        if ($current->value > self::MAX_PREMIUM_CENTS) {
            throw new \InvalidArgumentException('Premium too large to adjust.');
        }

        return new self($current, Cents::of(self::halfEven($current->value * $factorTo, $factorFrom)), $factorFrom, $factorTo);
    }

    /** The change in basis points of the old premium, rounded half to even; negative for a decrease. */
    public function changeBasisPoints(): int
    {
        if (0 === $this->current->value) {
            return 0;
        }
        $delta = $this->renewed->value - $this->current->value;
        $magnitude = self::halfEven(abs($delta) * 10_000, $this->current->value);

        return $delta < 0 ? -$magnitude : $magnitude;
    }

    private static function halfEven(int $numerator, int $denominator): int
    {
        $quotient = intdiv($numerator, $denominator);
        $twice = 2 * ($numerator - $quotient * $denominator);
        if ($twice > $denominator || ($twice === $denominator && 1 === $quotient % 2)) {
            ++$quotient;
        }

        return $quotient;
    }
}
