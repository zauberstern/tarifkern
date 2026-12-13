<?php

declare(strict_types=1);

namespace App\Application\Binding;

final readonly class BindingReceipt
{
    public function __construct(
        public string $attemptId,
        public string $status,
        public ?string $failureReason,
        public ?string $policyNumber,
        public string $walletToken,
        public string $walletTopic,
        public bool $replayed,
    ) {
    }
}
