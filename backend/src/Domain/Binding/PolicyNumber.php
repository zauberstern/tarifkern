<?php

declare(strict_types=1);

namespace App\Domain\Binding;

final class PolicyNumber
{
    /**
     * Derived from the attempt, so binding the same attempt twice can never
     * produce two numbers.
     */
    public static function forAttempt(string $attemptId): string
    {
        return 'TK-'.strtoupper(substr(hash('sha256', 'policy|'.$attemptId), 0, 12));
    }
}
