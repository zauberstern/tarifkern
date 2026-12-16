<?php

declare(strict_types=1);

namespace App\Tests\Support;

use App\Application\Chaos\ChaoticSearchSlots;
use App\Application\QuoteSearch\QuoteEventLog;
use App\Application\QuoteSearch\SearchLock;
use App\Application\Shared\CommandBus;
use App\Application\Shared\EventPublisher;

/**
 * The search's ports in memory, so use cases can be tested without Valkey or a hub.
 */
final class InMemorySearch implements QuoteEventLog, SearchLock, CommandBus, EventPublisher, ChaoticSearchSlots
{
    /** @var array<string, true> search ids holding a chaotic-search slot */
    public array $chaoticSlots = [];
    public int $chaoticCap = 2;
    /** @var array<string, list<array{seq: int, type: string, data: array<string, mixed>}>> */
    public array $log = [];
    /** @var array<string, string> search id → token of its holder */
    public array $locks = [];
    private int $issued = 0;
    /** @var list<object> */
    public array $dispatched = [];
    /** @var list<array{topic: string, type: string, data: array<string, mixed>}> */
    public array $published = [];

    public function reset(string $searchId): void
    {
        unset($this->log[$searchId]);
    }

    public function append(string $searchId, string $type, array $data): int
    {
        $seq = \count($this->log[$searchId] ?? []) + 1;
        $this->log[$searchId][] = ['seq' => $seq, 'type' => $type, 'data' => $data];

        return $seq;
    }

    public function read(string $searchId): array
    {
        return $this->log[$searchId] ?? [];
    }

    public function acquire(string $searchId): ?string
    {
        if (isset($this->locks[$searchId])) {
            return null;
        }

        return $this->locks[$searchId] = 'token-'.++$this->issued;
    }

    public function confirm(string $searchId, string $token): bool
    {
        return ($this->locks[$searchId] ?? null) === $token;
    }

    public function release(string $searchId, string $token): void
    {
        if ($this->confirm($searchId, $token)) {
            unset($this->locks[$searchId]);
        }
    }

    public function take(string $searchId): bool
    {
        if (\count($this->chaoticSlots) >= $this->chaoticCap) {
            return false;
        }
        $this->chaoticSlots[$searchId] = true;

        return true;
    }

    public function free(string $searchId): void
    {
        unset($this->chaoticSlots[$searchId]);
    }

    public function dispatch(object $message): void
    {
        $this->dispatched[] = $message;
    }

    public function publish(string $topic, string $type, array $data): void
    {
        $this->published[] = ['topic' => $topic, 'type' => $type, 'data' => $data];
    }

    /**
     * @return list<string>
     */
    public function types(string $searchId): array
    {
        return array_column($this->log[$searchId] ?? [], 'type');
    }
}
