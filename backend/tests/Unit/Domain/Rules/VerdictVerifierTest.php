<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Rules;

use App\Domain\Rules\Citation;
use App\Domain\Rules\Clause;
use App\Domain\Rules\ClauseVerdict;
use App\Domain\Rules\ContractTerms;
use App\Domain\Rules\EffectType;
use App\Domain\Rules\Outcome;
use App\Domain\Rules\Reduction;
use App\Domain\Rules\UngroundedVerdict;
use App\Domain\Rules\VerdictVerifier;
use App\Domain\Shared\Cents;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * The verifier is handed verdicts built by hand, right and wrong: it must
 * not depend on the evaluator being correct.
 */
final class VerdictVerifierTest extends TestCase
{
    private const string TEXT = 'T 2 Wertsachen. Wertsachen sind bis 20 Prozent der Versicherungssumme versichert. Bargeld ist bis 1.500 Euro versichert.';

    /**
     * @return array<string, Clause>
     */
    private static function clauses(): array
    {
        return ['t:2' => new Clause('t:2', 'Testbedingungen', 'T 2', self::TEXT)];
    }

    private static function terms(int $deductible = 15_000): ContractTerms
    {
        return new ContractTerms(Cents::of(5_000_000), Cents::of(0), Cents::of($deductible));
    }

    /**
     * A sound verdict: 14,000 € of valuables, limited to 10,000 €, less 150 €.
     *
     * @param array<string, mixed> $with
     */
    private static function verdict(array $with = []): ClauseVerdict
    {
        $cite = static fn (string $rule, string $quote, string $clause = 't:2'): Citation => new Citation($rule, $clause, $quote);
        $step = static fn (string $rule, EffectType $type, ?string $figure, int $before, int $after): Reduction => new Reduction($rule, $type, $figure, Cents::of($before), Cents::of($after));
        $parts = $with + [
            'outcome' => Outcome::Limited,
            'claimed' => 1_400_000,
            'payout' => 985_000,
            'deductible' => 15_000,
            'reductions' => [$step('wertsachen', EffectType::CapPercentOfSum, '20 Prozent', 1_400_000, 1_000_000)],
            'citations' => [$cite('deckung', 'T 2 Wertsachen.'), $cite('wertsachen', 'Wertsachen sind bis 20 Prozent der Versicherungssumme versichert.')],
            'chain' => ['deckung', 'wertsachen'],
        ];
        self::assertIsInt($parts['claimed']);
        self::assertIsInt($parts['payout']);
        self::assertIsInt($parts['deductible']);
        self::assertInstanceOf(Outcome::class, $parts['outcome']);
        self::assertIsArray($parts['reductions']);
        self::assertIsArray($parts['citations']);
        self::assertIsArray($parts['chain']);
        $reductions = array_values(array_filter($parts['reductions'], static fn (mixed $r): bool => $r instanceof Reduction));
        $citations = array_values(array_filter($parts['citations'], static fn (mixed $c): bool => $c instanceof Citation));
        $chain = array_values(array_filter($parts['chain'], \is_string(...)));

        return new ClauseVerdict($parts['outcome'], Cents::of($parts['claimed']), Cents::of($parts['payout']), Cents::of($parts['deductible']), $reductions, $citations, $chain);
    }

    public function testASoundVerdictPasses(): void
    {
        VerdictVerifier::assertGrounded(self::verdict(), self::terms(), self::clauses());
        $this->addToAssertionCount(1);
    }

    /**
     * @return iterable<string, array{array<string, mixed>}>
     */
    public static function sound(): iterable
    {
        $cover = [new Citation('deckung', 't:2', 'T 2 Wertsachen.')];
        $step = static fn (string $rule, EffectType $type, ?string $figure, int $before, int $after): Reduction => new Reduction($rule, $type, $figure, Cents::of($before), Cents::of($after));

        yield 'covered in full' => [['outcome' => Outcome::Covered, 'claimed' => 300_000, 'payout' => 285_000, 'reductions' => [], 'citations' => $cover, 'chain' => ['deckung']]];
        yield 'below the deductible' => [['outcome' => Outcome::Covered, 'claimed' => 9_000, 'payout' => 0, 'deductible' => 9_000, 'reductions' => [], 'citations' => $cover, 'chain' => ['deckung']]];
        yield 'not covered' => [['outcome' => Outcome::NotCovered, 'payout' => 0, 'deductible' => 0, 'reductions' => [], 'citations' => $cover, 'chain' => ['deckung']]];
        yield 'undetermined' => [['outcome' => Outcome::Undetermined, 'payout' => 0, 'deductible' => 0, 'reductions' => [], 'citations' => [], 'chain' => []]];
        yield 'a limit that does not bite' => [['outcome' => Outcome::Covered, 'claimed' => 300_000, 'payout' => 285_000, 'reductions' => [$step('wertsachen', EffectType::CapPercentOfSum, '20 Prozent', 300_000, 300_000)]]];
        yield 'an open reduction' => [[
            'outcome' => Outcome::ReductionPossible, 'claimed' => 300_000, 'payout' => 285_000,
            'reductions' => [$step('deckung', EffectType::Open, null, 300_000, 300_000)], 'citations' => $cover, 'chain' => ['deckung'],
        ]];
        yield 'a waived reduction' => [[
            'outcome' => Outcome::Covered, 'claimed' => 300_000, 'payout' => 285_000,
            'reductions' => [$step('deckung', EffectType::Waived, null, 300_000, 300_000)], 'citations' => $cover, 'chain' => ['deckung'],
        ]];
        yield 'two steps' => [[
            'payout' => 485_000,
            'reductions' => [
                $step('wertsachen', EffectType::CapPercentOfSum, '20 Prozent', 1_400_000, 1_000_000),
                $step('deckung', EffectType::Proportional, null, 1_000_000, 500_000),
            ],
        ]];
        yield 'a figure in the second quote of its rule' => [[
            'citations' => [...$cover, new Citation('wertsachen', 't:2', 'T 2 Wertsachen.'), new Citation('wertsachen', 't:2', 'bis 20 Prozent der')],
        ]];
    }

    /**
     * @param array<string, mixed> $with
     */
    #[DataProvider('sound')]
    public function testSoundVerdictsOfEveryShapePass(array $with): void
    {
        VerdictVerifier::assertGrounded(self::verdict($with), self::terms(), self::clauses());
        $this->addToAssertionCount(1);
    }

    /**
     * @return iterable<string, array{array<string, mixed>, string}>
     */
    public static function unsound(): iterable
    {
        $cover = new Citation('deckung', 't:2', 'T 2 Wertsachen.');
        $limit = new Citation('wertsachen', 't:2', 'Wertsachen sind bis 20 Prozent der Versicherungssumme versichert.');
        $step = static fn (string $rule, EffectType $type, ?string $figure, int $before, int $after): Reduction => new Reduction($rule, $type, $figure, Cents::of($before), Cents::of($after));

        yield 'a clause that does not exist' => [['citations' => [$cover, new Citation('wertsachen', 't:9', 'Wertsachen sind bis 20 Prozent')]], 'Cited clause t:9 does not exist.'];
        yield 'a quote with one word changed' => [['citations' => [$cover, new Citation('wertsachen', 't:2', 'Wertsachen sind bis 30 Prozent der Versicherungssumme versichert.')]], 'The quote from t:2 is not in its text.'];
        yield 'a quote in other casing' => [['citations' => [new Citation('deckung', 't:2', 't 2 wertsachen.'), $limit]], 'The quote from t:2 is not in its text.'];
        yield 'an empty quote' => [['citations' => [new Citation('deckung', 't:2', ''), $limit]], 'The quote from t:2 is not in its text.'];
        yield 'a blank quote' => [['citations' => [new Citation('deckung', 't:2', ' '), $limit]], 'The quote from t:2 is not in its text.'];
        yield 'a deciding rule without a citation' => [['citations' => [$limit]], 'Rule deckung decided without a citation.'];
        yield 'a verdict without rules' => [['outcome' => Outcome::Covered, 'claimed' => 300_000, 'payout' => 285_000, 'reductions' => [], 'citations' => [], 'chain' => []], 'A verdict needs at least one rule.'];
        yield 'a refusal without rules' => [['outcome' => Outcome::NotCovered, 'payout' => 0, 'deductible' => 0, 'reductions' => [], 'citations' => [], 'chain' => []], 'A verdict needs at least one rule.'];
        yield 'a figure the citation does not say' => [['reductions' => [$step('wertsachen', EffectType::CapPercentOfSum, '30 Prozent', 1_400_000, 1_000_000)]], 'Rule wertsachen uses 30 Prozent, which its citation does not say.'];
        yield 'a figure pieced together from two quotes' => [['citations' => [$cover, new Citation('wertsachen', 't:2', 'bis 20'), new Citation('wertsachen', 't:2', 'Prozent der')]], 'Rule wertsachen uses 20 Prozent, which its citation does not say.'];
        yield 'a figure only another rule cites' => [['reductions' => [$step('deckung', EffectType::CapPercentOfSum, '20 Prozent', 1_400_000, 1_000_000)]], 'Rule deckung uses 20 Prozent, which its citation does not say.'];
        yield 'a step that does not start at the claim' => [['reductions' => [$step('wertsachen', EffectType::CapPercentOfSum, '20 Prozent', 1_300_000, 1_000_000)]], 'The amounts around rule wertsachen do not add up.'];
        yield 'a step that raises the amount' => [['payout' => 1_485_000, 'reductions' => [$step('wertsachen', EffectType::CapPercentOfSum, '20 Prozent', 1_400_000, 1_500_000)]], 'The amounts around rule wertsachen do not add up.'];
        yield 'steps that do not connect' => [[
            'reductions' => [$step('wertsachen', EffectType::CapPercentOfSum, '20 Prozent', 1_400_000, 1_200_000), $step('wertsachen', EffectType::CapPercentOfSum, '20 Prozent', 1_100_000, 1_000_000)],
        ], 'The amounts around rule wertsachen do not add up.'];
        yield 'an open reduction that changes the amount' => [['reductions' => [$step('wertsachen', EffectType::Open, null, 1_400_000, 1_000_000)]], 'The amounts around rule wertsachen do not add up.'];
        yield 'a waived reduction that changes the amount' => [['reductions' => [$step('wertsachen', EffectType::Waived, null, 1_400_000, 1_000_000)]], 'The amounts around rule wertsachen do not add up.'];
        yield 'a step by a rule outside the decision' => [['chain' => ['deckung']], 'Rule wertsachen changed the amount without being part of the decision.'];
        yield 'a payout one cent too high' => [['payout' => 985_001], 'The payout does not follow'];
        yield 'a payout one cent too low' => [['payout' => 984_999], 'The payout does not follow'];
        yield 'a payout that ignores the limit' => [['payout' => 1_385_000], 'The payout does not follow'];
        yield 'a deductible that was not applied' => [['payout' => 1_000_000, 'deductible' => 0], 'The payout does not follow'];
        yield 'a deductible above the contract' => [['payout' => 980_000, 'deductible' => 20_000], 'The payout does not follow'];
        yield 'a refusal that pays' => [['outcome' => Outcome::NotCovered, 'payout' => 1, 'deductible' => 0, 'reductions' => []], 'The payout does not follow'];
        yield 'a refusal with a deductible' => [['outcome' => Outcome::NotCovered, 'payout' => 0, 'deductible' => 1, 'reductions' => []], 'The payout does not follow'];
        yield 'no answer that pays' => [['outcome' => Outcome::Undetermined, 'payout' => 1, 'deductible' => 0, 'reductions' => [], 'citations' => [], 'chain' => []], 'The payout does not follow'];
        yield 'a refusal with reductions' => [['outcome' => Outcome::NotCovered, 'payout' => 0, 'deductible' => 0], 'A claim that is not paid has no reductions.'];
    }

    /**
     * @param array<string, mixed> $with
     */
    #[DataProvider('unsound')]
    public function testAnUnsoundVerdictIsRefused(array $with, string $message): void
    {
        $verdict = self::verdict($with);

        $this->expectException(UngroundedVerdict::class);
        $this->expectExceptionMessage($message);
        VerdictVerifier::assertGrounded($verdict, self::terms(), self::clauses());
    }

    public function testTheDeductibleIsTheContractsNotTheVerdicts(): void
    {
        $verdict = self::verdict();

        $this->expectException(UngroundedVerdict::class);
        VerdictVerifier::assertGrounded($verdict, self::terms(deductible: 30_000), self::clauses());
    }
}
