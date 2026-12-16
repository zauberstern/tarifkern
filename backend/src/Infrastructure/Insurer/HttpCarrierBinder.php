<?php

declare(strict_types=1);

namespace App\Infrastructure\Insurer;

use App\Application\Binding\CarrierBinder;
use App\Application\Binding\CarrierUnavailable;
use App\Application\Chaos\ChaosSwitchboard;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface as HttpClientException;
use Symfony\Contracts\HttpClient\HttpClientInterface;

final readonly class HttpCarrierBinder implements CarrierBinder
{
    private const float BUDGET_SECONDS = 2.5;

    public function __construct(private HttpClientInterface $client, private string $carriersUrl)
    {
    }

    public function bind(string $carrierCode, string $attemptId, string $tariffId, ?string $chaosMode): string
    {
        $reply = $this->post($carrierCode, 'bind', ['attemptId' => $attemptId, 'tariffId' => $tariffId], $chaosMode);
        try {
            $reference = Json::object($reply)['reference'] ?? null;
        } catch (MalformedReply) {
            $reference = null;
        }
        if (!\is_string($reference) || 1 !== preg_match('/^[A-Z0-9-]{6,40}$/D', $reference)) {
            throw new CarrierUnavailable("{$carrierCode} sent no usable contract reference.");
        }

        return $reference;
    }

    public function cancel(string $carrierCode, string $carrierReference): void
    {
        $this->post($carrierCode, 'cancel', ['reference' => $carrierReference], null);
    }

    /**
     * @param array<string, string> $body
     */
    private function post(string $carrierCode, string $action, array $body, ?string $chaosMode): string
    {
        try {
            $response = $this->client->request('POST', "{$this->carriersUrl}/sim/{$carrierCode}/{$action}", [
                'json' => $body,
                'headers' => null === $chaosMode ? [] : [ChaosSwitchboard::HEADER => $chaosMode],
                'timeout' => self::BUDGET_SECONDS,
                'max_duration' => self::BUDGET_SECONDS,
            ]);
            if (200 !== $response->getStatusCode()) {
                throw new CarrierUnavailable("{$carrierCode} answered {$response->getStatusCode()}.");
            }

            return $response->getContent(false);
        } catch (HttpClientException $failure) {
            throw new CarrierUnavailable("{$carrierCode} could not be reached.", previous: $failure);
        }
    }
}
