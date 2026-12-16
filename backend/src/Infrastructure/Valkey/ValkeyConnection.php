<?php

declare(strict_types=1);

namespace App\Infrastructure\Valkey;

use Symfony\Contracts\Service\ResetInterface;

final class ValkeyConnection implements ResetInterface
{
    private const int PORT = 6379;

    private ?\Redis $client = null;

    /**
     * @param string $password empty when Valkey asks for none (development)
     */
    public function __construct(private readonly string $host, #[\SensitiveParameter] private readonly string $password = '')
    {
    }

    /**
     * @throws \RedisException
     */
    public function client(): \Redis
    {
        if (null === $this->client) {
            $client = new \Redis();
            $client->connect($this->host, self::PORT, 1.0);
            if ('' !== $this->password) {
                $client->auth($this->password);
            }
            $this->client = $client;
        }

        return $this->client;
    }

    public function reset(): void
    {
        $this->client = null;
    }
}
