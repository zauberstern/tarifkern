<?php

declare(strict_types=1);

namespace App\Application\Chaos;

/**
 * Fault switches for the simulated carriers. Only a demo and test tool.
 */
interface ChaosSwitchboard
{
    public const array MODES = ['off', 'slow', 'dirty', 'flaky'];

    public function mode(string $carrierCode): string;

    public function set(string $carrierCode, string $mode): void;

    /**
     * @return array<string, string> carrier code → mode, only carriers that are not `off`
     */
    public function active(): array;
}
