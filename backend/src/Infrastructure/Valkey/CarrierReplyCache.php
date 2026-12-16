<?php

declare(strict_types=1);

namespace App\Infrastructure\Valkey;

/**
 * A carrier's last readable answer for a canonical risk key, kept 300 s.
 * Only answers that parsed are stored, and one the pricing kernel later
 * refuses is removed again; a failure is never cached.
 */
final readonly class CarrierReplyCache
{
    private const int TTL_SECONDS = 300;

    public function __construct(private ValkeyConnection $connection)
    {
    }

    public function get(string $carrierCode, string $riskKey): ?string
    {
        $body = $this->connection->client()->get(self::key($carrierCode, $riskKey));

        return \is_string($body) ? $body : null;
    }

    public function put(string $carrierCode, string $riskKey, string $body): void
    {
        $this->connection->client()->setex(self::key($carrierCode, $riskKey), self::TTL_SECONDS, $body);
    }

    public function forget(string $carrierCode, string $riskKey): void
    {
        $this->connection->client()->del(self::key($carrierCode, $riskKey));
    }

    private static function key(string $carrierCode, string $riskKey): string
    {
        return "quotes:reply:{$carrierCode}:{$riskKey}";
    }
}
