<?php

declare(strict_types=1);

namespace App\Infrastructure\Insurer;

use App\Application\QuoteSearch\CarrierOutcome;
use App\Application\QuoteSearch\Ineligible;
use App\Application\QuoteSearch\Quoted;
use App\Domain\Pricing\CarrierOffer;
use App\Domain\Pricing\RatingStep;
use App\Domain\Pricing\TariffSpec;
use App\Domain\Shared\BasisPoints;
use App\Domain\Shared\Cents;

/**
 * Turns a decoded reply into outcomes. Everything a carrier sent is checked
 * here for type and range; whether the figures add up is the kernel's job.
 */
final class ReplyAssembler
{
    private const int MAX_CENTS = 100_000_000_00;
    private const int MAX_FACTOR_BP = 100_000;

    /**
     * @param array{offers: list<array{tariffId: mixed, base: mixed, steps: mixed, net: mixed, gross: mixed}>, declined: list<array{tariffId: mixed, reason: mixed}>} $reply
     * @param non-empty-list<TariffSpec>                                                                                                                              $asked
     *
     * @return list<CarrierOutcome> one per tariff asked for
     *
     * @throws MalformedReply
     */
    public static function assemble(array $reply, array $asked): array
    {
        $byId = [];
        foreach ($asked as $tariff) {
            $byId[$tariff->tariffId] = $tariff;
        }

        $outcomes = [];
        foreach ($reply['offers'] as $offer) {
            $tariff = self::takeAsked($byId, $offer['tariffId']);
            $steps = [];
            foreach (\is_array($offer['steps']) ? $offer['steps'] : throw new MalformedReply('Steps missing.') as $step) {
                if (!\is_array($step) || !\is_string($step[0] ?? null)) {
                    throw new MalformedReply('Rating step without a code.');
                }
                try {
                    $steps[] = new RatingStep($step[0], BasisPoints::of(self::int($step[1] ?? null, self::MAX_FACTOR_BP)));
                } catch (\InvalidArgumentException $e) {
                    throw new MalformedReply($e->getMessage());
                }
            }
            $outcomes[] = new Quoted($tariff, new CarrierOffer(
                Cents::of(self::int($offer['base'], self::MAX_CENTS)),
                $steps,
                Cents::of(self::int($offer['net'], self::MAX_CENTS)),
                null === $offer['gross'] ? null : Cents::of(self::int($offer['gross'], self::MAX_CENTS)),
            ));
        }
        foreach ($reply['declined'] as $entry) {
            $tariff = self::takeAsked($byId, $entry['tariffId']);
            if (!\is_string($entry['reason']) || 1 !== preg_match('/\A[a-z_]{1,40}\z/', $entry['reason'])) {
                throw new MalformedReply('Decline without a reason code.');
            }
            $outcomes[] = new Ineligible($tariff->tariffId, $entry['reason']);
        }
        if ([] !== $byId) {
            throw new MalformedReply('No answer for '.implode(', ', array_keys($byId)).'.');
        }

        return $outcomes;
    }

    /**
     * Each tariff asked for must be answered exactly once, and nothing else.
     *
     * @param array<string, TariffSpec> $byId
     */
    private static function takeAsked(array &$byId, mixed $tariffId): TariffSpec
    {
        if (!\is_string($tariffId) || !isset($byId[$tariffId])) {
            throw new MalformedReply('Answer for a tariff that was not asked for, or answered twice.');
        }
        $tariff = $byId[$tariffId];
        unset($byId[$tariffId]);

        return $tariff;
    }

    private static function int(mixed $value, int $max): int
    {
        return \is_int($value) && $value >= 0 && $value <= $max ? $value : throw new MalformedReply('Number missing or out of range.');
    }
}
