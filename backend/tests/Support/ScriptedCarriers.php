<?php

declare(strict_types=1);

namespace App\Tests\Support;

use App\Application\Binding\CarrierBinder;
use App\Application\Binding\CarrierUnavailable;

/**
 * A carrier bind interface that fails a set number of times, then accepts.
 * Like the simulator, it refuses every bind asked with the `flaky` fault.
 */
final class ScriptedCarriers implements CarrierBinder
{
    /** @var list<string> */
    public array $bound = [];
    /** @var list<string> */
    public array $cancelled = [];
    public int $failuresLeft = 0;

    public function bind(string $carrierCode, string $attemptId, string $tariffId, ?string $chaosMode): string
    {
        if ('flaky' === $chaosMode) {
            throw new CarrierUnavailable('switched to fail');
        }
        if ($this->failuresLeft > 0) {
            --$this->failuresLeft;
            throw new CarrierUnavailable('scripted failure');
        }
        $this->bound[] = $attemptId;

        return 'REF-'.strtoupper(substr(hash('sha256', $attemptId), 0, 8));
    }

    public function cancel(string $carrierCode, string $carrierReference): void
    {
        if ($this->failuresLeft > 0) {
            --$this->failuresLeft;
            throw new CarrierUnavailable('scripted failure');
        }
        $this->cancelled[] = $carrierReference;
    }
}
