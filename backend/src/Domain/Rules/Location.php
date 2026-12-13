<?php

declare(strict_types=1);

namespace App\Domain\Rules;

enum Location: string
{
    case Home = 'wohnung';
    case Away = 'unterwegs';
}
