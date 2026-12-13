<?php

declare(strict_types=1);

namespace App\Domain\Advisory;

final readonly class SkylineResult
{
    /**
     * @param list<string>    $frontier  tariff ids, ascending
     * @param list<Dominance> $dominated ascending by tariff id
     */
    public function __construct(public array $frontier, public array $dominated)
    {
    }
}
