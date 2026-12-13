<?php

declare(strict_types=1);

namespace App\Domain\Rules;

use App\Domain\Shared\Cents;

/**
 * A claim as the rules see it: typed answers, no free text. Whatever cannot
 * be said here cannot influence a verdict.
 */
final readonly class ClaimFacts
{
    public const int MAX_AMOUNT_CENTS = 1_000_000_000;
    public const int MAX_DAYS = 3_650;

    public function __construct(
        public Peril $peril,
        public Cents $amount,
        public Cents $householdValue,
        public Negligence $negligence = Negligence::None,
        public int $daysUnoccupied = 0,
        public Location $location = Location::Home,
        public ItemClass $itemClass = ItemClass::Household,
        public Circumstance $circumstance = Circumstance::None,
    ) {
        if ($amount->value < 1 || $amount->value > self::MAX_AMOUNT_CENTS) {
            throw new \InvalidArgumentException('A claim is between one cent and ten million euros.');
        }
        if ($householdValue->value < 1 || $householdValue->value > self::MAX_AMOUNT_CENTS) {
            throw new \InvalidArgumentException('The household value is between one cent and ten million euros.');
        }
        if ($daysUnoccupied < 0 || $daysUnoccupied > self::MAX_DAYS) {
            throw new \InvalidArgumentException('Days unoccupied is between 0 and 3650.');
        }
    }
}
