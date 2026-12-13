<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Rules;

use App\Domain\Rules\Condition;
use App\Domain\Rules\InvalidRule;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ConditionTest extends TestCase
{
    private const array FACTS = ['peril' => 'brand', 'amountCents' => 500, 'sumCents' => 500, 'limitCents' => 800];

    /**
     * @return iterable<string, array{array<array-key, mixed>, bool}>
     */
    public static function conditions(): iterable
    {
        $yes = ['cmp' => ['peril', '=', 'brand']];
        $no = ['cmp' => ['peril', '=', 'sturm_hagel']];

        yield 'equal text' => [$yes, true];
        yield 'unequal text' => [$no, false];
        yield 'equal amount' => [['cmp' => ['amountCents', '=', 500]], true];
        yield 'text never equals a number' => [['cmp' => ['amountCents', '=', '500']], false];
        yield '!= holds' => [['cmp' => ['peril', '!=', 'sturm_hagel']], true];
        yield '!= fails' => [['cmp' => ['peril', '!=', 'brand']], false];
        yield '< holds' => [['cmp' => ['amountCents', '<', 501]], true];
        yield '< fails on equal' => [['cmp' => ['amountCents', '<', 500]], false];
        yield '<= holds on equal' => [['cmp' => ['amountCents', '<=', 500]], true];
        yield '<= fails' => [['cmp' => ['amountCents', '<=', 499]], false];
        yield '> holds' => [['cmp' => ['amountCents', '>', 499]], true];
        yield '> fails on equal' => [['cmp' => ['amountCents', '>', 500]], false];
        yield '>= holds on equal' => [['cmp' => ['amountCents', '>=', 500]], true];
        yield '>= fails' => [['cmp' => ['amountCents', '>=', 501]], false];
        yield 'fact against fact, less' => [['cmp' => ['amountCents', '<', ['fact' => 'limitCents']]], true];
        yield 'fact against fact, equal' => [['cmp' => ['amountCents', '=', ['fact' => 'sumCents']]], true];
        yield 'fact against fact, not greater' => [['cmp' => ['amountCents', '>', ['fact' => 'limitCents']]], false];
        yield 'in holds' => [['in' => ['peril', ['sturm_hagel', 'brand']]], true];
        yield 'in fails' => [['in' => ['peril', ['sturm_hagel']]], false];
        yield 'in is strict about type' => [['in' => ['amountCents', ['500']]], false];
        yield 'in with a number' => [['in' => ['amountCents', [1, 500]]], true];
        yield 'empty and is true' => [['and' => []], true];
        yield 'empty or is false' => [['or' => []], false];
        yield 'and needs all' => [['and' => [$yes, $no]], false];
        yield 'and with all' => [['and' => [$yes, $yes]], true];
        yield 'or needs one' => [['or' => [$no, $yes]], true];
        yield 'or with none' => [['or' => [$no, $no]], false];
        yield 'not' => [['not' => $no], true];
        yield 'not not' => [['not' => ['not' => $no]], false];
        yield 'nested' => [['and' => [['or' => [$no, $yes]], ['not' => $no]]], true];
    }

    /**
     * @param array<array-key, mixed> $ast
     */
    #[DataProvider('conditions')]
    public function testAConditionHoldsOrNot(array $ast, bool $expected): void
    {
        self::assertSame($expected, Condition::fromArray($ast)->holds(self::FACTS));
    }

    /**
     * @return iterable<string, array{array<array-key, mixed>, string}>
     */
    public static function malformed(): iterable
    {
        yield 'no operator' => [[], 'exactly one operator'];
        yield 'two operators' => [['and' => [], 'or' => []], 'exactly one operator'];
        yield 'unknown operator' => [['xor' => []], 'Unknown or malformed'];
        yield 'and over a map' => [['and' => ['a' => ['and' => []]]], 'Unknown or malformed'];
        yield 'and over a scalar' => [['and' => 1], 'Unknown or malformed'];
        yield 'or over a scalar' => [['or' => 'x'], 'Unknown or malformed'];
        yield 'operand is not an object' => [['and' => ['x']], 'A condition is an object'];
        yield 'not over a scalar' => [['not' => 1], 'A condition is an object'];
        yield 'cmp over a scalar' => [['cmp' => 'x'], 'Unknown or malformed'];
        yield 'cmp with two parts' => [['cmp' => ['peril', '=']], 'cmp is [field, operator, value]'];
        yield 'cmp with four parts' => [['cmp' => ['peril', '=', 'a', 'b']], 'cmp is [field, operator, value]'];
        yield 'cmp as a map' => [['cmp' => ['a' => 'peril', 'b' => '=', 'c' => 'x']], 'cmp is [field, operator, value]'];
        yield 'cmp with a numeric field' => [['cmp' => [1, '=', 'x']], 'cmp is [field, operator, value]'];
        yield 'cmp with a numeric operator' => [['cmp' => ['peril', 1, 'x']], 'cmp is [field, operator, value]'];
        yield 'unknown comparison' => [['cmp' => ['peril', '~', 'x']], 'Unknown comparison ~.'];
        yield 'float value' => [['cmp' => ['amountCents', '<', 1.5]], 'integer, a string or a fact reference'];
        yield 'null value' => [['cmp' => ['amountCents', '=', null]], 'integer, a string or a fact reference'];
        yield 'fact reference without a name' => [['cmp' => ['amountCents', '<', ['other' => 'x']]], 'A fact reference is'];
        yield 'fact reference with a numeric name' => [['cmp' => ['amountCents', '<', ['fact' => 1]]], 'A fact reference is'];
        yield 'fact reference with extras' => [['cmp' => ['amountCents', '<', ['fact' => 'sumCents', 'x' => 1]]], 'A fact reference is'];
        yield 'in over a scalar' => [['in' => 'x'], 'Unknown or malformed'];
        yield 'in with one part' => [['in' => ['peril']], 'in is [field, [values]]'];
        yield 'in with three parts' => [['in' => ['peril', ['a'], 'b']], 'in is [field, [values]]'];
        yield 'in as a map' => [['in' => ['a' => 'peril', 'b' => ['x']]], 'in is [field, [values]]'];
        yield 'in with a numeric field' => [['in' => [1, ['a']]], 'in is [field, [values]]'];
        yield 'in over a scalar set' => [['in' => ['peril', 'brand']], 'in is [field, [values]]'];
        yield 'in with a float' => [['in' => ['peril', [1.5]]], 'A set holds integers and strings'];
    }

    /**
     * @param array<array-key, mixed> $ast
     */
    #[DataProvider('malformed')]
    public function testMalformedRuleDataIsRejectedWhenRead(array $ast, string $message): void
    {
        $this->expectException(InvalidRule::class);
        $this->expectExceptionMessage($message);
        Condition::fromArray($ast);
    }

    /**
     * @return iterable<string, array{array<array-key, mixed>, string}>
     */
    public static function unanswerable(): iterable
    {
        yield 'unknown fact' => [['cmp' => ['colour', '=', 'red']], 'Unknown fact colour.'];
        yield 'unknown fact on the right' => [['cmp' => ['amountCents', '<', ['fact' => 'colour']]], 'Unknown fact colour.'];
        yield 'unknown fact in a set' => [['in' => ['colour', ['red']]], 'Unknown fact colour.'];
        yield 'ordering text' => [['cmp' => ['peril', '<', 'z']], 'peril < compares amounts, not text.'];
        yield 'ordering an amount against text' => [['cmp' => ['amountCents', '>=', 'z']], 'amountCents >= compares amounts, not text.'];
    }

    /**
     * @param array<array-key, mixed> $ast
     */
    #[DataProvider('unanswerable')]
    public function testAConditionThatCannotBeAnsweredIsAnErrorAndNeverFalse(array $ast, string $message): void
    {
        $condition = Condition::fromArray($ast);
        $this->expectException(InvalidRule::class);
        $this->expectExceptionMessage($message);
        $condition->holds(self::FACTS);
    }

    public function testAndAndOrStopAtTheFirstDecidingOperand(): void
    {
        $unknown = ['cmp' => ['colour', '=', 'red']];
        self::assertFalse(Condition::fromArray(['and' => [['cmp' => ['peril', '=', 'x']], $unknown]])->holds(self::FACTS));
        self::assertTrue(Condition::fromArray(['or' => [['cmp' => ['peril', '=', 'brand']], $unknown]])->holds(self::FACTS));
    }
}
