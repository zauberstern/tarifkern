<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

/**
 * Coverage breadth as one number from 0 to 100 (ADR 0011): the weights of
 * the features a tariff includes. The weights of each line add up to 100.
 */
final class CoverageScore
{
    private const array WEIGHTS = [
        'hausrat' => [
            'grobe_fahrlaessigkeit' => 20,
            'elementar' => 20,
            'fahrraddiebstahl' => 15,
            'ueberspannung' => 15,
            'glasbruch' => 10,
            'aussenversicherung' => 10,
            'wertsachen_erhoeht' => 10,
        ],
        'wohngebaeude' => [
            'elementar' => 25,
            'grobe_fahrlaessigkeit' => 20,
            'ableitungsrohre' => 15,
            'photovoltaik' => 10,
            'mietausfall' => 10,
            'aufraeumkosten' => 10,
            'ueberspannung' => 10,
        ],
        'privathaftpflicht' => [
            'mietsachschaeden' => 20,
            'forderungsausfall' => 20,
            'schluesselverlust' => 15,
            'deliktunfaehige' => 15,
            'gefaelligkeit' => 10,
            'ehrenamt' => 10,
            'drohnen' => 10,
        ],
    ];

    /**
     * @param list<string> $features
     */
    public static function of(ProductLine $line, array $features): int
    {
        $weights = self::WEIGHTS[$line->value];
        $score = 0;
        foreach (array_unique($features) as $feature) {
            $score += $weights[$feature] ?? throw new \InvalidArgumentException("Unknown coverage feature for {$line->value}: {$feature}");
        }

        return $score;
    }
}
