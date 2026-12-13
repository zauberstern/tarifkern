<?php

declare(strict_types=1);

namespace App\Infrastructure\Mercure;

use App\Application\Smoke\EventPublisher;
use Symfony\Component\Mercure\HubInterface;
use Symfony\Component\Mercure\Update;

final readonly class MercureEventPublisher implements EventPublisher
{
    public function __construct(private HubInterface $hub)
    {
    }

    public function publish(string $topic, string $type, array $data): void
    {
        $this->hub->publish(new Update(
            topics: $topic,
            data: json_encode($data, \JSON_THROW_ON_ERROR),
            type: $type,
        ));
    }
}
