<?php

declare(strict_types=1);

namespace App\Infrastructure\Insurer;

/**
 * <Angebote><Angebot tarif="…"><Basisbeitrag>90.00</Basisbeitrag><Faktor art="rain_class">1.0800</Faktor>
 * <Nettobeitrag>90.40</Nettobeitrag></Angebot><Ablehnung tarif="…" grund="…"/></Angebote>.
 *
 * Documents with a DOCTYPE are refused, and the parser never touches the network.
 */
final class XmlFormat implements WireFormat
{
    public function decode(string $body): array
    {
        if (false !== stripos($body, '<!DOCTYPE') || false !== stripos($body, '<!ENTITY')) {
            throw new MalformedReply('XML with a document type is refused.');
        }
        $previous = libxml_use_internal_errors(true);
        try {
            $root = simplexml_load_string($body, \SimpleXMLElement::class, \LIBXML_NONET);
        } finally {
            libxml_clear_errors();
            libxml_use_internal_errors($previous);
        }
        if (false === $root || 'Angebote' !== $root->getName()) {
            throw new MalformedReply('Not an Angebote document.');
        }

        $offers = [];
        foreach ($root->Angebot as $offer) {
            $steps = [];
            foreach ($offer->Faktor as $factor) {
                $steps[] = [(string) $factor['art'], Decimal::toScaled((string) $factor, 4)];
            }
            $offers[] = [
                'tariffId' => (string) $offer['tarif'],
                'base' => Decimal::toScaled((string) $offer->Basisbeitrag, 2),
                'steps' => $steps,
                'net' => Decimal::toScaled((string) $offer->Nettobeitrag, 2),
                'gross' => null,
            ];
        }
        $declined = [];
        foreach ($root->Ablehnung as $entry) {
            $declined[] = ['tariffId' => (string) $entry['tarif'], 'reason' => (string) $entry['grund']];
        }

        return ['offers' => $offers, 'declined' => $declined];
    }
}
