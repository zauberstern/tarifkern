<?php

declare(strict_types=1);

namespace App\Simulator;

use App\Application\Catalogue\PlzFactsProvider;
use App\Application\Catalogue\TariffCatalogue;
use App\Application\Chaos\ChaosSwitchboard;
use App\Domain\Pricing\RiskProfile;
use Symfony\Component\HttpFoundation\Exception\JsonException;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Stands in for eight insurers' quote interfaces (ADR 0010). Served only by
 * the `carriers` service; the public server does not route /sim.
 */
final readonly class CarrierEndpoint
{
    private const int SLOW_MICROSECONDS = 3_200_000;

    public function __construct(
        private TariffCatalogue $catalogue,
        private PlzFactsProvider $plzFacts,
        private ChaosSwitchboard $chaos,
    ) {
    }

    #[Route('/sim/{carrier}/quote', methods: ['POST'], requirements: ['carrier' => '[a-z]{3,20}'])]
    public function quote(string $carrier, Request $request): Response
    {
        $format = Wire::FORMAT_OF[$carrier] ?? null;
        if (null === $format) {
            return new Response('', Response::HTTP_NOT_FOUND);
        }

        $mode = $this->chaos->mode($carrier);
        if ('flaky' === $mode) {
            return new Response('upstream error', Response::HTTP_SERVICE_UNAVAILABLE);
        }
        if ('slow' === $mode) {
            usleep(self::SLOW_MICROSECONDS);
        }

        try {
            $payload = $request->toArray();
            $risk = RiskProfile::fromPayload(\is_array($payload['risk'] ?? null) ? $payload['risk'] : []);
        } catch (\InvalidArgumentException|JsonException) {
            return new Response('bad request', Response::HTTP_BAD_REQUEST);
        }
        $facts = null === $risk->plz ? null : $this->plzFacts->for($risk->plz);

        $offers = [];
        $declined = [];
        $regime = null;
        foreach (\is_array($payload['tariffs'] ?? null) ? $payload['tariffs'] : [] as $tariffId) {
            $tariff = \is_string($tariffId) ? $this->catalogue->byId($tariffId) : null;
            if (null === $tariff || $tariff->carrierCode !== $carrier || $tariff->line !== $risk->line) {
                return new Response('unknown tariff', Response::HTTP_BAD_REQUEST);
            }
            $regime = $tariff->taxRegime;
            $rated = Rating::rate($risk, $tariff, $facts);
            if (\is_string($rated)) {
                $declined[$tariff->tariffId] = $rated;
            } else {
                $offers[$tariff->tariffId] = $rated;
            }
        }
        if (null === $regime) {
            return new Response('no tariffs', Response::HTTP_BAD_REQUEST);
        }

        if ('dirty' === $mode) {
            // A carrier whose figures do not add up: one cent too much on every net premium.
            foreach ($offers as $tariffId => $offer) {
                $offers[$tariffId]['net'] = $offer['net'] + 1;
            }
        }

        [$contentType, $body] = Wire::render($format, $offers, $declined, $regime);
        if ('dirty' === $mode && 'xml' === $format) {
            $body = substr($body, 0, intdiv(\strlen($body), 2));
        }

        return new Response($body, Response::HTTP_OK, ['Content-Type' => $contentType]);
    }

    /**
     * Takes the contract. Asking twice for the same attempt gives the same
     * reference, as a real interface with a client-supplied order id would.
     */
    #[Route('/sim/{carrier}/bind', methods: ['POST'], requirements: ['carrier' => '[a-z]{3,20}'])]
    public function bind(string $carrier, Request $request): Response
    {
        $refused = $this->refusal($carrier);
        if (null !== $refused) {
            return $refused;
        }
        try {
            $attemptId = $request->toArray()['attemptId'] ?? null;
        } catch (JsonException) {
            $attemptId = null;
        }
        if (!\is_string($attemptId) || '' === $attemptId) {
            return new Response('bad request', Response::HTTP_BAD_REQUEST);
        }

        return new JsonResponse(['reference' => strtoupper(substr($carrier, 0, 3)).'-'.strtoupper(substr(hash('sha256', $carrier.'|'.$attemptId), 0, 10))]);
    }

    #[Route('/sim/{carrier}/cancel', methods: ['POST'], requirements: ['carrier' => '[a-z]{3,20}'])]
    public function cancel(string $carrier): Response
    {
        return $this->refusal($carrier) ?? new JsonResponse(['cancelled' => true]);
    }

    /**
     * An unknown carrier, or one switched to fail, answers nothing else.
     */
    private function refusal(string $carrier): ?Response
    {
        if (!isset(Wire::FORMAT_OF[$carrier])) {
            return new Response('', Response::HTTP_NOT_FOUND);
        }

        return 'flaky' === $this->chaos->mode($carrier) ? new Response('upstream error', Response::HTTP_SERVICE_UNAVAILABLE) : null;
    }
}
