<?php

declare(strict_types=1);

namespace App\Domain\Shared;

/**
 * A non-negative amount of money in euro-cents. The only money type (INV-01).
 */
final readonly class Cents
{
    private function __construct(public int $value)
    {
    }

    public static function of(int $value): self
    {
        if ($value < 0) {
            throw new \InvalidArgumentException('Cents must not be negative.');
        }

        return new self($value);
    }

    public function plus(self $other): self
    {
        if ($this->value > \PHP_INT_MAX - $other->value) {
            throw new \OverflowException('Cents addition overflows.');
        }

        return new self($this->value + $other->value);
    }

    public function minus(self $other): self
    {
        return self::of($this->value - $other->value);
    }

    public function equals(self $other): bool
    {
        return $this->value === $other->value;
    }
}
