<?php

declare(strict_types=1);

namespace App\Domain\Binding;

/**
 * One insurance year: from the start date up to, but not including, the
 * same date a year later.
 */
final readonly class CoverPeriod
{
    private const int LATEST_START_DAYS = 365;

    private function __construct(public string $from, public string $until)
    {
    }

    public static function startingOn(string $date, \DateTimeImmutable $today): self
    {
        $start = \DateTimeImmutable::createFromFormat('!Y-m-d', $date, $today->getTimezone());
        if (false === $start || $start->format('Y-m-d') !== $date) {
            throw new \InvalidArgumentException('startDate must be a calendar date (YYYY-MM-DD).');
        }
        $firstDay = $today->setTime(0, 0);
        if ($start < $firstDay || $start > $firstDay->modify(self::LATEST_START_DAYS.' days')) {
            throw new \InvalidArgumentException('Cover can start today at the earliest and one year from today at the latest.');
        }

        return new self($date, $start->modify('+1 year')->format('Y-m-d'));
    }
}
