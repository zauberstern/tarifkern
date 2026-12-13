<?php

declare(strict_types=1);

namespace App\Tests\Unit\Application;

use App\Application\Smoke\EmitSmokeEvents;
use App\Application\Smoke\EmitSmokeEventsHandler;
use App\Application\Smoke\EventPublisher;
use App\Domain\Shared\ClockPort;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class EmitSmokeEventsHandlerTest extends TestCase
{
    public function testPublishesNumberedEventsThenACompletionEvent(): void
    {
        $publisher = new class implements EventPublisher {
            /** @var list<array{string, string, array<string, scalar>}> */
            public array $published = [];

            public function publish(string $topic, string $type, array $data): void
            {
                $this->published[] = [$topic, $type, $data];
            }
        };
        $clock = new class implements ClockPort {
            public function now(): \DateTimeImmutable
            {
                return new \DateTimeImmutable('2026-12-13T12:00:00+00:00');
            }
        };

        (new EmitSmokeEventsHandler($publisher, $clock))(new EmitSmokeEvents('t', 2));

        self::assertSame([
            ['t', 'smoke', ['seq' => 1, 'of' => 2, 'at' => '2026-12-13T12:00:00+00:00']],
            ['t', 'smoke', ['seq' => 2, 'of' => 2, 'at' => '2026-12-13T12:00:00+00:00']],
            ['t', 'smoke_complete', ['count' => 2]],
        ], $publisher->published);
    }
}
