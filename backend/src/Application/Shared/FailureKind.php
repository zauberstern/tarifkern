<?php

declare(strict_types=1);

namespace App\Application\Shared;

enum FailureKind
{
    case Invalid;
    case Conflict;
    case NotFound;
    case Busy;
}
