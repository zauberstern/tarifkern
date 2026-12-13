<?php

declare(strict_types=1);

namespace App\Infrastructure\Postgres;

use Symfony\Contracts\Service\ResetInterface;

/**
 * Lazily opened PDO handle. Dropped between worker iterations so no
 * transaction or session state leaks across requests (INV-11).
 */
final class PostgresConnection implements ResetInterface
{
    private ?\PDO $pdo = null;

    public function __construct(
        private readonly string $dsn,
        private readonly string $user,
        #[\SensitiveParameter] private readonly string $password,
    ) {
    }

    public function pdo(): \PDO
    {
        return $this->pdo ??= new \PDO($this->dsn, $this->user, $this->password, [
            \PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION,
            \PDO::ATTR_DEFAULT_FETCH_MODE => \PDO::FETCH_ASSOC,
            \PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    }

    public function reset(): void
    {
        $this->pdo = null;
    }
}
