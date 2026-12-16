<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

use App\Application\Catalogue\PlzFactsProvider;
use App\Application\Catalogue\TariffCatalogue;
use App\Application\Chaos\ChaosProfile;
use App\Application\Chaos\ChaoticSearchSlots;
use App\Application\Shared\EventPublisher;
use App\Domain\Advisory\Dominance;
use App\Domain\Advisory\ParetoSkylineRanker;
use App\Domain\Binding\QuoteTokenCodec;
use App\Domain\Pricing\AuditedQuote;
use App\Domain\Pricing\InconsistentOffer;
use App\Domain\Pricing\PricingKernel;
use App\Domain\Pricing\RiskProfile;
use App\Domain\Shared\ClockPort;

/**
 * Fans one risk out to the carriers and turns what comes back into
 * numbered events. Each event is logged, then published (ADR 0009).
 */
final readonly class RunQuoteSearchHandler
{
    public function __construct(
        private TariffCatalogue $catalogue,
        private PlzFactsProvider $plzFacts,
        private CarrierGateway $gateway,
        private QuoteEventLog $log,
        private EventPublisher $publisher,
        private SearchLock $lock,
        private QuoteTokenCodec $tokens,
        private ClockPort $clock,
        private ChaoticSearchSlots $chaoticSlots,
    ) {
    }

    public function __invoke(RunQuoteSearch $command): void
    {
        $chaos = ChaosProfile::of($command->chaos);
        try {
            if (!$this->lock->confirm($command->searchId, $command->lockToken)) {
                // Waited in the queue past the lock's life; a newer request has started this search over.
                return;
            }
            try {
                $this->run($command->searchId, RiskProfile::fromPayload($command->risk), $chaos);
            } finally {
                $this->lock->release($command->searchId, $command->lockToken);
            }
        } finally {
            // A chaotic search gives its slot back however it ended (StartQuoteSearch took it).
            if (!$chaos->isEmpty()) {
                $this->chaoticSlots->free($command->searchId);
            }
        }
    }

    private function run(string $searchId, RiskProfile $risk, ChaosProfile $chaos): void
    {
        $facts = null === $risk->plz ? null : $this->plzFacts->for($risk->plz);
        $tariffsByCarrier = [];
        foreach ($this->catalogue->forLine($risk->line) as $tariff) {
            $tariffsByCarrier[$tariff->carrierCode][] = $tariff;
        }

        $quotes = [];
        $declined = [];
        $degraded = [];
        $leader = null;

        foreach ($this->gateway->quoteAll($risk, $tariffsByCarrier, $chaos) as $outcomes) {
            $fresh = [];
            try {
                foreach ($outcomes as $outcome) {
                    if ($outcome instanceof Quoted) {
                        $quote = PricingKernel::priceAndAudit($risk, $outcome->tariff, $facts, $outcome->offer);
                        // The token is what the customer brings back to bind: it seals this risk, these figures, this price.
                        $fresh[] = [$quote, $this->tokens->issue($outcome->tariff->tariffId, $risk, $outcome->offer, $quote->price->gross, $this->clock->now())];
                    } elseif ($outcome instanceof Ineligible) {
                        $declined[] = ['tariffId' => $outcome->tariffId, 'reason' => $outcome->reason];
                    } elseif ($outcome instanceof CarrierFailed) {
                        $degraded[] = $this->degrade($searchId, $outcome->carrierCode, $outcome->why);
                    }
                }
            } catch (InconsistentOffer) {
                // One figure that does not add up discredits the whole answer of that carrier,
                // unless the visitor made it so: then the carrier itself is not to blame.
                if (null === $chaos->modeFor($outcome->tariff->carrierCode)) {
                    $this->gateway->reject($outcome->tariff->carrierCode, $risk);
                }
                $degraded[] = $this->degrade($searchId, $outcome->tariff->carrierCode, Degradation::SchemaRejected);
                continue;
            }

            foreach ($fresh as [$quote, $token]) {
                $quotes[] = $quote;
                $this->emit($searchId, SearchEvents::QUOTE, $quote->toPayload() + ['token' => $token]);
            }
            $cheapest = self::cheapestOnFrontier($quotes);
            if (null !== $cheapest && $cheapest !== $leader) {
                $leader = $cheapest;
                $this->emit($searchId, SearchEvents::LEADER_CHANGED, ['tariffId' => $leader]);
            }
        }

        $skyline = ParetoSkylineRanker::rank($quotes);
        $this->emit($searchId, SearchEvents::COMPLETE, [
            'quoted' => \count($quotes),
            'declined' => $declined,
            'degraded' => $degraded,
            'frontier' => $skyline->frontier,
            'dominated' => array_map(
                static fn (Dominance $loss): array => ['tariffId' => $loss->tariffId, 'by' => $loss->byTariffId, 'betterOn' => $loss->betterOn],
                $skyline->dominated,
            ),
        ]);
    }

    /**
     * @return array{carrier: string, reason: string}
     */
    private function degrade(string $searchId, string $carrierCode, Degradation $why): array
    {
        $data = ['carrier' => $carrierCode, 'reason' => $why->value];
        $this->emit($searchId, SearchEvents::CARRIER_DEGRADED, $data);

        return $data;
    }

    /**
     * @param array<string, mixed> $data
     */
    private function emit(string $searchId, string $type, array $data): void
    {
        $seq = $this->log->append($searchId, $type, $data);
        $this->publisher->publish(SearchEvents::topic($searchId), $type, ['seq' => $seq] + $data);
    }

    /**
     * @param list<AuditedQuote> $quotes
     */
    private static function cheapestOnFrontier(array $quotes): ?string
    {
        $onFrontier = array_flip(ParetoSkylineRanker::rank($quotes)->frontier);
        $leader = null;
        foreach ($quotes as $quote) {
            $id = $quote->tariff->tariffId;
            if (isset($onFrontier[$id]) && (null === $leader || [$quote->price->gross->value, $id] < [$leader->price->gross->value, $leader->tariff->tariffId])) {
                $leader = $quote;
            }
        }

        return $leader?->tariff->tariffId;
    }
}
