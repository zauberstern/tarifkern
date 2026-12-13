<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

final readonly class TrapWarning
{
    /**
     * @param array<string, int> $figures numbers the explanation needs, e.g. the payout ratio in basis points
     */
    public function __construct(public TrapCode $code, public array $figures = [])
    {
    }

    /**
     * @return array{code: string, figures: array<string, int>}
     */
    public function toPayload(): array
    {
        return ['code' => $this->code->value, 'figures' => $this->figures];
    }
}
