<?php

declare(strict_types=1);

namespace App\Presentation\Http;

use App\Application\Advisory\AdvisoryRecord;
use App\Application\Shared\Failure;
use Symfony\Component\HttpFoundation\Exception\JsonException;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final readonly class AdvisoryController
{
    /** A random UUID the browser makes up per comparison; it names nobody. */
    public const string SESSION_HEADER = 'Advisory-Session';

    /**
     * Adds a step the browser observed (a warning shown, a result seen) to
     * the session's hash chain.
     */
    #[Route('/api/v1/advisory/events', methods: ['POST'])]
    public function report(Request $request, AdvisoryRecord $record): JsonResponse
    {
        try {
            $body = $request->toArray();
        } catch (JsonException) {
            throw Failure::invalid('INVALID_ADVISORY_EVENT', 'The request body must be a JSON object.');
        }
        $event = $record->report(
            $request->headers->get(self::SESSION_HEADER) ?? '',
            \is_string($body['type'] ?? null) ? $body['type'] : '',
            \is_array($body['data'] ?? null) ? $body['data'] : [],
        );

        return new JsonResponse($event->toPayload(), Response::HTTP_CREATED, ['Cache-Control' => 'no-store']);
    }

    /**
     * The whole record of a session. The browser checks the chain itself;
     * `brokenAt` is the server's own check.
     */
    #[Route('/api/v1/advisory/{sessionId}/receipt', methods: ['GET'])]
    public function receipt(string $sessionId, AdvisoryRecord $record): JsonResponse
    {
        return new JsonResponse($record->receipt($sessionId), headers: ['Cache-Control' => 'no-store']);
    }
}
