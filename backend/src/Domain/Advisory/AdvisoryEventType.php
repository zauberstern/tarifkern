<?php

declare(strict_types=1);

namespace App\Domain\Advisory;

/**
 * The steps of an advisory session that go on record (modelled on the
 * documentation duty of § 61 VVG). Each type has a fixed set of fields;
 * none of them can hold free text, so nothing personal fits in (INV-09).
 */
enum AdvisoryEventType: string
{
    case RiskIntake = 'RISK_INTAKE';
    case QuotesPresented = 'QUOTES_PRESENTED';
    case TrapWarningShown = 'TRAP_WARNING_SHOWN';
    case DeductibleAdvice = 'DEDUCTIBLE_ADVICE';
    case ClauseVerdict = 'CLAUSE_VERDICT';
    case BindDecision = 'BIND_DECISION';

    private const string HEX64 = '/^[0-9a-f]{64}$/D';
    private const string UUID = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D';
    private const string CODE = '/^[A-Za-z0-9_-]{1,80}$/D';
    private const string CODE_OR_EMPTY = '/^[A-Za-z0-9_-]{0,80}$/D';

    /**
     * @return non-empty-array<string, string> field => 'int' | 'bool' | pattern
     */
    public function fields(): array
    {
        return match ($this) {
            self::RiskIntake => [
                'riskKey' => self::HEX64, 'line' => self::CODE, 'plz' => self::CODE_OR_EMPTY, 'area' => 'int', 'sum' => 'int',
                'deductible' => 'int', 'claims' => 'int', 'elementar' => 'bool', 'variant' => self::CODE_OR_EMPTY,
            ],
            self::QuotesPresented => ['searchId' => self::HEX64, 'quoted' => 'int', 'degraded' => 'int', 'digest' => self::HEX64],
            self::TrapWarningShown => ['tariffId' => self::CODE, 'code' => self::CODE],
            self::DeductibleAdvice => ['tariffId' => self::CODE, 'chosenCents' => 'int', 'recommendedCents' => 'int'],
            self::ClauseVerdict => ['tariffId' => self::CODE, 'outcome' => self::CODE, 'verdictDigest' => self::HEX64],
            self::BindDecision => ['attemptId' => self::UUID, 'tariffId' => self::CODE, 'grossCents' => 'int', 'quoteTokenHash' => self::HEX64],
        };
    }

    /**
     * Exactly the fields of this type, each of the stated kind; anything
     * else is refused.
     *
     * @param array<array-key, mixed> $data
     *
     * @return non-empty-array<string, bool|int|string>
     */
    public function checked(array $data): array
    {
        $fields = $this->fields();
        if ([] !== array_diff_key($data, $fields)) {
            throw new \InvalidArgumentException("{$this->value} has fields that are not part of the record.");
        }
        $checked = [];
        foreach ($fields as $name => $kind) {
            $value = $data[$name] ?? null;
            if ('int' === $kind && \is_int($value) && $value >= 0) {
                $checked[$name] = $value;
            } elseif ('bool' === $kind && \is_bool($value)) {
                $checked[$name] = $value;
            } elseif ('int' !== $kind && 'bool' !== $kind && \is_string($value) && 1 === preg_match($kind, $value)) {
                $checked[$name] = $value;
            } else {
                throw new \InvalidArgumentException("{$this->value}.{$name} is missing or not of the recorded kind.");
            }
        }

        return $checked;
    }
}
