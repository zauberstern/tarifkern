<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

final class SearchEvents
{
    public const string QUOTE = 'quote';
    public const string CARRIER_DEGRADED = 'carrier_degraded';
    public const string LEADER_CHANGED = 'pareto_leader_changed';
    public const string COMPLETE = 'quote_complete';

    public static function topic(string $searchId): string
    {
        return 'https://tarifkern.invalid/searches/'.$searchId;
    }

    /**
     * A finished search can be served again only if no carrier was degraded:
     * failures are never cached.
     *
     * @param list<array{seq: int, type: string, data: array<string, mixed>}> $events
     */
    public static function isReusable(array $events): bool
    {
        $last = $events[\count($events) - 1] ?? null;

        return null !== $last && self::COMPLETE === $last['type'] && [] === ($last['data']['degraded'] ?? null);
    }

    /**
     * @param list<array{seq: int, type: string, data: array<string, mixed>}> $events
     */
    public static function isComplete(array $events): bool
    {
        return self::COMPLETE === ($events[\count($events) - 1]['type'] ?? null);
    }
}
