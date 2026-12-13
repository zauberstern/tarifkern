<?php

declare(strict_types=1);

namespace App\Infrastructure\Insurer;

/**
 * Reads one carrier wire format into the neutral shape ReplyAssembler checks.
 */
interface WireFormat
{
    /**
     * @return array{offers: list<array{tariffId: mixed, base: mixed, steps: mixed, net: mixed, gross: mixed}>, declined: list<array{tariffId: mixed, reason: mixed}>}
     *
     * @throws MalformedReply
     */
    public function decode(string $body): array;
}
