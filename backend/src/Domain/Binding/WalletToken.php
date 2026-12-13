<?php

declare(strict_types=1);

namespace App\Domain\Binding;

/**
 * Proof that a browser holds a given policyholder's wallet: the id and a
 * MAC over it. It names no person; it is the only thing that links two
 * contracts to the same holder (needed for the § 78 VVG check).
 *
 * Format: policyholder-uuid "." key-id "." base64url(MAC).
 */
final readonly class WalletToken
{
    private const string PURPOSE = 'wallet';
    private const string UUID = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D';

    public function __construct(private SigningKeys $keys)
    {
    }

    public function issue(string $policyholderId): string
    {
        if (1 !== preg_match(self::UUID, $policyholderId)) {
            throw new \InvalidArgumentException('A wallet belongs to a policyholder id.');
        }
        $keyId = $this->keys->currentId();

        return $policyholderId.'.'.$keyId.'.'.Base64Url::encode((string) $this->keys->mac($keyId, self::PURPOSE, $policyholderId));
    }

    /**
     * @return string|null the policyholder id, or null if the token is not ours
     */
    public function open(string $token): ?string
    {
        $parts = explode('.', $token);
        if (3 !== \count($parts) || 1 !== preg_match(self::UUID, $parts[0])) {
            return null;
        }
        $expected = $this->keys->mac($parts[1], self::PURPOSE, $parts[0]);
        $given = Base64Url::decode($parts[2]);

        return null !== $expected && null !== $given && hash_equals($expected, $given) ? $parts[0] : null;
    }
}
