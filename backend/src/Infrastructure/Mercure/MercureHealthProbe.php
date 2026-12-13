<?php

declare(strict_types=1);

namespace App\Infrastructure\Mercure;

use App\Application\Health\HealthProbe;
use Symfony\Component\Mercure\Exception\ExceptionInterface;
use Symfony\Component\Mercure\HubInterface;
use Symfony\Component\Mercure\Update;

final readonly class MercureHealthProbe implements HealthProbe
{
    public function __construct(private HubInterface $hub)
    {
    }

    public function name(): string
    {
        return 'mercure';
    }

    public function isHealthy(): bool
    {
        try {
            $this->hub->publish(new Update('https://tarifkern.invalid/health', '{}', private: true));

            return true;
        } catch (ExceptionInterface) {
            return false;
        }
    }
}
