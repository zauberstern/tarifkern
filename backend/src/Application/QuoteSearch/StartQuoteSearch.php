<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

use App\Application\Catalogue\PlzFactsProvider;
use App\Application\Shared\CommandBus;
use App\Application\Shared\Failure;
use App\Domain\Pricing\RiskProfile;

/**
 * Validates a quote request and makes sure exactly one fan-out runs for its
 * canonical risk key. Returns at once; quotes arrive as events.
 */
final readonly class StartQuoteSearch
{
    public function __construct(
        private PlzFactsProvider $plzFacts,
        private QuoteEventLog $log,
        private SearchLock $lock,
        private CommandBus $bus,
    ) {
    }

    /**
     * @param array<array-key, mixed> $input
     */
    public function __invoke(array $input): StartedSearch
    {
        try {
            $risk = RiskProfile::fromPayload($input);
        } catch (\InvalidArgumentException $e) {
            throw Failure::invalid('INVALID_RISK_PROFILE', $e->getMessage());
        }
        if (null !== $risk->plz && null === $this->plzFacts->for($risk->plz)) {
            throw Failure::invalid('UNKNOWN_PLZ', 'This postal code is not in use.');
        }

        $searchId = $risk->canonicalKey();
        $reusable = SearchEvents::isReusable($this->log->read($searchId));
        $lockToken = $reusable ? null : $this->lock->acquire($searchId);
        if (null !== $lockToken) {
            $this->log->reset($searchId);
            $this->bus->dispatch(new RunQuoteSearch($searchId, $risk->toPayload(), $lockToken));
        }

        return new StartedSearch($searchId, SearchEvents::topic($searchId), $reusable, $risk->toPayload());
    }
}
