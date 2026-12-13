<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Advisory;

use App\Domain\Advisory\AdvisoryChain;
use App\Domain\Advisory\AdvisoryEvent;
use App\Domain\Advisory\AdvisoryEventType;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class AdvisoryChainTest extends TestCase
{
    private const string SESSION = '0198c0de-5e55-7000-8000-000000000001';
    private const string FIXTURE = __DIR__.'/../../../fixtures/advisory_chain.json';

    private static function at(int $second = 0): \DateTimeImmutable
    {
        return new \DateTimeImmutable('2027-01-15T11:00:00+01:00')->modify("+{$second} seconds");
    }

    /**
     * @return list<AdvisoryEvent>
     */
    private static function chain(): array
    {
        $steps = [
            [AdvisoryEventType::RiskIntake, ['riskKey' => str_repeat('ab', 32), 'line' => 'hausrat', 'plz' => '60311', 'area' => 60, 'sum' => 3_900_000, 'deductible' => 0, 'claims' => 0, 'elementar' => true, 'variant' => '']],
            [AdvisoryEventType::QuotesPresented, ['searchId' => str_repeat('ab', 32), 'quoted' => 24, 'degraded' => 0, 'digest' => str_repeat('cd', 32)]],
            [AdvisoryEventType::TrapWarningShown, ['tariffId' => 'nordlicht-hausrat-basis', 'code' => 'NO_GROSS_NEGLIGENCE_WAIVER']],
            [AdvisoryEventType::DeductibleAdvice, ['tariffId' => 'nordlicht-hausrat-komfort', 'chosenCents' => 15_000, 'recommendedCents' => 30_000]],
            [AdvisoryEventType::ClauseVerdict, ['tariffId' => 'nordlicht-hausrat-komfort', 'outcome' => 'COVERED_REDUCED', 'verdictDigest' => str_repeat('ef', 32)]],
            [AdvisoryEventType::BindDecision, ['attemptId' => '0198c0de-0000-7000-8000-00000000000a', 'tariffId' => 'nordlicht-hausrat-komfort', 'grossCents' => 12_345, 'quoteTokenHash' => str_repeat('01', 32)]],
        ];
        $events = [];
        foreach ($steps as $i => [$type, $data]) {
            $events[] = AdvisoryChain::next(self::SESSION, $events[$i - 1] ?? null, $type, $data, self::at($i));
        }

        return $events;
    }

    /**
     * @param array<string, mixed> $changes
     */
    private static function with(AdvisoryEvent $event, array $changes): AdvisoryEvent
    {
        $seqNo = $changes['seqNo'] ?? $event->seqNo;
        $data = $changes['data'] ?? $event->data;
        self::assertIsInt($seqNo);
        self::assertIsArray($data);
        $clean = [];
        foreach ($data as $key => $value) {
            self::assertTrue(\is_bool($value) || \is_int($value) || \is_string($value));
            $clean[(string) $key] = $value;
        }
        if ([] === $clean) {
            self::fail('An event has data.');
        }
        $text = static function (string $field) use ($changes, $event): string {
            $value = $changes[$field] ?? $event->{$field};
            self::assertIsString($value);

            return $value;
        };

        return new AdvisoryEvent($seqNo, $text('type'), $text('at'), $clean, $text('prevHashHex'), $text('eventHashHex'));
    }

    public function testTheFirstEventLinksToThirtyTwoZeroBytesAndEachLaterOneToItsPredecessor(): void
    {
        $chain = self::chain();

        self::assertSame(str_repeat('0', 64), $chain[0]->prevHashHex);
        self::assertSame([1, 2, 3, 4, 5, 6], array_map(static fn (AdvisoryEvent $e): int => $e->seqNo, $chain));
        foreach ([1, 2, 3, 4, 5] as $i) {
            self::assertSame($chain[$i - 1]->eventHashHex, $chain[$i]->prevHashHex);
        }
        self::assertNull(AdvisoryChain::firstBreak(self::SESSION, $chain));
        self::assertNull(AdvisoryChain::firstBreak(self::SESSION, []));
    }

    public function testTheHashIsSha256OverThePreviousHashBytesAndTheCanonicalEvent(): void
    {
        $first = self::chain()[2];

        self::assertSame('2027-01-15T10:00:02Z', $first->at, 'time is recorded in UTC');
        self::assertSame(
            hash('sha256', hex2bin($first->prevHashHex).'{"at":"2027-01-15T10:00:02Z","data":{"code":"NO_GROSS_NEGLIGENCE_WAIVER","tariffId":"nordlicht-hausrat-basis"},"seq":3,"session":"'.self::SESSION.'","type":"TRAP_WARNING_SHOWN"}'),
            $first->eventHashHex,
        );
    }

    /**
     * The same chain is checked by the browser (frontend/tests/chainVerify.test.ts).
     */
    public function testTheSharedFixtureIsExactlyWhatThisCodeProduces(): void
    {
        $expected = json_encode(['sessionId' => self::SESSION, 'events' => array_map(static fn (AdvisoryEvent $e): array => $e->toPayload(), self::chain())], \JSON_PRETTY_PRINT | \JSON_THROW_ON_ERROR)."\n";
        if (false !== getenv('UPDATE_FIXTURES')) {
            file_put_contents(self::FIXTURE, $expected);
        }

        self::assertStringEqualsFile(self::FIXTURE, $expected);
    }

    /**
     * @return iterable<string, array{int, array<string, mixed>}>
     */
    public static function tampering(): iterable
    {
        yield 'an amount' => [5, ['data' => ['grossCents' => 12_344] + self::chain()[5]->data]];
        yield 'a tariff, by one letter' => [2, ['data' => ['tariffId' => 'nordlicht-hausrat-basit'] + self::chain()[2]->data]];
        yield 'a flag' => [0, ['data' => ['elementar' => false] + self::chain()[0]->data]];
        yield 'a field removed' => [3, ['data' => array_diff_key(self::chain()[3]->data, ['recommendedCents' => 0])]];
        yield 'a field added' => [3, ['data' => self::chain()[3]->data + ['note' => 'x']]];
        yield 'the event type' => [2, ['type' => 'CLAUSE_VERDICT']];
        yield 'the time' => [1, ['at' => '2027-01-15T10:00:02Z']];
        yield 'the stored hash' => [4, ['eventHashHex' => str_repeat('0', 64)]];
        yield 'the stored hash, last digit' => [4, ['eventHashHex' => substr(self::chain()[4]->eventHashHex, 0, 63).('0' === self::chain()[4]->eventHashHex[63] ? '1' : '0')]];
        yield 'the link to the predecessor' => [3, ['prevHashHex' => str_repeat('0', 64)]];
        yield 'a link that is not a hash' => [3, ['prevHashHex' => 'zz']];
        yield 'the sequence number' => [2, ['seqNo' => 4]];
        yield 'a value of a kind we never write' => [1, ['data' => ['quoted' => '24'] + self::chain()[1]->data]];
    }

    /**
     * @param array<string, mixed> $changes
     */
    #[DataProvider('tampering')]
    public function testAnyChangeIsFoundAtTheEventWhereItWasMade(int $index, array $changes): void
    {
        $chain = self::chain();
        $chain[$index] = self::with($chain[$index], $changes);

        self::assertSame($index + 1, AdvisoryChain::firstBreak(self::SESSION, array_values($chain)));
    }

    public function testRemovingReorderingOrTransplantingEventsIsFound(): void
    {
        $chain = self::chain();

        self::assertSame(3, AdvisoryChain::firstBreak(self::SESSION, [$chain[0], $chain[1], $chain[3], $chain[4], $chain[5]]), 'one removed in the middle');
        self::assertSame(1, AdvisoryChain::firstBreak(self::SESSION, \array_slice($chain, 1)), 'the first removed');
        self::assertSame(2, AdvisoryChain::firstBreak(self::SESSION, [$chain[0], $chain[2], $chain[1]]), 'two swapped');
        self::assertSame(1, AdvisoryChain::firstBreak('0198c0de-5e55-7000-8000-000000000002', $chain), 'shown as another session');
        self::assertNull(AdvisoryChain::firstBreak(self::SESSION, \array_slice($chain, 0, 4)), 'a prefix is still a valid chain: the head hash is what pins the end');
    }

    public function testRehashingAChangedEventStillBreaksTheNextOne(): void
    {
        $chain = self::chain();
        $forged = AdvisoryChain::next(self::SESSION, $chain[1], AdvisoryEventType::TrapWarningShown, ['tariffId' => 'x', 'code' => 'NONE'], self::at(2));
        $chain[2] = $forged;

        self::assertSame(4, AdvisoryChain::firstBreak(self::SESSION, array_values($chain)));
    }

    /**
     * @return iterable<string, array{AdvisoryEventType, array<array-key, mixed>}>
     */
    public static function refusedPayloads(): iterable
    {
        $trap = ['tariffId' => 't', 'code' => 'C'];
        yield 'a field too many' => [AdvisoryEventType::TrapWarningShown, $trap + ['name' => 'Erika']];
        yield 'a field missing' => [AdvisoryEventType::TrapWarningShown, ['tariffId' => 't']];
        yield 'free text with a space' => [AdvisoryEventType::TrapWarningShown, ['code' => 'Erika Mustermann'] + $trap];
        yield 'an e-mail address' => [AdvisoryEventType::TrapWarningShown, ['code' => 'erika@example.org'] + $trap];
        yield 'empty code' => [AdvisoryEventType::TrapWarningShown, ['code' => ''] + $trap];
        yield 'code of 81 characters' => [AdvisoryEventType::TrapWarningShown, ['code' => str_repeat('a', 81)] + $trap];
        yield 'code with trailing newline' => [AdvisoryEventType::TrapWarningShown, ['code' => "C\n"] + $trap];
        yield 'text where a number belongs' => [AdvisoryEventType::DeductibleAdvice, ['tariffId' => 't', 'chosenCents' => '15000', 'recommendedCents' => 0]];
        yield 'a negative amount' => [AdvisoryEventType::DeductibleAdvice, ['tariffId' => 't', 'chosenCents' => -1, 'recommendedCents' => 0]];
        yield 'a float' => [AdvisoryEventType::DeductibleAdvice, ['tariffId' => 't', 'chosenCents' => 1.5, 'recommendedCents' => 0]];
        yield 'a number where a flag belongs' => [AdvisoryEventType::RiskIntake, ['elementar' => 1] + self::chain()[0]->data];
        yield 'a short hash' => [AdvisoryEventType::ClauseVerdict, ['tariffId' => 't', 'outcome' => 'COVERED', 'verdictDigest' => 'abc']];
        yield 'a hash in capitals' => [AdvisoryEventType::ClauseVerdict, ['tariffId' => 't', 'outcome' => 'COVERED', 'verdictDigest' => str_repeat('AB', 32)]];
        yield 'an attempt id that is not a UUID' => [AdvisoryEventType::BindDecision, ['attemptId' => 'attempt-1'] + self::chain()[5]->data];
        yield 'a nested value' => [AdvisoryEventType::TrapWarningShown, ['code' => ['C']] + $trap];
        yield 'nothing' => [AdvisoryEventType::QuotesPresented, []];
    }

    /**
     * @param array<array-key, mixed> $data
     */
    #[DataProvider('refusedPayloads')]
    public function testOnlyTheFixedFieldsOfATypeCanBeRecorded(AdvisoryEventType $type, array $data): void
    {
        $this->expectException(\InvalidArgumentException::class);
        AdvisoryChain::next(self::SESSION, null, $type, $data, self::at());
    }

    public function testFieldsAreStoredInTheTypesOwnOrderAndEmptyTextIsAllowedWhereARiskHasNone(): void
    {
        $liability = ['variant' => 'single', 'elementar' => false, 'claims' => 0, 'deductible' => 0, 'sum' => 1_000_000_000, 'area' => 0, 'plz' => '', 'line' => 'privathaftpflicht', 'riskKey' => str_repeat('ab', 32)];

        $event = AdvisoryChain::next(self::SESSION, null, AdvisoryEventType::RiskIntake, $liability, self::at());

        self::assertSame(['riskKey', 'line', 'plz', 'area', 'sum', 'deductible', 'claims', 'elementar', 'variant'], array_keys($event->data));
        self::assertSame(str_repeat('a', 80), AdvisoryEventType::TrapWarningShown->checked(['tariffId' => str_repeat('a', 80), 'code' => 'C'])['tariffId']);
        self::assertSame(0, AdvisoryEventType::DeductibleAdvice->checked(['tariffId' => 't', 'chosenCents' => 0, 'recommendedCents' => 0])['chosenCents']);
    }

    public function testNothingIsAppendedToAnEventWhoseHashIsNotAHash(): void
    {
        $last = self::chain()[0];
        foreach (['abcd', 'zz', str_repeat('g', 64), str_repeat('a', 66), ''] as $notAHash) {
            try {
                AdvisoryChain::next(self::SESSION, self::with($last, ['eventHashHex' => $notAHash]), AdvisoryEventType::TrapWarningShown, ['tariffId' => 't', 'code' => 'C'], self::at());
                self::fail("Appended to an event with hash '{$notAHash}'.");
            } catch (\InvalidArgumentException) {
                $this->addToAssertionCount(1);
            }
        }
    }

    public function testEveryTypeHasItsFieldList(): void
    {
        self::assertSame(
            ['RISK_INTAKE' => 9, 'QUOTES_PRESENTED' => 4, 'TRAP_WARNING_SHOWN' => 2, 'DEDUCTIBLE_ADVICE' => 3, 'CLAUSE_VERDICT' => 3, 'BIND_DECISION' => 4],
            array_combine(array_column(AdvisoryEventType::cases(), 'value'), array_map(static fn (AdvisoryEventType $t): int => \count($t->fields()), AdvisoryEventType::cases())),
        );
    }
}
