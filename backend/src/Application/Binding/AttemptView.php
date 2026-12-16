<?php

declare(strict_types=1);

namespace App\Application\Binding;

use App\Domain\Binding\AttemptStatus;

final readonly class AttemptView
{
    public function __construct(
        public string $attemptId,
        public string $payloadHashHex,
        public string $policyholderId,
        public AttemptStatus $status,
        public ?string $failureReason,
        public ?string $policyNumber,
    ) {
    }
}
