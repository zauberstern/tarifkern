<?php

declare(strict_types=1);

namespace App\Domain\Binding;

/**
 * Exponential backoff with full jitter: wait a random time between zero
 * and a ceiling that doubles per attempt, so retries of many jobs spread
 * out instead of arriving together.
 */
final class Backoff
{
    public const int MAX_ATTEMPTS = 5;
    private const int BASE_MS = 500;
    private const int CAP_MS = 30_000;

    public static function ceilingMs(int $attempt): int
    {
        return $attempt > 5 ? self::CAP_MS : self::BASE_MS << max(0, $attempt);
    }

    /**
     * @param int $roll any non-negative random integer
     */
    public static function delayMs(int $attempt, int $roll): int
    {
        return abs($roll) % (self::ceilingMs($attempt) + 1);
    }

    public static function exhausted(int $attempt): bool
    {
        return $attempt >= self::MAX_ATTEMPTS;
    }
}
