<?php

declare(strict_types=1);

namespace App\Infrastructure\Postgres;

use App\Application\Health\HealthProbe;

/**
 * Healthy means: reachable, PostgreSQL 18 features present, schema loaded.
 */
final readonly class PostgresHealthProbe implements HealthProbe
{
    private const string SQL = <<<'SQL'
        SELECT uuidv7() IS NOT NULL
           AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector')
           AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_no_double_insurance')
        SQL;

    public function __construct(private PostgresConnection $connection)
    {
    }

    public function name(): string
    {
        return 'postgres';
    }

    public function isHealthy(): bool
    {
        try {
            $statement = $this->connection->pdo()->query(self::SQL);

            return false !== $statement && true === $statement->fetchColumn();
        } catch (\PDOException) {
            return false;
        }
    }
}
