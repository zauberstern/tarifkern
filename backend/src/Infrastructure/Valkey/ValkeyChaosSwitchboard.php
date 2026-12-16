<?php

declare(strict_types=1);

namespace App\Infrastructure\Valkey;

use App\Application\Chaos\ChaosProfile;
use App\Application\Chaos\ChaosSwitchboard;

/**
 * One hash per visitor. Every change renews its lifetime, so a demo that is
 * left alone heals itself.
 */
final readonly class ValkeyChaosSwitchboard implements ChaosSwitchboard
{
    private const int TTL_SECONDS = 1_800;

    public function __construct(private ValkeyConnection $connection)
    {
    }

    public function modesFor(string $visitorId): array
    {
        $all = $this->connection->client()->hGetAll(self::key($visitorId));

        return ChaosProfile::of(\is_array($all) ? $all : [])->modes;
    }

    public function set(string $visitorId, string $carrierCode, string $mode): void
    {
        if (!\in_array($mode, self::MODES, true)) {
            throw new \InvalidArgumentException('Unknown chaos mode.');
        }
        $key = self::key($visitorId);
        $client = $this->connection->client();
        if ('off' === $mode) {
            $client->hDel($key, $carrierCode);
        } else {
            $client->hSet($key, $carrierCode, $mode);
        }
        $client->expire($key, self::TTL_SECONDS);
    }

    private static function key(string $visitorId): string
    {
        return 'chaos:visitor:'.$visitorId;
    }
}
