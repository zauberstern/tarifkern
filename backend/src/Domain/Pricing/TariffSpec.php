<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

use App\Domain\Shared\BasisPoints;
use App\Domain\Shared\Cents;

/**
 * A carrier's tariff as the catalogue holds it. A spec whose menu would
 * charge more for a higher deductible cannot be built (INV-03).
 */
final readonly class TariffSpec
{
    public int $coverageScore;

    /**
     * @param non-empty-list<DeductibleOption> $deductibleMenu ascending by deductible
     * @param list<string>                     $features
     * @param list<string>                     $exclusions
     */
    public function __construct(
        public string $tariffId,
        public string $carrierCode,
        public string $carrierName,
        public ProductLine $line,
        public string $tier,
        public TaxRegime $taxRegime,
        public Cents $baseRate,
        public array $deductibleMenu,
        public Cents $underinsuranceWaiverPerSqm,
        public array $features,
        public array $exclusions,
    ) {
        $previous = null;
        foreach ($deductibleMenu as $option) {
            if (null !== $previous) {
                if ($option->deductible->value <= $previous->deductible->value) {
                    throw new \InvalidArgumentException("Deductible menu of {$tariffId} is not strictly ascending.");
                }
                if ($option->factor->value > $previous->factor->value) {
                    throw new \InvalidArgumentException("Deductible menu of {$tariffId} charges more for a higher deductible.");
                }
            }
            $previous = $option;
        }
        $this->coverageScore = CoverageScore::of($line, $features);
    }

    public function factorFor(Cents $deductible): ?BasisPoints
    {
        foreach ($this->deductibleMenu as $option) {
            if ($option->deductible->equals($deductible)) {
                return $option->factor;
            }
        }

        return null;
    }

    public function includes(string $feature): bool
    {
        return \in_array($feature, $this->features, true);
    }
}
