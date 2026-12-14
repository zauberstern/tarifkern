<?php

declare(strict_types=1);

namespace App\Application\Clauses;

use App\Application\Catalogue\TariffCatalogue;
use App\Application\Shared\Failure;
use App\Domain\Rules\Circumstance;
use App\Domain\Rules\ClaimFacts;
use App\Domain\Rules\ContractTerms;
use App\Domain\Rules\ItemClass;
use App\Domain\Rules\Location;
use App\Domain\Rules\Negligence;
use App\Domain\Rules\Peril;
use App\Domain\Rules\Reduction;
use App\Domain\Rules\RuleEvaluator;
use App\Domain\Rules\VerdictVerifier;
use App\Domain\Shared\Cents;

/**
 * "Would this be paid?" for one tariff and one described claim. The answer
 * comes from stored rules and is returned only if every citation checks out
 * against the stored text (INV-10). Nothing here is free text, and nothing
 * here is about a person.
 */
final readonly class AssessClaim
{
    public const int MAX_AREA_SQM = 1_000;

    public function __construct(private TariffCatalogue $catalogue, private ClauseLibrary $library)
    {
    }

    /**
     * @param array<array-key, mixed> $input
     *
     * @return array<string, mixed>
     */
    public function __invoke(string $tariffId, array $input): array
    {
        $tariff = $this->catalogue->byId($tariffId) ?? throw Failure::notFound('UNKNOWN_TARIFF', 'This tariff does not exist.');
        $rules = $this->library->rulesOf($tariffId);
        if ([] === $rules) {
            throw Failure::notFound('NO_RULES_FOR_TARIFF', 'No rules are stored for this tariff.');
        }

        $area = self::int($input, 'livingAreaSqm', 1, self::MAX_AREA_SQM);
        $sumInsured = self::int($input, 'sumInsuredCents', 1, ClaimFacts::MAX_AMOUNT_CENTS);
        $deductible = Cents::of(self::int($input, 'deductibleCents', 0, ClaimFacts::MAX_AMOUNT_CENTS));
        if (null === $tariff->factorFor($deductible)) {
            throw Failure::invalid('INVALID_CLAIM_FACTS', 'deductibleCents is not on this tariff\'s menu.');
        }
        $terms = new ContractTerms(
            Cents::of($sumInsured),
            Cents::of(min(ClaimFacts::MAX_AMOUNT_CENTS, $area * $tariff->underinsuranceWaiverPerSqm->value)),
            $deductible,
        );
        $claim = new ClaimFacts(
            self::choice($input, 'peril', Peril::class, null),
            Cents::of(self::int($input, 'amountCents', 1, ClaimFacts::MAX_AMOUNT_CENTS)),
            Cents::of(\array_key_exists('householdValueCents', $input) ? self::int($input, 'householdValueCents', 1, ClaimFacts::MAX_AMOUNT_CENTS) : $sumInsured),
            self::choice($input, 'negligence', Negligence::class, Negligence::None),
            \array_key_exists('daysUnoccupied', $input) ? self::int($input, 'daysUnoccupied', 0, ClaimFacts::MAX_DAYS) : 0,
            self::choice($input, 'location', Location::class, Location::Home),
            self::choice($input, 'itemClass', ItemClass::class, ItemClass::Household),
            self::choice($input, 'circumstance', Circumstance::class, Circumstance::None),
        );

        $cited = [];
        foreach ($rules as $rule) {
            foreach ($rule->anchors as $anchor) {
                $cited[$anchor->clauseId] = true;
            }
        }
        $clauses = $this->library->clauses(array_keys($cited));
        $verdict = RuleEvaluator::evaluate($rules, $claim, $terms, $clauses);
        VerdictVerifier::assertGrounded($verdict, $terms, $clauses);

        $citations = [];
        foreach ($verdict->citations as $citation) {
            $clause = $clauses[$citation->clauseId];
            $citations[] = [
                'ruleId' => $citation->ruleId,
                'clauseId' => $clause->id,
                'document' => $clause->document,
                'sectionRef' => $clause->sectionRef,
                'quote' => $citation->quote,
                'text' => $clause->text,
            ];
        }

        return [
            'tariffId' => $tariffId,
            'peril' => $claim->peril->value,
            'outcome' => $verdict->outcome->value,
            'claimedCents' => $verdict->claimed->value,
            'payoutCents' => $verdict->payout->value,
            'deductibleAppliedCents' => $verdict->deductibleApplied->value,
            'reductions' => array_map(static fn (Reduction $step): array => $step->toPayload(), $verdict->reductions),
            'ruleChain' => $verdict->ruleChain,
            'citations' => $citations,
        ];
    }

    /**
     * What the advisory record keeps of a verdict: the decision, and a digest of the
     * whole answer as it was shown (the browser holds the JSON and can recompute it).
     *
     * @param array<string, mixed> $verdict as returned by __invoke
     *
     * @return array{tariffId: string, outcome: string, verdictDigest: string}
     */
    public static function summary(array $verdict): array
    {
        return [
            'tariffId' => \is_string($verdict['tariffId'] ?? null) ? $verdict['tariffId'] : '',
            'outcome' => \is_string($verdict['outcome'] ?? null) ? $verdict['outcome'] : '',
            'verdictDigest' => hash('sha256', json_encode($verdict, \JSON_THROW_ON_ERROR | \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES)),
        ];
    }

    /**
     * @param array<array-key, mixed> $input
     */
    private static function int(array $input, string $field, int $min, int $max): int
    {
        $value = $input[$field] ?? null;

        return \is_int($value) && $value >= $min && $value <= $max
            ? $value
            : throw Failure::invalid('INVALID_CLAIM_FACTS', "{$field} must be a whole number from {$min} to {$max}.");
    }

    /**
     * @template T of \BackedEnum
     *
     * @param array<array-key, mixed> $input
     * @param class-string<T>         $enum
     * @param T|null                  $default null: the field is required
     *
     * @return T
     */
    private static function choice(array $input, string $field, string $enum, ?\BackedEnum $default): \BackedEnum
    {
        $value = $input[$field] ?? null;
        if (null === $value && null !== $default) {
            return $default;
        }
        $choice = \is_string($value) ? $enum::tryFrom($value) : null;

        return $choice ?? throw Failure::invalid('INVALID_CLAIM_FACTS', "{$field} must be one of: ".implode(', ', array_map(static fn (\BackedEnum $case): string => (string) $case->value, $enum::cases())).'.');
    }
}
