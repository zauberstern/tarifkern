<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use App\Application\Health\GetHealth;
use App\Infrastructure\Postgres\PostgresConnection;
use PHPUnit\Framework\Attributes\Group;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;

/**
 * Needs the Compose stack. Proves the PostgreSQL 18 features the design relies on.
 */
#[Group('integration')]
final class StackTest extends KernelTestCase
{
    public function testEveryDependencyIsHealthy(): void
    {
        $getHealth = self::getContainer()->get(GetHealth::class);
        self::assertInstanceOf(GetHealth::class, $getHealth);
        $report = $getHealth();

        self::assertSame(['mercure' => true, 'postgres' => true, 'valkey' => true], $this->sorted($report->probes));
    }

    public function testSearchVectorIsAStoredGeneratedColumn(): void
    {
        $kind = $this->pdo()->query(
            "SELECT attgenerated FROM pg_attribute WHERE attrelid = 'tariff_clauses'::regclass AND attname = 'search_vector'",
        );

        self::assertNotFalse($kind);
        self::assertSame('s', $kind->fetchColumn());
    }

    public function testOverlappingActivePoliciesAreRejectedByTheDatabase(): void
    {
        $pdo = $this->pdo();
        $pdo->beginTransaction();
        try {
            $pdo->exec(<<<'SQL'
                INSERT INTO carrier_tariffs VALUES
                    ('t-test', 'testcarrier', 'Testcarrier', 'hausrat', 'basis', 'hausrat', 1000, '{0,15000}', '{10000,9000}', 65000, '{}', '{}');
                INSERT INTO quote_snapshots (snapshot_id, quote_token_hash, tariff_id, risk_profile_json,
                        net_cents, vers_tax_cents, fire_tax_cents, gross_cents, deductible_cents, explain_tree_json, warnings_json)
                    VALUES ('00000000-0000-7000-8000-000000000001', '\x01', 't-test', '{}', 10000, 1615, 285, 11900, 0, '{}', '[]');
                INSERT INTO policy_binding_attempts (attempt_id, idempotency_key, payload_hash, snapshot_id, policyholder_id,
                        tariff_id, coverage_line, valid_period, risk_location_hash, status)
                    VALUES ('00000000-0000-7000-8000-00000000000a', uuidv7(), '\x01', '00000000-0000-7000-8000-000000000001', '00000000-0000-7000-8000-0000000000ff',
                            't-test', 'hausrat', '[2027-01-01,2028-01-01)', sha256('a'), 'BOUND'),
                           ('00000000-0000-7000-8000-00000000000b', uuidv7(), '\x02', '00000000-0000-7000-8000-000000000001', '00000000-0000-7000-8000-0000000000ff',
                            't-test', 'hausrat', '[2027-06-01,2028-06-01)', sha256('a'), 'BOUND');
                INSERT INTO active_policies (attempt_id, policyholder_id, risk_location_hash, coverage_line, valid_period,
                        policy_number, net_cents, vers_tax_cents, fire_tax_cents, gross_cents)
                    VALUES ('00000000-0000-7000-8000-00000000000a', '00000000-0000-7000-8000-0000000000ff', '\xaa', 'hausrat',
                            '[2027-01-01,2028-01-01)', 'P-1', 10000, 1615, 285, 11900);
                SQL);

            try {
                $pdo->exec(<<<'SQL'
                    INSERT INTO active_policies (attempt_id, policyholder_id, risk_location_hash, coverage_line, valid_period,
                            policy_number, net_cents, vers_tax_cents, fire_tax_cents, gross_cents)
                        VALUES ('00000000-0000-7000-8000-00000000000b', '00000000-0000-7000-8000-0000000000ff', '\xaa', 'hausrat',
                                '[2027-06-01,2028-06-01)', 'P-2', 10000, 1615, 285, 11900);
                    SQL);
                self::fail('The overlapping policy was accepted.');
            } catch (\PDOException $e) {
                self::assertSame('23P01', $e->getCode());
            }
        } finally {
            $pdo->rollBack();
        }
    }

    private function pdo(): \PDO
    {
        $connection = self::getContainer()->get(PostgresConnection::class);
        self::assertInstanceOf(PostgresConnection::class, $connection);

        return $connection->pdo();
    }

    /**
     * @param array<string, bool> $probes
     *
     * @return array<string, bool>
     */
    private function sorted(array $probes): array
    {
        ksort($probes);

        return $probes;
    }
}
