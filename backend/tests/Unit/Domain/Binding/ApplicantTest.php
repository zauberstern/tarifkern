<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Binding;

use App\Domain\Binding\Applicant;
use App\Domain\Binding\AttemptStatus;
use App\Domain\Binding\Backoff;
use App\Domain\Binding\CoverPeriod;
use App\Domain\Binding\PolicyNumber;
use App\Domain\Binding\RiskLocation;
use App\Domain\Pricing\ProductLine;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class ApplicantTest extends TestCase
{
    private const array PERSON = ['firstName' => 'Erika', 'lastName' => 'Mustermann', 'birthDate' => '1990-04-12', 'email' => 'erika@example.org'];
    private const array ADDRESS = ['street' => 'Musterstraße', 'houseNumber' => '5 a', 'plz' => '60311', 'city' => 'Frankfurt am Main'];
    private const string SALT = 'unit-test-salt-0123456789';

    private static function today(): \DateTimeImmutable
    {
        return new \DateTimeImmutable('2027-01-15T10:00:00+01:00');
    }

    /**
     * @param array<string, mixed> $person
     * @param array<string, mixed> $address
     */
    private static function applicant(array $person = [], array $address = []): Applicant
    {
        return Applicant::fromPayload($person + self::PERSON, $address + self::ADDRESS, self::today());
    }

    public function testAnApplicantKeepsWhatWasEnteredTrimmed(): void
    {
        $applicant = self::applicant(['firstName' => '  Erika '], ['city' => ' Frankfurt am Main ']);

        self::assertSame(
            ['firstName' => 'Erika', 'lastName' => 'Mustermann', 'birthDate' => '1990-04-12', 'email' => 'erika@example.org', 'street' => 'Musterstraße', 'houseNumber' => '5 a', 'plz' => '60311', 'city' => 'Frankfurt am Main'],
            $applicant->toPii(),
        );
        self::assertSame('60311', $applicant->plz->value);
    }

    /**
     * @return iterable<string, array{array<string, mixed>, array<string, mixed>}>
     */
    public static function refused(): iterable
    {
        yield 'no first name' => [['firstName' => null], []];
        yield 'blank last name' => [['lastName' => '   '], []];
        yield 'name is a number' => [['firstName' => 7], []];
        yield 'name too long' => [['firstName' => str_repeat('a', 81)], []];
        yield 'last name too long' => [['lastName' => str_repeat('a', 81)], []];
        yield 'control character' => [['lastName' => "Muster\x07mann"], []];
        yield 'line break in name' => [['lastName' => "Muster\nmann"], []];
        yield 'birth date in German order' => [['birthDate' => '12.04.1990'], []];
        yield 'birth date that does not exist' => [['birthDate' => '1990-02-30'], []];
        yield 'birth date with time' => [['birthDate' => '1990-04-12T00:00'], []];
        yield 'one day short of 18' => [['birthDate' => '2009-01-16'], []];
        yield 'older than anyone' => [['birthDate' => '1907-01-14'], []];
        yield 'e-mail without domain' => [['email' => 'erika@'], []];
        yield 'e-mail one character too long' => [['email' => str_repeat('a', 64).'@'.str_repeat('b', 63).'.'.str_repeat('c', 63).'.'.str_repeat('d', 58).'.org'], []];
        yield 'street missing' => [[], ['street' => '']];
        yield 'street too long' => [[], ['street' => str_repeat('s', 121)]];
        yield 'house number with words' => [[], ['houseNumber' => 'five']];
        yield 'house number zero' => [[], ['houseNumber' => '0']];
        yield 'house number too long' => [[], ['houseNumber' => '12345']];
        yield 'house number two letters' => [[], ['houseNumber' => '5ab']];
        yield 'house number with a line break inside' => [[], ['houseNumber' => "5\na"]];
        yield 'postal code too short' => [[], ['plz' => '6031']];
        yield 'postal code out of range' => [[], ['plz' => '00000']];
        yield 'city missing' => [[], ['city' => null]];
        yield 'city too long' => [[], ['city' => str_repeat('c', 81)]];
    }

    /**
     * @param array<string, mixed> $person
     * @param array<string, mixed> $address
     */
    #[DataProvider('refused')]
    public function testIncompleteOrImplausibleDetailsAreRefused(array $person, array $address): void
    {
        $this->expectException(\InvalidArgumentException::class);
        self::applicant($person, $address);
    }

    public function testTheLimitsThemselvesAreAccepted(): void
    {
        self::assertSame('2009-01-15', self::applicant(['birthDate' => '2009-01-15'])->birthDate, '18 today');
        self::assertSame('1907-01-15', self::applicant(['birthDate' => '1907-01-15'])->birthDate, '120 today');
        self::assertSame(80, mb_strlen(self::applicant(['firstName' => str_repeat('ä', 80)])->firstName));
        self::assertSame(120, mb_strlen(self::applicant([], ['street' => str_repeat('ß', 120)])->street));
        self::assertSame(80, mb_strlen(self::applicant([], ['city' => str_repeat('ü', 80)])->city));
        self::assertSame(80, mb_strlen(self::applicant(['lastName' => str_repeat('ö', 80)])->lastName));
        self::assertSame(254, \strlen(self::applicant(['email' => str_repeat('a', 64).'@'.str_repeat('b', 63).'.'.str_repeat('c', 63).'.'.str_repeat('d', 57).'.org'])->email));
        self::assertSame('1234Z', self::applicant([], ['houseNumber' => '1234Z'])->houseNumber);
        self::assertSame('9', self::applicant([], ['houseNumber' => '9'])->houseNumber);
    }

    public function testTheSameAddressInDifferentSpellingsIsTheSamePlace(): void
    {
        $key = self::applicant()->addressKey();

        self::assertSame('60311|musterstr|5a', $key);
        foreach ([['Musterstr.', '5A'], ['musterstrasse', '5a'], ['MUSTERSTRAßE', '5 A'], ['Muster-Straße', '5a'], ['Muster Str.', '5 a'], ['Musterstr', '5a']] as [$street, $number]) {
            self::assertSame($key, self::applicant([], ['street' => $street, 'houseNumber' => $number])->addressKey(), $street);
        }
        self::assertSame('60311|ährenstr|5a', self::applicant([], ['street' => 'ÄHRENSTRASSE'])->addressKey());
        self::assertNotSame($key, self::applicant([], ['houseNumber' => '5'])->addressKey());
        self::assertNotSame($key, self::applicant([], ['plz' => '60313'])->addressKey());
        self::assertNotSame($key, self::applicant([], ['street' => 'Musterweg'])->addressKey());
        self::assertSame('60311|amstrand|5a', self::applicant([], ['street' => 'Am Strand'])->addressKey(), 'only the word "Str" is abbreviated');
    }

    public function testTheRiskLocationIsASaltedHashOfTheAddressForPropertyLines(): void
    {
        $hash = RiskLocation::hashHex(self::SALT, ProductLine::Hausrat, self::applicant());

        self::assertSame(hash('sha256', self::SALT.'|address|60311|musterstr|5a'), $hash);
        self::assertSame($hash, RiskLocation::hashHex(self::SALT, ProductLine::Wohngebaeude, self::applicant(['firstName' => 'Max'], ['street' => 'musterstr.'])));
        self::assertNotSame($hash, RiskLocation::hashHex('another-salt-0123456789', ProductLine::Hausrat, self::applicant()));
        self::assertNotSame($hash, RiskLocation::hashHex(self::SALT, ProductLine::Hausrat, self::applicant([], ['houseNumber' => '6'])));
    }

    public function testLiabilityInsuresThePersonWhereverTheyLive(): void
    {
        $hash = RiskLocation::hashHex(self::SALT, ProductLine::Privathaftpflicht, self::applicant());

        self::assertSame(hash('sha256', self::SALT.'|person'), $hash);
        self::assertSame($hash, RiskLocation::hashHex(self::SALT, ProductLine::Privathaftpflicht, self::applicant([], ['street' => 'Anderer Weg'])));
    }

    public function testAShortSaltIsRefused(): void
    {
        RiskLocation::hashHex(str_repeat('s', 16), ProductLine::Hausrat, self::applicant());
        $this->expectException(\InvalidArgumentException::class);
        RiskLocation::hashHex(str_repeat('s', 15), ProductLine::Hausrat, self::applicant());
    }

    public function testCoverRunsForOneYearFromTheStartDate(): void
    {
        $period = CoverPeriod::startingOn('2027-02-01', self::today());

        self::assertSame(['2027-02-01', '2028-02-01'], [$period->from, $period->until]);
        self::assertSame('2029-03-01', CoverPeriod::startingOn('2028-02-29', new \DateTimeImmutable('2028-01-01'))->until);
    }

    public function testCoverCanStartFromTodayUpToOneYearAhead(): void
    {
        self::assertSame('2027-01-15', CoverPeriod::startingOn('2027-01-15', self::today())->from);
        self::assertSame('2028-01-15', CoverPeriod::startingOn('2028-01-15', self::today())->from);

        foreach (['2027-01-14', '2028-01-16', '15.01.2027', '2027-02-30', '', '2027-01-15 '] as $date) {
            try {
                CoverPeriod::startingOn($date, self::today());
                self::fail("Accepted {$date}.");
            } catch (\InvalidArgumentException) {
                $this->addToAssertionCount(1);
            }
        }
    }

    public function testTodayIsJudgedInTheCallersTimezone(): void
    {
        // 23:30 in Berlin on the 15th is still the 15th there, although it is 22:30 UTC.
        $lateEvening = new \DateTimeImmutable('2027-01-15T23:30:00+01:00');

        self::assertSame('2027-01-15', CoverPeriod::startingOn('2027-01-15', $lateEvening)->from);
        self::assertSame('2009-01-15', Applicant::fromPayload(['birthDate' => '2009-01-15'] + self::PERSON, self::ADDRESS, $lateEvening)->birthDate);
    }

    public function testAPolicyNumberIsDerivedFromTheAttempt(): void
    {
        $number = PolicyNumber::forAttempt('0198c0de-0000-7000-8000-000000000001');

        self::assertSame('TK-'.strtoupper(substr(hash('sha256', 'policy|0198c0de-0000-7000-8000-000000000001'), 0, 12)), $number);
        self::assertMatchesRegularExpression('/^TK-[0-9A-F]{12}$/D', $number);
        self::assertNotSame($number, PolicyNumber::forAttempt('0198c0de-0000-7000-8000-000000000002'));
    }

    public function testBackoffCeilingDoublesPerAttemptUpToThirtySeconds(): void
    {
        self::assertSame([500, 1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000], array_map(Backoff::ceilingMs(...), [0, 1, 2, 3, 4, 5, 6, 60]));
        self::assertSame(500, Backoff::ceilingMs(-3));
        self::assertSame(30_000, Backoff::ceilingMs(\PHP_INT_MAX));
    }

    public function testTheDelayIsAnywhereFromZeroToTheCeiling(): void
    {
        self::assertSame(0, Backoff::delayMs(2, 0));
        self::assertSame(2_000, Backoff::delayMs(2, 2_000));
        self::assertSame(0, Backoff::delayMs(2, 2_001));
        self::assertSame(1_999, Backoff::delayMs(2, 4_000));
        self::assertSame(7, Backoff::delayMs(2, -7));
    }

    public function testFiveAttemptsAreTheLimit(): void
    {
        self::assertFalse(Backoff::exhausted(4));
        self::assertTrue(Backoff::exhausted(5));
        self::assertTrue(Backoff::exhausted(6));
    }

    public function testOnlyBoundAndFailedAreFinal(): void
    {
        self::assertSame([false, false, true, true], array_map(static fn (AttemptStatus $s): bool => $s->isFinal(), AttemptStatus::cases()));
    }
}
