<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Binding;

use App\Domain\Binding\Base64Url;
use App\Domain\Binding\InvalidQuoteToken;
use App\Domain\Binding\QuoteTokenCodec;
use App\Domain\Binding\SigningKeys;
use App\Domain\Binding\WalletToken;
use App\Domain\Pricing\CarrierOffer;
use App\Domain\Pricing\RatingStep;
use App\Domain\Shared\BasisPoints;
use App\Domain\Shared\Cents;
use App\Tests\Unit\Domain\Pricing\Sample;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

#[Group('unit')]
final class TokensTest extends TestCase
{
    private const string NEW_KEY = 'k2:new-secret-new-secret-new-secret-0123';
    private const string OLD_KEY = 'k1:old-secret-old-secret-old-secret-0123';
    private const string HOLDER = '0198c0de-0000-7000-8000-000000000001';

    private static function now(): \DateTimeImmutable
    {
        return new \DateTimeImmutable('2027-01-15T10:00:00+00:00');
    }

    private static function codec(string $keys = self::NEW_KEY.','.self::OLD_KEY): QuoteTokenCodec
    {
        return new QuoteTokenCodec(SigningKeys::parse($keys));
    }

    private static function offer(): CarrierOffer
    {
        return new CarrierOffer(Cents::of(9_000), [new RatingStep('rain_class', BasisPoints::of(10_800)), new RatingStep('deductible', BasisPoints::of(9_300))], Cents::of(9_040));
    }

    private static function token(): string
    {
        return self::codec()->issue('sample-hausrat', Sample::hausratRisk(deductible: 15_000), self::offer(), Cents::of(10_758), self::now());
    }

    public function testAnIssuedTokenOpensToTheSameRiskTariffAndFigures(): void
    {
        $token = self::token();
        $sealed = self::codec()->open($token, self::now());

        self::assertSame('sample-hausrat', $sealed->tariffId);
        self::assertSame(Sample::hausratRisk(deductible: 15_000)->toPayload(), $sealed->risk->toPayload());
        self::assertSame([9_000, 9_040, 10_758], [$sealed->offer->base->value, $sealed->offer->net->value, $sealed->offer->statedGross?->value]);
        self::assertSame([['rain_class', 10_800], ['deductible', 9_300]], array_map(static fn (RatingStep $s): array => [$s->code, $s->factor->value], $sealed->offer->steps));
        self::assertSame(hash('sha256', $token), $sealed->tokenHashHex);
    }

    public function testTheTokenIsTwoUrlSafePartsAndTheSameInputGivesTheSameToken(): void
    {
        self::assertMatchesRegularExpression('/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/D', self::token());
        self::assertSame(self::token(), self::token());
    }

    public function testTheBodyIsCanonicalJsonSignedWithTheFirstKey(): void
    {
        [$body] = explode('.', self::token());
        $json = (string) Base64Url::decode($body);

        self::assertStringStartsWith('{"base":9000,"exp":1800008100,"gross":10758,"kid":"k2","net":9040,"risk":{', $json);
        self::assertStringEndsWith('"steps":[["rain_class",10800],["deductible",9300]],"tariff":"sample-hausrat"}', $json);
    }

    public function testItIsValidForFifteenMinutesAndNotASecondLonger(): void
    {
        $token = self::token();

        self::codec()->open($token, self::now()->modify('+899 seconds'));
        $this->expectExceptionObject(new InvalidQuoteToken('expired'));
        self::codec()->open($token, self::now()->modify('+900 seconds'));
    }

    public function testATokenSignedWithARetiredKeyStillOpensUntilThatKeyIsRemoved(): void
    {
        $old = self::codec(self::OLD_KEY)->issue('sample-hausrat', Sample::hausratRisk(), self::offer(), Cents::of(10_758), self::now());

        self::assertSame('sample-hausrat', self::codec()->open($old, self::now())->tariffId);
        $this->expectExceptionObject(new InvalidQuoteToken('signature'));
        self::codec(self::NEW_KEY)->open($old, self::now());
    }

    public function testChangingAnyCharacterOfTheBodyBreaksTheSignature(): void
    {
        $token = self::token();
        [$body, $mac] = explode('.', $token);
        $json = (string) Base64Url::decode($body);

        foreach (['"gross":10758' => '"gross":10757', '"net":9040' => '"net":9039', 'sample-hausrat' => 'sample-hausrau', '"exp":1800008100' => '"exp":1900007900', '60311' => '60313'] as $from => $to) {
            $from = (string) $from;
            self::assertStringContainsString($from, $json);
            try {
                self::codec()->open(Base64Url::encode(str_replace($from, $to, $json)).'.'.$mac, self::now());
                self::fail("Accepted a token with {$from} changed.");
            } catch (InvalidQuoteToken $e) {
                self::assertSame('signature', $e->getMessage());
            }
        }
    }

    /**
     * @return iterable<string, array{string, string}>
     */
    public static function forgeries(): iterable
    {
        $json = '{"exp":1900000000,"kid":"k2"}';
        yield 'empty' => ['', 'malformed'];
        yield 'one part' => ['abc', 'malformed'];
        yield 'three parts' => ['a.b.c', 'malformed'];
        yield 'body not base64url' => ['a+b.abc', 'malformed'];
        yield 'mac not base64url' => [Base64Url::encode($json).'.a/b', 'malformed'];
        yield 'body not JSON' => [Base64Url::encode('nope').'.abc', 'malformed'];
        yield 'body a JSON string' => [Base64Url::encode('"x"').'.abc', 'malformed'];
        yield 'no key id' => [Base64Url::encode('{"exp":1900000000}').'.abc', 'malformed'];
        yield 'key id not text' => [Base64Url::encode('{"kid":2}').'.abc', 'malformed'];
        yield 'unknown key id' => [Base64Url::encode('{"exp":1900000000,"kid":"zz"}').'.abc', 'signature'];
        yield 'wrong mac' => [Base64Url::encode($json).'.'.Base64Url::encode(str_repeat('x', 32)), 'signature'];
        yield 'empty mac' => [Base64Url::encode($json).'.', 'signature'];
        yield 'oversized' => [str_repeat('a', 4_097), 'malformed'];
    }

    #[DataProvider('forgeries')]
    public function testForgeriesAreRefused(string $token, string $why): void
    {
        $this->expectExceptionObject(new InvalidQuoteToken($why));
        self::codec()->open($token, self::now());
    }

    public function testTheLongestAcceptedTokenIs4096Characters(): void
    {
        // Signature is checked, so this fails on the signature, not on length.
        $this->expectExceptionObject(new InvalidQuoteToken('signature'));
        $body = Base64Url::encode('{"kid":"k2","pad":"'.str_repeat('a', 3_000).'"}');
        self::codec()->open($body.'.'.str_repeat('A', 4_096 - \strlen($body) - 1), self::now());
    }

    /**
     * Correctly signed, but not in the shape this release issues.
     *
     * @return iterable<string, array{array<string, mixed>}>
     */
    public static function otherShapes(): iterable
    {
        $good = ['kid' => 'k2', 'exp' => 1_900_000_000, 'tariff' => 't', 'risk' => Sample::hausratRisk()->toPayload(), 'base' => 1, 'steps' => [['deductible', 10_000]], 'net' => 1, 'gross' => 1];
        yield 'no expiry' => [array_diff_key($good, ['exp' => 0])];
        yield 'expiry as text' => [['exp' => '1900000000'] + $good];
        yield 'tariff missing' => [array_diff_key($good, ['tariff' => 0])];
        yield 'risk missing' => [array_diff_key($good, ['risk' => 0])];
        yield 'risk not a profile' => [['risk' => ['line' => 'boat']] + $good];
        yield 'base as text' => [['base' => '1'] + $good];
        yield 'net missing' => [array_diff_key($good, ['net' => 0])];
        yield 'gross negative' => [['gross' => -1] + $good];
        yield 'step not a pair' => [['steps' => ['deductible']] + $good];
        yield 'step factor as text' => [['steps' => [['deductible', '10000']]] + $good];
        yield 'step code not text' => [['steps' => [[1, 10_000]]] + $good];
        yield 'steps not a list' => [['steps' => 'none'] + $good];
        yield 'steps keyed by name' => [['steps' => ['first' => ['deductible', 10_000]]] + $good];
    }

    /**
     * @param array<string, mixed> $claims
     */
    #[DataProvider('otherShapes')]
    public function testASignedTokenInAnotherShapeIsRefusedNotTrusted(array $claims): void
    {
        $keys = SigningKeys::parse(self::NEW_KEY);
        $json = json_encode($claims, \JSON_THROW_ON_ERROR);
        $token = Base64Url::encode($json).'.'.Base64Url::encode((string) $keys->mac('k2', 'quote', $json));

        try {
            self::codec()->open($token, self::now());
            self::fail('Accepted.');
        } catch (InvalidQuoteToken $e) {
            self::assertContains($e->getMessage(), \array_key_exists('exp', $claims) && \is_int($claims['exp']) ? ['malformed'] : ['expired']);
        }
    }

    public function testNothingNestedDeeperThanOurOwnTokensIsParsed(): void
    {
        $open = static function (string $json): string {
            try {
                self::codec()->open(Base64Url::encode($json).'.'.Base64Url::encode(str_repeat('x', 32)), self::now());
            } catch (InvalidQuoteToken $e) {
                return $e->getMessage();
            }

            return 'accepted';
        };

        self::assertSame('signature', $open('{"kid":"k2","steps":[["deductible",1]]}'), 'our own nesting is read, then the signature decides');
        self::assertSame('malformed', $open('{"kid":"k2","steps":[["deductible",[1]]]}'), 'one level more is not read at all');
    }

    public function testAnEmptyStepListIsCarriedAsIs(): void
    {
        $token = self::codec()->issue('t', Sample::hausratRisk(), new CarrierOffer(Cents::of(5), [], Cents::of(5)), Cents::of(6), self::now());

        self::assertSame([], self::codec()->open($token, self::now())->offer->steps);
    }

    public function testAWalletTokenOpensToItsHolderAndOnlyWithOurKeys(): void
    {
        $wallet = new WalletToken(SigningKeys::parse(self::NEW_KEY.','.self::OLD_KEY));
        $token = $wallet->issue(self::HOLDER);

        self::assertMatchesRegularExpression('/^'.self::HOLDER.'\.k2\.[A-Za-z0-9_-]{43}$/D', $token);
        self::assertSame(self::HOLDER, $wallet->open($token));
        self::assertSame(self::HOLDER, $wallet->open(new WalletToken(SigningKeys::parse(self::OLD_KEY))->issue(self::HOLDER)));
        self::assertNull(new WalletToken(SigningKeys::parse('k2:another-secret-another-secret-012345'))->open($token));
    }

    public function testAWalletTokenForAnotherHolderOrInAnotherShapeIsRefused(): void
    {
        $wallet = new WalletToken(SigningKeys::parse(self::NEW_KEY));
        [, $keyId, $mac] = explode('.', $wallet->issue(self::HOLDER));
        $other = '0198c0de-0000-7000-8000-000000000002';

        self::assertNull($wallet->open("{$other}.{$keyId}.{$mac}"));
        self::assertNull($wallet->open(self::HOLDER.".zz.{$mac}"));
        self::assertNull($wallet->open(self::HOLDER.".{$keyId}.+++"));
        self::assertNull($wallet->open(self::HOLDER.".{$keyId}"));
        self::assertNull($wallet->open(self::HOLDER.".{$keyId}.{$mac}.x"));
        self::assertNull($wallet->open("not-a-uuid.{$keyId}.{$mac}"));
        self::assertNull($wallet->open(self::HOLDER."\n.{$keyId}.{$mac}"));
        self::assertNull($wallet->open(''));
    }

    public function testAMacForOnePurposeDoesNotVerifyForAnother(): void
    {
        $keys = SigningKeys::parse(self::NEW_KEY);
        // A wallet MAC presented as the signature of a quote body whose text is the holder id.
        [, , $walletMac] = explode('.', new WalletToken($keys)->issue(self::HOLDER));

        self::assertNotSame($keys->mac('k2', 'wallet', self::HOLDER), $keys->mac('k2', 'quote', self::HOLDER));
        self::assertSame(Base64Url::encode((string) $keys->mac('k2', 'wallet', self::HOLDER)), $walletMac);
        self::assertSame(hash_hmac('sha256', 'wallet|'.self::HOLDER, 'new-secret-new-secret-new-secret-0123', true), $keys->mac('k2', 'wallet', self::HOLDER));
    }

    public function testAWalletIsOnlyIssuedForAPolicyholderId(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        new WalletToken(SigningKeys::parse(self::NEW_KEY))->issue('everyone');
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function badKeySpecs(): iterable
    {
        yield 'empty' => [''];
        yield 'no secret' => ['k1'];
        yield 'short secret' => ['k1:'.str_repeat('s', 31)];
        yield 'id with uppercase' => ['K1:'.str_repeat('s', 32)];
        yield 'id too long' => ['k12345678:'.str_repeat('s', 32)];
        yield 'empty id' => [':'.str_repeat('s', 32)];
        yield 'duplicate id' => ['k1:'.str_repeat('s', 32).',k1:'.str_repeat('t', 32)];
        yield 'trailing comma' => ['k1:'.str_repeat('s', 32).','];
        yield 'id with newline' => ["k1\n:".str_repeat('s', 32)];
    }

    #[DataProvider('badKeySpecs')]
    public function testMisconfiguredKeysStopTheApplication(string $spec): void
    {
        $this->expectException(\InvalidArgumentException::class);
        SigningKeys::parse($spec);
    }

    public function testKeysAreReadInOrderAndASecretMayContainAColon(): void
    {
        $keys = SigningKeys::parse('a:'.str_repeat('s', 31).':,12345678:'.str_repeat('t', 32));

        self::assertSame('a', $keys->currentId());
        self::assertSame(hash_hmac('sha256', 'p|m', str_repeat('s', 31).':', true), $keys->mac('a', 'p', 'm'));
        self::assertSame(hash_hmac('sha256', 'p|m', str_repeat('t', 32), true), $keys->mac('12345678', 'p', 'm'));
        self::assertNull($keys->mac('b', 'p', 'm'));
    }

    public function testBase64UrlRoundTripsBinaryWithoutPaddingOrUnsafeCharacters(): void
    {
        self::assertSame('-_-_', Base64Url::encode("\xfb\xff\xbf"));
        self::assertSame('YQ', Base64Url::encode('a'));
        self::assertSame("\xfb\xff\xbf", Base64Url::decode('-_-_'));
        self::assertSame('a', Base64Url::decode('YQ'));
        self::assertSame('', Base64Url::decode(''));
        self::assertNull(Base64Url::decode('YQ=='));
        self::assertNull(Base64Url::decode('a+b/'));
        self::assertNull(Base64Url::decode("YQ\n"));
    }
}
