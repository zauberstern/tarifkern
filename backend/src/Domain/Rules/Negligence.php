<?php

declare(strict_types=1);

namespace App\Domain\Rules;

enum Negligence: string
{
    case None = 'keine';
    case Simple = 'einfach';
    case Gross = 'grob';
}
