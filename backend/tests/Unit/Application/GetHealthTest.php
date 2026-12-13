<?php

declare(strict_types=1);

namespace App\Tests\Unit\Application;

use App\Application\Health\GetHealth;
use App\Application\Health\HealthProbe;
use App\Domain\Shared\ClockPort;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class GetHealthTest extends TestCase
{
    public function testReportsEachProbeAndTheCheckTime(): void
    {
        $at = new \DateTimeImmutable('2026-12-13T12:00:00+00:00');
        $report = (new GetHealth([$this->probe('a', true), $this->probe('b', true)], $this->clockAt($at)))();

        self::assertSame(['a' => true, 'b' => true], $report->probes);
        self::assertSame($at, $report->checkedAt);
        self::assertTrue($report->isHealthy());
    }

    public function testOneFailingProbeMakesTheReportUnhealthy(): void
    {
        $report = (new GetHealth(
            [$this->probe('a', true), $this->probe('b', false)],
            $this->clockAt(new \DateTimeImmutable()),
        ))();

        self::assertFalse($report->isHealthy());
    }

    private function probe(string $name, bool $healthy): HealthProbe
    {
        return new readonly class($name, $healthy) implements HealthProbe {
            public function __construct(private string $name, private bool $healthy)
            {
            }

            public function name(): string
            {
                return $this->name;
            }

            public function isHealthy(): bool
            {
                return $this->healthy;
            }
        };
    }

    private function clockAt(\DateTimeImmutable $at): ClockPort
    {
        return new readonly class($at) implements ClockPort {
            public function __construct(private \DateTimeImmutable $at)
            {
            }

            public function now(): \DateTimeImmutable
            {
                return $this->at;
            }
        };
    }
}
