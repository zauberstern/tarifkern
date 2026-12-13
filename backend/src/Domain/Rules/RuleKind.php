<?php

declare(strict_types=1);

namespace App\Domain\Rules;

/** Precedence is fixed: an exclusion beats everything, limits and reductions shape what a cover rule grants. */
enum RuleKind: string
{
    case Cover = 'COVER';
    case Exclusion = 'EXCLUSION';
    case Sublimit = 'SUBLIMIT';
    case Reduction = 'REDUCTION';
}
