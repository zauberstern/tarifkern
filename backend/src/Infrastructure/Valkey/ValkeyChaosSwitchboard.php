<?php

declare(strict_types=1);

namespace App\Infrastructure\Valkey;

use App\Application\Chaos\ChaosSwitchboard;

final readonly class ValkeyChaosSwitchboard implements ChaosSwitchboard
{
    private const string KEY = 'chaos:modes';

    public function __construct(private ValkeyConnection $connection)
    {
    }

    public function mode(string $carrierCode): string
    {
        $mode = $this->connection->client()->hGet(self::KEY, $carrierCode);

        return \is_string($mode) && \in_array($mode, self::MODES, true) ? $mode : 'off';
    }

    public function set(string $carrierCode, string $mode): void
    {
        if (!\in_array($mode, self::MODES, true)) {
            throw new \InvalidArgumentException('Unknown chaos mode.');
        }
        if ('off' === $mode) {
            $this->connection->client()->hDel(self::KEY, $carrierCode);
        } else {
            $this->connection->client()->hSet(self::KEY, $carrierCode, $mode);
        }
    }

    public function active(): array
    {
        $all = $this->connection->client()->hGetAll(self::KEY);
        $active = [];
        foreach (\is_array($all) ? $all : [] as $carrier => $mode) {
            if (\is_string($mode)) {
                $active[(string) $carrier] = $mode;
            }
        }
        ksort($active);

        return $active;
    }
}
