<?php

declare(strict_types=1);

namespace App\Infrastructure\Postgres;

use App\Application\Catalogue\TariffCatalogue;
use App\Domain\Pricing\DeductibleOption;
use App\Domain\Pricing\ProductLine;
use App\Domain\Pricing\TariffSpec;
use App\Domain\Pricing\TaxRegime;
use App\Domain\Shared\BasisPoints;
use App\Domain\Shared\Cents;

final readonly class PgTariffCatalogue implements TariffCatalogue
{
    private const string COLUMNS = <<<'SQL'
        SELECT tariff_id, carrier_code, carrier_name, product_line, tier, tax_regime, base_rate_cents,
               array_to_json(deductible_menu_cents) AS menu, array_to_json(deductible_factor_bp) AS factors,
               underinsurance_waiver_cents_per_sqm AS waiver, coverage_json -> 'features' AS features, exclusions_json AS exclusions
        FROM carrier_tariffs
        SQL;

    public function __construct(private PostgresConnection $connection)
    {
    }

    public function forLine(ProductLine $line): array
    {
        $statement = $this->connection->pdo()->prepare(self::COLUMNS.' WHERE product_line = :line ORDER BY tariff_id');
        $statement->execute(['line' => $line->value]);

        return array_map(self::hydrate(...), Rows::all($statement));
    }

    public function byId(string $tariffId): ?TariffSpec
    {
        $statement = $this->connection->pdo()->prepare(self::COLUMNS.' WHERE tariff_id = :id');
        $statement->execute(['id' => $tariffId]);
        $rows = Rows::all($statement);

        return isset($rows[0]) ? self::hydrate($rows[0]) : null;
    }

    /**
     * @param array<string, mixed> $row
     */
    private static function hydrate(array $row): TariffSpec
    {
        $menu = Rows::intList($row['menu']);
        $factors = Rows::intList($row['factors']);
        $options = [];
        foreach ($menu as $i => $deductible) {
            $options[] = new DeductibleOption(Cents::of($deductible), BasisPoints::of($factors[$i] ?? throw new \UnexpectedValueException('Menu and factors differ in length.')));
        }
        if ([] === $options) {
            throw new \UnexpectedValueException('Tariff without a deductible menu.');
        }

        return new TariffSpec(
            Rows::string($row['tariff_id']),
            Rows::string($row['carrier_code']),
            Rows::string($row['carrier_name']),
            ProductLine::from(Rows::string($row['product_line'])),
            Rows::string($row['tier']),
            TaxRegime::from(Rows::string($row['tax_regime'])),
            Cents::of(Rows::int($row['base_rate_cents'])),
            $options,
            Cents::of(Rows::int($row['waiver'])),
            Rows::stringList($row['features']),
            Rows::stringList($row['exclusions']),
        );
    }
}
