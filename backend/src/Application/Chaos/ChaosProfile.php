<?php

declare(strict_types=1);

namespace App\Application\Chaos;

/**
 * The fault switches one visitor has on, carried with that visitor's
 * searches. Empty means no chaos: the search may share cache and results.
 */
final readonly class ChaosProfile
{
    /**
     * @param array<string, string> $modes carrier code → mode, never `off`
     */
    private function __construct(public array $modes)
    {
    }

    public static function none(): self
    {
        return new self([]);
    }

    /**
     * Unknown modes and `off` are dropped.
     *
     * @param array<array-key, mixed> $modes carrier code → mode
     */
    public static function of(array $modes): self
    {
        $active = [];
        foreach ($modes as $carrier => $mode) {
            if (\is_string($carrier) && \is_string($mode) && 'off' !== $mode && \in_array($mode, ChaosSwitchboard::MODES, true)) {
                $active[$carrier] = $mode;
            }
        }
        ksort($active);

        return new self($active);
    }

    public function isEmpty(): bool
    {
        return [] === $this->modes;
    }

    /**
     * @return string|null the carrier's mode, or null if it behaves normally
     */
    public function modeFor(string $carrierCode): ?string
    {
        return $this->modes[$carrierCode] ?? null;
    }
}
