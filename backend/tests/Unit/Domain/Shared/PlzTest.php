<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Shared;

use App\Domain\Shared\Plz;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class PlzTest extends TestCase
{
    /**
     * @return iterable<string, array{string}>
     */
    public static function valid(): iterable
    {
        yield 'lowest' => ['01001'];
        yield 'Frankfurt' => ['60311'];
        yield 'highest' => ['99998'];
    }

    #[DataProvider('valid')]
    public function testAcceptsGermanPostalCodes(string $plz): void
    {
        self::assertSame($plz, Plz::of($plz)->value);
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function invalid(): iterable
    {
        yield 'too short' => ['6031'];
        yield 'too long' => ['603111'];
        yield 'letters' => ['6031a'];
        yield 'below range' => ['01000'];
        yield 'above range' => ['99999'];
        yield 'trailing newline' => ["60311\n"];
        yield 'leading space' => [' 60311'];
        yield 'non-ASCII digits' => ['６０３１１'];
        yield 'empty' => [''];
    }

    #[DataProvider('invalid')]
    public function testRejectsEverythingElse(string $plz): void
    {
        $this->expectException(\InvalidArgumentException::class);
        Plz::of($plz);
    }
}
