<?php

declare(strict_types=1);

namespace App\Infrastructure\Valkey;

use App\Domain\Shared\ClockPort;

/**
 * Stops calling a carrier that keeps failing: three failures within 30 s
 * open the circuit for 10 s, then one probe decides. State is shared by all
 * consumers through Valkey; the decision logic is in lua/circuit_breaker.lua.
 */
final class CircuitBreaker
{
    private const int WINDOW_MS = 30_000;
    private const int THRESHOLD = 3;
    private const int OPEN_MS = 10_000;

    private ?string $script = null;

    public function __construct(
        private readonly ValkeyConnection $connection,
        private readonly ClockPort $clock,
    ) {
    }

    public function allow(string $carrierCode): bool
    {
        return 'open' !== $this->run('allow', $carrierCode);
    }

    public function recordSuccess(string $carrierCode): void
    {
        $this->run('ok', $carrierCode);
    }

    public function recordFailure(string $carrierCode): void
    {
        $this->run('fail', $carrierCode);
    }

    private function run(string $op, string $carrierCode): string
    {
        $this->script ??= (string) file_get_contents(__DIR__.'/lua/circuit_breaker.lua');
        $nowMs = (int) $this->clock->now()->format('Uv');
        $arguments = [
            "cb:{{$carrierCode}}:failures", "cb:{{$carrierCode}}:open", "cb:{{$carrierCode}}:probe",
            $op, (string) $nowMs, (string) self::WINDOW_MS, (string) self::THRESHOLD, (string) self::OPEN_MS, bin2hex(random_bytes(8)),
        ];

        $client = $this->connection->client();
        $state = $client->evalSha(sha1($this->script), $arguments, 3);
        if (!\is_string($state)) {
            // First use on this server: the script is not loaded yet.
            $client->clearLastError();
            $state = $client->eval($this->script, $arguments, 3);
        }

        return \is_string($state) ? $state : throw new \RuntimeException('Circuit breaker script failed: '.($client->getLastError() ?? 'unknown'));
    }
}
