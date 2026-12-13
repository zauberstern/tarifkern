<?php

declare(strict_types=1);

namespace App\Domain\Rules;

final readonly class Rule
{
    public const string ANY_PERIL = '*';

    /**
     * @param non-empty-list<Anchor> $anchors
     */
    public function __construct(
        public string $id,
        public string $peril,
        public RuleKind $kind,
        public Condition $condition,
        public Effect $effect,
        public array $anchors,
    ) {
    }

    /**
     * @param array<array-key, mixed> $condition
     * @param array<array-key, mixed> $effect
     * @param array<array-key, mixed> $citations
     */
    public static function fromData(string $id, string $peril, string $kind, array $condition, array $effect, array $citations): self
    {
        $ruleKind = RuleKind::tryFrom($kind) ?? throw new InvalidRule("Rule {$id}: unknown kind {$kind}.");
        if (self::ANY_PERIL !== $peril && null === Peril::tryFrom($peril)) {
            throw new InvalidRule("Rule {$id}: unknown peril {$peril}.");
        }
        $anchors = [];
        foreach ($citations as $citation) {
            $clauseId = \is_array($citation) ? ($citation['clauseId'] ?? null) : null;
            $phrase = \is_array($citation) ? ($citation['anchor'] ?? null) : null;
            $anchors[] = \is_string($clauseId) && \is_string($phrase)
                ? new Anchor($clauseId, $phrase)
                : throw new InvalidRule("Rule {$id}: a citation is {clauseId, anchor}.");
        }
        if ([] === $anchors) {
            throw new InvalidRule("Rule {$id} cites nothing.");
        }

        return new self($id, $peril, $ruleKind, Condition::fromArray($condition), Effect::fromArray($ruleKind, $effect), $anchors);
    }

    /**
     * @param array<string, int|string> $facts
     */
    public function appliesTo(Peril $peril, array $facts): bool
    {
        return (self::ANY_PERIL === $this->peril || $peril->value === $this->peril) && $this->condition->holds($facts);
    }
}
