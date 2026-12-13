<?php

declare(strict_types=1);

namespace App\Application\Clauses;

use App\Domain\Pricing\ProductLine;
use App\Domain\Rules\Clause;
use App\Domain\Rules\Rule;

/** The stored wordings, tariff conditions and statutes, and the rules that rest on them. */
interface ClauseLibrary
{
    /**
     * @return list<Rule> in a stable order
     */
    public function rulesOf(string $tariffId): array;

    /**
     * @param list<string> $clauseIds
     *
     * @return array<string, Clause> by id; ids that do not exist are absent
     */
    public function clauses(array $clauseIds): array;

    /**
     * Lexical search (ADR 0008): word stems, compound parts, rarer words weigh more.
     * Covers the line's model wording, the statutes and, if given, one tariff's own conditions.
     *
     * @return list<ClauseHit> best first
     */
    public function search(ProductLine $line, ?string $tariffId, string $query, int $limit): array;

    /**
     * Clauses of the same line whose stored vectors are closest to this one's.
     *
     * @return list<ClauseHit> closest first
     */
    public function related(string $clauseId, int $limit): array;
}
