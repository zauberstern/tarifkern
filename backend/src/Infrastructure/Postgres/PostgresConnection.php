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

    /**
     * @param array<string, int|string|null> $parameters
     */
    public function run(string $sql, array $parameters = []): \PDOStatement
    {
        $statement = $this->pdo()->prepare($sql);
        $statement->execute($parameters);

        return $statement;
    }

    /**
     * Runs the work in one transaction; an exception undoes all of it. Inside a
     * caller's transaction (tests) a savepoint gives the same all-or-nothing behaviour.
     *
     * @template T
     *
     * @param \Closure(): T $work
     *
     * @return T
     */
    public function transactional(\Closure $work): mixed
    {
        $pdo = $this->pdo();
        $nested = $pdo->inTransaction();
        $nested ? $pdo->exec('SAVEPOINT work') : $pdo->beginTransaction();
        try {
            $result = $work();
            $nested ? $pdo->exec('RELEASE SAVEPOINT work') : $pdo->commit();

            return $result;
        } catch (\Throwable $failure) {
            $nested ? $pdo->exec('ROLLBACK TO SAVEPOINT work') : $pdo->rollBack();
            throw $failure;
        }
    }

    public function reset(): void
    {
        $this->pdo = null;
    }
}
