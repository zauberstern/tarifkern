<?php

declare(strict_types=1);

namespace App\Simulator;

use App\Domain\Pricing\PremiumTax;
use App\Domain\Pricing\TaxRegime;
use App\Domain\Shared\Cents;

/**
 * The four answer formats the fictional carriers speak.
 */
final class Wire
{
    public const array FORMAT_OF = [
        'nordlicht' => 'flat', 'elbkiesel' => 'flat', 'mainbogen' => 'flat',
        'alpenglimmer' => 'compact', 'hafenlotse' => 'compact',
        'kranichfeld' => 'decimal',
        'fichtenmoor' => 'xml', 'silberdistel' => 'xml',
    ];

    /**
     * @param array<string, array{base: int, steps: list<array{string, int}>, net: int}> $offers   by tariff id
     * @param array<string, string>                                                      $declined tariff id → reason
     *
     * @return array{string, string} content type and body
     */
    public static function render(string $format, array $offers, array $declined, TaxRegime $regime): array
    {
        $gross = static fn (int $net): int => PremiumTax::of(Cents::of($net), $regime)->gross->value;
        $euro = static fn (int $cents): string => \sprintf('%d.%02d', intdiv($cents, 100), $cents % 100);
        $factor = static fn (int $bp): string => \sprintf('%d.%04d', intdiv($bp, 10_000), $bp % 10_000);

        if ('xml' === $format) {
            $xml = new \SimpleXMLElement('<Angebote/>');
            foreach ($offers as $tariffId => $offer) {
                $node = $xml->addChild('Angebot');
                $node->addAttribute('tarif', $tariffId);
                $node->addChild('Basisbeitrag', $euro($offer['base']))->addAttribute('waehrung', 'EUR');
                foreach ($offer['steps'] as [$code, $bp]) {
                    $node->addChild('Faktor', $factor($bp))->addAttribute('art', $code);
                }
                $node->addChild('Nettobeitrag', $euro($offer['net']))->addAttribute('waehrung', 'EUR');
            }
            foreach ($declined as $tariffId => $reason) {
                $node = $xml->addChild('Ablehnung');
                $node->addAttribute('tarif', $tariffId);
                $node->addAttribute('grund', $reason);
            }

            return ['application/xml', (string) $xml->asXML()];
        }

        $body = match ($format) {
            'flat' => [
                'offers' => array_map(static fn (string $id, array $o): array => [
                    'tariffId' => $id,
                    'baseCents' => $o['base'],
                    'steps' => array_map(static fn (array $s): array => ['code' => $s[0], 'factorBp' => $s[1]], $o['steps']),
                    'netCents' => $o['net'],
                    'grossCents' => $gross($o['net']),
                ], array_keys($offers), $offers),
                'declined' => array_map(static fn (string $id, string $reason): array => ['tariffId' => $id, 'reason' => $reason], array_keys($declined), $declined),
            ],
            'compact' => [
                'q' => array_map(static fn (array $o): array => ['b' => $o['base'], 'f' => $o['steps'], 'n' => $o['net']], $offers) ?: new \stdClass(),
                'x' => $declined ?: new \stdClass(),
            ],
            'decimal' => ['result' => [
                'products' => array_map(static fn (string $id, array $o): array => [
                    'product' => $id,
                    'premium' => ['base' => $euro($o['base']), 'net' => $euro($o['net']), 'gross' => $euro($gross($o['net']))],
                    'factors' => array_map(static fn (array $s): array => ['name' => $s[0], 'value' => $factor($s[1])], $o['steps']),
                ], array_keys($offers), $offers),
                'rejections' => array_map(static fn (string $id, string $reason): array => ['product' => $id, 'why' => $reason], array_keys($declined), $declined),
            ]],
            default => throw new \InvalidArgumentException('Unknown wire format.'),
        };

        return ['application/json', json_encode($body, \JSON_THROW_ON_ERROR)];
    }
}
