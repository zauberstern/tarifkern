<?php

declare(strict_types=1);

namespace App\Application\Binding;

use App\Application\Chaos\ChaosSwitchboard;
use App\Application\Shared\EventPublisher;
use App\Domain\Binding\AttemptStatus;
use App\Domain\Binding\Backoff;
use App\Domain\Binding\PolicyNumber;
use App\Domain\Shared\ClockPort;

/**
 * Carries queued work to the carriers. The carrier call happens between
 * two transactions, never inside one; the fencing token taken at claim time
 * decides whose result counts if two workers end up with the same attempt.
 */
final readonly class OutboxProcessor
{
    private const int LEASE_SECONDS = 10;

    /**
     * @param \Closure(): int $roll source of randomness for the retry delay
     */
    public function __construct(
        private BindingQueue $queue,
        private CarrierBinder $carriers,
        private ChaosSwitchboard $chaos,
        private EventPublisher $publisher,
        private ClockPort $clock,
        private \Closure $roll,
    ) {
    }

    /**
     * @return int the number of events handled
     */
    public function processBatch(int $limit): int
    {
        for ($handled = 0; $handled < $limit; ++$handled) {
            $now = $this->clock->now();
            $work = $this->queue->claim($now, $now->modify('+'.self::LEASE_SECONDS.' seconds'));
            if (null === $work) {
                break;
            }
            BindingEvents::SUBMIT === $work->type ? $this->submit($work) : $this->cancel($work);
        }

        return $handled;
    }

    private function submit(ClaimedWork $work): void
    {
        try {
            $reference = $this->carriers->bind($work->carrierCode, $work->attemptId, $work->tariffId, $this->chaosModeFor($work));
        } catch (CarrierUnavailable) {
            if ($this->postpone($work, 'CARRIER_UNAVAILABLE')) {
                $this->announce($work, AttemptStatus::Failed, 'CARRIER_UNAVAILABLE', null);
            }

            return;
        }

        $policyNumber = PolicyNumber::forAttempt($work->attemptId);
        match ($this->queue->settle($work, $reference, $policyNumber, $this->clock->now())) {
            Settlement::Bound => $this->announce($work, AttemptStatus::Bound, null, $policyNumber),
            Settlement::Overlap => $this->announce($work, AttemptStatus::Failed, 'DOUBLE_INSURANCE_OVERLAP', null),
            Settlement::Stale => null,
        };
    }

    /**
     * The switch is read at each delivery, not when the bind came in: a visitor
     * who turns the fault off (or lets it lapse) sees the pending bind go through.
     */
    private function chaosModeFor(ClaimedWork $work): ?string
    {
        return null === $work->chaosVisitor ? null : ($this->chaos->modesFor($work->chaosVisitor)[$work->carrierCode] ?? null);
    }

    private function cancel(ClaimedWork $work): void
    {
        try {
            $this->carriers->cancel($work->carrierCode, (string) $work->carrierReference);
        } catch (CarrierUnavailable) {
            $this->postpone($work, 'CANCEL_UNDELIVERED');

            return;
        }
        $this->queue->done($work);
    }

    /**
     * @return bool true if the work was given up for good
     */
    private function postpone(ClaimedWork $work, string $reasonIfFinal): bool
    {
        $now = $this->clock->now();
        if (Backoff::exhausted($work->attempts)) {
            $this->queue->giveUp($work, $reasonIfFinal, $now);

            return true;
        }
        $this->queue->retryAt($work, $now->modify('+'.Backoff::delayMs($work->attempts, ($this->roll)()).' milliseconds'));

        return false;
    }

    private function announce(ClaimedWork $work, AttemptStatus $status, ?string $failureReason, ?string $policyNumber): void
    {
        $this->publisher->publish(BindingEvents::walletTopic($work->policyholderId), BindingEvents::STATUS, [
            'attemptId' => $work->attemptId,
            'status' => $status->value,
            'failureReason' => $failureReason,
            'policyNumber' => $policyNumber,
        ]);
    }
}
