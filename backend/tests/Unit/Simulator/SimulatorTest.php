<?php

declare(strict_types=1);

namespace App\Tests\Unit\Simulator;

use App\Application\QuoteSearch\Ineligible;
use App\Application\QuoteSearch\Quoted;
use App\Domain\Pricing\PricingKernel;
use App\Domain\Pricing\RiskProfile;
use App\Domain\Pricing\TariffSpec;
use App\Domain\Pricing\TaxRegime;
use App\Domain\Shared\Cents;
use App\Domain\Shared\Plz;
use App\Infrastructure\Insurer\CarrierDirectory;
use App\Infrastructure\Insurer\ReplyAssembler;
use App\Simulator\Rating;
use App\Simulator\Wire;
use App\Tests\Unit\Domain\Pricing\Sample;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

/**
 * The simulator and the adapters are written apart, like a carrier and a
 * portal. These tests hold them together.
 */
#[Group('unit')]
final class SimulatorTest extends TestCase
{
    /**
     * @return iterable<string, array{RiskProfile, TariffSpec}>
     */
    public static function risks(): iterable
    {
        yield 'hausrat' => [Sample::hausratRisk(deductible: 15_000), Sample::hausratTariff()];
        yield 'hausrat, two claims, no natural hazards' => [RiskProfile::hausrat(Plz::of('60311'), 85, Cents::of(90_000_00), Cents::of(30_000), 2, false), Sample::hausratTariff()];
        yield 'wohngebaeude' => [Sample::gebaeudeRisk(), Sample::gebaeudeTariff()];
        yield 'privathaftpflicht' => [Sample::haftpflichtRisk(), Sample::haftpflichtTariff()];
    }

    #[DataProvider('risks')]
    public function testEveryRatedOfferIsOneTheKernelAccepts(RiskProfile $risk, TariffSpec $tariff): void
    {
        $rated = Rating::rate($risk, $tariff, Sample::facts(rainClass: 4, burglaryQuintile: 5));
        self::assertIsArray($rated);

        foreach (array_keys(Wire::FORMAT_OF) as $carrier) {
            [, $body] = Wire::render(Wire::FORMAT_OF[$carrier], [$tariff->tariffId => $rated], [], $tariff->taxRegime);
            [$outcome] = ReplyAssembler::assemble(CarrierDirectory::formatOf($carrier)->decode($body), [$tariff]);

            self::assertInstanceOf(Quoted::class, $outcome);
            $quote = PricingKernel::priceAndAudit($risk, $tariff, Sample::facts(rainClass: 4, burglaryQuintile: 5), $outcome->offer);
            self::assertSame($rated['net'], $quote->price->net->value, $carrier);
        }
    }

    public function testDeclinesTravelThroughEveryFormat(): void
    {
        foreach (Wire::FORMAT_OF as $carrier => $format) {
            [, $body] = Wire::render($format, [], ['sample-hausrat' => 'claims_history'], TaxRegime::Hausrat);
            [$outcome] = ReplyAssembler::assemble(CarrierDirectory::formatOf($carrier)->decode($body), [Sample::hausratTariff()]);

            self::assertInstanceOf(Ineligible::class, $outcome);
            self::assertSame('claims_history', $outcome->reason, $carrier);
        }
    }

    public function testEveryCarrierOfTheSimulatorHasAnAdapter(): void
    {
        foreach (array_keys(Wire::FORMAT_OF) as $carrier) {
            CarrierDirectory::formatOf($carrier);
        }
        $this->expectException(\InvalidArgumentException::class);
        CarrierDirectory::formatOf('nobody');
    }

    public function testADeductibleThatIsNotOnTheMenuIsDeclined(): void
    {
        self::assertSame('deductible_not_offered', Rating::rate(Sample::hausratRisk(deductible: 20_000), Sample::hausratTariff(), Sample::facts()));
    }

    public function testFiveClaimsAreDeclinedByEveryoneThreeByTheStrictCarriers(): void
    {
        $risk = static fn (int $claims): RiskProfile => RiskProfile::hausrat(Plz::of('60311'), 60, Cents::of(39_000_00), Cents::of(0), $claims, false);
        $strict = new TariffSpec('k', 'kranichfeld', 'K', Sample::hausratTariff()->line, 'basis', TaxRegime::Hausrat, Cents::of(100), Sample::menu(), Cents::of(65_000), [], []);

        self::assertSame('claims_history', Rating::rate($risk(5), Sample::hausratTariff(), Sample::facts()));
        self::assertIsArray(Rating::rate($risk(4), Sample::hausratTariff(), Sample::facts()));
        self::assertSame('claims_history', Rating::rate($risk(3), $strict, Sample::facts()));
        self::assertIsArray(Rating::rate($risk(2), $strict, Sample::facts()));
    }

    public function testNaturalHazardCoverCostsMoreWhereItRainsHarder(): void
    {
        $net = static function (int $rainClass, bool $elementar): int {
            $rated = Rating::rate(Sample::hausratRisk(elementar: $elementar), Sample::hausratTariff(), Sample::facts(rainClass: $rainClass));
            self::assertIsArray($rated);

            return $rated['net'];
        };

        self::assertGreaterThan($net(1, true), $net(4, true));
        self::assertGreaterThan($net(4, false), $net(4, true));
        self::assertSame($net(1, false), $net(4, false));
    }
}
