<?php

declare(strict_types=1);

namespace App\Presentation\Http;

use App\Application\Advisory\AdvisoryRecord;
use App\Application\Binding\Wallet;
use App\Application\QuoteSearch\QuoteEventLog;
use App\Application\QuoteSearch\SearchEvents;
use App\Application\QuoteSearch\StartQuoteSearch;
use App\Application\Shared\Failure;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Exception\JsonException;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Mercure\Authorization;
use Symfony\Component\Mercure\Jwt\Grant;
use Symfony\Component\Routing\Attribute\Route;

final readonly class QuoteSearchController
{
    private const int SUBSCRIBER_SECONDS = 600;

    public function __construct(
        private Authorization $authorization,
        #[Autowire(env: 'MERCURE_PUBLIC_PATH')] private string $hubPath,
    ) {
    }

    /**
     * Starts (or joins) the search for a risk profile and returns at once.
     * The response carries a cookie that lets this browser subscribe to this
     * search's topic and nothing else. Quotes arrive as events; the event
     * log at `eventsUrl` holds the same events for late joiners (ADR 0009).
     * The caller's own fault switches (if any) travel with the search.
     */
    #[Route('/api/v1/quotes/searches', methods: ['POST'])]
    public function start(Request $request, StartQuoteSearch $start, Wallet $wallet, AdvisoryRecord $advisory, VisitorChaos $chaos): JsonResponse
    {
        try {
            $input = $request->toArray();
        } catch (JsonException) {
            throw Failure::invalid('INVALID_RISK_PROFILE', 'The request body must be a JSON object.');
        }
        $search = $start($input, $chaos->profileOf($request));
        $advisory->noteRiskIntake($request->headers->get(AdvisoryController::SESSION_HEADER), $search->searchId, $search->risk);

        // A browser that already has a wallet keeps hearing about its contracts.
        $walletTopic = $wallet->topicFor($request->cookies->getString(BindingController::WALLET_COOKIE) ?: null);
        $this->authorization->setCookie(
            $request,
            [new Grant([Grant::ACTION_SUBSCRIBE], null === $walletTopic ? [$search->topic] : [$search->topic, $walletTopic])],
            additionalClaims: ['exp' => new \DateTimeImmutable('+'.self::SUBSCRIBER_SECONDS.' seconds')],
        );

        return new JsonResponse(
            [
                'searchId' => $search->searchId,
                'topic' => $search->topic,
                'hub' => $this->hubPath,
                'eventsUrl' => "/api/v1/quotes/searches/{$search->searchId}/events",
                'complete' => $search->complete,
            ],
            $search->complete ? Response::HTTP_OK : Response::HTTP_ACCEPTED,
        );
    }

    #[Route('/api/v1/quotes/searches/{searchId}/events', methods: ['GET'], requirements: ['searchId' => '[0-9a-f]{64}'])]
    public function events(string $searchId, Request $request, QuoteEventLog $log): JsonResponse
    {
        // "complete" describes the search, not the slice: it stays true for a reader who already has every event.
        $all = $log->read($searchId);

        return new JsonResponse(
            ['events' => \array_slice($all, max(0, $request->query->getInt('after'))), 'complete' => SearchEvents::isComplete($all)],
            headers: ['Cache-Control' => 'no-store'],
        );
    }
}
