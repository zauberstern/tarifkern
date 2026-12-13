<?php

declare(strict_types=1);

namespace App\Application\Binding;

enum Settlement
{
    /** The policy is in the ledger. */
    case Bound;
    /** The ledger refused the policy (§ 78 VVG); the attempt failed and a cancellation is queued. */
    case Overlap;
    /** A newer claim owns the attempt; this worker changed nothing. */
    case Stale;
}
