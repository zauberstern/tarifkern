<?php

declare(strict_types=1);

namespace App\Infrastructure\Insurer;

/**
 * Which wire format each carrier speaks. One adapter per format, not per carrier.
 */
final class CarrierDirectory
{
    private const array FORMATS = [
        'nordlicht' => FlatJsonFormat::class,
        'elbkiesel' => FlatJsonFormat::class,
        'mainbogen' => FlatJsonFormat::class,
        'alpenglimmer' => CompactJsonFormat::class,
        'hafenlotse' => CompactJsonFormat::class,
        'kranichfeld' => DecimalJsonFormat::class,
        'fichtenmoor' => XmlFormat::class,
        'silberdistel' => XmlFormat::class,
    ];

    public static function knows(string $carrierCode): bool
    {
        return isset(self::FORMATS[$carrierCode]);
    }

    public static function formatOf(string $carrierCode): WireFormat
    {
        $class = self::FORMATS[$carrierCode] ?? throw new \InvalidArgumentException("No wire format registered for carrier {$carrierCode}.");

        return new $class();
    }
}
