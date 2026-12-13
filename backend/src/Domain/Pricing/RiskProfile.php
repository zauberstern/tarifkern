<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

use App\Domain\Shared\CanonicalJson;
use App\Domain\Shared\Cents;
use App\Domain\Shared\Plz;

/**
 * What a household tells us to get a quote. Holds no personal data.
 *
 * Continuous inputs are rounded up to a grid (living area to 5 m², sums to
 * 1,000 EUR), so two households that would get the same quote share one key
 * and one carrier round trip. The quote is for the rounded values.
 */
final readonly class RiskProfile
{
    private const int AREA_STEP = 5;
    private const int SUM_STEP = 100_000;
    private const int MAX_AREA = 1_000;
    private const int MAX_SUM = 5_000_000_00;
    private const int MAX_COVER = 100_000_000_00;

    /**
     * @param int   $livingAreaSqm 0 for liability
     * @param Cents $sumInsured    contents value (Hausrat), 0 for the area model (Wohngebäude), cover sum (liability)
     */
    private function __construct(
        public ProductLine $line,
        public ?Plz $plz,
        public int $livingAreaSqm,
        public Cents $sumInsured,
        public Cents $deductible,
        public int $priorClaims,
        public bool $elementar,
        public ?string $variant,
    ) {
    }

    public static function hausrat(Plz $plz, int $livingAreaSqm, Cents $sumInsured, Cents $deductible, int $priorClaims, bool $elementar): self
    {
        self::guard($livingAreaSqm >= 10 && $livingAreaSqm <= self::MAX_AREA, 'Living area is 10 to 1000 m².');
        self::guard($sumInsured->value >= 1_000_00 && $sumInsured->value <= self::MAX_SUM, 'Sum insured is 1,000 to 5,000,000 EUR.');
        self::guardCommon($deductible, $priorClaims);

        return new self(ProductLine::Hausrat, $plz, self::up($livingAreaSqm, self::AREA_STEP), Cents::of(self::up($sumInsured->value, self::SUM_STEP)), $deductible, $priorClaims, $elementar, null);
    }

    /**
     * @param string $buildYearClass one of BUILD_YEAR_CLASSES
     */
    public static function wohngebaeude(Plz $plz, int $livingAreaSqm, string $buildYearClass, Cents $deductible, int $priorClaims, bool $elementar): self
    {
        self::guard($livingAreaSqm >= 30 && $livingAreaSqm <= self::MAX_AREA, 'Living area is 30 to 1000 m².');
        self::guard(\in_array($buildYearClass, self::BUILD_YEAR_CLASSES, true), 'Unknown build-year class.');
        self::guardCommon($deductible, $priorClaims);

        return new self(ProductLine::Wohngebaeude, $plz, self::up($livingAreaSqm, self::AREA_STEP), Cents::of(0), $deductible, $priorClaims, $elementar, $buildYearClass);
    }

    /**
     * @param string $household one of HOUSEHOLDS
     */
    public static function privathaftpflicht(string $household, Cents $coverSum, Cents $deductible, int $priorClaims): self
    {
        self::guard(\in_array($household, self::HOUSEHOLDS, true), 'Unknown household type.');
        self::guard($coverSum->value >= 5_000_000_00 && $coverSum->value <= self::MAX_COVER, 'Cover sum is 5 to 100 million EUR.');
        self::guardCommon($deductible, $priorClaims);

        return new self(ProductLine::Privathaftpflicht, null, 0, $coverSum, $deductible, $priorClaims, false, $household);
    }

    public const array BUILD_YEAR_CLASSES = ['vor1949', '1949bis1978', '1979bis2000', 'ab2001'];
    public const array HOUSEHOLDS = ['single', 'paar', 'familie'];

    /**
     * @return array{line: string, plz: string, area: int, sum: int, deductible: int, claims: int, elementar: bool, variant: string}
     */
    public function toPayload(): array
    {
        return [
            'line' => $this->line->value,
            'plz' => $this->plz->value ?? '',
            'area' => $this->livingAreaSqm,
            'sum' => $this->sumInsured->value,
            'deductible' => $this->deductible->value,
            'claims' => $this->priorClaims,
            'elementar' => $this->elementar,
            'variant' => $this->variant ?? '',
        ];
    }

    /**
     * Inverse of toPayload(), with every range check. Also the shape of a quote request.
     *
     * @param array<array-key, mixed> $payload
     */
    public static function fromPayload(array $payload): self
    {
        $line = ProductLine::tryFrom(self::text($payload, 'line')) ?? throw new \InvalidArgumentException('Unknown product line.');
        $deductible = Cents::of(self::number($payload, 'deductible'));
        $claims = self::number($payload, 'claims');

        return match ($line) {
            ProductLine::Hausrat => self::hausrat(Plz::of(self::text($payload, 'plz')), self::number($payload, 'area'), Cents::of(self::number($payload, 'sum')), $deductible, $claims, self::flag($payload, 'elementar')),
            ProductLine::Wohngebaeude => self::wohngebaeude(Plz::of(self::text($payload, 'plz')), self::number($payload, 'area'), self::text($payload, 'variant'), $deductible, $claims, self::flag($payload, 'elementar')),
            ProductLine::Privathaftpflicht => self::privathaftpflicht(self::text($payload, 'variant'), Cents::of(self::number($payload, 'sum')), $deductible, $claims),
        };
    }

    /**
     * The same key for every household that gets the same quotes.
     */
    public function canonicalKey(): string
    {
        return hash('sha256', CanonicalJson::encode($this->toPayload()));
    }

    public function withDeductible(Cents $deductible): self
    {
        return new self($this->line, $this->plz, $this->livingAreaSqm, $this->sumInsured, $deductible, $this->priorClaims, $this->elementar, $this->variant);
    }

    /**
     * @param array<array-key, mixed> $payload
     */
    private static function text(array $payload, string $key): string
    {
        $value = $payload[$key] ?? null;

        return \is_string($value) ? $value : throw new \InvalidArgumentException("Field {$key} must be text.");
    }

    /**
     * @param array<array-key, mixed> $payload
     */
    private static function number(array $payload, string $key): int
    {
        $value = $payload[$key] ?? null;

        return \is_int($value) ? $value : throw new \InvalidArgumentException("Field {$key} must be a whole number.");
    }

    /**
     * @param array<array-key, mixed> $payload
     */
    private static function flag(array $payload, string $key): bool
    {
        $value = $payload[$key] ?? null;

        return \is_bool($value) ? $value : throw new \InvalidArgumentException("Field {$key} must be true or false.");
    }

    private static function guardCommon(Cents $deductible, int $priorClaims): void
    {
        self::guard($deductible->value <= 10_000_00, 'Deductible is at most 10,000 EUR.');
        self::guard($priorClaims >= 0 && $priorClaims <= 9, 'Prior claims are 0 to 9.');
    }

    private static function guard(bool $holds, string $message): void
    {
        if (!$holds) {
            throw new \InvalidArgumentException($message);
        }
    }

    private static function up(int $value, int $step): int
    {
        return intdiv($value + $step - 1, $step) * $step;
    }
}
