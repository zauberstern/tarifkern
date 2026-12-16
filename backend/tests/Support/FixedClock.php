<?php

declare(strict_types=1);

namespace App\Tests\Support;

use App\Domain\Shared\ClockPort;

final class FixedClock implements ClockPort
{
    private \DateTimeImmutable $now;

    public function __construct()
    {
        $this->now = new \DateTimeImmutable('2027-01-15T10:00:00+00:00');
    }

    public function now(): \DateTimeImmutable
    {
        return $this->now;
    }

    public function advanceMs(int $milliseconds): void
    {
        $this->now = $this->now->modify("+{$milliseconds} milliseconds");
    }
}
