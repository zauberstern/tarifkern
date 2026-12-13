<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Rules;

use App\Domain\Rules\Clause;
use PHPUnit\Framework\TestCase;

final class ClauseTest extends TestCase
{
    private const string TEXT = 'T 1 Überschrift. Wertsachen sind bis 20 Prozent versichert, z. B. Schmuck. Bargeld ist bis 1.500 Euro versichert; (Näheres regelt T 2.) Ende ohne Punkt';

    private static function clause(string $text = self::TEXT): Clause
    {
        return new Clause('t:1', 'Testbedingungen', 'T 1', $text);
    }

    public function testAQuoteIsTheSentenceAroundThePhrase(): void
    {
        self::assertSame('Wertsachen sind bis 20 Prozent versichert, z. B. Schmuck.', self::clause()->quote('20 Prozent'));
    }

    public function testAbbreviationsAndFiguresDoNotEndASentence(): void
    {
        self::assertSame('Wertsachen sind bis 20 Prozent versichert, z. B. Schmuck.', self::clause()->quote('Schmuck'));
        self::assertSame('Bargeld ist bis 1.500 Euro versichert;', self::clause()->quote('1.500 Euro'));
    }

    public function testTheFirstAndTheLastSentenceAreQuotedToTheEdges(): void
    {
        self::assertSame('T 1 Überschrift.', self::clause()->quote('Überschrift'));
        self::assertSame('(Näheres regelt T 2.) Ende ohne Punkt', self::clause()->quote('ohne Punkt'));
        self::assertSame('(Näheres regelt T 2.) Ende ohne Punkt', self::clause()->quote('Näheres'));
    }

    public function testAPhraseAtTheVeryStartOrEndIsFound(): void
    {
        self::assertSame('T 1 Überschrift.', self::clause()->quote('T 1'));
        self::assertSame('(Näheres regelt T 2.) Ende ohne Punkt', self::clause()->quote('Punkt'));
        self::assertSame('Bargeld ist bis 1.500 Euro versichert;', self::clause()->quote('versichert;'));
    }

    public function testAPhraseAcrossTwoSentencesQuotesBoth(): void
    {
        self::assertSame(
            'Wertsachen sind bis 20 Prozent versichert, z. B. Schmuck. Bargeld ist bis 1.500 Euro versichert;',
            self::clause()->quote('Schmuck. Bargeld'),
        );
    }

    public function testSentenceBoundariesAreExact(): void
    {
        self::assertSame('Bargeld ist bis 1.500 Euro versichert;', self::clause()->quote('Bargeld ist'));
        self::assertSame(
            'Wertsachen sind bis 20 Prozent versichert, z. B. Schmuck. Bargeld ist bis 1.500 Euro versichert;',
            self::clause()->quote('. Bargeld ist'),
        );
        self::assertSame('Bargeld ist bis 1.500 Euro versichert; (Näheres regelt T 2.) Ende ohne Punkt', self::clause()->quote('versichert; '));
    }

    public function testEveryQuoteIsAVerbatimPieceOfTheText(): void
    {
        foreach (['T 1', '20 Prozent', 'z. B.', 'Bargeld', 'Näheres', 'Punkt', 'Schmuck. Bargeld'] as $phrase) {
            $quote = self::clause()->quote($phrase);
            self::assertNotNull($quote);
            self::assertStringContainsString($phrase, $quote);
            self::assertStringContainsString($quote, self::TEXT);
        }
    }

    public function testAPhraseThatDoesNotOccurHasNoQuote(): void
    {
        self::assertNull(self::clause()->quote('30 Prozent'));
        self::assertNull(self::clause()->quote('wertsachen'));
    }

    public function testASentenceTooLongToQuoteFallsBackToThePhrase(): void
    {
        $long = 'Anfang. Dieser Satz '.str_repeat('ist lang und ', 50).'endet hier. Schluss.';
        self::assertSame('endet hier', self::clause($long)->quote('endet hier'));

        $atLimit = 'A'.str_repeat('ä', (Clause::MAX_QUOTE_BYTES - 6) / 2).' xyz.';
        self::assertSame(Clause::MAX_QUOTE_BYTES, \strlen($atLimit));
        self::assertSame($atLimit, self::clause("Anfang. {$atLimit} Schluss.")->quote(' xyz'));
        self::assertSame(' xyz', self::clause("Anfang. A{$atLimit} Schluss.")->quote(' xyz'));
    }
}
