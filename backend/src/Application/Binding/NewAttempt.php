<?php

declare(strict_types=1);

namespace App\Application\Binding;

use App\Domain\Binding\CoverPeriod;
use App\Domain\Pricing\TariffSpec;

final readonly class NewAttempt
{
    public function __construct(
        public string $idempotencyKey,
        public string $payloadHashHex,
        public string $snapshotId,
        public string $policyholderId,
        public TariffSpec $tariff,
        public CoverPeriod $period,
        public string $riskLocationHashHex,
        public ?string $chaosVisitor = null,
    ) {
    }
}
