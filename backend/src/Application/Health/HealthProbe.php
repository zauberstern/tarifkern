<?php

declare(strict_types=1);

namespace App\Application\Health;

/**
 * One dependency the service needs in order to work. Implementations never throw.
 */
interface HealthProbe
{
    public function name(): string;

    public function isHealthy(): bool;
}
