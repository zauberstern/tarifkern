<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use App\Infrastructure\Postgres\PgBindingLedger;
use App\Infrastructure\Postgres\PostgresConnection;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;

/**
 * The wallet answers with policies and attempts from separate queries. Read one after the other,
 * a carrier confirmation committing in between showed the attempt as bound but no policy yet,
 * and the page settled on "no contract". All of them must come from one snapshot.
 *
 * Not a DatabaseTestCase: inside a test's own transaction the ledger rightly joins it, which is
 * exactly the case that hides the problem. Nothing is written.
 */
final class WalletSnapshotTest extends KernelTestCase
{
    public function testEveryWalletQueryReadsFromOneRepeatableReadSnapshot(): void
    {
        self::bootKernel();
        $connection = self::getContainer()->get(PostgresConnection::class);
        self::assertInstanceOf(PostgresConnection::class, $connection);
        $ledger = self::getContainer()->get(PgBindingLedger::class);
        self::assertInstanceOf(PgBindingLedger::class, $ledger);

        $pdo = $connection->pdo();
        self::assertFalse($pdo->inTransaction());
        IsolationRecordingStatement::forget();
        $pdo->setAttribute(\PDO::ATTR_STATEMENT_CLASS, [IsolationRecordingStatement::class, [$pdo]]);
        try {
            $wallet = $ledger->wallet('01a27460-0000-7000-8000-000000000000');
        } finally {
            $pdo->setAttribute(\PDO::ATTR_STATEMENT_CLASS, [\PDOStatement::class]);
        }

        self::assertSame(['personOnFile' => false, 'policies' => [], 'attempts' => []], $wallet);
        $seen = IsolationRecordingStatement::seen();
        self::assertCount(3, $seen);
        foreach ($seen as [$inTransaction, $isolation, $readOnly]) {
            self::assertSame([true, 'repeatable read', 'on'], [$inTransaction, $isolation, $readOnly]);
        }
        self::assertFalse($pdo->inTransaction(), 'the read transaction is closed afterwards');
    }
}

/**
 * Notes, after each statement, the transaction it ran in. The probe queries go through
 * PDO::query with the plain statement class switched back in, so they record nothing themselves.
 */
final class IsolationRecordingStatement extends \PDOStatement
{
    /** @var list<array{bool, mixed, mixed}> */
    private static array $seen = [];

    public static function forget(): void
    {
        self::$seen = [];
    }

    /**
     * @return list<array{bool, mixed, mixed}>
     */
    public static function seen(): array
    {
        return self::$seen;
    }

    private function __construct(private readonly \PDO $pdo)
    {
    }

    /**
     * @param array<array-key, mixed>|null $params
     */
    public function execute(?array $params = null): bool
    {
        $done = parent::execute($params);
        $this->pdo->setAttribute(\PDO::ATTR_STATEMENT_CLASS, [\PDOStatement::class]);
        try {
            $probe = $this->pdo->query("SELECT current_setting('transaction_isolation'), current_setting('transaction_read_only')");
            \assert(false !== $probe);
            $row = $probe->fetch(\PDO::FETCH_NUM);
            \assert(\is_array($row));
            self::$seen[] = [$this->pdo->inTransaction(), $row[0], $row[1]];
        } finally {
            $this->pdo->setAttribute(\PDO::ATTR_STATEMENT_CLASS, [self::class, [$this->pdo]]);
        }

        return $done;
    }
}
