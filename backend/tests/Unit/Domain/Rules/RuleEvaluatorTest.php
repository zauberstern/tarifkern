<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Rules;

use App\Domain\Rules\Circumstance;
use App\Domain\Rules\ClaimFacts;
use App\Domain\Rules\Clause;
use App\Domain\Rules\ClauseVerdict;
use App\Domain\Rules\ContractTerms;
use App\Domain\Rules\EffectType;
use App\Domain\Rules\InvalidRule;
use App\Domain\Rules\ItemClass;
use App\Domain\Rules\Location;
use App\Domain\Rules\Negligence;
use App\Domain\Rules\Outcome;
use App\Domain\Rules\Peril;
use App\Domain\Rules\Reduction;
use App\Domain\Rules\Rule;
use App\Domain\Rules\RuleEvaluator;
use App\Domain\Rules\UngroundedVerdict;
use App\Domain\Rules\VerdictVerifier;
use App\Domain\Shared\Cents;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * A small tariff written for the test: the clause texts and limits are the
 * test's own, the precedence and arithmetic are the product's.
 */
final class RuleEvaluatorTest extends TestCase
{
    private const array CLAUSES = [
        't:1' => 'T 1 Brand. Versichert sind Schäden durch Brand. Nicht versichert sind Schäden durch Krieg.',
        't:2' => 'T 2 Wertsachen. Wertsachen sind bis 20 Prozent der Versicherungssumme versichert. Bargeld ist bis 1.500 Euro versichert.',
        't:3' => 'T 3 Kürzungen. Bei Unterversicherung wird im Verhältnis gekürzt. Bei grober Fahrlässigkeit darf der Versicherer kürzen. Auf den Einwand wird ab der Mindestsumme verzichtet.',
        't:4' => 'T 4 Sturm. Nicht versichert sind Schäden durch offene Fenster.',
    ];

    /**
     * @return array<string, Clause>
     */
    private static function clauses(): array
    {
        $clauses = [];
        foreach (self::CLAUSES as $id => $text) {
            $clauses[$id] = new Clause($id, 'Testbedingungen', 'T '.substr($id, 2), $text);
        }

        return $clauses;
    }

    /**
     * @return list<Rule>
     */
    private static function rules(): array
    {
        $is = static fn (string $field, string $value): array => ['cmp' => [$field, '=', $value]];
        $underinsured = ['cmp' => ['sumInsuredCents', '<', ['fact' => 'householdValueCents']]];
        $belowWaiver = ['cmp' => ['sumInsuredCents', '<', ['fact' => 'waiverSumCents']]];
        $cite = static fn (string $clause, string $anchor): array => [['clauseId' => $clause, 'anchor' => $anchor]];

        return [
            Rule::fromData('brand', 'brand', 'COVER', ['and' => []], [], $cite('t:1', 'durch Brand')),
            Rule::fromData('krieg', '*', 'EXCLUSION', $is('circumstance', 'krieg'), [], $cite('t:1', 'Krieg')),
            Rule::fromData('fenster', 'sturm_hagel', 'EXCLUSION', $is('circumstance', 'offenes_fenster'), [], $cite('t:4', 'offene Fenster')),
            Rule::fromData('grob', '*', 'REDUCTION', $is('negligence', 'grob'), ['type' => 'open'], $cite('t:3', 'grober Fahrlässigkeit')),
            Rule::fromData('unter', '*', 'REDUCTION', ['and' => [$underinsured, $belowWaiver]], ['type' => 'proportional', 'numerator' => 'sumInsuredCents', 'denominator' => 'householdValueCents'], $cite('t:3', 'Unterversicherung')),
            Rule::fromData('verzicht', '*', 'REDUCTION', ['and' => [$underinsured, ['not' => $belowWaiver]]], ['type' => 'waived'], $cite('t:3', 'verzichtet')),
            Rule::fromData('wertsachen', '*', 'SUBLIMIT', $is('itemClass', 'wertsachen'), ['capPercentOfSum' => 20], [...$cite('t:2', '20 Prozent'), ...$cite('t:2', 'T 2 Wertsachen')]),
            Rule::fromData('bargeld', '*', 'SUBLIMIT', $is('itemClass', 'bargeld'), ['capCents' => 150_000], $cite('t:2', '1.500 Euro')),
        ];
    }

    private static function terms(int $sum = 5_000_000, int $waiver = 4_000_000, int $deductible = 15_000): ContractTerms
    {
        return new ContractTerms(Cents::of($sum), Cents::of($waiver), Cents::of($deductible));
    }

    private static function claim(
        int $amount = 300_000,
        Peril $peril = Peril::Brand,
        int $value = 5_000_000,
        Negligence $negligence = Negligence::None,
        ItemClass $item = ItemClass::Household,
        Circumstance $circumstance = Circumstance::None,
    ): ClaimFacts {
        return new ClaimFacts($peril, Cents::of($amount), Cents::of($value), $negligence, 0, Location::Home, $item, $circumstance);
    }

    private static function decide(ClaimFacts $claim, ?ContractTerms $terms = null): ClauseVerdict
    {
        $terms ??= self::terms();
        $verdict = RuleEvaluator::evaluate(self::rules(), $claim, $terms, self::clauses());
        VerdictVerifier::assertGrounded($verdict, $terms, self::clauses());

        return $verdict;
    }

    /**
     * @return list<array{string, string, ?string, int, int}>
     */
    private static function steps(ClauseVerdict $verdict): array
    {
        return array_map(
            static fn (Reduction $step): array => [$step->ruleId, $step->type->value, $step->figure, $step->before->value, $step->after->value],
            $verdict->reductions,
        );
    }

    public function testAPlainClaimIsPaidLessTheDeductible(): void
    {
        $verdict = self::decide(self::claim());

        self::assertSame(Outcome::Covered, $verdict->outcome);
        self::assertSame([300_000, 285_000, 15_000], [$verdict->claimed->value, $verdict->payout->value, $verdict->deductibleApplied->value]);
        self::assertSame(['brand'], $verdict->ruleChain);
        self::assertSame([], $verdict->reductions);
        self::assertCount(1, $verdict->citations);
        self::assertSame(['brand', 't:1', 'Versichert sind Schäden durch Brand.'], [$verdict->citations[0]->ruleId, $verdict->citations[0]->clauseId, $verdict->citations[0]->quote]);
    }

    public function testAClaimBelowTheDeductiblePaysNothingButIsCovered(): void
    {
        $verdict = self::decide(self::claim(amount: 9_000));

        self::assertSame(Outcome::Covered, $verdict->outcome);
        self::assertSame([0, 9_000], [$verdict->payout->value, $verdict->deductibleApplied->value]);
    }

    public function testAClaimOfExactlyTheDeductiblePaysNothing(): void
    {
        $verdict = self::decide(self::claim(amount: 15_000));

        self::assertSame([0, 15_000], [$verdict->payout->value, $verdict->deductibleApplied->value]);
    }

    public function testAnExclusionEndsItWhateverElseHolds(): void
    {
        $verdict = self::decide(self::claim(negligence: Negligence::Gross, item: ItemClass::Valuables, circumstance: Circumstance::War));

        self::assertSame(Outcome::NotCovered, $verdict->outcome);
        self::assertSame([300_000, 0, 0], [$verdict->claimed->value, $verdict->payout->value, $verdict->deductibleApplied->value]);
        self::assertSame(['krieg'], $verdict->ruleChain);
        self::assertSame([], $verdict->reductions);
        self::assertSame('Nicht versichert sind Schäden durch Krieg.', $verdict->citations[0]->quote);
    }

    public function testAnExclusionOfAnotherPerilDoesNotApply(): void
    {
        self::assertSame(Outcome::Covered, self::decide(self::claim(circumstance: Circumstance::OpenWindow))->outcome);
    }

    public function testAnExclusionAnswersEvenWithoutACoverRule(): void
    {
        $verdict = self::decide(self::claim(peril: Peril::SturmHagel, circumstance: Circumstance::OpenWindow));

        self::assertSame(Outcome::NotCovered, $verdict->outcome);
        self::assertSame(['fenster'], $verdict->ruleChain);
    }

    public function testWithoutACoverRuleNothingIsClaimedToBeKnown(): void
    {
        $verdict = self::decide(self::claim(peril: Peril::SturmHagel, negligence: Negligence::Gross));

        self::assertSame(Outcome::Undetermined, $verdict->outcome);
        self::assertSame([300_000, 0, 0], [$verdict->claimed->value, $verdict->payout->value, $verdict->deductibleApplied->value]);
        self::assertSame([[], [], []], [$verdict->ruleChain, $verdict->citations, $verdict->reductions]);
    }

    public function testAShareOfTheSumLimitsValuables(): void
    {
        $verdict = self::decide(self::claim(amount: 1_400_000, item: ItemClass::Valuables));

        self::assertSame(Outcome::Limited, $verdict->outcome);
        self::assertSame([['wertsachen', 'cap_percent_of_sum', '20 Prozent', 1_400_000, 1_000_000]], self::steps($verdict));
        self::assertSame(985_000, $verdict->payout->value);
        self::assertSame(['brand', 'wertsachen'], $verdict->ruleChain);
        self::assertSame(
            [['brand', 'Versichert sind Schäden durch Brand.'], ['wertsachen', 'Wertsachen sind bis 20 Prozent der Versicherungssumme versichert.'], ['wertsachen', 'T 2 Wertsachen.']],
            array_map(static fn ($citation): array => [$citation->ruleId, $citation->quote], $verdict->citations),
        );
    }

    public function testALimitThatDoesNotBiteIsNamedButTheClaimIsCoveredInFull(): void
    {
        $verdict = self::decide(self::claim(amount: 100_000, item: ItemClass::Cash));

        self::assertSame(Outcome::Covered, $verdict->outcome);
        self::assertSame([['bargeld', 'cap_cents', '1.500 Euro', 100_000, 100_000]], self::steps($verdict));
        self::assertSame(85_000, $verdict->payout->value);
    }

    public function testUnderinsuranceReducesInProportion(): void
    {
        $verdict = self::decide(self::claim(amount: 800_000, value: 8_000_000), self::terms(waiver: 6_000_000));

        self::assertSame(Outcome::Limited, $verdict->outcome);
        self::assertSame([['unter', 'proportional', null, 800_000, 500_000]], self::steps($verdict));
        self::assertSame(485_000, $verdict->payout->value);
    }

    public function testTheWaiverIsPartOfTheAnswerAndChangesNothing(): void
    {
        $verdict = self::decide(self::claim(amount: 800_000, value: 8_000_000));

        self::assertSame(Outcome::Covered, $verdict->outcome);
        self::assertSame([['verzicht', 'waived', null, 800_000, 800_000]], self::steps($verdict));
        self::assertSame(785_000, $verdict->payout->value);
    }

    public function testGrossNegligenceMakesThePayoutAnUpperBound(): void
    {
        $verdict = self::decide(self::claim(negligence: Negligence::Gross));

        self::assertSame(Outcome::ReductionPossible, $verdict->outcome);
        self::assertSame([['grob', 'open', null, 300_000, 300_000]], self::steps($verdict));
        self::assertSame(285_000, $verdict->payout->value);
    }

    public function testSimpleNegligenceChangesNothing(): void
    {
        self::assertSame(Outcome::Covered, self::decide(self::claim(negligence: Negligence::Simple))->outcome);
    }

    public function testLimitsComeBeforeReductionsAndTheDeductibleLast(): void
    {
        $verdict = self::decide(
            self::claim(amount: 2_000_000, value: 10_000_000, negligence: Negligence::Gross, item: ItemClass::Valuables),
            self::terms(waiver: 6_000_000),
        );

        self::assertSame(Outcome::ReductionPossible, $verdict->outcome);
        self::assertSame(
            [
                ['wertsachen', 'cap_percent_of_sum', '20 Prozent', 2_000_000, 1_000_000],
                ['grob', 'open', null, 1_000_000, 1_000_000],
                ['unter', 'proportional', null, 1_000_000, 500_000],
            ],
            self::steps($verdict),
        );
        self::assertSame(485_000, $verdict->payout->value);
        self::assertSame(['brand', 'wertsachen', 'grob', 'unter'], $verdict->ruleChain);
    }

    public function testEveryCitationOfEveryDecidingRuleIsGiven(): void
    {
        $verdict = self::decide(self::claim(amount: 2_000_000, negligence: Negligence::Gross, item: ItemClass::Valuables));

        self::assertSame(['brand', 'wertsachen', 'wertsachen', 'grob'], array_map(static fn ($citation): string => $citation->ruleId, $verdict->citations));
    }

    public function testEveryCoverRuleThatHoldsIsPartOfTheDecision(): void
    {
        $second = Rule::fromData('brand-2', 'brand', 'COVER', ['and' => []], [], [['clauseId' => 't:1', 'anchor' => 'T 1 Brand']]);
        $verdict = RuleEvaluator::evaluate([...self::rules(), $second], self::claim(item: ItemClass::Cash), self::terms(), self::clauses());

        self::assertSame(['brand', 'brand-2', 'bargeld'], $verdict->ruleChain);
        self::assertSame(['brand', 'brand-2', 'bargeld'], array_map(static fn ($citation): string => $citation->ruleId, $verdict->citations));
    }

    public function testARuleWhoseClauseIsMissingStopsTheVerdict(): void
    {
        $clauses = self::clauses();
        unset($clauses['t:1']);

        $this->expectException(UngroundedVerdict::class);
        $this->expectExceptionMessage('Rule brand rests on text that t:1 does not contain.');
        RuleEvaluator::evaluate(self::rules(), self::claim(), self::terms(), $clauses);
    }

    public function testARuleWhoseAnchorIsNotInTheClauseStopsTheVerdict(): void
    {
        $clauses = self::clauses();
        $clauses['t:1'] = new Clause('t:1', 'Testbedingungen', 'T 1', 'T 1 Feuer. Versichert sind Schäden durch Feuer.');

        $this->expectException(UngroundedVerdict::class);
        RuleEvaluator::evaluate(self::rules(), self::claim(), self::terms(), $clauses);
    }

    public function testAnExclusionWithoutItsClauseStopsTheVerdictToo(): void
    {
        $clauses = self::clauses();
        unset($clauses['t:4']);

        $this->expectException(UngroundedVerdict::class);
        $this->expectExceptionMessage('Rule fenster rests on text that t:4 does not contain.');
        RuleEvaluator::evaluate(self::rules(), self::claim(peril: Peril::SturmHagel, circumstance: Circumstance::OpenWindow), self::terms(), $clauses);
    }

    public function testARuleOverAnUnknownFactIsAnErrorNotAVerdict(): void
    {
        $rules = [...self::rules(), Rule::fromData('x', '*', 'EXCLUSION', ['cmp' => ['colour', '=', 'red']], [], [['clauseId' => 't:1', 'anchor' => 'Brand']])];

        $this->expectException(InvalidRule::class);
        RuleEvaluator::evaluate($rules, self::claim(), self::terms(), self::clauses());
    }

    /**
     * @return iterable<string, array{ClaimFacts}>
     */
    public static function claims(): iterable
    {
        foreach ([1, 14_999, 15_000, 15_001, 149_999, 150_001, 999_999, 1_000_001, 7_500_000] as $amount) {
            foreach (ItemClass::cases() as $item) {
                foreach (Negligence::cases() as $negligence) {
                    foreach ([3_000_000, 5_000_000, 9_000_000] as $value) {
                        foreach ([Circumstance::None, Circumstance::War] as $circumstance) {
                            yield "{$amount} {$item->value} {$negligence->value} {$value} {$circumstance->value}" => [self::claim($amount, Peril::Brand, $value, $negligence, $item, $circumstance)];
                        }
                    }
                }
            }
        }
    }

    #[DataProvider('claims')]
    public function testNoVerdictPaysMoreThanClaimedOrLessThanNothingAndEveryOneIsGrounded(ClaimFacts $claim): void
    {
        foreach ([self::terms(), self::terms(waiver: 6_000_000, deductible: 0), self::terms(sum: 2_000_000, waiver: 0, deductible: 50_000)] as $terms) {
            $verdict = self::decide($claim, $terms);

            self::assertGreaterThanOrEqual(0, $verdict->payout->value);
            self::assertLessThanOrEqual($claim->amount->value, $verdict->payout->value + $verdict->deductibleApplied->value);
            self::assertLessThanOrEqual($terms->deductible->value, $verdict->deductibleApplied->value);
            self::assertSame(Outcome::NotCovered === $verdict->outcome, Circumstance::War === $claim->circumstance);
            self::assertSame(Outcome::ReductionPossible === $verdict->outcome, Negligence::Gross === $claim->negligence && Circumstance::War !== $claim->circumstance);
            self::assertTrue(EffectType::Open !== ($verdict->reductions[0]->type ?? null) || Outcome::ReductionPossible === $verdict->outcome);
        }
    }
}
