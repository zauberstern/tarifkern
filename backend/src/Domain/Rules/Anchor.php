<?php

declare(strict_types=1);

namespace App\Domain\Rules;

/** Where a rule rests: a clause, and a phrase that must occur in it word for word. */
final readonly class Anchor
{
    public function __construct(public string $clauseId, public string $phrase)
    {
        if ('' === $clauseId || '' === trim($phrase)) {
            throw new InvalidRule('A citation names a clause and a phrase in it.');
        }
    }
}
