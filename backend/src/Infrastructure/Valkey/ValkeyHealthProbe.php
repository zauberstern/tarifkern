<?php

declare(strict_types=1);

namespace App\Infrastructure\Valkey;

use App\Application\Health\HealthProbe;

final readonly class ValkeyHealthProbe implements HealthProbe
{
    public function __construct(private ValkeyConnection $connection)
    {
    }

    public function name(): string
    {
        return 'valkey';
    }

    public function isHealthy(): bool
    {
        try {
            return false !== $this->connection->client()->ping();
        } catch (\RedisException) {
            return false;
        }
    }
}
