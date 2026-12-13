<?php

declare(strict_types=1);

namespace App\Presentation\Http;

use App\Application\Health\GetHealth;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final readonly class HealthController
{
    #[Route('/api/v1/health/live', methods: ['GET'])]
    public function live(): JsonResponse
    {
        return new JsonResponse(['status' => 'ok']);
    }

    #[Route('/api/v1/health', methods: ['GET'])]
    public function ready(GetHealth $getHealth): JsonResponse
    {
        $report = $getHealth();

        return new JsonResponse(
            [
                'healthy' => $report->isHealthy(),
                'probes' => $report->probes,
                'checkedAt' => $report->checkedAt->format(\DATE_ATOM),
            ],
            $report->isHealthy() ? Response::HTTP_OK : Response::HTTP_SERVICE_UNAVAILABLE,
        );
    }
}
