<?php

declare(strict_types=1);

namespace App\Infrastructure\Clock;

/**
 * The randomness behind retry jitter.
 */
final readonly class RandomRoll
{
    public function __invoke(): int
    {
        return random_int(0, \PHP_INT_MAX);
    }
}
