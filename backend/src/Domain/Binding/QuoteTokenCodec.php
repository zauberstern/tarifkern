<?php

declare(strict_types=1);

namespace App\Domain\Binding;

use App\Domain\Pricing\CarrierOffer;
use App\Domain\Pricing\RatingStep;
use App\Domain\Pricing\RiskProfile;
use App\Domain\Shared\BasisPoints;
use App\Domain\Shared\CanonicalJson;
use App\Domain\Shared\Cents;

/**
 * A quote the customer can bring back within 15 minutes. The server keeps
 * no quote state: the token carries the risk, the carrier's figures and the
 * gross premium, signed with HMAC-SHA256 (ADR 0005).
 *
 * Format: base64url(canonical JSON) "." base64url(MAC).
 */
final readonly class QuoteTokenCodec
{
    public const int VALID_SECONDS = 900;
    private const string PURPOSE = 'quote';
    private const int MAX_LENGTH = 4_096;
    /** claims > steps > one step > its values: nothing we issue nests deeper. */
    private const int MAX_DEPTH = 4;

    public function __construct(private SigningKeys $keys)
    {
    }

    public function issue(string $tariffId, RiskProfile $risk, CarrierOffer $offer, Cents $gross, \DateTimeImmutable $now): string
    {
        $keyId = $this->keys->currentId();
        $json = CanonicalJson::encode([
            'kid' => $keyId,
            'exp' => $now->getTimestamp() + self::VALID_SECONDS,
            'tariff' => $tariffId,
            'risk' => $risk->toPayload(),
            'base' => $offer->base->value,
            'steps' => array_map(static fn (RatingStep $step): array => [$step->code, $step->factor->value], $offer->steps),
            'net' => $offer->net->value,
            'gross' => $gross->value,
        ]);

        return Base64Url::encode($json).'.'.Base64Url::encode((string) $this->keys->mac($keyId, self::PURPOSE, $json));
    }

    public function open(string $token, \DateTimeImmutable $now): SealedOffer
    {
        $parts = explode('.', $token);
        if (\strlen($token) > self::MAX_LENGTH || 2 !== \count($parts)) {
            throw new InvalidQuoteToken('malformed');
        }
        $json = Base64Url::decode($parts[0]);
        $mac = Base64Url::decode($parts[1]);
        $claims = null === $json ? null : json_decode($json, true, self::MAX_DEPTH);
        if (null === $mac || !\is_array($claims) || !\is_string($claims['kid'] ?? null)) {
            throw new InvalidQuoteToken('malformed');
        }

        // Verify before trusting any other field.
        $expected = $this->keys->mac($claims['kid'], self::PURPOSE, (string) $json);
        if (null === $expected || !hash_equals($expected, $mac)) {
            throw new InvalidQuoteToken('signature');
        }
        if (!\is_int($claims['exp'] ?? null) || $now->getTimestamp() >= $claims['exp']) {
            throw new InvalidQuoteToken('expired');
        }

        try {
            if (!\is_array($claims['steps'] ?? null) || !array_is_list($claims['steps']) || !\is_array($claims['risk'] ?? null)) {
                throw new \InvalidArgumentException('steps, risk');
            }

            return new SealedOffer(
                self::text($claims, 'tariff'),
                RiskProfile::fromPayload($claims['risk']),
                new CarrierOffer(
                    Cents::of(self::number($claims, 'base')),
                    array_map(self::step(...), $claims['steps']),
                    Cents::of(self::number($claims, 'net')),
                    Cents::of(self::number($claims, 'gross')),
                ),
                hash('sha256', $token),
            );
        } catch (\InvalidArgumentException) {
            // Signed by us but not in today's shape (issued by an older release).
            throw new InvalidQuoteToken('malformed');
        }
    }

    private static function step(mixed $step): RatingStep
    {
        if (!\is_array($step) || !\is_string($step[0] ?? null) || !\is_int($step[1] ?? null)) {
            throw new \InvalidArgumentException('step');
        }

        return new RatingStep($step[0], BasisPoints::of($step[1]));
    }

    /**
     * @param array<array-key, mixed> $claims
     */
    private static function text(array $claims, string $key): string
    {
        return \is_string($claims[$key] ?? null) ? $claims[$key] : throw new \InvalidArgumentException($key);
    }

    /**
     * @param array<array-key, mixed> $claims
     */
    private static function number(array $claims, string $key): int
    {
        return \is_int($claims[$key] ?? null) ? $claims[$key] : throw new \InvalidArgumentException($key);
    }
}
