<?php

declare(strict_types=1);

namespace App\Domain\Shared;

/**
 * The only way domain and application code reads the current time.
 */
interface ClockPort
{
    public function now(): \DateTimeImmutable;
}
