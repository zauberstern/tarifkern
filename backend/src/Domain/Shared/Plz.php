<?php

declare(strict_types=1);

namespace App\Domain\Shared;

/**
 * A German postal code: exactly five ASCII digits, 01001 to 99998.
 */
final readonly class Plz
{
    private function __construct(public string $value)
    {
    }

    public static function of(string $value): self
    {
        if (1 !== preg_match('/\A[0-9]{5}\z/', $value) || $value < '01001' || $value > '99998') {
            throw new \InvalidArgumentException('Not a German postal code.');
        }

        return new self($value);
    }
}
