<?php

declare(strict_types=1);

namespace App\Application\Smoke;

/**
 * Port for pushing an event to subscribed browsers.
 */
interface EventPublisher
{
    /**
     * @param array<string, scalar> $data
     */
    public function publish(string $topic, string $type, array $data): void;
}
