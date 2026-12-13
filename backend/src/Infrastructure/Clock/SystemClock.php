<?php

declare(strict_types=1);

namespace App\Infrastructure\Clock;

use App\Domain\Shared\ClockPort;

final readonly class SystemClock implements ClockPort
{
    public function now(): \DateTimeImmutable
    {
        return new \DateTimeImmutable('now', new \DateTimeZone('UTC'));
    }
}
