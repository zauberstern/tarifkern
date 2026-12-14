<?php

declare(strict_types=1);

namespace App\Application\Renewal;

use App\Application\Clauses\ClauseLibrary;
use App\Application\Shared\Failure;
use App\Domain\Pricing\RenewalAdjustment;
use App\Domain\Rules\UngroundedVerdict;
use App\Domain\Shared\Cents;

/**
 * What a Wohngebäude premium becomes next year, and the wording that makes it
 * so. The explanation is the cited sentences themselves, not a paraphrase;
 * if the stored wording no longer contains them, there is no answer.
 */
final readonly class AuditRenewal
{
    public const int MAX_PREMIUM_CENTS = 10_000_000;

    /** Clause and the phrase each citation rests on (VGB 2022, Wohnflächenmodell). */
    private const array GROUNDS = [
        ['gdv_vgb_2022:A13.1.3', 'an die Baukostenentwicklung an'],
        ['gdv_vgb_2022:A15', 'verändert sich der Beitrag'],
        ['gdv_vgb_2022:A15', 'zum 1. Januar eines jeden Jahres'],
    ];

    public function __construct(private BuildingIndex $index, private ClauseLibrary $library)
    {
    }

    /**
     * @return array{currentCents: int, renewedCents: int, changeBasisPoints: int, fromYear: int, toYear: int, factorFrom: int, factorTo: int, sourceQuality: string, sourceUrl: string, citations: list<array{clauseId: string, document: string, sectionRef: string, quote: string}>}
     */
    public function __invoke(mixed $premiumCents): array
    {
        if (!\is_int($premiumCents) || $premiumCents < 1 || $premiumCents > self::MAX_PREMIUM_CENTS) {
            throw Failure::invalid('INVALID_RENEWAL_REQUEST', 'premiumCents must be a whole number from 1 to 10000000.');
        }
        $step = $this->index->latestStep() ?? throw Failure::notFound('NO_BUILDING_INDEX', 'No adjustment factors are loaded.');
        $adjustment = RenewalAdjustment::of(Cents::of($premiumCents), $step['factorFrom'], $step['factorTo']);

        $clauses = $this->library->clauses(array_values(array_unique(array_column(self::GROUNDS, 0))));
        $citations = [];
        foreach (self::GROUNDS as [$clauseId, $phrase]) {
            $clause = $clauses[$clauseId] ?? null;
            $quote = $clause?->quote($phrase);
            if (null === $clause || null === $quote) {
                throw new UngroundedVerdict("{$clauseId} does not contain the passage the renewal rests on.");
            }
            $citations[] = ['clauseId' => $clause->id, 'document' => $clause->document, 'sectionRef' => $clause->sectionRef, 'quote' => $quote];
        }

        return [
            'currentCents' => $adjustment->current->value,
            'renewedCents' => $adjustment->renewed->value,
            'changeBasisPoints' => $adjustment->changeBasisPoints(),
            'fromYear' => $step['fromYear'],
            'toYear' => $step['toYear'],
            'factorFrom' => $step['factorFrom'],
            'factorTo' => $step['factorTo'],
            'sourceQuality' => $step['sourceQuality'],
            'sourceUrl' => $step['sourceUrl'],
            'citations' => $citations,
        ];
    }
}
