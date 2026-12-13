<?php

declare(strict_types=1);

namespace App\Domain\Rules;

use App\Domain\Shared\Cents;

/**
 * Decides a claim from rules alone. Precedence: an exclusion ends it; without
 * one a cover rule must hold; limits, then reductions, then the deductible
 * shape the amount. No language model takes part (G-05).
 */
final readonly class RuleEvaluator
{
    /**
     * @param list<Rule>            $rules   the tariff's rules, in a stable order
     * @param array<string, Clause> $clauses by id; every clause the rules cite
     */
    public static function evaluate(array $rules, ClaimFacts $claim, ContractTerms $terms, array $clauses): ClauseVerdict
    {
        $facts = $terms->factsWith($claim);
        $matched = array_filter($rules, static fn (Rule $rule): bool => $rule->appliesTo($claim->peril, $facts));
        $ofKind = static fn (RuleKind $kind): array => array_values(array_filter($matched, static fn (Rule $rule): bool => $rule->kind === $kind));
        $zero = Cents::of(0);

        $exclusions = $ofKind(RuleKind::Exclusion);
        if ([] !== $exclusions) {
            return new ClauseVerdict(Outcome::NotCovered, $claim->amount, $zero, $zero, [], self::cite($exclusions, $clauses), self::ids($exclusions));
        }
        $covers = $ofKind(RuleKind::Cover);
        if ([] === $covers) {
            return new ClauseVerdict(Outcome::Undetermined, $claim->amount, $zero, $zero, [], [], []);
        }

        $amount = $claim->amount;
        $steps = [];
        $open = false;
        $shaping = [...$ofKind(RuleKind::Sublimit), ...$ofKind(RuleKind::Reduction)];
        foreach ($shaping as $rule) {
            $after = $rule->effect->apply($amount, $facts);
            $steps[] = new Reduction($rule->id, $rule->effect->type, $rule->effect->figure(), $amount, $after);
            $open = $open || EffectType::Open === $rule->effect->type;
            $amount = $after;
        }
        $deductible = Cents::of(min($terms->deductible->value, $amount->value));
        $decided = [...$covers, ...$shaping];

        return new ClauseVerdict(
            match (true) {
                $open => Outcome::ReductionPossible,
                $amount->value < $claim->amount->value => Outcome::Limited,
                default => Outcome::Covered,
            },
            $claim->amount,
            $amount->minus($deductible),
            $deductible,
            $steps,
            self::cite($decided, $clauses),
            self::ids($decided),
        );
    }

    /**
     * @param list<Rule>            $rules
     * @param array<string, Clause> $clauses
     *
     * @return list<Citation>
     */
    private static function cite(array $rules, array $clauses): array
    {
        $citations = [];
        foreach ($rules as $rule) {
            foreach ($rule->anchors as $anchor) {
                $quote = ($clauses[$anchor->clauseId] ?? null)?->quote($anchor->phrase);
                $citations[] = null !== $quote
                    ? new Citation($rule->id, $anchor->clauseId, $quote)
                    : throw new UngroundedVerdict("Rule {$rule->id} rests on text that {$anchor->clauseId} does not contain.");
            }
        }

        return $citations;
    }

    /**
     * @param list<Rule> $rules
     *
     * @return list<string>
     */
    private static function ids(array $rules): array
    {
        return array_map(static fn (Rule $rule): string => $rule->id, $rules);
    }
}
