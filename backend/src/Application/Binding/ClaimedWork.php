<?php

declare(strict_types=1);

namespace App\Application\Binding;

/**
 * One outbox event this worker holds a lease on.
 */
final readonly class ClaimedWork
{
    /**
     * @param int $attempts how often this event has been claimed, this time included
     */
    public function __construct(
        public string $outboxId,
        public string $type,
        public string $attemptId,
        public string $policyholderId,
        public string $carrierCode,
        public string $tariffId,
        public ?string $carrierReference,
        public int $fencingToken,
        public int $attempts,
    ) {
    }
}
