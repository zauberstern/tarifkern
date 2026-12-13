<?php

declare(strict_types=1);

namespace App\Domain\Shared;

/**
 * One byte representation per value, so hashes and signatures are stable:
 * object keys sorted bytewise, no whitespace, UTF-8 unescaped, integers,
 * strings, booleans and null only. Floats are refused. Keys are ASCII so
 * PHP and JavaScript sort them the same way. An empty collection is `[]`.
 *
 * Mirrored by frontend/src/kernel/canonicalJson.ts; both run
 * backend/tests/fixtures/canonical_json.json.
 */
final class CanonicalJson
{
    private const int FLAGS = \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES | \JSON_UNESCAPED_LINE_TERMINATORS | \JSON_THROW_ON_ERROR;

    /**
     * @param array<array-key, mixed> $value
     */
    public static function encode(array $value): string
    {
        return self::node($value);
    }

    private static function node(mixed $value): string
    {
        if (null === $value || \is_bool($value) || \is_int($value) || \is_string($value)) {
            return json_encode($value, self::FLAGS);
        }
        if (!\is_array($value)) {
            throw new \InvalidArgumentException('Canonical JSON holds integers, strings, booleans, null, lists and maps only.');
        }
        if (array_is_list($value)) {
            return '['.implode(',', array_map(self::node(...), $value)).']';
        }

        ksort($value, \SORT_STRING);
        $members = [];
        foreach ($value as $key => $member) {
            $key = (string) $key;
            if (1 !== preg_match('/\A[\x20-\x7e]+\z/', $key)) {
                throw new \InvalidArgumentException('Canonical JSON keys are printable ASCII.');
            }
            $members[] = json_encode($key, self::FLAGS).':'.self::node($member);
        }

        return '{'.implode(',', $members).'}';
    }
}
