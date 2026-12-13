<?php

declare(strict_types=1);

namespace App\Tests\Unit\Application\QuoteSearch;

use App\Application\QuoteSearch\RunQuoteSearch;
use App\Application\QuoteSearch\StartQuoteSearch;
use App\Application\Shared\Failure;
use App\Tests\Support\InMemorySearch;
use App\Tests\Support\StubCatalogue;
use App\Tests\Unit\Domain\Pricing\Sample;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class StartQuoteSearchTest extends TestCase
{
    private InMemorySearch $search;
    private StartQuoteSearch $start;

    protected function setUp(): void
    {
        $this->search = new InMemorySearch();
        $this->start = new StartQuoteSearch(new StubCatalogue(), $this->search, $this->search, $this->search);
    }

    public function testAFirstSearchDispatchesOneFanOut(): void
    {
        $started = ($this->start)(Sample::hausratRisk()->toPayload());

        self::assertSame(Sample::hausratRisk()->canonicalKey(), $started->searchId);
        self::assertSame('https://tarifkern.invalid/searches/'.$started->searchId, $started->topic);
        self::assertFalse($started->complete);
        self::assertCount(1, $this->search->dispatched);
        self::assertInstanceOf(RunQuoteSearch::class, $this->search->dispatched[0]);
        self::assertSame(Sample::hausratRisk()->toPayload(), $this->search->dispatched[0]->risk);
    }

    public function testASecondIdenticalSearchWhileTheFirstRunsJoinsIt(): void
    {
        ($this->start)(Sample::hausratRisk()->toPayload());
        $second = ($this->start)(Sample::hausratRisk(area: 58)->toPayload()); // same 60 m² bucket

        self::assertCount(1, $this->search->dispatched);
        self::assertFalse($second->complete);
    }

    public function testACleanFinishedSearchIsServedFromTheLog(): void
    {
        $id = Sample::hausratRisk()->canonicalKey();
        $this->search->append($id, 'quote', ['tariffId' => 't']);
        $this->search->append($id, 'quote_complete', ['degraded' => []]);

        $started = ($this->start)(Sample::hausratRisk()->toPayload());

        self::assertTrue($started->complete);
        self::assertSame([], $this->search->dispatched);
        self::assertCount(2, $this->search->log[$id]);
    }

    public function testAFinishedSearchWithADegradedCarrierIsRunAgainFromAnEmptyLog(): void
    {
        $id = Sample::hausratRisk()->canonicalKey();
        $this->search->append($id, 'quote_complete', ['degraded' => [['carrier' => 'x', 'reason' => 'timeout']]]);

        $started = ($this->start)(Sample::hausratRisk()->toPayload());

        self::assertFalse($started->complete);
        self::assertCount(1, $this->search->dispatched);
        self::assertArrayNotHasKey($id, $this->search->log);
    }

    public function testAnUnfinishedLogWithoutALockIsRunAgain(): void
    {
        $id = Sample::hausratRisk()->canonicalKey();
        $this->search->append($id, 'quote', ['tariffId' => 't']);

        ($this->start)(Sample::hausratRisk()->toPayload());

        self::assertCount(1, $this->search->dispatched);
    }

    public function testAMalformedProfileIsRefusedWithAStableCode(): void
    {
        try {
            ($this->start)(['line' => 'hausrat', 'plz' => 'abcde']);
            self::fail('Accepted a malformed profile.');
        } catch (Failure $failure) {
            self::assertSame('INVALID_RISK_PROFILE', $failure->errorCode);
        }
        self::assertSame([], $this->search->dispatched);
    }

    public function testAPostalCodeThatIsNotInUseIsRefused(): void
    {
        try {
            ($this->start)(['plz' => '01001'] + Sample::hausratRisk()->toPayload());
            self::fail('Accepted an unused postal code.');
        } catch (Failure $failure) {
            self::assertSame('UNKNOWN_PLZ', $failure->errorCode);
        }
    }

    public function testLiabilityNeedsNoPostalCode(): void
    {
        self::assertFalse(($this->start)(Sample::haftpflichtRisk()->toPayload())->complete);
    }

    public function testTheDispatchedRunCarriesTheTokenOfTheLockItWasGiven(): void
    {
        $started = ($this->start)(Sample::hausratRisk()->toPayload());

        $message = $this->search->dispatched[0] ?? null;
        self::assertInstanceOf(RunQuoteSearch::class, $message);
        self::assertSame($this->search->locks[$started->searchId], $message->lockToken);
        self::assertTrue($this->search->confirm($started->searchId, $message->lockToken));
    }
}
