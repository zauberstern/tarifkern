<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use App\Infrastructure\Postgres\PostgresConnection;
use App\Infrastructure\Valkey\ValkeyConnection;
use PHPUnit\Framework\Attributes\Group;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\TerminableInterface;

/**
 * INV-11, the isolation probe. One kernel serves 200 requests in a row, as a
 * FrankenPHP worker does; Symfony resets every resettable service when the
 * next request starts. Before each request we leave behind what a careless
 * request could: a PostgreSQL session setting and an open transaction, and a
 * Valkey connection switched to another database inside an open MULTI. The next request
 * must see neither, answer for its own input only, and memory must stay flat.
 */
#[Group('integration')]
final class WorkerIsolationTest extends KernelTestCase
{
    private const int REQUESTS = 200;

    public function testTwoHundredRequestsThroughOneKernelShareNoState(): void
    {
        $kernel = self::bootKernel();
        self::assertInstanceOf(TerminableInterface::class, $kernel);
        $connection = self::getContainer()->get(PostgresConnection::class);
        self::assertInstanceOf(PostgresConnection::class, $connection);
        $valkey = self::getContainer()->get(ValkeyConnection::class);
        self::assertInstanceOf(ValkeyConnection::class, $valkey);
        $serve = static function (Request $request) use ($kernel): array {
            $response = $kernel->handle($request);
            $kernel->terminate($request, $response);
            $body = json_decode((string) $response->getContent(), true, 16, \JSON_THROW_ON_ERROR);
            self::assertIsArray($body);

            return [$response->getStatusCode(), $body];
        };
        $serve(Request::create('/api/v1/renewals/wohngebaeude?premiumCents=1'));

        $baseline = 0;
        $backends = [];
        for ($i = 1; $i <= self::REQUESTS; ++$i) {
            $leaky = $connection->pdo();
            $leaky->exec("SELECT set_config('tarifkern.probe', 'request-{$i}', false)");
            $leaky->beginTransaction();
            $leakyValkey = $valkey->client();
            $leakyValkey->select(5);
            $leakyValkey->multi();

            // Every other request is malformed, so an error path is followed by a normal one.
            [$status, $body] = 0 === $i % 2
                ? $serve(Request::create('/api/v1/renewals/wohngebaeude?premiumCents=-'.$i))
                : $serve(Request::create('/api/v1/renewals/wohngebaeude?premiumCents='.(1_000 + $i)));

            if (0 === $i % 2) {
                self::assertSame([422, 'INVALID_RENEWAL_REQUEST'], [$status, $body['errorCode'] ?? null], "request {$i}");
            } else {
                self::assertSame([200, 1_000 + $i], [$status, $body['currentCents'] ?? null], "request {$i}");
            }
            $used = $connection->pdo();
            self::assertNotSame($leaky, $used, "request {$i} reused the connection");
            self::assertFalse($used->inTransaction(), "request {$i}");
            self::assertNull(self::scalar($used, "SELECT current_setting('tarifkern.probe', true)") ?: null, "request {$i}");
            $backends[] = (int) self::scalar($used, 'SELECT pg_backend_pid()');
            $usedValkey = $valkey->client();
            self::assertNotSame($leakyValkey, $usedValkey, "request {$i} reused the Valkey connection");
            self::assertSame([0, \Redis::ATOMIC], [$usedValkey->getDbNum(), $usedValkey->getMode()], "request {$i}");
            $leakyValkey->discard();
            unset($leaky, $used, $leakyValkey, $usedValkey);

            if (20 === $i) {
                gc_collect_cycles();
                $baseline = memory_get_usage();
            }
        }

        self::assertCount(self::REQUESTS, array_unique($backends), 'each request had its own database session');
        gc_collect_cycles();
        self::assertLessThan($baseline + 4 * 1024 * 1024, memory_get_usage(), 'memory grows with every request');
    }

    private static function scalar(\PDO $pdo, string $sql): int|string|null
    {
        $statement = $pdo->query($sql);
        self::assertNotFalse($statement);
        $value = $statement->fetchColumn();
        if (null !== $value && !\is_int($value) && !\is_string($value)) {
            self::fail("{$sql} returned neither a number nor text.");
        }

        return $value;
    }
}
