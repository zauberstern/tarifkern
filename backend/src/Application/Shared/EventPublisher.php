<?php

declare(strict_types=1);

namespace App\Application\Shared;

/**
 * Port for pushing an event to subscribed browsers. Events are private:
 * only a subscriber whose token names the topic receives them.
 */
interface EventPublisher
{
    /**
     * @param array<string, mixed> $data
     */
    public function publish(string $topic, string $type, array $data): void;
}
