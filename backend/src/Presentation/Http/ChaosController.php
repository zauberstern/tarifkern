<?php

declare(strict_types=1);

namespace App\Presentation\Http;

use App\Application\Chaos\ChaosSwitchboard;
use App\Application\Shared\Failure;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Fault switches for the simulated carriers, each visitor their own (the
 * `tk_visitor` cookie). Answers 404 unless APP_CHAOS=1.
 */
final readonly class ChaosController
{
    public function __construct(
        private ChaosSwitchboard $chaos,
        private VisitorChaos $visitors,
        #[Autowire(env: 'bool:APP_CHAOS')] private bool $enabled,
    ) {
    }

    #[Route('/api/v1/chaos', methods: ['GET'])]
    public function show(Request $request): JsonResponse
    {
        $this->guard();
        $response = new JsonResponse(headers: ['Cache-Control' => 'no-store']);
        $visitor = $this->visitors->enrol($request, $response);

        return $response->setData(['modes' => ChaosSwitchboard::MODES, 'active' => (object) $this->chaos->modesFor($visitor)]);
    }

    #[Route('/api/v1/chaos/{carrier}', methods: ['PUT'], requirements: ['carrier' => '[a-z]{3,20}'])]
    public function set(string $carrier, Request $request): JsonResponse
    {
        $this->guard();
        $mode = $request->getPayload()->getString('mode');
        if (!\in_array($mode, ChaosSwitchboard::MODES, true)) {
            throw Failure::invalid('INVALID_CHAOS_MODE', 'mode must be one of: '.implode(', ', ChaosSwitchboard::MODES).'.');
        }
        $response = new JsonResponse(headers: ['Cache-Control' => 'no-store']);
        $visitor = $this->visitors->enrol($request, $response);
        $this->chaos->set($visitor, $carrier, $mode);

        return $response->setData(['modes' => ChaosSwitchboard::MODES, 'active' => (object) $this->chaos->modesFor($visitor)]);
    }

    private function guard(): void
    {
        if (!$this->enabled) {
            throw Failure::notFound('NOT_FOUND', 'Not found.');
        }
    }
}
