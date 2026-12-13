<?php

declare(strict_types=1);

namespace App\Domain\Advisory;

/**
 * Why a tariff is not on the frontier: one tariff that is at least as good
 * everywhere, and the objectives on which it is strictly better.
 */
final readonly class Dominance
{
    /**
     * @param list<string> $betterOn objective names, see ParetoSkylineRanker::OBJECTIVES
     */
    public function __construct(public string $tariffId, public string $byTariffId, public array $betterOn)
    {
    }
}
