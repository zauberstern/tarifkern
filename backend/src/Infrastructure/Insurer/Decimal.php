<?php

declare(strict_types=1);

namespace App\Infrastructure\Insurer;

final class Decimal
{
    /**
     * "90.40" with 2 places → 9040; "1.0800" with 4 → 10800. Exactly that
     * many places, digits only, no float on the way. Null stays null.
     */
    public static function toScaled(mixed $text, int $places): ?int
    {
        if (null === $text) {
            return null;
        }
        if (!\is_string($text) || 1 !== preg_match('/\A([0-9]{1,12})\.([0-9]{'.$places.'})\z/', $text, $m)) {
            throw new MalformedReply('Not a decimal with '.$places.' places.');
        }

        return (int) ($m[1].$m[2]);
    }
}
