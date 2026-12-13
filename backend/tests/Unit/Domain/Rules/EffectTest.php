<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Rules;

use App\Domain\Rules\Effect;
use App\Domain\Rules\EffectType;
use App\Domain\Rules\InvalidRule;
use App\Domain\Rules\RuleKind;
use App\Domain\Shared\Cents;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class EffectTest extends TestCase
{
    private const array FACTS = ['one' => 1, 'sumInsuredCents' => 5_000_000, 'householdValueCents' => 8_000_000, 'peril' => 'brand', 'zero' => 0, 'negative' => -1];

    /**
     * @return iterable<string, array{RuleKind, array<array-key, mixed>, int, int, ?string}>
     */
    public static function effects(): iterable
    {
        yield 'cover leaves the amount' => [RuleKind::Cover, [], 700_000, 700_000, null];
        yield 'exclusion carries no arithmetic' => [RuleKind::Exclusion, [], 700_000, 700_000, null];
        yield 'fixed cap cuts' => [RuleKind::Sublimit, ['capCents' => 150_000], 700_000, 150_000, '1.500 Euro'];
        yield 'fixed cap leaves a smaller amount' => [RuleKind::Sublimit, ['capCents' => 150_000], 90_000, 90_000, '1.500 Euro'];
        yield 'fixed cap at the amount' => [RuleKind::Sublimit, ['capCents' => 150_000], 150_000, 150_000, '1.500 Euro'];
        yield 'a cap under one euro prints as zero euros' => [RuleKind::Sublimit, ['capCents' => 99], 700, 99, '0 Euro'];
        yield 'a large cap is grouped the German way' => [RuleKind::Sublimit, ['capCents' => 123_456_700], 1, 1, '1.234.567 Euro'];
        yield 'share of the sum cuts' => [RuleKind::Sublimit, ['capPercentOfSum' => 20], 1_200_000, 1_000_000, '20 Prozent'];
        yield 'share of the sum leaves a smaller amount' => [RuleKind::Sublimit, ['capPercentOfSum' => 20], 999_999, 999_999, '20 Prozent'];
        yield 'one percent' => [RuleKind::Sublimit, ['capPercentOfSum' => 1], 80_000, 50_000, '1 Prozent'];
        yield 'ninety-nine percent' => [RuleKind::Sublimit, ['capPercentOfSum' => 99], 5_000_000, 4_950_000, '99 Prozent'];
        yield 'proportional' => [RuleKind::Reduction, ['type' => 'proportional', 'numerator' => 'sumInsuredCents', 'denominator' => 'householdValueCents'], 800_000, 500_000, null];
        yield 'proportional rounds down' => [RuleKind::Reduction, ['type' => 'proportional', 'numerator' => 'sumInsuredCents', 'denominator' => 'householdValueCents'], 3, 1, null];
        yield 'proportional never raises' => [RuleKind::Reduction, ['type' => 'proportional', 'numerator' => 'householdValueCents', 'denominator' => 'sumInsuredCents'], 800_000, 800_000, null];
        yield 'a zero denominator pays nothing extra' => [RuleKind::Reduction, ['type' => 'proportional', 'numerator' => 'sumInsuredCents', 'denominator' => 'zero'], 10, 10, null];
        yield 'a denominator of one divides by one' => [RuleKind::Reduction, ['type' => 'proportional', 'numerator' => 'one', 'denominator' => 'one'], 10, 10, null];
        yield 'a zero numerator pays nothing' => [RuleKind::Reduction, ['type' => 'proportional', 'numerator' => 'zero', 'denominator' => 'sumInsuredCents'], 10, 0, null];
        yield 'open leaves the amount' => [RuleKind::Reduction, ['type' => 'open'], 700_000, 700_000, null];
        yield 'waived leaves the amount' => [RuleKind::Reduction, ['type' => 'waived'], 700_000, 700_000, null];
    }

    /**
     * @param array<array-key, mixed> $data
     */
    #[DataProvider('effects')]
    public function testAnEffectShapesTheAmountAndNamesItsFigure(RuleKind $kind, array $data, int $before, int $after, ?string $figure): void
    {
        $effect = Effect::fromArray($kind, $data);

        self::assertSame($after, $effect->apply(Cents::of($before), self::FACTS)->value);
        self::assertSame($figure, $effect->figure());
    }

    public function testEffectTypesAreNamed(): void
    {
        self::assertSame(EffectType::None, Effect::fromArray(RuleKind::Cover, [])->type);
        self::assertSame(EffectType::CapCents, Effect::fromArray(RuleKind::Sublimit, ['capCents' => 1])->type);
        self::assertSame(EffectType::CapPercentOfSum, Effect::fromArray(RuleKind::Sublimit, ['capPercentOfSum' => 1])->type);
        self::assertSame(EffectType::Proportional, Effect::fromArray(RuleKind::Reduction, ['type' => 'proportional', 'numerator' => 'a', 'denominator' => 'b'])->type);
        self::assertSame(EffectType::Open, Effect::fromArray(RuleKind::Reduction, ['type' => 'open'])->type);
        self::assertSame(EffectType::Waived, Effect::fromArray(RuleKind::Reduction, ['type' => 'waived'])->type);
    }

    /**
     * @return iterable<string, array{RuleKind, array<array-key, mixed>, string}>
     */
    public static function misfits(): iterable
    {
        $proportional = ['type' => 'proportional', 'numerator' => 'a', 'denominator' => 'b'];

        yield 'cover with parameters' => [RuleKind::Cover, ['capCents' => 1], 'Cover and exclusion rules have no effect parameters.'];
        yield 'exclusion with parameters' => [RuleKind::Exclusion, ['type' => 'open'], 'Cover and exclusion rules have no effect parameters.'];
        yield 'sublimit without a cap' => [RuleKind::Sublimit, [], 'Effect does not fit a SUBLIMIT rule.'];
        yield 'zero cap' => [RuleKind::Sublimit, ['capCents' => 0], 'Effect does not fit a SUBLIMIT rule.'];
        yield 'text cap' => [RuleKind::Sublimit, ['capCents' => '100'], 'Effect does not fit a SUBLIMIT rule.'];
        yield 'cap with extras' => [RuleKind::Sublimit, ['capCents' => 100, 'x' => 1], 'Effect does not fit a SUBLIMIT rule.'];
        yield 'zero percent' => [RuleKind::Sublimit, ['capPercentOfSum' => 0], 'Effect does not fit a SUBLIMIT rule.'];
        yield 'hundred percent is no limit' => [RuleKind::Sublimit, ['capPercentOfSum' => 100], 'Effect does not fit a SUBLIMIT rule.'];
        yield 'text percent' => [RuleKind::Sublimit, ['capPercentOfSum' => '20'], 'Effect does not fit a SUBLIMIT rule.'];
        yield 'percent with extras' => [RuleKind::Sublimit, ['capPercentOfSum' => 20, 'x' => 1], 'Effect does not fit a SUBLIMIT rule.'];
        yield 'sublimit that is a reduction' => [RuleKind::Sublimit, ['type' => 'open'], 'Effect does not fit a SUBLIMIT rule.'];
        yield 'sublimit that is proportional' => [RuleKind::Sublimit, $proportional, 'Effect does not fit a SUBLIMIT rule.'];
        yield 'reduction that is a cap' => [RuleKind::Reduction, ['capCents' => 100], 'Effect does not fit a REDUCTION rule.'];
        yield 'reduction that is a share' => [RuleKind::Reduction, ['capPercentOfSum' => 20], 'Effect does not fit a REDUCTION rule.'];
        yield 'reduction without a type' => [RuleKind::Reduction, [], 'Effect does not fit a REDUCTION rule.'];
        yield 'unknown reduction' => [RuleKind::Reduction, ['type' => 'half'], 'Effect does not fit a REDUCTION rule.'];
        yield 'open with extras' => [RuleKind::Reduction, ['type' => 'open', 'x' => 1], 'Effect does not fit a REDUCTION rule.'];
        yield 'waived with extras' => [RuleKind::Reduction, ['type' => 'waived', 'x' => 1], 'Effect does not fit a REDUCTION rule.'];
        yield 'proportional without facts' => [RuleKind::Reduction, ['type' => 'proportional'], 'Effect does not fit a REDUCTION rule.'];
        yield 'proportional with a numeric numerator' => [RuleKind::Reduction, ['numerator' => 1] + $proportional, 'Effect does not fit a REDUCTION rule.'];
        yield 'proportional with a numeric denominator' => [RuleKind::Reduction, ['denominator' => 1] + $proportional, 'Effect does not fit a REDUCTION rule.'];
        yield 'proportional with extras' => [RuleKind::Reduction, $proportional + ['x' => 1], 'Effect does not fit a REDUCTION rule.'];
    }

    /**
     * @param array<array-key, mixed> $data
     */
    #[DataProvider('misfits')]
    public function testAnEffectMustFitItsRuleKind(RuleKind $kind, array $data, string $message): void
    {
        $this->expectException(InvalidRule::class);
        $this->expectExceptionMessage($message);
        Effect::fromArray($kind, $data);
    }

    /**
     * @return iterable<string, array{array<array-key, mixed>, RuleKind, string}>
     */
    public static function notAmounts(): iterable
    {
        yield 'numerator is text' => [['type' => 'proportional', 'numerator' => 'peril', 'denominator' => 'sumInsuredCents'], RuleKind::Reduction, 'peril is not an amount.'];
        yield 'denominator is missing' => [['type' => 'proportional', 'numerator' => 'sumInsuredCents', 'denominator' => 'nowhere'], RuleKind::Reduction, 'nowhere is not an amount.'];
        yield 'numerator is negative' => [['type' => 'proportional', 'numerator' => 'negative', 'denominator' => 'sumInsuredCents'], RuleKind::Reduction, 'negative is not an amount.'];
    }

    /**
     * @param array<array-key, mixed> $data
     */
    #[DataProvider('notAmounts')]
    public function testArithmeticOnSomethingThatIsNotAnAmountIsAnError(array $data, RuleKind $kind, string $message): void
    {
        $effect = Effect::fromArray($kind, $data);
        $this->expectException(InvalidRule::class);
        $this->expectExceptionMessage($message);
        $effect->apply(Cents::of(100), self::FACTS);
    }

    public function testAShareNeedsTheSumInsured(): void
    {
        $this->expectException(InvalidRule::class);
        $this->expectExceptionMessage('sumInsuredCents is not an amount.');
        Effect::fromArray(RuleKind::Sublimit, ['capPercentOfSum' => 20])->apply(Cents::of(100), []);
    }
}
