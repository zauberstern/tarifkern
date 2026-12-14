<?php

declare(strict_types=1);

namespace App\Application\Advisory;

use App\Application\QuoteSearch\QuoteEventLog;
use App\Application\QuoteSearch\SearchEvents;
use App\Application\Shared\Failure;
use App\Domain\Advisory\AdvisoryChain;
use App\Domain\Advisory\AdvisoryEvent;
use App\Domain\Advisory\AdvisoryEventType;
use App\Domain\Shared\CanonicalJson;
use App\Domain\Shared\ClockPort;

/**
 * Writes and reads the advisory record of a session. The session id is a
 * random UUID the browser made up; whoever knows it may add to it and read
 * it, and it names nobody.
 */
final readonly class AdvisoryRecord
{
    public const int MAX_EVENTS = 200;
    private const string UUID = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D';
    /** What a browser may report itself; the rest is recorded where it happens on the server. */
    private const array FROM_BROWSER = [
        AdvisoryEventType::QuotesPresented,
        AdvisoryEventType::TrapWarningShown,
        AdvisoryEventType::DeductibleAdvice,
    ];

    public function __construct(private AdvisoryLog $log, private QuoteEventLog $searches, private ClockPort $clock)
    {
    }

    public static function isSessionId(?string $sessionId): bool
    {
        return null !== $sessionId && 1 === preg_match(self::UUID, $sessionId);
    }

    /**
     * Records a step that happened on the server. A missing or malformed
     * session id means the caller did not ask for a record. Not subject to
     * the cap on what a browser may add: the record must never be the reason
     * a contract fails.
     *
     * @param array<string, mixed> $data
     */
    public function note(?string $sessionId, AdvisoryEventType $type, array $data): ?AdvisoryEvent
    {
        return self::isSessionId($sessionId) ? $this->append((string) $sessionId, $type, $data, capped: false) : null;
    }

    /**
     * @param array<string, bool|int|string> $risk
     */
    public function noteRiskIntake(?string $sessionId, string $riskKey, array $risk): void
    {
        if (!self::isSessionId($sessionId)) {
            return;
        }
        try {
            $this->append((string) $sessionId, AdvisoryEventType::RiskIntake, ['riskKey' => $riskKey] + $risk, capped: true);
        } catch (Failure $failure) {
            // Every search request adds one, so they count towards the cap; a full session
            // records no further searches and the search itself goes ahead.
            if ('ADVISORY_SESSION_FULL' !== $failure->errorCode) {
                throw $failure;
            }
        }
    }

    /**
     * Records a verdict the server gave. Counted towards the cap like a search: anyone can
     * ask for verdicts, and a full session simply records no more of them.
     *
     * @param array<string, int|string> $summary
     */
    public function noteVerdict(?string $sessionId, array $summary): void
    {
        if (!self::isSessionId($sessionId)) {
            return;
        }
        try {
            $this->append((string) $sessionId, AdvisoryEventType::ClauseVerdict, $summary, capped: true);
        } catch (Failure $failure) {
            if ('ADVISORY_SESSION_FULL' !== $failure->errorCode) {
                throw $failure;
            }
        }
    }

    /**
     * Records a step the browser reports.
     *
     * @param array<array-key, mixed> $data
     */
    public function report(string $sessionId, string $type, array $data): AdvisoryEvent
    {
        $eventType = AdvisoryEventType::tryFrom($type);
        if (!self::isSessionId($sessionId) || null === $eventType || !\in_array($eventType, self::FROM_BROWSER, true)) {
            throw Failure::invalid('INVALID_ADVISORY_EVENT', 'Unknown session or an event type a browser cannot report.');
        }
        if (AdvisoryEventType::QuotesPresented === $eventType) {
            // The browser only says which search it saw; what that search contained is read from our own log.
            $data = $this->summaryOf(\is_string($data['searchId'] ?? null) ? $data['searchId'] : '');
        }

        return $this->append($sessionId, $eventType, $data, capped: true);
    }

    /**
     * @return array{sessionId: string, events: list<array<string, mixed>>, brokenAt: int|null}
     */
    public function receipt(string $sessionId): array
    {
        if (!self::isSessionId($sessionId)) {
            throw Failure::notFound('UNKNOWN_ADVISORY_SESSION', 'No such advisory session.');
        }
        $events = $this->log->events($sessionId);
        if ([] === $events) {
            throw Failure::notFound('UNKNOWN_ADVISORY_SESSION', 'No such advisory session.');
        }

        return [
            'sessionId' => $sessionId,
            'events' => array_map(static fn (AdvisoryEvent $event): array => $event->toPayload(), $events),
            'brokenAt' => AdvisoryChain::firstBreak($sessionId, $events),
        ];
    }

    /**
     * @param array<array-key, mixed> $data
     */
    private function append(string $sessionId, AdvisoryEventType $type, array $data, bool $capped): AdvisoryEvent
    {
        $now = $this->clock->now();

        return $this->log->append($sessionId, static function (?AdvisoryEvent $last, int $count) use ($sessionId, $type, $data, $now, $capped): AdvisoryEvent {
            if ($capped && $count >= self::MAX_EVENTS) {
                throw Failure::conflict('ADVISORY_SESSION_FULL', 'This advisory session holds the maximum number of events.');
            }
            try {
                return AdvisoryChain::next($sessionId, $last, $type, $data, $now);
            } catch (\InvalidArgumentException $invalid) {
                throw Failure::invalid('INVALID_ADVISORY_EVENT', $invalid->getMessage());
            }
        });
    }

    /**
     * @return array{searchId: string, quoted: int, degraded: int, digest: string}
     */
    private function summaryOf(string $searchId): array
    {
        $events = 1 === preg_match('/^[0-9a-f]{64}$/D', $searchId) ? $this->searches->read($searchId) : [];
        if (!SearchEvents::isComplete($events)) {
            throw Failure::invalid('INVALID_ADVISORY_EVENT', 'That search is unknown, unfinished or no longer kept.');
        }
        $shown = [];
        foreach ($events as $event) {
            if (SearchEvents::QUOTE === $event['type'] && \is_string($event['data']['tariffId'] ?? null) && \is_int($event['data']['grossCents'] ?? null)) {
                $shown[$event['data']['tariffId']] = $event['data']['grossCents'];
            }
        }
        ksort($shown, \SORT_STRING);
        $complete = $events[\count($events) - 1]['data'];

        return [
            'searchId' => $searchId,
            'quoted' => \count($shown),
            'degraded' => \is_array($complete['degraded'] ?? null) ? \count($complete['degraded']) : 0,
            // Which tariffs were shown at which price, in one hash.
            'digest' => hash('sha256', CanonicalJson::encode(['quotes' => array_map(null, array_map(strval(...), array_keys($shown)), array_values($shown))])),
        ];
    }
}
