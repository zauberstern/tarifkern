<?php

declare(strict_types=1);

namespace App\Domain\Binding;

use App\Domain\Shared\Plz;

/**
 * The person taking out the contract and where they live. This is the
 * personal data of the system: it is stored in `policyholders` and nowhere
 * else (ADR 0004).
 */
final readonly class Applicant
{
    private const int ADULT_YEARS = 18;
    /** The longest e-mail address (RFC 5321); nothing else here is longer. */
    private const int MAX_TEXT = 254;

    private function __construct(
        public string $firstName,
        public string $lastName,
        public string $birthDate,
        public string $email,
        public string $street,
        public string $houseNumber,
        public Plz $plz,
        public string $city,
    ) {
    }

    /**
     * @param array<array-key, mixed> $person  firstName, lastName, birthDate (YYYY-MM-DD), email
     * @param array<array-key, mixed> $address street, houseNumber, plz, city
     */
    public static function fromPayload(array $person, array $address, \DateTimeImmutable $today): self
    {
        $birthDate = self::text($person, 'birthDate');
        $born = \DateTimeImmutable::createFromFormat('!Y-m-d', $birthDate, $today->getTimezone());
        if (false === $born || $born->format('Y-m-d') !== $birthDate) {
            throw new \InvalidArgumentException('birthDate must be a calendar date (YYYY-MM-DD).');
        }
        $day = $today->setTime(0, 0);
        if ($born > $day->modify('-'.self::ADULT_YEARS.' years') || $born < $day->modify('-120 years')) {
            throw new \InvalidArgumentException('The policyholder must be an adult.');
        }
        $email = self::text($person, 'email');
        if (false === filter_var($email, \FILTER_VALIDATE_EMAIL)) {
            throw new \InvalidArgumentException('email is not an e-mail address.');
        }
        $houseNumber = self::text($address, 'houseNumber');
        if (1 !== preg_match('/^[1-9][0-9]{0,3} ?[a-zA-Z]?$/', $houseNumber)) {
            throw new \InvalidArgumentException('houseNumber must be a number with an optional letter.');
        }

        return new self(
            self::text($person, 'firstName', 80),
            self::text($person, 'lastName', 80),
            $birthDate,
            $email,
            self::text($address, 'street', 120),
            $houseNumber,
            Plz::of(self::text($address, 'plz')),
            self::text($address, 'city', 80),
        );
    }

    /**
     * @return array<string, string>
     */
    public function toPii(): array
    {
        return [
            'firstName' => $this->firstName,
            'lastName' => $this->lastName,
            'birthDate' => $this->birthDate,
            'email' => $this->email,
            'street' => $this->street,
            'houseNumber' => $this->houseNumber,
            'plz' => $this->plz->value,
            'city' => $this->city,
        ];
    }

    /**
     * The address in one spelling, so "Musterstraße 5 a" and
     * "musterstr. 5A" are the same place.
     */
    public function addressKey(): string
    {
        $street = mb_strtolower($this->street);
        $street = preg_replace('/stra(ß|ss)e\b|str\.(?=\s|$)|str\b/u', 'str', $street) ?? $street;
        $street = preg_replace('/[\s.\-]+/u', '', $street) ?? $street;

        return $this->plz->value.'|'.$street.'|'.strtolower(str_replace(' ', '', $this->houseNumber));
    }

    /**
     * @param array<array-key, mixed> $from
     */
    private static function text(array $from, string $key, int $maxLength = self::MAX_TEXT): string
    {
        $value = $from[$key] ?? null;
        if (!\is_string($value)) {
            throw new \InvalidArgumentException("{$key} is missing.");
        }
        $value = trim($value);
        if ('' === $value || mb_strlen($value) > $maxLength || 1 !== preg_match('/^[^\p{C}]+$/u', $value)) {
            throw new \InvalidArgumentException("{$key} must be 1 to {$maxLength} printable characters.");
        }

        return $value;
    }
}
