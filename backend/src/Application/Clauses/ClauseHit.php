<?php

declare(strict_types=1);

namespace App\Application\Clauses;

use App\Domain\Rules\Clause;

/** A clause a search found, with how well it matched (higher is better; only the order means anything). */
final readonly class ClauseHit
{
    public function __construct(public Clause $clause, public int $score)
    {
    }

    /**
     * @return array{clauseId: string, document: string, sectionRef: string, text: string, score: int}
     */
    public function toPayload(): array
    {
        return [
            'clauseId' => $this->clause->id,
            'document' => $this->clause->document,
            'sectionRef' => $this->clause->sectionRef,
            'text' => $this->clause->text,
            'score' => $this->score,
        ];
    }
}
