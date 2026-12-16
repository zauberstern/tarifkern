<?php

declare(strict_types=1);

namespace App\Application\Shared;

/**
 * A request the application refuses, with a stable machine-readable code.
 * The HTTP layer turns it into an RFC 9457 problem document.
 */
final class Failure extends \RuntimeException
{
    private function __construct(
        public readonly FailureKind $kind,
        public readonly string $errorCode,
        string $detail,
    ) {
        parent::__construct($detail);
    }

    public static function invalid(string $errorCode, string $detail): self
    {
        return new self(FailureKind::Invalid, $errorCode, $detail);
    }

    public static function conflict(string $errorCode, string $detail): self
    {
        return new self(FailureKind::Conflict, $errorCode, $detail);
    }

    /**
     * Refused for now, not for good: the same request may succeed in a few seconds.
     */
    public static function busy(string $errorCode, string $detail): self
    {
        return new self(FailureKind::Busy, $errorCode, $detail);
    }

    public static function notFound(string $errorCode, string $detail): self
    {
        return new self(FailureKind::NotFound, $errorCode, $detail);
    }
}
