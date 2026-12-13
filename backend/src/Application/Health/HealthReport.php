<?php

declare(strict_types=1);

namespace App\Application\Health;

final readonly class HealthReport
{
    /**
     * @param array<string, bool> $probes
     */
    public function __construct(
        public array $probes,
        public \DateTimeImmutable $checkedAt,
    ) {
    }

    public function isHealthy(): bool
    {
        return !\in_array(false, $this->probes, true);
    }
}
