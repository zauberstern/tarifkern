<?php

declare(strict_types=1);

namespace App\Application\Smoke;

use App\Domain\Shared\ClockPort;

final readonly class EmitSmokeEventsHandler
{
    public function __construct(
        private EventPublisher $publisher,
        private ClockPort $clock,
    ) {
    }

    public function __invoke(EmitSmokeEvents $command): void
    {
        for ($seq = 1; $seq <= $command->count; ++$seq) {
            $this->publisher->publish($command->topic, 'smoke', [
                'seq' => $seq,
                'of' => $command->count,
                'at' => $this->clock->now()->format(\DATE_ATOM),
            ]);
        }
        $this->publisher->publish($command->topic, 'smoke_complete', ['count' => $command->count]);
    }
}
