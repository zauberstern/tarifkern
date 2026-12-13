<?php

declare(strict_types=1);

namespace App\Domain\Rules;

/** A piece of a wording, a tariff's conditions or a statute, exactly as stored. */
final readonly class Clause
{
    public const int MAX_QUOTE_BYTES = 600;

    public function __construct(
        public string $id,
        public string $document,
        public string $sectionRef,
        public string $text,
    ) {
    }

    /**
     * The sentence around a phrase, cut from the text without changing a
     * character. Null when the phrase does not occur.
     */
    public function quote(string $phrase): ?string
    {
        $at = strpos($this->text, $phrase);
        if (false === $at) {
            return null;
        }
        $start = 0;
        $end = \strlen($this->text);
        // A sentence ends at . ; ! or ? followed by whitespace and a capital letter or an opening
        // bracket. A full stop after a single letter is an abbreviation ("z. B. Schmuck").
        preg_match_all('/(?:(?<!\s\pL)\.|[;!?])\s+(?=[A-ZÄÖÜ(])/u', $this->text, $breaks, \PREG_OFFSET_CAPTURE);
        foreach ($breaks[0] as [$match, $offset]) {
            if ($offset + \strlen($match) <= $at) {
                $start = $offset + \strlen($match);
            } elseif ($offset >= $at + \strlen($phrase) - 1) {
                $end = $offset + 1;
                break;
            }
        }
        $sentence = substr($this->text, $start, $end - $start);

        return \strlen($sentence) <= self::MAX_QUOTE_BYTES ? $sentence : $phrase;
    }
}
