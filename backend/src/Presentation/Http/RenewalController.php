<?php

declare(strict_types=1);

namespace App\Presentation\Http;

use App\Application\Renewal\AuditRenewal;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

final readonly class RenewalController
{
    #[Route('/api/v1/renewals/wohngebaeude', methods: ['GET'])]
    public function wohngebaeude(Request $request, AuditRenewal $audit): JsonResponse
    {
        $raw = $request->query->getString('premiumCents');
        $premium = 1 === preg_match('/^[1-9][0-9]{0,8}$/D', $raw) ? (int) $raw : null;

        return new JsonResponse($audit($premium), headers: ['Cache-Control' => 'public, max-age=3600']);
    }
}
