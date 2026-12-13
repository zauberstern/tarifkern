<?php

declare(strict_types=1);

namespace App\Domain\Rules;

use App\Domain\Shared\Cents;

/** One step from the amount claimed towards the payout. */
final readonly class Reduction
{
    public function __construct(
        public string $ruleId,
        public EffectType $type,
        public ?string $figure,
        public Cents $before,
        public Cents $after,
    ) {
    }

    /**
     * @return array{ruleId: string, type: string, figure: ?string, beforeCents: int, afterCents: int}
     */
    public function toPayload(): array
    {
        return [
            'ruleId' => $this->ruleId,
            'type' => $this->type->value,
            'figure' => $this->figure,
            'beforeCents' => $this->before->value,
            'afterCents' => $this->after->value,
        ];
    }
}
