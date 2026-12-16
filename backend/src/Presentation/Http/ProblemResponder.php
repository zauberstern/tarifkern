<?php

declare(strict_types=1);

namespace App\Presentation\Http;

use App\Application\Shared\Failure;
use App\Application\Shared\FailureKind;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Event\ExceptionEvent;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\Exception\TooManyRequestsHttpException;

/**
 * Every refused request leaves as an RFC 9457 problem document. Anything
 * unexpected becomes a 500 without detail; the message stays in the log.
 */
final readonly class ProblemResponder
{
    #[AsEventListener]
    public function onException(ExceptionEvent $event): void
    {
        $error = $event->getThrowable();

        [$status, $code, $detail] = match (true) {
            $error instanceof Failure => [
                match ($error->kind) {
                    FailureKind::Invalid => 422,
                    FailureKind::Conflict => 409,
                    FailureKind::NotFound => 404,
                },
                $error->errorCode,
                $error->getMessage(),
            ],
            $error instanceof TooManyRequestsHttpException => [429, 'RATE_LIMITED', $error->getMessage()],
            $error instanceof HttpExceptionInterface && $error->getStatusCode() < 500 => [
                $error->getStatusCode(),
                'HTTP_'.$error->getStatusCode(),
                '',
            ],
            default => [500, 'INTERNAL_ERROR', ''],
        };

        $event->setResponse(new JsonResponse(
            ['type' => 'about:blank', 'title' => $code, 'status' => $status, 'errorCode' => $code, 'detail' => $detail],
            $status,
            // Retry-After of a 429, Allow of a 405: the exception's own headers still go out.
            ['Content-Type' => 'application/problem+json'] + ($error instanceof HttpExceptionInterface ? $error->getHeaders() : []),
        ));
    }
}
