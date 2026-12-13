<?php

declare(strict_types=1);

namespace App\Domain\Rules;

/**
 * The last check before a verdict leaves the domain (INV-10). It trusts
 * nothing the evaluator did: every citation must exist and be a verbatim
 * piece of its clause, every figure must stand in a cited quote, and the
 * amounts must add up from the claim to the payout.
 */
final readonly class VerdictVerifier
{
    /**
     * @param array<string, Clause> $clauses by id
     */
    public static function assertGrounded(ClauseVerdict $verdict, ContractTerms $terms, array $clauses): void
    {
        $quotes = [];
        foreach ($verdict->citations as $citation) {
            $clause = $clauses[$citation->clauseId] ?? throw new UngroundedVerdict("Cited clause {$citation->clauseId} does not exist.");
            if ('' === trim($citation->quote) || !str_contains($clause->text, $citation->quote)) {
                throw new UngroundedVerdict("The quote from {$citation->clauseId} is not in its text.");
            }
            $quotes[$citation->ruleId][] = $citation->quote;
        }
        foreach ($verdict->ruleChain as $ruleId) {
            if (!isset($quotes[$ruleId])) {
                throw new UngroundedVerdict("Rule {$ruleId} decided without a citation.");
            }
        }
        if ([] === $verdict->ruleChain && Outcome::Undetermined !== $verdict->outcome) {
            throw new UngroundedVerdict('A verdict needs at least one rule.');
        }

        $amount = $verdict->claimed->value;
        foreach ($verdict->reductions as $step) {
            $unchanged = EffectType::Open === $step->type || EffectType::Waived === $step->type;
            if ($step->before->value !== $amount || $step->after->value > $amount || ($unchanged && $step->after->value !== $amount)) {
                throw new UngroundedVerdict("The amounts around rule {$step->ruleId} do not add up.");
            }
            $figure = $step->figure;
            if (null !== $figure && !array_any($quotes[$step->ruleId] ?? [], static fn (string $quote): bool => str_contains($quote, $figure))) {
                throw new UngroundedVerdict("Rule {$step->ruleId} uses {$step->figure}, which its citation does not say.");
            }
            if (!\in_array($step->ruleId, $verdict->ruleChain, true)) {
                throw new UngroundedVerdict("Rule {$step->ruleId} changed the amount without being part of the decision.");
            }
            $amount = $step->after->value;
        }

        $paying = !\in_array($verdict->outcome, [Outcome::NotCovered, Outcome::Undetermined], true);
        $deductible = $paying ? min($terms->deductible->value, $amount) : 0;
        if ($verdict->deductibleApplied->value !== $deductible || $verdict->payout->value !== ($paying ? $amount - $deductible : 0)) {
            throw new UngroundedVerdict('The payout does not follow from the claim, the reductions and the deductible.');
        }
        if (!$paying && [] !== $verdict->reductions) {
            throw new UngroundedVerdict('A claim that is not paid has no reductions.');
        }
    }
}
