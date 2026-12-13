<?php

declare(strict_types=1);

namespace App\Infrastructure\Insurer;

/**
 * Amounts as euro strings, factors as decimal strings:
 * {"result":{"products":[{"product","premium":{"base":"90.00","net":"90.40","gross":"107.58"},"factors":[{"name","value":"1.0800"}]}],"rejections":[{"product","why"}]}}.
 */
final class DecimalJsonFormat implements WireFormat
{
    public function decode(string $body): array
    {
        $result = Json::map(Json::object($body)['result'] ?? null);
        $offers = [];
        foreach (Json::list($result['products'] ?? null) as $product) {
            $product = Json::map($product);
            $premium = Json::map($product['premium'] ?? null);
            $steps = [];
            foreach (Json::list($product['factors'] ?? null) as $factor) {
                $factor = Json::map($factor);
                $steps[] = [$factor['name'] ?? null, Decimal::toScaled($factor['value'] ?? null, 4)];
            }
            $offers[] = [
                'tariffId' => $product['product'] ?? null,
                'base' => Decimal::toScaled($premium['base'] ?? null, 2),
                'steps' => $steps,
                'net' => Decimal::toScaled($premium['net'] ?? null, 2),
                'gross' => Decimal::toScaled($premium['gross'] ?? null, 2),
            ];
        }
        $declined = [];
        foreach (Json::list($result['rejections'] ?? []) as $entry) {
            $entry = Json::map($entry);
            $declined[] = ['tariffId' => $entry['product'] ?? null, 'reason' => $entry['why'] ?? null];
        }

        return ['offers' => $offers, 'declined' => $declined];
    }
}
