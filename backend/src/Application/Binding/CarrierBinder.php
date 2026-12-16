<?php

declare(strict_types=1);

namespace App\Application\Binding;

interface CarrierBinder
{
    /**
     * Asks the carrier to take the contract. Sending the same attempt twice
     * yields the same reference.
     *
     * @param string|null $chaosMode the fault a visitor switched on for this carrier, if any
     *
     * @return string the carrier's contract reference
     *
     * @throws CarrierUnavailable
     */
    public function bind(string $carrierCode, string $attemptId, string $tariffId, ?string $chaosMode): string;

    /**
     * @throws CarrierUnavailable
     */
    public function cancel(string $carrierCode, string $carrierReference): void;
}
