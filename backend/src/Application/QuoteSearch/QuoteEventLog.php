<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

/**
 * The numbered events of a search, kept for a few minutes (ADR 0009).
 */
interface QuoteEventLog
{
    public function reset(string $searchId): void;

    /**
     * @param array<string, mixed> $data
     *
     * @return int the event's sequence number, starting at 1
     */
    public function append(string $searchId, string $type, array $data): int;

    /**
     * @return list<array{seq: int, type: string, data: array<string, mixed>}> events after sequence number $after
     */
    public function read(string $searchId, int $after = 0): array;
}
