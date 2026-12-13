<?php

declare(strict_types=1);

namespace App\Infrastructure\Insurer;

/**
 * {"offers":[{"tariffId","baseCents","steps":[{"code","factorBp"}],"netCents","grossCents"}],"declined":[{"tariffId","reason"}]}.
 */
final class FlatJsonFormat implements WireFormat
{
    public function decode(string $body): array
    {
        $root = Json::object($body);
        $offers = [];
        foreach (Json::list($root['offers'] ?? null) as $offer) {
            $offer = Json::map($offer);
            $steps = [];
            foreach (Json::list($offer['steps'] ?? null) as $step) {
                $step = Json::map($step);
                $steps[] = [$step['code'] ?? null, $step['factorBp'] ?? null];
            }
            $offers[] = ['tariffId' => $offer['tariffId'] ?? null, 'base' => $offer['baseCents'] ?? null, 'steps' => $steps, 'net' => $offer['netCents'] ?? null, 'gross' => $offer['grossCents'] ?? null];
        }
        $declined = [];
        foreach (Json::list($root['declined'] ?? []) as $entry) {
            $entry = Json::map($entry);
            $declined[] = ['tariffId' => $entry['tariffId'] ?? null, 'reason' => $entry['reason'] ?? null];
        }

        return ['offers' => $offers, 'declined' => $declined];
    }
}
