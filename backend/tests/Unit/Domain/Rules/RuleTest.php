<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Rules;

use App\Domain\Rules\Anchor;
use App\Domain\Rules\Circumstance;
use App\Domain\Rules\ClaimFacts;
use App\Domain\Rules\ContractTerms;
use App\Domain\Rules\EffectType;
use App\Domain\Rules\InvalidRule;
use App\Domain\Rules\ItemClass;
use App\Domain\Rules\Location;
use App\Domain\Rules\Negligence;
use App\Domain\Rules\Peril;
use App\Domain\Rules\Rule;
use App\Domain\Rules\RuleKind;
use App\Domain\Shared\Cents;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class RuleTest extends TestCase
{
    private const array CITATION = [['clauseId' => 't:1', 'anchor' => 'Brand']];
    private const array FACTS = ['circumstance' => 'keine'];

    public function testARuleIsReadFromItsData(): void
    {
        $rule = Rule::fromData('r1', 'brand', 'SUBLIMIT', ['and' => []], ['capCents' => 100], [...self::CITATION, ['clauseId' => 't:2', 'anchor' => 'Euro']]);

        self::assertSame(['r1', 'brand', RuleKind::Sublimit, EffectType::CapCents], [$rule->id, $rule->peril, $rule->kind, $rule->effect->type]);
        self::assertEquals([new Anchor('t:1', 'Brand'), new Anchor('t:2', 'Euro')], $rule->anchors);
    }

    public function testARuleAppliesToItsPerilWhenItsConditionHolds(): void
    {
        $rule = Rule::fromData('r1', 'brand', 'COVER', ['cmp' => ['circumstance', '=', 'keine']], [], self::CITATION);

        self::assertTrue($rule->appliesTo(Peril::Brand, self::FACTS));
        self::assertFalse($rule->appliesTo(Peril::Leitungswasser, self::FACTS));
        self::assertFalse($rule->appliesTo(Peril::Brand, ['circumstance' => 'krieg']));
    }

    public function testARuleForAnyPerilAppliesToEveryPeril(): void
    {
        $rule = Rule::fromData('r1', '*', 'EXCLUSION', ['cmp' => ['circumstance', '=', 'keine']], [], self::CITATION);

        foreach (Peril::cases() as $peril) {
            self::assertTrue($rule->appliesTo($peril, self::FACTS));
        }
        self::assertFalse($rule->appliesTo(Peril::Brand, ['circumstance' => 'krieg']));
    }

    /**
     * @return iterable<string, array{string, string, array<array-key, mixed>, string}>
     */
    public static function unreadable(): iterable
    {
        yield 'unknown kind' => ['brand', 'BONUS', self::CITATION, 'Rule r1: unknown kind BONUS.'];
        yield 'unknown peril' => ['hochwasser', 'COVER', self::CITATION, 'Rule r1: unknown peril hochwasser.'];
        yield 'no citation' => ['brand', 'COVER', [], 'Rule r1 cites nothing.'];
        yield 'citation is not an object' => ['brand', 'COVER', ['t:1'], 'Rule r1: a citation is {clauseId, anchor}.'];
        yield 'citation without anchor' => ['brand', 'COVER', [['clauseId' => 't:1']], 'Rule r1: a citation is {clauseId, anchor}.'];
        yield 'citation without clause' => ['brand', 'COVER', [['anchor' => 'Brand']], 'Rule r1: a citation is {clauseId, anchor}.'];
        yield 'numeric clause id' => ['brand', 'COVER', [['clauseId' => 1, 'anchor' => 'Brand']], 'Rule r1: a citation is {clauseId, anchor}.'];
        yield 'numeric anchor' => ['brand', 'COVER', [['clauseId' => 't:1', 'anchor' => 1]], 'Rule r1: a citation is {clauseId, anchor}.'];
        yield 'empty clause id' => ['brand', 'COVER', [['clauseId' => '', 'anchor' => 'Brand']], 'A citation names a clause and a phrase in it.'];
        yield 'blank anchor' => ['brand', 'COVER', [['clauseId' => 't:1', 'anchor' => '  ']], 'A citation names a clause and a phrase in it.'];
        yield 'second citation malformed' => ['brand', 'COVER', [...self::CITATION, 'x'], 'Rule r1: a citation is {clauseId, anchor}.'];
    }

    /**
     * @param array<array-key, mixed> $citations
     */
    #[DataProvider('unreadable')]
    public function testUnreadableRuleDataIsRejected(string $peril, string $kind, array $citations, string $message): void
    {
        $this->expectException(InvalidRule::class);
        $this->expectExceptionMessage($message);
        Rule::fromData('r1', $peril, $kind, ['and' => []], [], $citations);
    }

    public function testAnEffectThatDoesNotFitTheKindIsRejected(): void
    {
        $this->expectException(InvalidRule::class);
        Rule::fromData('r1', 'brand', 'COVER', ['and' => []], ['capCents' => 1], self::CITATION);
    }

    public function testAMalformedConditionIsRejected(): void
    {
        $this->expectException(InvalidRule::class);
        Rule::fromData('r1', 'brand', 'COVER', ['maybe' => []], [], self::CITATION);
    }

    public function testEveryFactARuleMayTestIsNamed(): void
    {
        $claim = new ClaimFacts(Peril::Einbruchdiebstahl, Cents::of(120_000), Cents::of(6_000_000), Negligence::Gross, 70, Location::Away, ItemClass::Bicycle, Circumstance::NoBreakIn);
        $terms = new ContractTerms(Cents::of(5_000_000), Cents::of(4_550_000), Cents::of(15_000));

        self::assertSame(
            [
                'peril' => 'einbruchdiebstahl',
                'amountCents' => 120_000,
                'householdValueCents' => 6_000_000,
                'negligence' => 'grob',
                'daysUnoccupied' => 70,
                'location' => 'unterwegs',
                'itemClass' => 'fahrrad',
                'circumstance' => 'ohne_einbruch',
                'sumInsuredCents' => 5_000_000,
                'waiverSumCents' => 4_550_000,
                'deductibleCents' => 15_000,
            ],
            $terms->factsWith($claim),
        );
    }

    public function testAClaimDefaultsToTheOrdinaryCase(): void
    {
        $claim = new ClaimFacts(Peril::Brand, Cents::of(1), Cents::of(1));

        self::assertSame([Negligence::None, 0, Location::Home, ItemClass::Household, Circumstance::None], [$claim->negligence, $claim->daysUnoccupied, $claim->location, $claim->itemClass, $claim->circumstance]);
    }

    /**
     * @return iterable<string, array{int, int, int, bool}>
     */
    public static function claimBounds(): iterable
    {
        $max = ClaimFacts::MAX_AMOUNT_CENTS;

        yield 'smallest' => [1, 1, 0, true];
        yield 'largest' => [$max, $max, ClaimFacts::MAX_DAYS, true];
        yield 'no amount' => [0, 1, 0, false];
        yield 'amount too large' => [$max + 1, 1, 0, false];
        yield 'no household value' => [1, 0, 0, false];
        yield 'household value too large' => [1, $max + 1, 0, false];
        yield 'negative days' => [1, 1, -1, false];
        yield 'too many days' => [1, 1, ClaimFacts::MAX_DAYS + 1, false];
    }

    #[DataProvider('claimBounds')]
    public function testAClaimStaysWithinBounds(int $amount, int $value, int $days, bool $valid): void
    {
        if (!$valid) {
            $this->expectException(\InvalidArgumentException::class);
        }
        $claim = new ClaimFacts(Peril::Brand, Cents::of($amount), Cents::of($value), daysUnoccupied: $days);

        self::assertSame([$amount, $value, $days], [$claim->amount->value, $claim->householdValue->value, $claim->daysUnoccupied]);
    }

    /**
     * @return iterable<string, array{int, int, int, bool}>
     */
    public static function termBounds(): iterable
    {
        $max = ClaimFacts::MAX_AMOUNT_CENTS;

        yield 'smallest' => [1, 0, 0, true];
        yield 'largest' => [$max, $max, $max, true];
        yield 'no sum' => [0, 0, 0, false];
        yield 'sum too large' => [$max + 1, 0, 0, false];
        yield 'negative waiver sum' => [1, -1, 0, false];
        yield 'waiver sum too large' => [1, $max + 1, 0, false];
        yield 'deductible too large' => [1, 0, $max + 1, false];
    }

    #[DataProvider('termBounds')]
    public function testContractTermsStayWithinBounds(int $sum, int $waiver, int $deductible, bool $valid): void
    {
        if (!$valid) {
            $this->expectException(\InvalidArgumentException::class);
        }
        $terms = new ContractTerms(Cents::of($sum), Cents::of($waiver), Cents::of($deductible));

        self::assertSame([$sum, $waiver, $deductible], [$terms->sumInsured->value, $terms->waiverSum->value, $terms->deductible->value]);
    }
}
