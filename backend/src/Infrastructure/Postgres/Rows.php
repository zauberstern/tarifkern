<?php

declare(strict_types=1);

namespace App\Infrastructure\Postgres;

/**
 * Typed access to PDO rows: a column of the wrong type is an error here,
 * not a surprise three calls later.
 */
final class Rows
{
    /**
     * @return list<array<string, mixed>>
     */
    public static function all(\PDOStatement $statement): array
    {
        $rows = [];
        foreach ($statement->fetchAll(\PDO::FETCH_ASSOC) as $row) {
            if (!\is_array($row)) {
                throw new \UnexpectedValueException('Row is not an array.');
            }
            $typed = [];
            foreach ($row as $column => $value) {
                $typed[(string) $column] = $value;
            }
            $rows[] = $typed;
        }

        return $rows;
    }

    public static function int(mixed $value): int
    {
        return \is_int($value) ? $value : throw new \UnexpectedValueException('Expected an integer column.');
    }

    public static function string(mixed $value): string
    {
        return \is_string($value) ? $value : throw new \UnexpectedValueException('Expected a text column.');
    }

    public static function bool(mixed $value): bool
    {
        return \is_bool($value) ? $value : throw new \UnexpectedValueException('Expected a boolean column.');
    }

    /**
     * @return array<array-key, mixed>
     */
    public static function json(mixed $value): array
    {
        $decoded = json_decode(self::string($value), true, 64, \JSON_THROW_ON_ERROR);

        return \is_array($decoded) ? $decoded : throw new \UnexpectedValueException('Expected a JSON object or array.');
    }

    /**
     * @return list<int>
     */
    public static function intList(mixed $json): array
    {
        return array_map(self::int(...), array_values(self::json($json)));
    }

    /**
     * @return list<string>
     */
    public static function stringList(mixed $json): array
    {
        return array_map(self::string(...), array_values(self::json($json)));
    }
}
