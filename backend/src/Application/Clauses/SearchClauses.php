<?php

declare(strict_types=1);

namespace App\Application\Clauses;

use App\Application\Catalogue\TariffCatalogue;
use App\Application\Shared\Failure;
use App\Domain\Pricing\ProductLine;

/**
 * Finds clause text for words someone typed. It finds; it does not answer:
 * a verdict only ever comes from AssessClaim (ADR 0008).
 */
final readonly class SearchClauses
{
    public const int LIMIT = 10;
    public const int RELATED = 5;
    public const int MAX_QUERY_CHARS = 200;

    public function __construct(private TariffCatalogue $catalogue, private ClauseLibrary $library)
    {
    }

    /**
     * @return array{query: string, hits: list<array{clauseId: string, document: string, sectionRef: string, text: string, score: int}>}
     */
    public function search(string $line, ?string $tariffId, string $query): array
    {
        $productLine = ProductLine::tryFrom($line) ?? throw Failure::invalid('INVALID_CLAUSE_SEARCH', 'line must be a product line.');
        $query = trim($query);
        if (mb_strlen($query) < 2 || mb_strlen($query) > self::MAX_QUERY_CHARS) {
            throw Failure::invalid('INVALID_CLAUSE_SEARCH', 'q must have 2 to 200 characters.');
        }
        if (null !== $tariffId && $this->catalogue->byId($tariffId)?->line !== $productLine) {
            throw Failure::invalid('INVALID_CLAUSE_SEARCH', 'tariff must be a tariff of this line.');
        }

        return ['query' => $query, 'hits' => self::payload($this->library->search($productLine, $tariffId, $query, self::LIMIT))];
    }

    /**
     * @return array{clauseId: string, hits: list<array{clauseId: string, document: string, sectionRef: string, text: string, score: int}>}
     */
    public function related(string $clauseId): array
    {
        if ([] === $this->library->clauses([$clauseId])) {
            throw Failure::notFound('UNKNOWN_CLAUSE', 'This clause does not exist.');
        }

        return ['clauseId' => $clauseId, 'hits' => self::payload($this->library->related($clauseId, self::RELATED))];
    }

    /**
     * @param list<ClauseHit> $hits
     *
     * @return list<array{clauseId: string, document: string, sectionRef: string, text: string, score: int}>
     */
    private static function payload(array $hits): array
    {
        return array_map(static fn (ClauseHit $hit): array => $hit->toPayload(), $hits);
    }
}
