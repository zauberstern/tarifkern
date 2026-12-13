<?php

declare(strict_types=1);

namespace App\Infrastructure\Insurer;

/**
 * Strict readers for carrier JSON: a wrong shape is a MalformedReply.
 */
final class Json
{
    /**
     * @return array<array-key, mixed>
     */
    public static function object(string $body): array
    {
        try {
            return self::map(json_decode($body, true, 16, \JSON_THROW_ON_ERROR | \JSON_BIGINT_AS_STRING));
        } catch (\JsonException) {
            throw new MalformedReply('Not JSON.');
        }
    }

    /**
     * @return array<array-key, mixed>
     */
    public static function map(mixed $value): array
    {
        return \is_array($value) ? $value : throw new MalformedReply('Expected an object.');
    }

    /**
     * @return list<mixed>
     */
    public static function list(mixed $value): array
    {
        return \is_array($value) && array_is_list($value) ? $value : throw new MalformedReply('Expected a list.');
    }
}
