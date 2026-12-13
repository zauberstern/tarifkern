<?php

declare(strict_types=1);

namespace App\Application\Binding;

/**
 * The outbox as the worker sees it. Each method is one transaction.
 */
interface BindingQueue
{
    /**
     * Takes the oldest due event no other worker holds, leases it until
     * `$leaseUntil` and, for a submission, moves the attempt to
     * CARRIER_PENDING under a new, higher fencing token.
     */
    public function claim(\DateTimeImmutable $now, \DateTimeImmutable $leaseUntil): ?ClaimedWork;

    /**
     * The carrier accepted. Writes the policy and marks the attempt BOUND,
     * but only if this claim's fencing token is still the attempt's.
     */
    public function settle(ClaimedWork $work, string $carrierReference, string $policyNumber, \DateTimeImmutable $now): Settlement;

    public function retryAt(ClaimedWork $work, \DateTimeImmutable $when): void;

    /**
     * Stops retrying. A submission's attempt becomes FAILED with this reason.
     */
    public function giveUp(ClaimedWork $work, string $reason, \DateTimeImmutable $now): void;

    public function done(ClaimedWork $work): void;
}
