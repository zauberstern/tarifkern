<?php

declare(strict_types=1);

namespace App\Domain\Advisory;

use App\Domain\Shared\CanonicalJson;

/**
 * A tamper-evident record of one advisory session (INV-09).
 *
 *   hash(n) = SHA-256( hash(n-1) as 32 bytes ‖ canonical JSON of
 *             {"at","data","seq","session","type"} )
 *
 * with 32 zero bytes before the first event. Session and sequence number
 * are inside the hashed text, so an event cannot be moved to another place
 * or another session; changing, removing or reordering anything breaks
 * every hash after it.
 */
final class AdvisoryChain
{
    public const string GENESIS = '0000000000000000000000000000000000000000000000000000000000000000';

    /**
     * @param array<array-key, mixed> $data
     */
    public static function next(string $sessionId, ?AdvisoryEvent $last, AdvisoryEventType $type, array $data, \DateTimeImmutable $at): AdvisoryEvent
    {
        $seqNo = ($last->seqNo ?? 0) + 1;
        $prevHash = $last->eventHashHex ?? self::GENESIS;
        $checked = $type->checked($data);
        $when = $at->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z');

        return new AdvisoryEvent($seqNo, $type->value, $when, $checked, $prevHash, self::hash($sessionId, $seqNo, $type->value, $when, $checked, $prevHash));
    }

    /**
     * @param list<AdvisoryEvent> $events in the order they were read
     *
     * @return int|null the sequence number where the chain first fails, or null if it holds
     */
    public static function firstBreak(string $sessionId, array $events): ?int
    {
        $prevHash = self::GENESIS;
        foreach ($events as $index => $event) {
            $expectedSeq = $index + 1;
            if ($event->seqNo !== $expectedSeq || $event->prevHashHex !== $prevHash) {
                return $expectedSeq;
            }
            try {
                $hash = self::hash($sessionId, $event->seqNo, $event->type, $event->at, $event->data, $prevHash);
            } catch (\InvalidArgumentException) {
                return $expectedSeq;
            }
            if (!hash_equals($hash, $event->eventHashHex)) {
                return $expectedSeq;
            }
            $prevHash = $event->eventHashHex;
        }

        return null;
    }

    /**
     * @param array<string, mixed> $data
     */
    private static function hash(string $sessionId, int $seqNo, string $type, string $at, array $data, string $prevHashHex): string
    {
        $prev = 64 === \strlen($prevHashHex) && ctype_xdigit($prevHashHex) ? hex2bin($prevHashHex) : false;
        if (false === $prev) {
            throw new \InvalidArgumentException('A previous hash is 64 hex digits.');
        }

        return hash('sha256', $prev.CanonicalJson::encode(['at' => $at, 'data' => $data, 'seq' => $seqNo, 'session' => $sessionId, 'type' => $type]));
    }
}
