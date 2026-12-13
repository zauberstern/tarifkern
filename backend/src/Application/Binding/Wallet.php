<?php

declare(strict_types=1);

namespace App\Application\Binding;

use App\Domain\Binding\WalletToken;

/**
 * What a browser may see and do with the wallet its token names.
 */
final readonly class Wallet
{
    public function __construct(private BindingLedger $ledger, private WalletToken $tokens)
    {
    }

    /**
     * @return string|null the wallet's event topic, or null without a valid token
     */
    public function topicFor(?string $walletToken): ?string
    {
        $holder = null === $walletToken ? null : $this->tokens->open($walletToken);

        return null === $holder ? null : BindingEvents::walletTopic($holder);
    }

    /**
     * @return array{personOnFile: bool, policies: list<array<string, mixed>>, attempts: list<array<string, mixed>>}
     */
    public function contents(?string $walletToken): array
    {
        $holder = null === $walletToken ? null : $this->tokens->open($walletToken);

        return null === $holder ? ['personOnFile' => false, 'policies' => [], 'attempts' => []] : $this->ledger->wallet($holder);
    }

    /**
     * Art. 17 GDPR: removes the person; the contracts' ledger rows stay.
     */
    public function erasePerson(?string $walletToken): void
    {
        $holder = null === $walletToken ? null : $this->tokens->open($walletToken);
        if (null !== $holder) {
            $this->ledger->erasePerson($holder);
        }
    }
}
