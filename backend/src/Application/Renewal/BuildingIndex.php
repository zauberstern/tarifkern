<?php

declare(strict_types=1);

namespace App\Application\Renewal;

interface BuildingIndex
{
    /**
     * The two most recent adjustment factors, in hundredths, with where they come from.
     *
     * @return array{fromYear: int, toYear: int, factorFrom: int, factorTo: int, sourceQuality: string, sourceUrl: string}|null
     */
    public function latestStep(): ?array;
}
