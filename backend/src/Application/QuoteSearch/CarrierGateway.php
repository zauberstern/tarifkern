<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

use App\Application\Chaos\ChaosProfile;
use App\Domain\Pricing\RiskProfile;
use App\Domain\Pricing\TariffSpec;

interface CarrierGateway
{
    /**
     * Asks every carrier at once and yields each carrier's outcomes as soon
     * as they are known, fastest first. Never throws for carrier trouble.
     * A carrier with a chaos mode is asked with that mode, and its answer
     * neither comes from nor goes into anything shared (cache, breaker).
     *
     * @param array<string, non-empty-list<TariffSpec>> $tariffsByCarrier
     *
     * @return iterable<list<CarrierOutcome>>
     */
    public function quoteAll(RiskProfile $risk, array $tariffsByCarrier, ChaosProfile $chaos): iterable;

    /**
     * The carrier's answer was readable but its figures did not add up.
     * It must not be served again, and it counts as a failure of that carrier.
     */
    public function reject(string $carrierCode, RiskProfile $risk): void;
}
