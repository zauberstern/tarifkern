<?php

declare(strict_types=1);

namespace App\Domain\Rules;

use App\Domain\Shared\Cents;

/** What a rule does to the amount once its condition holds. */
final readonly class Effect
{
    /**
     * @param int $cap cents for CapCents, percent of the sum insured for CapPercentOfSum
     */
    private function __construct(
        public EffectType $type,
        private int $cap = 0,
        private string $numerator = '',
        private string $denominator = '',
    ) {
    }

    /**
     * @param array<array-key, mixed> $effect
     */
    public static function fromArray(RuleKind $kind, array $effect): self
    {
        $capCents = $effect['capCents'] ?? null;
        $capPercent = $effect['capPercentOfSum'] ?? null;
        $type = $effect['type'] ?? null;
        $numerator = $effect['numerator'] ?? null;
        $denominator = $effect['denominator'] ?? null;

        return match (true) {
            RuleKind::Cover === $kind || RuleKind::Exclusion === $kind => [] === $effect
                ? new self(EffectType::None)
                : throw new InvalidRule('Cover and exclusion rules have no effect parameters.'),
            RuleKind::Sublimit === $kind && \is_int($capCents) && $capCents > 0 && 1 === \count($effect) => new self(EffectType::CapCents, $capCents),
            RuleKind::Sublimit === $kind && \is_int($capPercent) && $capPercent > 0 && $capPercent < 100 && 1 === \count($effect) => new self(EffectType::CapPercentOfSum, $capPercent),
            RuleKind::Reduction === $kind && 'open' === $type && 1 === \count($effect) => new self(EffectType::Open),
            RuleKind::Reduction === $kind && 'waived' === $type && 1 === \count($effect) => new self(EffectType::Waived),
            RuleKind::Reduction === $kind && 'proportional' === $type && \is_string($numerator) && \is_string($denominator) && 3 === \count($effect) => new self(EffectType::Proportional, numerator: $numerator, denominator: $denominator),
            default => throw new InvalidRule("Effect does not fit a {$kind->value} rule."),
        };
    }

    /**
     * The amount left after this effect.
     *
     * @param array<string, int|string> $facts
     */
    public function apply(Cents $amount, array $facts): Cents
    {
        return match ($this->type) {
            EffectType::CapCents => Cents::of(min($amount->value, $this->cap)),
            EffectType::CapPercentOfSum => Cents::of(min($amount->value, intdiv(self::amountFact($facts, 'sumInsuredCents') * $this->cap, 100))),
            // Rounded down: the model never promises a cent the formula does not give.
            EffectType::Proportional => Cents::of(min($amount->value, intdiv(
                $amount->value * self::amountFact($facts, $this->numerator),
                max(1, self::amountFact($facts, $this->denominator)),
            ))),
            EffectType::None, EffectType::Open, EffectType::Waived => $amount,
        };
    }

    /** The figure this effect uses, as a clause would print it. A cited quote must contain it. */
    public function figure(): ?string
    {
        return match ($this->type) {
            EffectType::CapCents => number_format(intdiv($this->cap, 100), 0, ',', '.').' Euro',
            EffectType::CapPercentOfSum => "{$this->cap} Prozent",
            default => null,
        };
    }

    /**
     * @param array<string, int|string> $facts
     */
    private static function amountFact(array $facts, string $name): int
    {
        $value = $facts[$name] ?? null;

        return \is_int($value) && $value >= 0 ? $value : throw new InvalidRule("{$name} is not an amount.");
    }
}
