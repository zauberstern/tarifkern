<?php

declare(strict_types=1);

namespace App\Presentation\Http;

use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\IpUtils;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\Exception\TooManyRequestsHttpException;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;

/**
 * Every API call that changes something is limited per client address
 * (sliding window, config/packages/rate_limiter.yaml): binds and erasure
 * tightest, searches and chaos switches next, the rest (advisory events,
 * clause verdicts) loosest. A search with the caller's fault switches on
 * also counts against a much tighter budget of its own: it holds carrier
 * threads for the whole time budget. Reads are free. Behind the TLS edge the client
 * address is the forwarded one (framework.trusted_proxies).
 *
 * RATE_LIMIT_EXEMPT lists address ranges that are never limited: everything
 * on the dev stack and on local runs of the production stack (e2e, k6),
 * where Docker Desktop can show host traffic from any address. The server
 * never sets it.
 */
final readonly class RateLimitGate
{
    /** @var list<string> */
    private array $exempt;

    public function __construct(
        private RateLimiterFactoryInterface $bindLimiter,
        private RateLimiterFactoryInterface $searchLimiter,
        private RateLimiterFactoryInterface $writeLimiter,
        private RateLimiterFactoryInterface $chaosSearchLimiter,
        private VisitorChaos $chaos,
        #[\SensitiveParameter] private string $keySecret,
        string $exempt,
    ) {
        $this->exempt = array_values(array_filter(array_map(trim(...), explode(',', $exempt)), static fn (string $range): bool => '' !== $range));
    }

    #[AsEventListener]
    public function onRequest(RequestEvent $event): void
    {
        $request = $event->getRequest();
        $path = $request->getPathInfo();
        if (!$event->isMainRequest() || $request->isMethodSafe() || !str_starts_with($path, '/api/v1/')) {
            return;
        }
        $client = $request->getClientIp() ?? '';
        if ([] !== $this->exempt && IpUtils::checkIp($client, $this->exempt)) {
            return;
        }

        $limiters = match (true) {
            '/api/v1/bindings' === $path, '/api/v1/wallet/person' === $path => [$this->bindLimiter],
            '/api/v1/quotes/searches' === $path => $this->chaos->profileOf($request)->isEmpty()
                ? [$this->searchLimiter]
                : [$this->searchLimiter, $this->chaosSearchLimiter],
            str_starts_with($path, '/api/v1/chaos/') => [$this->searchLimiter],
            default => [$this->writeLimiter],
        };
        // Personal data stays out of Valkey keys: the address is only ever stored as a keyed hash.
        $key = hash_hmac('sha256', $client, $this->keySecret);
        foreach ($limiters as $limiter) {
            $limit = $limiter->create($key)->consume();
            if (!$limit->isAccepted()) {
                $wait = max(1, $limit->getRetryAfter()->getTimestamp() - time());
                throw new TooManyRequestsHttpException($wait, "Too many requests from this address; try again in {$wait} s.");
            }
        }
    }
}
