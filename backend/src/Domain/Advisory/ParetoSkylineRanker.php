<?php

declare(strict_types=1);

namespace App\Domain\Advisory;

use App\Domain\Pricing\AuditedQuote;

/**
 * Exact Pareto skyline over four objectives (ADR 0011). Each is turned into
 * "lower is better". Quotes equal on all four are ordered by tariff id, so
 * exactly one of them stays on the frontier.
 *
 * Mirrored by frontend/src/kernel/pareto.ts on the same fixture.
 */
final class ParetoSkylineRanker
{
    public const array OBJECTIVES = ['price', 'coverage', 'traps', 'deductible'];

    /**
     * @param list<AuditedQuote> $quotes one per tariff
     */
    public static function rank(array $quotes): SkylineResult
    {
        return self::rankVectors(array_map(static fn (AuditedQuote $quote): array => [
            'id' => $quote->tariff->tariffId,
            'v' => [$quote->price->gross->value, -$quote->tariff->coverageScore, \count($quote->warnings), $quote->deductible->value],
        ], $quotes));
    }

    /**
     * @param list<array{id: string, v: array{int, int, int, int}}> $entries objectives, lower is better
     */
    public static function rankVectors(array $entries): SkylineResult
    {
        usort($entries, static fn (array $a, array $b): int => strcmp($a['id'], $b['id']));

        $frontier = [];
        foreach ($entries as $entry) {
            if (null === self::firstDominator($entry, $entries)) {
                $frontier[] = $entry;
            }
        }

        // Dominance is transitive, so every beaten tariff is beaten by one on the frontier; name that one.
        $dominated = [];
        foreach ($entries as $entry) {
            $loss = self::firstDominator($entry, $frontier);
            if (null !== $loss) {
                $dominated[] = $loss;
            }
        }

        return new SkylineResult(array_column($frontier, 'id'), $dominated);
    }

    /**
     * @param array{id: string, v: array{int, int, int, int}}       $entry
     * @param list<array{id: string, v: array{int, int, int, int}}> $candidates
     */
    private static function firstDominator(array $entry, array $candidates): ?Dominance
    {
        foreach ($candidates as $other) {
            $betterOn = self::betterOn($other['v'], $entry['v']);
            if (null !== $betterOn && ([] !== $betterOn || strcmp($other['id'], $entry['id']) < 0)) {
                return new Dominance($entry['id'], $other['id'], $betterOn);
            }
        }

        return null;
    }

    /**
     * @param array{int, int, int, int} $a
     * @param array{int, int, int, int} $b
     *
     * @return list<string>|null objectives where $a beats $b, or null if $a is worse anywhere
     */
    private static function betterOn(array $a, array $b): ?array
    {
        $better = [];
        foreach (self::OBJECTIVES as $i => $name) {
            if ($a[$i] > $b[$i]) {
                return null;
            }
            if ($a[$i] < $b[$i]) {
                $better[] = $name;
            }
        }

        return $better;
    }
}
