<?php

declare(strict_types=1);

namespace App\Tests\Unit\Infrastructure\Insurer;

use App\Application\QuoteSearch\Ineligible;
use App\Application\QuoteSearch\Quoted;
use App\Domain\Pricing\RatingStep;
use App\Domain\Pricing\TariffSpec;
use App\Infrastructure\Insurer\CompactJsonFormat;
use App\Infrastructure\Insurer\DecimalJsonFormat;
use App\Infrastructure\Insurer\FlatJsonFormat;
use App\Infrastructure\Insurer\MalformedReply;
use App\Infrastructure\Insurer\ReplyAssembler;
use App\Infrastructure\Insurer\WireFormat;
use App\Infrastructure\Insurer\XmlFormat;
use App\Tests\Unit\Domain\Pricing\Sample;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

/**
 * Each format carries the same answer: tariff "a" at base 90.00, × 1.08,
 * × 0.93, net 90.40; tariff "b" declined for claims history.
 */
#[Group('unit')]
final class WireFormatsTest extends TestCase
{
    private const string FLAT = '{"offers":[{"tariffId":"a","baseCents":9000,"steps":[{"code":"rain_class","factorBp":10800},{"code":"deductible","factorBp":9300}],"netCents":9040,"grossCents":10758}],"declined":[{"tariffId":"b","reason":"claims_history"}]}';
    private const string COMPACT = '{"q":{"a":{"b":9000,"f":[["rain_class",10800],["deductible",9300]],"n":9040}},"x":{"b":"claims_history"}}';
    private const string DECIMAL = '{"result":{"products":[{"product":"a","premium":{"base":"90.00","net":"90.40","gross":"107.58"},"factors":[{"name":"rain_class","value":"1.0800"},{"name":"deductible","value":"0.9300"}]}],"rejections":[{"product":"b","why":"claims_history"}]}}';
    private const string XML = '<?xml version="1.0"?><Angebote><Angebot tarif="a"><Basisbeitrag waehrung="EUR">90.00</Basisbeitrag><Faktor art="rain_class">1.0800</Faktor><Faktor art="deductible">0.9300</Faktor><Nettobeitrag waehrung="EUR">90.40</Nettobeitrag></Angebot><Ablehnung tarif="b" grund="claims_history"/></Angebote>';

    /**
     * @return non-empty-list<TariffSpec>
     */
    private static function asked(): array
    {
        return [Sample::hausratTariff('a'), Sample::hausratTariff('b')];
    }

    /**
     * @return iterable<string, array{WireFormat, string, int|null}>
     */
    public static function formats(): iterable
    {
        yield 'flat JSON' => [new FlatJsonFormat(), self::FLAT, 10_758];
        yield 'compact JSON' => [new CompactJsonFormat(), self::COMPACT, null];
        yield 'decimal-string JSON' => [new DecimalJsonFormat(), self::DECIMAL, 10_758];
        yield 'XML' => [new XmlFormat(), self::XML, null];
    }

    #[DataProvider('formats')]
    public function testEveryFormatYieldsTheSameOfferAndDecline(WireFormat $format, string $body, ?int $gross): void
    {
        [$quoted, $declined] = ReplyAssembler::assemble($format->decode($body), self::asked());

        self::assertInstanceOf(Quoted::class, $quoted);
        self::assertSame('a', $quoted->tariff->tariffId);
        self::assertSame([9_000, 9_040, $gross], [$quoted->offer->base->value, $quoted->offer->net->value, $quoted->offer->statedGross?->value]);
        self::assertSame([['rain_class', 10_800], ['deductible', 9_300]], array_map(static fn (RatingStep $s): array => [$s->code, $s->factor->value], $quoted->offer->steps));
        self::assertInstanceOf(Ineligible::class, $declined);
        self::assertSame(['b', 'claims_history'], [$declined->tariffId, $declined->reason]);
    }

    /**
     * @return iterable<string, array{WireFormat, string}>
     */
    public static function malformed(): iterable
    {
        yield 'not JSON' => [new FlatJsonFormat(), '<html>502</html>'];
        yield 'JSON scalar' => [new FlatJsonFormat(), '"ok"'];
        yield 'offers missing' => [new FlatJsonFormat(), '{}'];
        yield 'offers not a list' => [new FlatJsonFormat(), '{"offers":{"a":1}}'];
        yield 'amount as float' => [new FlatJsonFormat(), str_replace('9040', '90.4', self::FLAT)];
        yield 'amount as string' => [new FlatJsonFormat(), str_replace('"netCents":9040', '"netCents":"9040"', self::FLAT)];
        yield 'negative amount' => [new FlatJsonFormat(), str_replace('9040', '-9040', self::FLAT)];
        yield 'amount beyond any premium' => [new FlatJsonFormat(), str_replace('9040', '99999999999999', self::FLAT)];
        yield 'integer too large for 64 bits' => [new FlatJsonFormat(), str_replace('9040', '99999999999999999999999', self::FLAT)];
        yield 'factor above 10' => [new FlatJsonFormat(), str_replace('10800', '100001', self::FLAT)];
        yield 'step code with markup' => [new FlatJsonFormat(), str_replace('rain_class', '<script>', self::FLAT)];
        yield 'tariff not asked for' => [new FlatJsonFormat(), str_replace('"tariffId":"a"', '"tariffId":"zzz"', self::FLAT)];
        yield 'tariff answered twice' => [new FlatJsonFormat(), str_replace('"tariffId":"b"', '"tariffId":"a"', self::FLAT)];
        yield 'tariff not answered' => [new FlatJsonFormat(), '{"offers":[],"declined":[{"tariffId":"b","reason":"claims_history"}]}'];
        yield 'decline reason is prose' => [new FlatJsonFormat(), str_replace('claims_history', 'We are sorry!', self::FLAT)];
        yield 'compact: factors not pairs' => [new CompactJsonFormat(), str_replace('["rain_class",10800]', '"rain_class"', self::COMPACT)];
        yield 'compact: q missing' => [new CompactJsonFormat(), '{"x":{}}'];
        yield 'decimal: three places' => [new DecimalJsonFormat(), str_replace('90.40', '90.400', self::DECIMAL)];
        yield 'decimal: comma' => [new DecimalJsonFormat(), str_replace('90.40', '90,40', self::DECIMAL)];
        yield 'decimal: exponent' => [new DecimalJsonFormat(), str_replace('"90.40"', '"9e1"', self::DECIMAL)];
        yield 'decimal: number instead of string' => [new DecimalJsonFormat(), str_replace('"90.40"', '90.40', self::DECIMAL)];
        yield 'decimal: negative' => [new DecimalJsonFormat(), str_replace('90.40', '-90.40', self::DECIMAL)];
        yield 'decimal: result missing' => [new DecimalJsonFormat(), '{}'];
        yield 'xml: truncated' => [new XmlFormat(), substr(self::XML, 0, 120)];
        yield 'xml: other root' => [new XmlFormat(), '<Fehler/>'];
        yield 'xml: empty amount' => [new XmlFormat(), str_replace('>90.40<', '><', self::XML)];
        yield 'xml: doctype with entity' => [new XmlFormat(), '<?xml version="1.0"?><!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><Angebote/>'];
        yield 'xml: empty body' => [new XmlFormat(), ''];
    }

    #[DataProvider('malformed')]
    public function testAnAnswerOfTheWrongShapeIsRejectedNotGuessed(WireFormat $format, string $body): void
    {
        $this->expectException(MalformedReply::class);
        ReplyAssembler::assemble($format->decode($body), self::asked());
    }
}
