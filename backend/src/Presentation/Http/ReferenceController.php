<?php

declare(strict_types=1);

namespace App\Presentation\Http;

use App\Application\Reference\PlzReference;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Public reference data. Cacheable: it changes only when the seed data does.
 */
final readonly class ReferenceController
{
    #[Route('/api/v1/plz/{plz}', methods: ['GET'], requirements: ['plz' => '[0-9]{5}'])]
    public function plz(string $plz, PlzReference $reference): JsonResponse
    {
        return new JsonResponse($reference($plz), headers: ['Cache-Control' => 'public, max-age=86400']);
    }
}
