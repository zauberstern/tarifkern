<?php

declare(strict_types=1);

namespace App\Domain\Rules;

enum ItemClass: string
{
    case Household = 'hausrat';
    case Valuables = 'wertsachen';
    case Cash = 'bargeld';
    case Bicycle = 'fahrrad';
}
