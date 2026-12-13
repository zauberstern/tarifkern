<?php

declare(strict_types=1);

namespace App\Domain\Rules;

use App\Domain\Shared\Cents;

/** What the contract fixes: the sum insured, the sum from which underinsurance is waived, the deductible. */
final readonly class ContractTerms
{
    public function __construct(public Cents $sumInsured, public Cents $waiverSum, public Cents $deductible)
    {
        if ($sumInsured->value < 1 || $sumInsured->value > ClaimFacts::MAX_AMOUNT_CENTS) {
            throw new \InvalidArgumentException('The sum insured is between one cent and ten million euros.');
        }
        if ($waiverSum->value > ClaimFacts::MAX_AMOUNT_CENTS || $deductible->value > ClaimFacts::MAX_AMOUNT_CENTS) {
            throw new \InvalidArgumentException('Contract terms are out of range.');
        }
    }

    /**
     * Every fact a rule may test, by name.
     *
     * @return array<string, int|string>
     */
    public function factsWith(ClaimFacts $claim): array
    {
        return [
            'peril' => $claim->peril->value,
            'amountCents' => $claim->amount->value,
            'householdValueCents' => $claim->householdValue->value,
            'negligence' => $claim->negligence->value,
            'daysUnoccupied' => $claim->daysUnoccupied,
            'location' => $claim->location->value,
            'itemClass' => $claim->itemClass->value,
            'circumstance' => $claim->circumstance->value,
            'sumInsuredCents' => $this->sumInsured->value,
            'waiverSumCents' => $this->waiverSum->value,
            'deductibleCents' => $this->deductible->value,
        ];
    }
}
