<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use App\Application\Clauses\AssessClaim;
use App\Application\Clauses\AssessScenarios;
use App\Application\Shared\Failure;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;

/**
 * Many tariffs × many described claims in one call, for colouring the house.
 * It must say exactly what the single verdicts say, without the full clause texts.
 */
#[Group('integration')]
final class AssessScenariosTest extends DatabaseTestCase
{
    private const array CONTRACT = ['sumInsuredCents' => 5_000_000, 'livingAreaSqm' => 80, 'deductibleCents' => 15_000];

    private const array TARIFFS = [
        'nordlicht-hausrat-basis', 'nordlicht-hausrat-komfort', 'nordlicht-hausrat-premium',
        'elbkiesel-hausrat-basis', 'kranichfeld-hausrat-komfort', 'hafenlotse-hausrat-premium',
        'alpenglimmer-hausrat-basis', 'alpenglimmer-hausrat-komfort',
    ];

    private const array CLAIMS = [
        ['peril' => 'leitungswasser', 'amountCents' => 400_000],
        ['peril' => 'leitungswasser', 'amountCents' => 120_000, 'circumstance' => 'reinigungswasser'],
        ['peril' => 'einbruchdiebstahl', 'amountCents' => 300_000],
        ['peril' => 'einbruchdiebstahl', 'amountCents' => 800_000, 'itemClass' => 'wertsachen'],
        ['peril' => 'einbruchdiebstahl', 'amountCents' => 150_000, 'location' => 'unterwegs'],
        ['peril' => 'sturm_hagel', 'amountCents' => 250_000],
        ['peril' => 'brand', 'amountCents' => 600_000, 'negligence' => 'grob'],
        ['peril' => 'elementar', 'amountCents' => 500_000],
        ['peril' => 'fahrraddiebstahl', 'amountCents' => 120_000, 'itemClass' => 'fahrrad'],
        ['peril' => 'ueberspannung', 'amountCents' => 60_000],
    ];

    /**
     * Property: for random sets of tariffs and claims, every cell equals the single verdict
     * for that tariff and claim, less the clause texts. Seeded, so a failure replays.
     */
    public function testEveryCellIsTheSingleVerdictForThatTariffAndClaim(): void
    {
        $random = new \Random\Randomizer(new \Random\Engine\Xoshiro256StarStar(20_261_214));
        for ($round = 0; $round < 12; ++$round) {
            $tariffs = $random->pickArrayKeys(self::TARIFFS, $random->getInt(1, \count(self::TARIFFS)));
            $tariffs = array_map(static fn (int $i): string => self::TARIFFS[$i], $tariffs);
            $claims = [];
            foreach ($random->pickArrayKeys(self::CLAIMS, $random->getInt(1, 7)) as $n => $i) {
                $claims['ort'.$n] = self::CLAIMS[$i];
            }

            $batch = $this->scenarios()(['tariffIds' => $tariffs, 'contract' => self::CONTRACT, 'claims' => $claims]);

            self::assertSame($tariffs, array_keys($batch['verdicts']), "round {$round}");
            foreach ($tariffs as $tariff) {
                self::assertSame(array_keys($claims), array_keys($batch['verdicts'][$tariff]));
                foreach ($claims as $key => $claim) {
                    $single = $this->single()($tariff, $claim + self::CONTRACT);
                    unset($single['tariffId']);
                    self::assertIsArray($single['citations']);
                    $single['citations'] = array_map(static function (mixed $citation): mixed {
                        self::assertIsArray($citation);
                        unset($citation['text']);

                        return $citation;
                    }, $single['citations']);
                    self::assertSame($single, $batch['verdicts'][$tariff][$key], "round {$round}, {$tariff}, {$key}");
                }
            }
        }
    }

    public function testBasisAndKomfortTellTheCellarApart(): void
    {
        $batch = $this->scenarios()([
            'tariffIds' => ['nordlicht-hausrat-basis', 'nordlicht-hausrat-komfort'],
            'contract' => self::CONTRACT,
            'claims' => ['keller' => self::CLAIMS[7], 'flur' => self::CLAIMS[8]],
        ]);

        self::assertSame('NOT_COVERED', $batch['verdicts']['nordlicht-hausrat-basis']['keller']['outcome']);
        self::assertSame('COVERED', $batch['verdicts']['nordlicht-hausrat-komfort']['keller']['outcome']);
        self::assertSame('NOT_COVERED', $batch['verdicts']['nordlicht-hausrat-basis']['flur']['outcome']);
    }

    /**
     * @return iterable<string, array{array<string, mixed>, string}>
     */
    public static function refused(): iterable
    {
        $claim = self::CLAIMS[0];
        $tariffs = array_map(static fn (int $i): string => "t{$i}-hausrat-basis", range(1, 25));
        yield 'more than 24 tariffs' => [['tariffIds' => $tariffs, 'contract' => self::CONTRACT, 'claims' => ['a' => $claim]], 'INVALID_SCENARIO_BATCH'];
        yield 'more than 7 claims' => [['tariffIds' => ['nordlicht-hausrat-basis'], 'contract' => self::CONTRACT, 'claims' => array_fill_keys(range('a', 'h'), $claim)], 'INVALID_SCENARIO_BATCH'];
        yield 'no tariffs' => [['tariffIds' => [], 'contract' => self::CONTRACT, 'claims' => ['a' => $claim]], 'INVALID_SCENARIO_BATCH'];
        yield 'no claims' => [['tariffIds' => ['nordlicht-hausrat-basis'], 'contract' => self::CONTRACT, 'claims' => []], 'INVALID_SCENARIO_BATCH'];
        yield 'claims as a list' => [['tariffIds' => ['nordlicht-hausrat-basis'], 'contract' => self::CONTRACT, 'claims' => [$claim]], 'INVALID_SCENARIO_BATCH'];
        yield 'a tariff twice' => [['tariffIds' => ['nordlicht-hausrat-basis', 'nordlicht-hausrat-basis'], 'contract' => self::CONTRACT, 'claims' => ['a' => $claim]], 'INVALID_SCENARIO_BATCH'];
        yield 'a tariff id that is not a string' => [['tariffIds' => [7], 'contract' => self::CONTRACT, 'claims' => ['a' => $claim]], 'INVALID_SCENARIO_BATCH'];
        yield 'a claim name with odd characters' => [['tariffIds' => ['nordlicht-hausrat-basis'], 'contract' => self::CONTRACT, 'claims' => ['Bad!' => $claim]], 'INVALID_SCENARIO_BATCH'];
        yield 'contract facts inside a claim' => [['tariffIds' => ['nordlicht-hausrat-basis'], 'contract' => self::CONTRACT, 'claims' => ['a' => $claim + ['deductibleCents' => 0]]], 'INVALID_SCENARIO_BATCH'];
        yield 'no contract' => [['tariffIds' => ['nordlicht-hausrat-basis'], 'claims' => ['a' => $claim]], 'INVALID_SCENARIO_BATCH'];
        yield 'a wrong fact is the single verdict\'s error' => [['tariffIds' => ['nordlicht-hausrat-basis'], 'contract' => self::CONTRACT, 'claims' => ['a' => ['peril' => 'meteorit', 'amountCents' => 1]]], 'INVALID_CLAIM_FACTS'];
        yield 'an unknown tariff' => [['tariffIds' => ['erfunden-hausrat-basis'], 'contract' => self::CONTRACT, 'claims' => ['a' => $claim]], 'UNKNOWN_TARIFF'];
    }

    /**
     * @param array<string, mixed> $input
     */
    #[DataProvider('refused')]
    public function testABatchThatCannotBeAnsweredWholeIsRefused(array $input, string $code): void
    {
        try {
            $this->scenarios()($input);
            self::fail('expected a refusal');
        } catch (Failure $failure) {
            self::assertSame($code, $failure->errorCode);
        }
    }

    private function scenarios(): AssessScenarios
    {
        return $this->service(AssessScenarios::class);
    }

    private function single(): AssessClaim
    {
        return $this->service(AssessClaim::class);
    }
}
