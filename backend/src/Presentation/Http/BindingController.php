<?php

declare(strict_types=1);

namespace App\Presentation\Http;

use App\Application\Binding\BindingReceipt;
use App\Application\Binding\BindPolicy;
use App\Application\Binding\Wallet;
use App\Application\Shared\Failure;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Exception\JsonException;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Mercure\Authorization;
use Symfony\Component\Mercure\Jwt\Grant;
use Symfony\Component\Routing\Attribute\Route;

final readonly class BindingController
{
    public const string WALLET_COOKIE = 'tk_wallet';
    private const int WALLET_DAYS = 400;
    private const int SUBSCRIBER_SECONDS = 600;

    public function __construct(
        private Authorization $authorization,
        #[Autowire(env: 'MERCURE_PUBLIC_PATH')] private string $hubPath,
    ) {
    }

    /**
     * Takes out the quoted contract. Safe to send twice: the same
     * Idempotency-Key with the same body returns the first result.
     */
    #[Route('/api/v1/bindings', methods: ['POST'])]
    public function bind(Request $request, BindPolicy $bind, VisitorChaos $chaos): JsonResponse
    {
        try {
            $body = $request->toArray();
        } catch (JsonException) {
            throw Failure::invalid('INVALID_BINDING_REQUEST', 'The request body must be a JSON object.');
        }
        $chaosVisitor = $chaos->profileOf($request)->isEmpty() ? null : $chaos->visitorOf($request);
        $receipt = $bind($request->headers->get('Idempotency-Key') ?? '', $body, self::walletToken($request), $chaosVisitor);

        $response = new JsonResponse(
            [
                'attemptId' => $receipt->attemptId,
                'status' => $receipt->status,
                'failureReason' => $receipt->failureReason,
                'policyNumber' => $receipt->policyNumber,
                'topic' => $receipt->walletTopic,
                'hub' => $this->hubPath,
            ],
            $receipt->replayed ? Response::HTTP_OK : Response::HTTP_ACCEPTED,
            ['Cache-Control' => 'no-store'],
        );
        $this->rememberWallet($request, $response, $receipt);

        return $response;
    }

    #[Route('/api/v1/wallet', methods: ['GET'])]
    public function wallet(Request $request, Wallet $wallet): JsonResponse
    {
        $token = self::walletToken($request);
        $topic = $wallet->topicFor($token);
        if (null !== $topic) {
            $this->allowSubscription($request, $topic);
        }

        return new JsonResponse(
            $wallet->contents($token) + ['topic' => $topic, 'hub' => $this->hubPath],
            headers: ['Cache-Control' => 'no-store'],
        );
    }

    /**
     * Erases the person (Art. 17 GDPR). Contracts stay in the wallet, without a name.
     */
    #[Route('/api/v1/wallet/person', methods: ['DELETE'])]
    public function erasePerson(Request $request, Wallet $wallet): Response
    {
        $wallet->erasePerson(self::walletToken($request));

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    private static function walletToken(Request $request): ?string
    {
        $token = $request->cookies->getString(self::WALLET_COOKIE);

        return '' === $token ? null : $token;
    }

    private function rememberWallet(Request $request, Response $response, BindingReceipt $receipt): void
    {
        // Script on the page never sees the wallet token, and other sites cannot send it.
        $response->headers->setCookie(Cookie::create(
            self::WALLET_COOKIE,
            $receipt->walletToken,
            new \DateTimeImmutable('+'.self::WALLET_DAYS.' days'),
            '/api/v1',
            secure: $request->isSecure(),
            httpOnly: true,
            sameSite: Cookie::SAMESITE_STRICT,
        ));
        $this->allowSubscription($request, $receipt->walletTopic);
    }

    private function allowSubscription(Request $request, string $topic): void
    {
        $this->authorization->setCookie(
            $request,
            [new Grant([Grant::ACTION_SUBSCRIBE], [$topic])],
            additionalClaims: ['exp' => new \DateTimeImmutable('+'.self::SUBSCRIBER_SECONDS.' seconds')],
        );
    }
}
