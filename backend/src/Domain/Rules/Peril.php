<?php

declare(strict_types=1);

namespace App\Domain\Rules;

/** What happened, in the terms a Hausrat wording uses. */
enum Peril: string
{
    case Brand = 'brand';
    case Leitungswasser = 'leitungswasser';
    case Einbruchdiebstahl = 'einbruchdiebstahl';
    case SturmHagel = 'sturm_hagel';
    case Elementar = 'elementar';
    case Fahrraddiebstahl = 'fahrraddiebstahl';
    case Ueberspannung = 'ueberspannung';
    case Glasbruch = 'glasbruch';
}
