<?php

declare(strict_types=1);

namespace App\Infrastructure\Valkey;

use Symfony\Contracts\Service\ResetInterface;

final class ValkeyConnection implements ResetInterface
{
    private ?\Redis $client = null;

    public function __construct(
        private readonly string $host,
        private readonly int $port = 6379,
    ) {
    }

    /**
     * @throws \RedisException
     */
    public function client(): \Redis
    {
        if (null === $this->client) {
            $client = new \Redis();
            $client->connect($this->host, $this->port, 1.0);
            $this->client = $client;
        }

        return $this->client;
    }

    public function reset(): void
    {
        $this->client = null;
    }
}
