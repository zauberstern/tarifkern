<?php

declare(strict_types=1);

namespace App\Tests\Unit\Application;

use App\Application\Health\GetHealth;
use App\Application\Health\HealthProbe;
use App\Tests\Support\FixedClock;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class GetHealthTest extends TestCase
{
    public function testReportsEachProbeAndTheCheckTime(): void
    {
        $clock = new FixedClock();
        $report = (new GetHealth([$this->probe('a', true), $this->probe('b', true)], $clock))();

        self::assertSame(['a' => true, 'b' => true], $report->probes);
        self::assertSame($clock->now(), $report->checkedAt);
        self::assertTrue($report->isHealthy());
    }

    public function testOneFailingProbeMakesTheReportUnhealthy(): void
    {
        $report = (new GetHealth([$this->probe('a', true), $this->probe('b', false)], new FixedClock()))();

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
}
