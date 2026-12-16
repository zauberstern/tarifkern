<?php

declare(strict_types=1);

namespace App\Domain\Binding;

/**
 * The HMAC keys for tokens we issue to ourselves through the browser. The
 * first key signs; every key verifies, so a key can be rotated without
 * invalidating tokens that are still in flight.
 */
final readonly class SigningKeys
{
    /**
     * Ids are stored as "k:<id>": PHP would turn a numeric id such as "1" into an integer key.
     *
     * @param non-empty-array<string, string> $secrets key id => secret, signing key first
     */
    private function __construct(private array $secrets)
    {
    }

    /**
     * @param string $spec "kid:secret,kid:secret", e.g. "k2:…,k1:…"
     */
    public static function parse(#[\SensitiveParameter] string $spec): self
    {
        $secrets = [];
        foreach (explode(',', $spec) as $entry) {
            $parts = explode(':', $entry, 2);
            $id = $parts[0];
            $secret = $parts[1] ?? '';
            if (1 !== preg_match('/^[a-z0-9]{1,8}$/D', $id) || \strlen($secret) < 32 || isset($secrets['k:'.$id])) {
                throw new \InvalidArgumentException('Signing keys must be "id:secret" pairs with unique ids and secrets of at least 32 bytes.');
            }
            $secrets['k:'.$id] = $secret;
        }

        return new self($secrets);
    }

    public function currentId(): string
    {
        return substr(array_key_first($this->secrets), 2);
    }

    /**
     * The purpose is part of the signed bytes, so a token made for one use
     * never verifies for another.
     *
     * @return string|null raw 32-byte MAC, or null for an unknown key id
     */
    public function mac(string $keyId, string $purpose, string $message): ?string
    {
        $secret = $this->secrets['k:'.$keyId] ?? null;

        return null === $secret ? null : hash_hmac('sha256', $purpose.'|'.$message, $secret, true);
    }
}
