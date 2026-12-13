<?php

declare(strict_types=1);

namespace App\Presentation\Http;

use App\Application\Smoke\EmitSmokeEvents;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\Routing\Attribute\Route;

final readonly class SmokeController
{
    private const int EVENT_COUNT = 3;
    private const string TOPIC_PREFIX = 'https://tarifkern.invalid/smoke/';

    public function __construct(
        private MessageBusInterface $bus,
        #[Autowire(env: 'MERCURE_PUBLIC_PATH')] private string $hubPath,
    ) {
    }

    /**
     * The browser picks the stream id and subscribes before calling this, so no
     * event can be missed. Returns at once; a consumer publishes the events.
     * Same shape as a quote search (ADR 0001).
     */
    #[Route('/api/v1/smoke/streams', methods: ['POST'])]
    public function start(Request $request): JsonResponse
    {
        $streamId = $request->getPayload()->getString('streamId');
        if (1 !== preg_match('/\A[0-9a-f]{32}\z/', $streamId)) {
            return new JsonResponse(
                ['type' => 'about:blank', 'title' => 'Invalid stream id', 'status' => 422, 'errorCode' => 'INVALID_STREAM_ID'],
                Response::HTTP_UNPROCESSABLE_ENTITY,
                ['Content-Type' => 'application/problem+json'],
            );
        }

        $topic = self::TOPIC_PREFIX.$streamId;
        $this->bus->dispatch(new EmitSmokeEvents($topic, self::EVENT_COUNT));

        return new JsonResponse(
            ['topic' => $topic, 'hub' => $this->hubPath, 'expected' => self::EVENT_COUNT],
            Response::HTTP_ACCEPTED,
        );
    }
}
