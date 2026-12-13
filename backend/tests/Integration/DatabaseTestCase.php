<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use App\Infrastructure\Postgres\PostgresConnection;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;

/**
 * Runs each test inside a transaction that is rolled back, so tests leave
 * the database as they found it. Needs the Compose stack.
 */
abstract class DatabaseTestCase extends KernelTestCase
{
    protected function setUp(): void
    {
        $this->pdo()->beginTransaction();
    }

    protected function tearDown(): void
    {
        if ($this->pdo()->inTransaction()) {
            $this->pdo()->rollBack();
        }
        parent::tearDown();
    }

    protected function pdo(): \PDO
    {
        $connection = self::getContainer()->get(PostgresConnection::class);
        self::assertInstanceOf(PostgresConnection::class, $connection);

        return $connection->pdo();
    }

    /**
     * @template T of object
     *
     * @param class-string<T> $class
     *
     * @return T
     */
    protected function service(string $class): object
    {
        $service = self::getContainer()->get($class);
        self::assertInstanceOf($class, $service);

        return $service;
    }
}
