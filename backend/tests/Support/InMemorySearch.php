<?php

declare(strict_types=1);

namespace App\Tests\Support;

use App\Application\QuoteSearch\QuoteEventLog;
use App\Application\QuoteSearch\SearchLock;
use App\Application\Shared\CommandBus;
use App\Application\Shared\EventPublisher;

/**
 * The search's ports in memory, so use cases can be tested without Valkey or a hub.
 */
final class InMemorySearch implements QuoteEventLog, SearchLock, CommandBus, EventPublisher
{
    /** @var array<string, list<array{seq: int, type: string, data: array<string, mixed>}>> */
    public array $log = [];
    /** @var array<string, true> */
    public array $locks = [];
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

    public function read(string $searchId, int $after = 0): array
    {
        return \array_slice($this->log[$searchId] ?? [], $after);
    }

    public function acquire(string $searchId): bool
    {
        if (isset($this->locks[$searchId])) {
            return false;
        }
        $this->locks[$searchId] = true;

        return true;
    }

    public function release(string $searchId): void
    {
        unset($this->locks[$searchId]);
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
