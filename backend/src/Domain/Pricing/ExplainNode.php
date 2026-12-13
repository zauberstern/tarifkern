<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

use App\Domain\Shared\Cents;

/**
 * One line of "how this price came about": the amount after this step, the
 * factor that produced it (if any) and where the figure comes from.
 */
final readonly class ExplainNode
{
    /**
     * @param list<self> $children
     */
    public function __construct(
        public string $code,
        public Cents $amount,
        public ?int $factorBp,
        public string $source,
        public array $children = [],
    ) {
    }

    /**
     * @return array{code: string, amount: int, factorBp: int|null, source: string, children: list<array<string, mixed>>}
     */
    public function toPayload(): array
    {
        return [
            'code' => $this->code,
            'amount' => $this->amount->value,
            'factorBp' => $this->factorBp,
            'source' => $this->source,
            'children' => array_map(static fn (self $child): array => $child->toPayload(), $this->children),
        ];
    }
}
