<?php

declare(strict_types=1);

namespace App\Application\Health;

use App\Domain\Shared\ClockPort;

final readonly class GetHealth
{
    /**
     * @param iterable<HealthProbe> $probes
     */
    public function __construct(
        private iterable $probes,
        private ClockPort $clock,
    ) {
    }

    public function __invoke(): HealthReport
    {
        $results = [];
        foreach ($this->probes as $probe) {
            $results[$probe->name()] = $probe->isHealthy();
        }

        return new HealthReport($results, $this->clock->now());
    }
}
