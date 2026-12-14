<?php

declare(strict_types=1);

namespace App\Infrastructure\Postgres;

use App\Application\Renewal\BuildingIndex;

final readonly class PgBuildingIndex implements BuildingIndex
{
    public function __construct(private PostgresConnection $connection)
    {
    }

    public function latestStep(): ?array
    {
        $rows = Rows::all($this->connection->pdo()->query(
            'SELECT year::int AS year, round(anpassungsfaktor * 100)::int AS factor, source_quality, source_url FROM public_reference_building_index ORDER BY year DESC LIMIT 2',
        ) ?: throw new \RuntimeException('Query failed.'));
        if (!isset($rows[0], $rows[1])) {
            return null;
        }
        // Two figures are only as good as the weaker source.
        $weakest = \in_array('secondary', [$rows[0]['source_quality'], $rows[1]['source_quality']], true) ? 'secondary' : 'primary';

        return [
            'fromYear' => Rows::int($rows[1]['year']),
            'toYear' => Rows::int($rows[0]['year']),
            'factorFrom' => Rows::int($rows[1]['factor']),
            'factorTo' => Rows::int($rows[0]['factor']),
            'sourceQuality' => $weakest,
            'sourceUrl' => Rows::string($rows[0]['source_url']),
        ];
    }
}
