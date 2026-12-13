<?php

declare(strict_types=1);

namespace App\Application\Smoke;

/**
 * Asks a consumer to publish $count numbered events on $topic.
 * Exercises the same path quote streaming will use (ADR 0001).
 */
final readonly class EmitSmokeEvents
{
    public function __construct(
        public string $topic,
        public int $count,
    ) {
    }
}
