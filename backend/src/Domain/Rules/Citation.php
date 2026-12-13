<?php

declare(strict_types=1);

namespace App\Domain\Rules;

final readonly class Citation
{
    public function __construct(public string $ruleId, public string $clauseId, public string $quote)
    {
    }
}
