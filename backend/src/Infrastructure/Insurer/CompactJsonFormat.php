<?php

declare(strict_types=1);

namespace App\Infrastructure\Insurer;

/**
 * {"q":{"<tariffId>":{"b":9000,"f":[["rain_class",10800]],"n":9040}},"x":{"<tariffId>":"reason"}}. No gross.
 */
final class CompactJsonFormat implements WireFormat
{
    public function decode(string $body): array
    {
        $root = Json::object($body);
        $offers = [];
        foreach (Json::map($root['q'] ?? null) as $tariffId => $offer) {
            $offer = Json::map($offer);
            $steps = [];
            foreach (Json::list($offer['f'] ?? null) as $pair) {
                $pair = Json::list($pair);
                $steps[] = [$pair[0] ?? null, $pair[1] ?? null];
            }
            $offers[] = ['tariffId' => (string) $tariffId, 'base' => $offer['b'] ?? null, 'steps' => $steps, 'net' => $offer['n'] ?? null, 'gross' => null];
        }
        $declined = [];
        foreach (Json::map($root['x'] ?? []) as $tariffId => $reason) {
            $declined[] = ['tariffId' => (string) $tariffId, 'reason' => $reason];
        }

        return ['offers' => $offers, 'declined' => $declined];
    }
}
