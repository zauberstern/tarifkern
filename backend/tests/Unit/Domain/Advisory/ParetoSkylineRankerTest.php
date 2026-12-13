<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Advisory;

use App\Domain\Advisory\Dominance;
use App\Domain\Advisory\ParetoSkylineRanker;
use App\Domain\Pricing\CarrierOffer;
use App\Domain\Pricing\PricingKernel;
use App\Domain\Pricing\RatingStep;
use App\Domain\Shared\BasisPoints;
use App\Tests\Unit\Domain\Pricing\Sample;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class ParetoSkylineRankerTest extends TestCase
{
    /**
     * @return iterable<string, array{list<array{id: string, v: array{int, int, int, int}}>, list<string>, list<array{tariffId: string, by: string, betterOn: list<string>}>}>
     */
    public static function sharedFixture(): iterable
    {
        $raw = file_get_contents(__DIR__.'/../../../fixtures/pareto_cases.json');
        self::assertIsString($raw);
        /** @var list<array{name: string, vectors: list<array{id: string, v: array{int, int, int, int}}>, frontier: list<string>, dominated: list<array{tariffId: string, by: string, betterOn: list<string>}>}> $cases */
        $cases = json_decode($raw, true, 32, \JSON_THROW_ON_ERROR);
        foreach ($cases as $case) {
            yield $case['name'] => [$case['vectors'], $case['frontier'], $case['dominated']];
        }
    }

    /**
     * @param list<array{id: string, v: array{int, int, int, int}}>             $vectors
     * @param list<string>                                                      $frontier
     * @param list<array{tariffId: string, by: string, betterOn: list<string>}> $dominated
     */
    #[DataProvider('sharedFixture')]
    public function testMatchesTheSharedFixture(array $vectors, array $frontier, array $dominated): void
    {
        $result = ParetoSkylineRanker::rankVectors($vectors);

        self::assertSame($frontier, $result->frontier);
        self::assertSame($dominated, array_map(
            static fn (Dominance $loss): array => ['tariffId' => $loss->tariffId, 'by' => $loss->byTariffId, 'betterOn' => $loss->betterOn],
            $result->dominated,
        ));
    }

    public function testOnRandomMarketsTheFrontierIsSoundAndComplete(): void
    {
        mt_srand(20_261_213);
        for ($round = 0; $round < 300; ++$round) {
            $vectors = [];
            $entries = [];
            for ($i = 0, $n = mt_rand(1, 14); $i < $n; ++$i) {
                $id = \sprintf('t%02d', $i);
                $vectors[$id] = [mt_rand(1, 4), -mt_rand(1, 3), mt_rand(0, 2), mt_rand(0, 2)];
                $entries[] = ['id' => $id, 'v' => $vectors[$id]];
            }
            shuffle($entries);
            $result = ParetoSkylineRanker::rankVectors($entries);

            self::assertCount(\count($vectors), [...$result->frontier, ...$result->dominated]);
            foreach ($result->frontier as $a) {
                foreach ($result->frontier as $b) {
                    self::assertFalse($a !== $b && self::weaklyBetter($vectors[$a], $vectors[$b]), "{$a} is at least as good as {$b}, yet both are on the frontier");
                }
            }
            foreach ($result->dominated as $loss) {
                self::assertContains($loss->byTariffId, $result->frontier);
                self::assertNotContains($loss->tariffId, $result->frontier);
                self::assertTrue(self::weaklyBetter($vectors[$loss->byTariffId], $vectors[$loss->tariffId]));
            }
        }
    }

    public function testRanksQuotesByPriceCoverageTrapsAndDeductible(): void
    {
        $risk = Sample::hausratRisk();
        $quote = static function (string $id, int $rate, string ...$features) use ($risk) {
            $tariff = Sample::hausratTariff($id, $rate, array_values($features));
            $base = PricingKernel::catalogueBase($risk, $tariff);

            return PricingKernel::priceAndAudit($risk, $tariff, Sample::facts(), new CarrierOffer($base, [new RatingStep('deductible', BasisPoints::of(10_000))], $base));
        };

        $result = ParetoSkylineRanker::rank([
            $quote('z-cheap-thin', 100, 'glasbruch'),
            $quote('m-dear-thin', 150, 'glasbruch'),
            $quote('a-dear-broad', 200, 'glasbruch', 'grobe_fahrlaessigkeit', 'elementar'),
        ]);

        self::assertSame(['a-dear-broad', 'z-cheap-thin'], $result->frontier);
        self::assertCount(1, $result->dominated);
        self::assertSame(['m-dear-thin', 'z-cheap-thin', ['price']], [$result->dominated[0]->tariffId, $result->dominated[0]->byTariffId, $result->dominated[0]->betterOn]);
    }

    /**
     * @param array{int, int, int, int} $a
     * @param array{int, int, int, int} $b
     */
    private static function weaklyBetter(array $a, array $b): bool
    {
        return $a[0] <= $b[0] && $a[1] <= $b[1] && $a[2] <= $b[2] && $a[3] <= $b[3];
    }
}
