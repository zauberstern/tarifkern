<?php

declare(strict_types=1);

namespace App\Application\Chaos;

/**
 * Fault switches for the simulated carriers, kept per visitor: a switch acts
 * only on the searches and binds of the visitor who set it, and lapses
 * after half an hour. Only a demo and test tool.
 */
interface ChaosSwitchboard
{
    public const array MODES = ['off', 'slow', 'dirty', 'flaky'];
    /** How a mode travels to a simulated carrier; the simulator knows no other source. */
    public const string HEADER = 'X-Sim-Chaos';

    /**
     * @return array<string, string> carrier code → mode, only carriers that are not `off`
     */
    public function modesFor(string $visitorId): array;

    /**
     * @throws \App\Application\Shared\Failure UNKNOWN_CARRIER for a carrier that does not exist
     */
    public function set(string $visitorId, string $carrierCode, string $mode): void;
}
