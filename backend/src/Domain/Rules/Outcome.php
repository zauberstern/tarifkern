<?php

declare(strict_types=1);

namespace App\Domain\Rules;

enum Outcome: string
{
    /** Paid as claimed, less the deductible. */
    case Covered = 'COVERED';
    /** Paid, but a limit or a proportional reduction applies. */
    case Limited = 'LIMITED';
    /** Covered, but the insurer may reduce by an amount that depends on fault. The payout is an upper bound. */
    case ReductionPossible = 'REDUCTION_POSSIBLE';
    case NotCovered = 'NOT_COVERED';
    /** No rule answers this. Said openly instead of guessed. */
    case Undetermined = 'UNDETERMINED';
}
