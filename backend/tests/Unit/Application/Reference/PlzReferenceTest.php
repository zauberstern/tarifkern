<?php

declare(strict_types=1);

namespace App\Tests\Unit\Application\Reference;

use App\Application\Reference\PlzReference;
use App\Application\Shared\Failure;
use App\Application\Shared\FailureKind;
use App\Tests\Support\StubCatalogue;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class PlzReferenceTest extends TestCase
{
    public function testAKnownPostalCodeAnswersWithItsPublicFacts(): void
    {
        self::assertSame(
            ['plz' => '60311', 'rainClass' => 2, 'burglaryQuintile' => 3, 'burglariesPer100k' => 176],
            (new PlzReference(new StubCatalogue()))('60311'),
        );
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function unknown(): iterable
    {
        yield 'not in use' => ['01001'];
        yield 'not a postal code' => ['6031'];
        yield 'letters' => ['abcde'];
    }

    #[DataProvider('unknown')]
    public function testAnythingElseIsNotFound(string $plz): void
    {
        try {
            (new PlzReference(new StubCatalogue()))($plz);
            self::fail('Expected a refusal.');
        } catch (Failure $failure) {
            self::assertSame(['UNKNOWN_PLZ', FailureKind::NotFound], [$failure->errorCode, $failure->kind]);
        }
    }
}
