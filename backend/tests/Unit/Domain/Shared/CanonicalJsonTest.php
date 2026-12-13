<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Shared;

use App\Domain\Shared\CanonicalJson;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class CanonicalJsonTest extends TestCase
{
    /**
     * @return iterable<string, array{array<array-key, mixed>, string}>
     */
    public static function sharedFixture(): iterable
    {
        $raw = file_get_contents(__DIR__.'/../../../fixtures/canonical_json.json');
        self::assertIsString($raw);
        $cases = json_decode($raw, true, 32, \JSON_THROW_ON_ERROR);
        self::assertIsArray($cases);
        foreach ($cases as $case) {
            self::assertIsArray($case);
            self::assertIsString($case['name']);
            self::assertIsArray($case['input']);
            self::assertIsString($case['canonical']);
            yield $case['name'] => [$case['input'], $case['canonical']];
        }
    }

    /**
     * @param array<array-key, mixed> $input
     */
    #[DataProvider('sharedFixture')]
    public function testEncodesTheSharedFixtureExactly(array $input, string $canonical): void
    {
        self::assertSame($canonical, CanonicalJson::encode($input));
    }

    public function testKeyOrderOfTheInputDoesNotMatter(): void
    {
        self::assertSame(
            CanonicalJson::encode(['a' => 1, 'b' => ['x' => 1, 'y' => 2]]),
            CanonicalJson::encode(['b' => ['y' => 2, 'x' => 1], 'a' => 1]),
        );
    }

    public function testFloatsAreRefused(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        CanonicalJson::encode(['price' => 1.5]);
    }

    public function testObjectsAreRefused(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        CanonicalJson::encode(['o' => new \stdClass()]);
    }

    public function testNonAsciiKeysAreRefused(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        CanonicalJson::encode(['gebäude' => 1]);
    }

    public function testKeysWithControlCharactersAreRefused(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        CanonicalJson::encode(["a\nb" => 1]);
    }
}
