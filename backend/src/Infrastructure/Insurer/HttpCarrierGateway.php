<?php

declare(strict_types=1);

namespace App\Infrastructure\Insurer;

use App\Application\Chaos\ChaosProfile;
use App\Application\Chaos\ChaosSwitchboard;
use App\Application\QuoteSearch\CarrierFailed;
use App\Application\QuoteSearch\CarrierGateway;
use App\Application\QuoteSearch\Degradation;
use App\Domain\Pricing\RiskProfile;
use App\Domain\Pricing\TariffSpec;
use App\Infrastructure\Valkey\CarrierReplyCache;
use App\Infrastructure\Valkey\CircuitBreaker;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface as HttpClientException;
use Symfony\Contracts\HttpClient\HttpClientInterface;
use Symfony\Contracts\HttpClient\ResponseInterface;

/**
 * All carriers are asked at once on one event loop. Whatever has not
 * answered when the time budget ends is cancelled and reported as timed out.
 * A carrier under a visitor's chaos switch gets the mode in a header and
 * stays out of the shared reply cache and circuit breaker.
 */
final readonly class HttpCarrierGateway implements CarrierGateway
{
    private const float BUDGET_SECONDS = 2.5;

    public function __construct(
        private HttpClientInterface $client,
        private CircuitBreaker $breaker,
        private CarrierReplyCache $cache,
        private string $carriersUrl,
    ) {
    }

    public function quoteAll(RiskProfile $risk, array $tariffsByCarrier, ChaosProfile $chaos): iterable
    {
        $riskKey = $risk->canonicalKey();
        $pending = [];
        $responses = [];

        foreach ($tariffsByCarrier as $carrier => $tariffs) {
            $mode = $chaos->modeFor($carrier);
            $cached = null === $mode ? $this->cache->get($carrier, $riskKey) : null;
            if (null !== $cached) {
                try {
                    yield ReplyAssembler::assemble(CarrierDirectory::formatOf($carrier)->decode($cached), $tariffs);
                    continue;
                } catch (MalformedReply) {
                    // A cache entry from an older format: ask the carrier again.
                }
            }
            if (null === $mode && !$this->breaker->allow($carrier)) {
                yield [new CarrierFailed($carrier, Degradation::CircuitOpen)];
                continue;
            }
            $pending[$carrier] = $tariffs;
            $responses[] = $this->client->request('POST', "{$this->carriersUrl}/sim/{$carrier}/quote", [
                'json' => ['risk' => $risk->toPayload(), 'tariffs' => array_map(static fn (TariffSpec $t): string => $t->tariffId, $tariffs)],
                'headers' => null === $mode ? [] : [ChaosSwitchboard::HEADER => $mode],
                'timeout' => self::BUDGET_SECONDS,
                'max_duration' => self::BUDGET_SECONDS + 0.5,
                'user_data' => $carrier,
            ]);
        }

        // The idle timeout is per response: one that stays silent for the whole budget gets a timeout
        // chunk and is cancelled, while the others' chunks keep arriving. The deadline also catches a
        // carrier that trickles bytes to stay "active".
        $deadline = hrtime(true) + (int) (self::BUDGET_SECONDS * 1e9);
        foreach ($this->client->stream($responses, self::BUDGET_SECONDS) as $response => $chunk) {
            $carrier = self::carrierOf($response);
            if (!isset($pending[$carrier])) {
                continue;
            }
            try {
                if ($chunk->isTimeout() || hrtime(true) > $deadline) {
                    $response->cancel();
                    $outcome = Degradation::TimedOut;
                } elseif ($chunk->isFirst()) {
                    // Reading the status here keeps the client from throwing on 4xx/5xx later.
                    $response->getStatusCode();
                    continue;
                } elseif (!$chunk->isLast()) {
                    continue;
                } elseif (200 !== $response->getStatusCode()) {
                    $outcome = Degradation::Unavailable;
                } else {
                    $body = $response->getContent(false);
                    $outcomes = ReplyAssembler::assemble(CarrierDirectory::formatOf($carrier)->decode($body), $pending[$carrier]);
                    if (null === $chaos->modeFor($carrier)) {
                        $this->cache->put($carrier, $riskKey, $body);
                        $this->breaker->recordSuccess($carrier);
                    }
                    unset($pending[$carrier]);
                    yield $outcomes;
                    continue;
                }
            } catch (MalformedReply) {
                $outcome = Degradation::SchemaRejected;
            } catch (HttpClientException) {
                $outcome = hrtime(true) >= $deadline ? Degradation::TimedOut : Degradation::Unavailable;
            }

            unset($pending[$carrier]);
            if (null === $chaos->modeFor($carrier)) {
                $this->breaker->recordFailure($carrier);
            }
            yield [new CarrierFailed($carrier, $outcome)];
        }
    }

    public function reject(string $carrierCode, RiskProfile $risk): void
    {
        $this->cache->forget($carrierCode, $risk->canonicalKey());
        $this->breaker->recordFailure($carrierCode);
    }

    private static function carrierOf(ResponseInterface $response): string
    {
        $carrier = $response->getInfo('user_data');

        return \is_string($carrier) ? $carrier : '';
    }
}
