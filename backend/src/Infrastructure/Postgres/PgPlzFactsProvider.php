<?php

declare(strict_types=1);

namespace App\Infrastructure\Postgres;

use App\Application\Catalogue\PlzFactsProvider;
use App\Domain\Pricing\PlzFacts;
use App\Domain\Shared\Plz;

final readonly class PgPlzFactsProvider implements PlzFactsProvider
{
    public function __construct(private PostgresConnection $connection)
    {
    }

    public function for(Plz $plz): ?PlzFacts
    {
        $statement = $this->connection->pdo()->prepare(
            'SELECT rain_class, burglary_quintile, round(share_pre1949 * 1000)::int AS pre1949, round(burglary_per_100k)::int AS burglaries FROM public_reference_plz_profile WHERE plz = :plz',
        );
        $statement->execute(['plz' => $plz->value]);
        $rows = Rows::all($statement);
        if (!isset($rows[0])) {
            return null;
        }

        return new PlzFacts($plz, Rows::int($rows[0]['rain_class']), Rows::int($rows[0]['burglary_quintile']), null === $rows[0]['pre1949'] ? null : Rows::int($rows[0]['pre1949']), Rows::int($rows[0]['burglaries']));
    }
}
