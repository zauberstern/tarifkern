<?php

declare(strict_types=1);

namespace App\Domain\Rules;

/**
 * A rule's condition: `and`, `or`, `not`, `cmp` and `in` over named facts.
 *
 *     {"and": [{"cmp": ["itemClass", "=", "wertsachen"]}, {"cmp": ["sumInsuredCents", "<", {"fact": "waiverSumCents"}]}]}
 *
 * An empty `and` is always true. Parsing rejects anything else, so a typo in
 * rule data fails when the rule is loaded and not as a wrong verdict.
 */
final readonly class Condition
{
    private const array ORDERING = ['<', '<=', '>', '>='];

    /**
     * @param list<self>       $operands
     * @param list<int|string> $set
     */
    private function __construct(
        private string $op,
        private array $operands = [],
        private string $field = '',
        private string $comparison = '',
        private int|string $value = 0,
        private ?string $otherField = null,
        private array $set = [],
    ) {
    }

    /**
     * @param array<array-key, mixed> $ast
     */
    public static function fromArray(array $ast): self
    {
        if (1 !== \count($ast)) {
            throw new InvalidRule('A condition has exactly one operator.');
        }
        $op = array_key_first($ast);
        $body = $ast[$op];

        return match (true) {
            \in_array($op, ['and', 'or'], true) && \is_array($body) && array_is_list($body) => new self($op, array_map(self::parse(...), $body)),
            'not' === $op => new self('not', [self::parse($body)]),
            'cmp' === $op && \is_array($body) => self::comparison($body),
            'in' === $op && \is_array($body) => self::membership($body),
            default => throw new InvalidRule('Unknown or malformed condition operator.'),
        };
    }

    private static function parse(mixed $ast): self
    {
        return \is_array($ast) ? self::fromArray($ast) : throw new InvalidRule('A condition is an object.');
    }

    /**
     * @param array<array-key, mixed> $body
     */
    private static function comparison(array $body): self
    {
        if (3 !== \count($body) || !array_is_list($body) || !\is_string($body[0]) || !\is_string($body[1])) {
            throw new InvalidRule('cmp is [field, operator, value].');
        }
        [$field, $comparison, $value] = $body;
        if (!\in_array($comparison, ['=', '!=', ...self::ORDERING], true)) {
            throw new InvalidRule("Unknown comparison {$comparison}.");
        }
        if (\is_array($value)) {
            $other = $value['fact'] ?? null;

            return \is_string($other) && 1 === \count($value)
                ? new self('cmp', field: $field, comparison: $comparison, otherField: $other)
                : throw new InvalidRule('A fact reference is {"fact": name}.');
        }
        if (!\is_int($value) && !\is_string($value)) {
            throw new InvalidRule('A comparison value is an integer, a string or a fact reference.');
        }

        return new self('cmp', field: $field, comparison: $comparison, value: $value);
    }

    /**
     * @param array<array-key, mixed> $body
     */
    private static function membership(array $body): self
    {
        if (2 !== \count($body) || !array_is_list($body) || !\is_string($body[0]) || !\is_array($body[1])) {
            throw new InvalidRule('in is [field, [values]].');
        }
        $set = [];
        foreach ($body[1] as $value) {
            $set[] = \is_int($value) || \is_string($value) ? $value : throw new InvalidRule('A set holds integers and strings.');
        }

        return new self('in', field: $body[0], set: $set);
    }

    /**
     * @param array<string, int|string> $facts
     */
    public function holds(array $facts): bool
    {
        switch ($this->op) {
            case 'and':
                return array_all($this->operands, static fn (self $operand): bool => $operand->holds($facts));
            case 'or':
                return array_any($this->operands, static fn (self $operand): bool => $operand->holds($facts));
            case 'not':
                return !$this->operands[0]->holds($facts);
            case 'in':
                return \in_array(self::fact($facts, $this->field), $this->set, true);
        }

        $left = self::fact($facts, $this->field);
        $right = null === $this->otherField ? $this->value : self::fact($facts, $this->otherField);
        if ('=' === $this->comparison) {
            return $left === $right;
        }
        if ('!=' === $this->comparison) {
            return $left !== $right;
        }
        if (!\is_int($left) || !\is_int($right)) {
            throw new InvalidRule("{$this->field} {$this->comparison} compares amounts, not text.");
        }

        return match ($this->comparison) {
            '<' => $left < $right,
            '<=' => $left <= $right,
            '>' => $left > $right,
            default => $left >= $right,
        };
    }

    /**
     * @param array<string, int|string> $facts
     */
    private static function fact(array $facts, string $name): int|string
    {
        return $facts[$name] ?? throw new InvalidRule("Unknown fact {$name}.");
    }
}
