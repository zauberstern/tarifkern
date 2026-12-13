<?php

declare(strict_types=1);

namespace App\Infrastructure\Postgres;

use App\Application\Clauses\ClauseHit;
use App\Application\Clauses\ClauseLibrary;
use App\Domain\Pricing\ProductLine;
use App\Domain\Rules\Clause;
use App\Domain\Rules\Rule;

final readonly class PgClauseLibrary implements ClauseLibrary
{
    /**
     * Scores a clause by the query's word stems it contains. A stem counts
     * more the fewer clauses use it, and fully only where it stands in the
     * clause's own text (weights A/B); compound parts and the section's
     * question (weight C) count less. A long typed compound also brings in
     * the known stems it starts or ends with ("rohrbruch" → rohr, bruch).
     */
    private const string SEARCH = <<<'SQL'
        WITH typed AS (
            SELECT DISTINCT lexeme FROM unnest(to_tsvector('german', :query))
        ), stems AS (
            SELECT lexeme, 1.0::float8 AS weight FROM typed
            UNION ALL
            SELECT known.lexeme, 0.5
            FROM typed JOIN clause_lexicon known
              ON length(typed.lexeme) >= 8 AND length(known.lexeme) >= 4 AND known.lexeme <> typed.lexeme
             AND (starts_with(typed.lexeme, known.lexeme) OR right(typed.lexeme, length(known.lexeme)) = known.lexeme)
        ), weighted AS (
            SELECT stems.lexeme,
                   max(stems.weight) * ln(1 + (SELECT count(*) FROM clause_corpus)::float8 / max(known.ndoc)) AS weight
            FROM stems JOIN clause_lexicon known USING (lexeme)
            GROUP BY stems.lexeme
        )
        SELECT c.clause_id, c.document, c.section_ref, c.verbatim_text,
               round(1000 * sum(w.weight * CASE WHEN c.search_vector @@ (quote_literal(w.lexeme) || ':AB')::tsquery THEN 1.0 ELSE 0.4 END))::int AS score
        FROM clause_corpus c JOIN weighted w ON c.search_vector @@ quote_literal(w.lexeme)::tsquery
        WHERE (c.product_line = :line OR c.product_line IS NULL)
          AND (c.tariff_id IS NULL OR c.tariff_id = :tariff)
        GROUP BY c.clause_id, c.document, c.section_ref, c.verbatim_text
        ORDER BY score DESC, c.clause_id
        LIMIT :limit
        SQL;

    private const string RELATED = <<<'SQL'
        SELECT c.clause_id, c.document, c.section_ref, c.verbatim_text,
               round(1000 * (1 - (c.embedding <=> origin.embedding)))::int AS score
        FROM clause_corpus c
        JOIN clause_corpus origin ON origin.clause_id = :id AND origin.product_line = c.product_line
        WHERE c.clause_id <> origin.clause_id AND c.embedding IS NOT NULL AND origin.embedding IS NOT NULL
          AND c.tariff_id IS NOT DISTINCT FROM origin.tariff_id
        ORDER BY c.embedding <=> origin.embedding, c.clause_id
        LIMIT :limit
        SQL;

    public function __construct(private PostgresConnection $connection)
    {
    }

    public function rulesOf(string $tariffId): array
    {
        $statement = $this->connection->pdo()->prepare(
            'SELECT rule_id, peril_code, kind, condition_ast, effect, citations FROM sbvr_rules WHERE tariff_id = :tariff ORDER BY rule_id',
        );
        $statement->execute(['tariff' => $tariffId]);

        return array_map(static fn (array $row): Rule => Rule::fromData(
            Rows::string($row['rule_id']),
            Rows::string($row['peril_code']),
            Rows::string($row['kind']),
            Rows::json($row['condition_ast']),
            Rows::json($row['effect']),
            Rows::json($row['citations']),
        ), Rows::all($statement));
    }

    public function clauses(array $clauseIds): array
    {
        if ([] === $clauseIds) {
            return [];
        }
        $statement = $this->connection->pdo()->prepare(
            'SELECT clause_id, document, section_ref, verbatim_text FROM clause_corpus WHERE clause_id = ANY(SELECT jsonb_array_elements_text(:ids::jsonb))',
        );
        $statement->execute(['ids' => json_encode($clauseIds, \JSON_THROW_ON_ERROR)]);
        $clauses = [];
        foreach (Rows::all($statement) as $row) {
            $clause = self::clause($row);
            $clauses[$clause->id] = $clause;
        }

        return $clauses;
    }

    public function search(ProductLine $line, ?string $tariffId, string $query, int $limit): array
    {
        return $this->hits(self::SEARCH, ['query' => $query, 'line' => $line->value, 'tariff' => $tariffId, 'limit' => $limit]);
    }

    public function related(string $clauseId, int $limit): array
    {
        return $this->hits(self::RELATED, ['id' => $clauseId, 'limit' => $limit]);
    }

    /**
     * @param array<string, int|string|null> $parameters
     *
     * @return list<ClauseHit>
     */
    private function hits(string $sql, array $parameters): array
    {
        $statement = $this->connection->pdo()->prepare($sql);
        foreach ($parameters as $name => $value) {
            $statement->bindValue($name, $value, \is_int($value) ? \PDO::PARAM_INT : \PDO::PARAM_STR);
        }
        $statement->execute();

        return array_map(static fn (array $row): ClauseHit => new ClauseHit(self::clause($row), Rows::int($row['score'])), Rows::all($statement));
    }

    /**
     * @param array<string, mixed> $row
     */
    private static function clause(array $row): Clause
    {
        return new Clause(Rows::string($row['clause_id']), Rows::string($row['document']), Rows::string($row['section_ref']), Rows::string($row['verbatim_text']));
    }
}
