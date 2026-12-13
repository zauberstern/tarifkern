<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use App\Domain\Pricing\ProductLine;
use App\Domain\Shared\Cents;
use App\Domain\Shared\Plz;
use App\Infrastructure\Postgres\PgPlzFactsProvider;
use App\Infrastructure\Postgres\PgTariffCatalogue;
use App\Infrastructure\Postgres\PostgresConnection;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;

/**
 * Needs `make seed`. Loading every tariff through TariffSpec also proves
 * the whole catalogue satisfies the menu rule (INV-03).
 */
#[Group('integration')]
final class CatalogueTest extends DatabaseTestCase
{
    /**
     * @return iterable<string, array{ProductLine}>
     */
    public static function lines(): iterable
    {
        foreach (ProductLine::cases() as $line) {
            yield $line->value => [$line];
        }
    }

    #[DataProvider('lines')]
    public function testEachLineHasEightCarriersInThreeTiers(ProductLine $line): void
    {
        $tariffs = $this->catalogue()->forLine($line);

        self::assertCount(24, $tariffs);
        self::assertCount(8, array_unique(array_map(static fn ($t) => $t->carrierCode, $tariffs)));
        foreach ($tariffs as $tariff) {
            self::assertSame($line, $tariff->line);
            self::assertSame(0, $tariff->deductibleMenu[0]->deductible->value);
            self::assertSame(10_000, $tariff->deductibleMenu[0]->factor->value);
        }
    }

    public function testATariffIsFoundByIdWithItsMenuAndFeatures(): void
    {
        $tariff = $this->catalogue()->byId('nordlicht-hausrat-komfort');

        self::assertNotNull($tariff);
        self::assertSame(['Nordlicht Assekuranz', 152, 9_300, 80], [$tariff->carrierName, $tariff->baseRate->value, $tariff->factorFor(Cents::of(15_000))?->value, $tariff->coverageScore]);
        self::assertNull($this->catalogue()->byId('no-such-tariff'));
    }

    public function testPlzFactsComeFromThePublicProfile(): void
    {
        $facts = $this->plzFacts()->for(Plz::of('60311'));

        self::assertNotNull($facts);
        self::assertSame([2, 5, 323, 176], [$facts->rainClass, $facts->burglaryQuintile, $facts->pre1949Permille, $facts->burglariesPer100k]);
        self::assertNull($this->plzFacts()->for(Plz::of('01001')));
    }

    private function catalogue(): PgTariffCatalogue
    {
        return new PgTariffCatalogue($this->service(PostgresConnection::class));
    }

    private function plzFacts(): PgPlzFactsProvider
    {
        return new PgPlzFactsProvider($this->service(PostgresConnection::class));
    }
}
