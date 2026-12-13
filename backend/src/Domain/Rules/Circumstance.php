<?php

declare(strict_types=1);

namespace App\Domain\Rules;

/** A circumstance the wordings single out. One per claim keeps the question answerable. */
enum Circumstance: string
{
    case None = 'keine';
    case OpenWindow = 'offenes_fenster';
    case CleaningWater = 'reinigungswasser';
    case NoBreakIn = 'ohne_einbruch';
    case War = 'krieg';
}
