<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

use App\Application\Catalogue\PlzFactsProvider;
use App\Application\Chaos\ChaosProfile;
use App\Application\Chaos\ChaoticSearchSlots;
use App\Application\Shared\CommandBus;
use App\Application\Shared\Failure;
use App\Domain\Pricing\RiskProfile;

/**
 * Validates a quote request and makes sure exactly one fan-out runs for its
 * canonical risk key. Returns at once; quotes arrive as events. A search
 * with fault switches on is the visitor's own: it gets a fresh id, so it
 * neither joins nor is joined by anyone else's search, and it runs only if
 * one of the few slots for chaotic searches is free.
 */
final readonly class StartQuoteSearch
{
    public function __construct(
        private PlzFactsProvider $plzFacts,
        private QuoteEventLog $log,
        private SearchLock $lock,
        private CommandBus $bus,
        private ChaoticSearchSlots $chaoticSlots,
    ) {
    }

    /**
     * @param array<array-key, mixed> $input
     */
    public function __invoke(array $input, ChaosProfile $chaos): StartedSearch
    {
        try {
            $risk = RiskProfile::fromPayload($input);
        } catch (\InvalidArgumentException $e) {
            throw Failure::invalid('INVALID_RISK_PROFILE', $e->getMessage());
        }
        if (null !== $risk->plz && null === $this->plzFacts->for($risk->plz)) {
            throw Failure::invalid('UNKNOWN_PLZ', 'This postal code is not in use.');
        }

        $searchId = $chaos->isEmpty() ? $risk->canonicalKey() : bin2hex(random_bytes(32));
        if (!$chaos->isEmpty() && !$this->chaoticSlots->take($searchId)) {
            throw Failure::busy('CHAOS_BUSY', 'Too many searches with fault switches are running; try again in a few seconds.');
        }
        $reusable = $chaos->isEmpty() && SearchEvents::isReusable($this->log->read($searchId));
        $lockToken = $reusable ? null : $this->lock->acquire($searchId);
        if (null !== $lockToken) {
            $this->log->reset($searchId);
            try {
                $this->bus->dispatch(new RunQuoteSearch($searchId, $risk->toPayload(), $lockToken, $chaos->modes));
            } catch (\Throwable $e) {
                if (!$chaos->isEmpty()) {
                    $this->chaoticSlots->free($searchId);
                }
                throw $e;
            }
        }

        return new StartedSearch($searchId, SearchEvents::topic($searchId), $reusable, $risk->toPayload());
    }
}
