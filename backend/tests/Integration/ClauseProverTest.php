<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use App\Application\Clauses\AssessClaim;
use App\Application\Clauses\ClauseLibrary;
use App\Application\Clauses\SearchClauses;
use App\Application\Shared\Failure;
use App\Domain\Pricing\ProductLine;
use App\Infrastructure\Postgres\PgClauseLibrary;
use App\Infrastructure\Postgres\PgTariffCatalogue;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;

/**
 * The seeded rules against the seeded wordings. Needs `make data seed`: the
 * model wordings are fetched, never committed.
 */
#[Group('integration')]
final class ClauseProverTest extends DatabaseTestCase
{
    private const array CONTRACT = ['sumInsuredCents' => 5_000_000, 'livingAreaSqm' => 80, 'deductibleCents' => 15_000];

    /**
     * 34 golden cases. Tariffs: Nordlicht Basis has no extras; Komfort adds
     * bicycles, surge, natural hazards and the gross-negligence waiver; Premium
     * adds higher limits. Kranichfeld Komfort has no waiver, Elbkiesel Basis
     * insures bicycles, Hafenlotse Premium keeps the 20 % valuables limit.
     * Underinsurance is waived from 650 €/m² (Premium: 600 €/m²), so 50,000 €
     * for 80 m² is below the waiver sum except in Premium.
     *
     * @return iterable<string, array{string, array<string, int|string>, string, int, list<string>}>
     */
    public static function golden(): iterable
    {
        $basis = 'nordlicht-hausrat-basis';
        $komfort = 'nordlicht-hausrat-komfort';
        $premium = 'nordlicht-hausrat-premium';

        yield 'fire is paid less the deductible' => [$basis, ['peril' => 'brand', 'amountCents' => 300_000], 'COVERED', 285_000, ['brand']];
        yield 'a claim below the deductible pays nothing' => [$basis, ['peril' => 'brand', 'amountCents' => 9_000], 'COVERED', 0, ['brand']];
        yield 'no deductible, paid in full' => [$basis, ['peril' => 'brand', 'amountCents' => 300_000, 'deductibleCents' => 0], 'COVERED', 300_000, ['brand']];
        yield 'tap water' => [$basis, ['peril' => 'leitungswasser', 'amountCents' => 120_000], 'COVERED', 105_000, ['leitungswasser']];
        yield 'cleaning water is excluded' => [$basis, ['peril' => 'leitungswasser', 'amountCents' => 120_000, 'circumstance' => 'reinigungswasser'], 'NOT_COVERED', 0, ['reinigungswasser']];
        yield 'storm' => [$basis, ['peril' => 'sturm_hagel', 'amountCents' => 80_000], 'COVERED', 65_000, ['sturm']];
        yield 'rain through an open window is excluded' => [$basis, ['peril' => 'sturm_hagel', 'amountCents' => 80_000, 'circumstance' => 'offenes_fenster'], 'NOT_COVERED', 0, ['offenes-fenster']];
        yield 'burglary' => [$basis, ['peril' => 'einbruchdiebstahl', 'amountCents' => 500_000], 'COVERED', 485_000, ['einbruch']];
        yield 'theft without a break-in is no burglary' => [$basis, ['peril' => 'einbruchdiebstahl', 'amountCents' => 500_000, 'circumstance' => 'ohne_einbruch'], 'NOT_COVERED', 0, ['kein-einbruch']];
        yield 'war excludes any peril' => [$basis, ['peril' => 'brand', 'amountCents' => 300_000, 'circumstance' => 'krieg'], 'NOT_COVERED', 0, ['krieg']];
        yield 'glass breakage is in every tariff' => [$basis, ['peril' => 'glasbruch', 'amountCents' => 30_000], 'COVERED', 15_000, ['glasbruch']];

        yield 'bicycle theft is not in Basis' => [$basis, ['peril' => 'fahrraddiebstahl', 'amountCents' => 90_000], 'NOT_COVERED', 0, ['ohne-fahrraddiebstahl']];
        yield 'bicycle theft in Elbkiesel Basis, limited to 1 %' => ['elbkiesel-hausrat-basis', ['peril' => 'fahrraddiebstahl', 'amountCents' => 90_000], 'LIMITED', 35_000, ['fahrraddiebstahl', 'fahrrad-grenze']];
        yield 'a cheap bicycle stays under the limit' => [$komfort, ['peril' => 'fahrraddiebstahl', 'amountCents' => 40_000], 'COVERED', 25_000, ['fahrraddiebstahl', 'fahrrad-grenze']];
        yield 'surge is not in Basis' => [$basis, ['peril' => 'ueberspannung', 'amountCents' => 60_000], 'NOT_COVERED', 0, ['ohne-ueberspannung']];
        yield 'surge in Komfort' => [$komfort, ['peril' => 'ueberspannung', 'amountCents' => 60_000], 'COVERED', 45_000, ['ueberspannung']];
        yield 'natural hazards are not in Basis' => [$basis, ['peril' => 'elementar', 'amountCents' => 2_000_000], 'NOT_COVERED', 0, ['ohne-elementar']];
        yield 'natural hazards in Komfort' => [$komfort, ['peril' => 'elementar', 'amountCents' => 2_000_000], 'COVERED', 1_985_000, ['elementar']];

        yield 'gross negligence without a waiver: reduction possible' => [$basis, ['peril' => 'brand', 'amountCents' => 300_000, 'negligence' => 'grob'], 'REDUCTION_POSSIBLE', 285_000, ['brand', 'grob-kuerzung']];
        yield 'gross negligence with the waiver' => [$komfort, ['peril' => 'brand', 'amountCents' => 300_000, 'negligence' => 'grob'], 'COVERED', 285_000, ['brand', 'grob-verzicht']];
        yield 'Kranichfeld Komfort has no waiver' => ['kranichfeld-hausrat-komfort', ['peril' => 'brand', 'amountCents' => 300_000, 'negligence' => 'grob'], 'REDUCTION_POSSIBLE', 285_000, ['brand', 'grob-kuerzung']];
        yield 'simple negligence changes nothing' => [$basis, ['peril' => 'brand', 'amountCents' => 300_000, 'negligence' => 'einfach'], 'COVERED', 285_000, ['brand']];

        yield 'valuables limited to 20 %' => [$komfort, ['peril' => 'einbruchdiebstahl', 'amountCents' => 1_400_000, 'itemClass' => 'wertsachen'], 'LIMITED', 985_000, ['einbruch', 'wertsachen']];
        yield 'valuables under the 30 % limit of Premium' => [$premium, ['peril' => 'einbruchdiebstahl', 'amountCents' => 1_400_000, 'itemClass' => 'wertsachen'], 'COVERED', 1_385_000, ['einbruch', 'wertsachen']];
        yield 'Hafenlotse Premium keeps 20 %' => ['hafenlotse-hausrat-premium', ['peril' => 'einbruchdiebstahl', 'amountCents' => 1_400_000, 'itemClass' => 'wertsachen'], 'LIMITED', 985_000, ['einbruch', 'wertsachen']];
        yield 'cash limited to 1,500 €' => [$komfort, ['peril' => 'einbruchdiebstahl', 'amountCents' => 200_000, 'itemClass' => 'bargeld'], 'LIMITED', 135_000, ['einbruch', 'bargeld']];
        yield 'cash under the 3,000 € limit of Premium' => [$premium, ['peril' => 'einbruchdiebstahl', 'amountCents' => 200_000, 'itemClass' => 'bargeld'], 'COVERED', 185_000, ['einbruch', 'bargeld']];
        yield 'away from home limited to 10 %' => [$komfort, ['peril' => 'einbruchdiebstahl', 'amountCents' => 800_000, 'location' => 'unterwegs'], 'LIMITED', 485_000, ['einbruch', 'unterwegs']];
        yield 'away from home under the 30 % of Premium' => [$premium, ['peril' => 'einbruchdiebstahl', 'amountCents' => 800_000, 'location' => 'unterwegs'], 'COVERED', 785_000, ['einbruch', 'unterwegs']];

        yield 'underinsurance reduces in proportion' => [$basis, ['peril' => 'brand', 'amountCents' => 800_000, 'householdValueCents' => 8_000_000], 'LIMITED', 485_000, ['brand', 'unterversicherung']];
        yield 'underinsurance waived from 600 €/m² in Premium' => [$premium, ['peril' => 'brand', 'amountCents' => 800_000, 'householdValueCents' => 8_000_000], 'COVERED', 785_000, ['brand', 'unterversicherung-verzicht']];
        yield 'unoccupied for 61 days: reduction possible' => [$basis, ['peril' => 'brand', 'amountCents' => 300_000, 'daysUnoccupied' => 61], 'REDUCTION_POSSIBLE', 285_000, ['brand', 'unbewohnt']];
        yield 'unoccupied for 60 days is within the term' => [$basis, ['peril' => 'brand', 'amountCents' => 300_000, 'daysUnoccupied' => 60], 'COVERED', 285_000, ['brand']];
        yield 'limit, waiver and underinsurance together' => [
            $komfort,
            ['peril' => 'einbruchdiebstahl', 'amountCents' => 2_000_000, 'itemClass' => 'wertsachen', 'negligence' => 'grob', 'householdValueCents' => 10_000_000],
            'LIMITED', 485_000, ['einbruch', 'wertsachen', 'grob-verzicht', 'unterversicherung'],
        ];
    }

    /**
     * @param array<string, int|string> $claim
     * @param list<string>              $chain
     */
    #[DataProvider('golden')]
    public function testGoldenCase(string $tariff, array $claim, string $outcome, int $payout, array $chain): void
    {
        $verdict = $this->assess()($tariff, $claim + self::CONTRACT);

        self::assertSame($outcome, $verdict['outcome']);
        self::assertSame($payout, $verdict['payoutCents']);
        self::assertSame(array_map(static fn (string $slug): string => "{$tariff}:{$slug}", $chain), $verdict['ruleChain']);
        self::assertIsArray($verdict['citations']);
        self::assertNotEmpty($verdict['citations']);
        foreach ($verdict['citations'] as $citation) {
            self::assertIsArray($citation);
            self::assertIsString($citation['quote']);
            self::assertIsString($citation['text']);
            self::assertStringContainsString($citation['quote'], $citation['text']);
            self::assertContains($citation['ruleId'], $verdict['ruleChain']);
        }
    }

    public function testEveryRuleOfEveryTariffRestsOnTextThatIsStored(): void
    {
        $library = $this->library();
        $checked = 0;
        foreach ($this->service(PgTariffCatalogue::class)->forLine(ProductLine::Hausrat) as $tariff) {
            $rules = $library->rulesOf($tariff->tariffId);
            self::assertGreaterThanOrEqual(18, \count($rules), $tariff->tariffId);
            $ids = array_values(array_unique(array_merge(...array_map(static fn ($rule): array => array_map(static fn ($anchor): string => $anchor->clauseId, $rule->anchors), $rules))));
            $clauses = $library->clauses($ids);
            foreach ($rules as $rule) {
                foreach ($rule->anchors as $anchor) {
                    self::assertArrayHasKey($anchor->clauseId, $clauses, "{$rule->id} cites a clause that is not stored");
                    self::assertNotNull($clauses[$anchor->clauseId]->quote($anchor->phrase), "{$rule->id}: \"{$anchor->phrase}\" is not in {$anchor->clauseId}");
                    ++$checked;
                }
                $figure = $rule->effect->figure();
                if (null !== $figure) {
                    self::assertTrue(
                        array_any($rule->anchors, static fn ($anchor): bool => str_contains((string) $clauses[$anchor->clauseId]->quote($anchor->phrase), $figure)),
                        "{$rule->id}: no citation states {$figure}",
                    );
                }
            }
        }
        self::assertGreaterThan(500, $checked);
    }

    public function testAVerdictIsRefusedWhenAClauseNoLongerSaysWhatTheRuleRestsOn(): void
    {
        $this->pdo()->exec("UPDATE tariff_clauses SET verbatim_text = replace(verbatim_text, '20 Prozent', '25 Prozent') WHERE clause_id = 'nordlicht-hausrat-komfort:BB2'");

        $this->expectException(\DomainException::class);
        $this->expectExceptionMessage('rests on text that nordlicht-hausrat-komfort:BB2 does not contain');
        $this->assess()('nordlicht-hausrat-komfort', ['peril' => 'einbruchdiebstahl', 'amountCents' => 1_400_000, 'itemClass' => 'wertsachen'] + self::CONTRACT);
    }

    public function testTheRecordKeepsTheDecisionAndADigestOfTheAnswer(): void
    {
        $verdict = $this->assess()('nordlicht-hausrat-basis', ['peril' => 'brand', 'amountCents' => 300_000] + self::CONTRACT);
        $summary = AssessClaim::summary($verdict);

        self::assertSame(['nordlicht-hausrat-basis', 'COVERED'], [$summary['tariffId'], $summary['outcome']]);
        self::assertMatchesRegularExpression('/^[0-9a-f]{64}$/', $summary['verdictDigest']);
        self::assertSame($summary, AssessClaim::summary($verdict));
        self::assertNotSame($summary['verdictDigest'], AssessClaim::summary(['payoutCents' => 1] + $verdict)['verdictDigest']);
    }

    public function testATariffWithoutRulesGetsNoVerdict(): void
    {
        try {
            $this->assess()('nordlicht-privathaftpflicht-basis', ['peril' => 'brand', 'amountCents' => 1, 'sumInsuredCents' => 1, 'livingAreaSqm' => 1, 'deductibleCents' => 0]);
            self::fail('Expected a refusal.');
        } catch (Failure $failure) {
            self::assertSame('NO_RULES_FOR_TARIFF', $failure->errorCode);
        }
    }

    public function testRecallAtTenOnTheGermanQuestionSet(): void
    {
        $questions = json_decode((string) file_get_contents(__DIR__.'/../fixtures/clause_queries.json'), true, 16, \JSON_THROW_ON_ERROR);
        self::assertIsArray($questions);
        self::assertCount(40, $questions);

        $found = 0;
        $missed = [];
        foreach ($questions as $question) {
            self::assertIsArray($question);
            self::assertIsString($question['question']);
            self::assertIsString($question['line']);
            self::assertIsArray($question['expect']);
            $tariff = $question['tariff'] ?? null;
            self::assertTrue(null === $tariff || \is_string($tariff));
            $refs = array_map(
                static fn (array $hit): string => $hit['sectionRef'],
                $this->service(SearchClauses::class)->search($question['line'], $tariff, $question['question'])['hits'],
            );
            self::assertLessThanOrEqual(10, \count($refs));
            $hit = array_any($refs, static fn (string $ref): bool => array_any(
                $question['expect'],
                static fn (mixed $expected): bool => \is_string($expected) && ($ref === $expected || str_starts_with($ref, $expected.'.')),
            ));
            $found += (int) $hit;
            if (!$hit) {
                $missed[] = $question['question'];
            }
        }

        self::assertGreaterThanOrEqual(36, $found, 'recall@10 below 0.9; missed: '.implode(' | ', $missed));
    }

    public function testSearchStaysWithinTheLineAndTheTariff(): void
    {
        $library = $this->library();

        $hausrat = $library->search(ProductLine::Hausrat, null, 'Leitungswasser Rohrbruch', 10);
        self::assertNotEmpty($hausrat);
        foreach ($hausrat as $hit) {
            self::assertContains($hit->clause->document, ['VHB 2022', 'VVG']);
        }
        self::assertSame($hausrat, array_values($hausrat));
        self::assertSame(array_map(static fn ($hit): int => $hit->score, $hausrat), array_map(static fn ($hit): int => $hit->score, $library->search(ProductLine::Hausrat, null, 'Leitungswasser Rohrbruch', 10)));

        $own = array_map(static fn ($hit): string => $hit->clause->id, $library->search(ProductLine::Hausrat, 'nordlicht-hausrat-komfort', 'Fahrraddiebstahl', 10));
        self::assertContains('nordlicht-hausrat-komfort:BB3', $own);
        foreach ($own as $id) {
            self::assertStringNotContainsString('elbkiesel', $id);
        }

        self::assertSame([], $library->search(ProductLine::Hausrat, null, 'xyzzy', 10));
        self::assertSame([], $library->search(ProductLine::Hausrat, null, "'; DROP TABLE x; -- %_", 10));
        self::assertCount(3, $library->search(ProductLine::Privathaftpflicht, null, 'Haftpflicht', 3));
    }

    public function testATypedCompoundFindsItsParts(): void
    {
        $refs = array_map(static fn ($hit): string => $hit->clause->sectionRef, $this->library()->search(ProductLine::Hausrat, null, 'Rohrbruch', 5));

        self::assertContains('A 5.3.1', $refs);
    }

    public function testUnderinsuranceIsFoundInTheWordingAndInTheStatute(): void
    {
        $ids = array_map(static fn ($hit): string => $hit->clause->id, $this->library()->search(ProductLine::Hausrat, null, 'Unterversicherung Verhältnis Versicherungswert', 10));

        self::assertContains('gdv_vhb_2022:A17.4', $ids);
        self::assertContains('vvg:75', $ids);
    }

    public function testRelatedClausesAreNeighboursInTheSameWording(): void
    {
        $related = $this->service(SearchClauses::class)->related('gdv_vhb_2022:A5.4');

        self::assertCount(SearchClauses::RELATED, $related['hits']);
        foreach ($related['hits'] as $hit) {
            self::assertStringStartsWith('gdv_vhb_2022:', $hit['clauseId']);
            self::assertNotSame('gdv_vhb_2022:A5.4', $hit['clauseId']);
        }
        self::assertStringStartsWith('A 5', $related['hits'][0]['sectionRef']);

        self::assertSame([], $this->service(SearchClauses::class)->related('vvg:75')['hits']);
    }

    private function assess(): AssessClaim
    {
        return $this->service(AssessClaim::class);
    }

    private function library(): ClauseLibrary
    {
        return $this->service(PgClauseLibrary::class);
    }
}
