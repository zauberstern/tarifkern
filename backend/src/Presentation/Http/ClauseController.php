<?php

declare(strict_types=1);

namespace App\Presentation\Http;

use App\Application\Advisory\AdvisoryRecord;
use App\Application\Clauses\AssessClaim;
use App\Application\Clauses\AssessScenarios;
use App\Application\Clauses\SearchClauses;
use App\Application\Shared\Failure;
use Symfony\Component\HttpFoundation\Exception\JsonException;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

final readonly class ClauseController
{
    /**
     * Decides a described claim under one tariff. POST because the facts are a
     * body. With an Advisory-Session header the verdict goes on that record.
     */
    #[Route('/api/v1/tariffs/{tariffId}/verdicts', methods: ['POST'], requirements: ['tariffId' => '[a-z0-9-]{1,80}'])]
    public function verdict(string $tariffId, Request $request, AssessClaim $assess, AdvisoryRecord $record): JsonResponse
    {
        try {
            $body = $request->toArray();
        } catch (JsonException) {
            throw Failure::invalid('INVALID_CLAIM_FACTS', 'The request body must be a JSON object.');
        }
        $verdict = $assess($tariffId, $body);
        $record->noteVerdict($request->headers->get(AdvisoryController::SESSION_HEADER), AssessClaim::summary($verdict));

        return new JsonResponse($verdict, headers: ['Cache-Control' => 'no-store']);
    }

    /**
     * The same claims under up to 24 tariffs, for the house view. Nothing goes on the
     * advisory record: what the person opens is recorded through the single verdict.
     * Registered before the single route so "verdicts:batch" is never taken for a tariff id.
     */
    #[Route('/api/v1/tariffs/verdicts:batch', methods: ['POST'], priority: 1)]
    public function verdicts(Request $request, AssessScenarios $assess): JsonResponse
    {
        try {
            $body = $request->toArray();
        } catch (JsonException) {
            throw Failure::invalid('INVALID_SCENARIO_BATCH', 'The request body must be a JSON object.');
        }

        return new JsonResponse($assess($body), headers: ['Cache-Control' => 'no-store']);
    }

    #[Route('/api/v1/clauses', methods: ['GET'])]
    public function search(Request $request, SearchClauses $clauses): JsonResponse
    {
        $tariff = $request->query->getString('tariff');

        return new JsonResponse(
            $clauses->search($request->query->getString('line'), '' === $tariff ? null : $tariff, $request->query->getString('q')),
            headers: ['Cache-Control' => 'public, max-age=300'],
        );
    }

    #[Route('/api/v1/clauses/{clauseId}/related', methods: ['GET'], requirements: ['clauseId' => '[A-Za-z0-9_:.-]{1,120}'])]
    public function related(string $clauseId, SearchClauses $clauses): JsonResponse
    {
        return new JsonResponse($clauses->related($clauseId), headers: ['Cache-Control' => 'public, max-age=300']);
    }
}
