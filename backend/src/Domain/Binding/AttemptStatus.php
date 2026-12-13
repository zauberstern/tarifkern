<?php

declare(strict_types=1);

namespace App\Domain\Binding;

enum AttemptStatus: string
{
    case Initiated = 'INITIATED';
    case CarrierPending = 'CARRIER_PENDING';
    case Bound = 'BOUND';
    case Failed = 'FAILED';

    public function isFinal(): bool
    {
        return self::Bound === $this || self::Failed === $this;
    }
}
