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
 * Fault switches for the simulated carriers. Answers 404 unless APP_CHAOS=1.
 */
final readonly class ChaosController
{
    public function __construct(
        private ChaosSwitchboard $chaos,
        #[Autowire(env: 'bool:APP_CHAOS')] private bool $enabled,
    ) {
    }

    #[Route('/api/v1/chaos', methods: ['GET'])]
    public function show(): JsonResponse
    {
        $this->guard();

        return new JsonResponse(['modes' => ChaosSwitchboard::MODES, 'active' => (object) $this->chaos->active()]);
    }

    #[Route('/api/v1/chaos/{carrier}', methods: ['PUT'], requirements: ['carrier' => '[a-z]{3,20}'])]
    public function set(string $carrier, Request $request): JsonResponse
    {
        $this->guard();
        $mode = $request->getPayload()->getString('mode');
        if (!\in_array($mode, ChaosSwitchboard::MODES, true)) {
            throw Failure::invalid('INVALID_CHAOS_MODE', 'mode must be one of: '.implode(', ', ChaosSwitchboard::MODES).'.');
        }
        $this->chaos->set($carrier, $mode);

        return $this->show();
    }

    private function guard(): void
    {
        if (!$this->enabled) {
            throw Failure::notFound('NOT_FOUND', 'Not found.');
        }
    }
}
