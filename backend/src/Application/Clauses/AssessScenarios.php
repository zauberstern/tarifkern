<?php

declare(strict_types=1);

namespace App\Application\Clauses;

use App\Application\Shared\Failure;

/**
 * The same described claims under several tariffs at once, for showing a whole home
 * in one answer. Every cell is AssessClaim's verdict, so nothing here decides cover;
 * the full clause texts are left out (the quotes stay) to keep the answer small.
 * A cell that cannot be answered fails the whole batch, as a single verdict would.
 */
final readonly class AssessScenarios
{
    public const int MAX_TARIFFS = 24;
    public const int MAX_CLAIMS = 7;
    private const string TARIFF_ID = '/^[a-z0-9-]{1,80}$/';
    private const string CLAIM_NAME = '/^[a-z][a-z0-9_]{0,19}$/';
    private const array CONTRACT_FIELDS = ['livingAreaSqm', 'sumInsuredCents', 'deductibleCents'];

    public function __construct(private AssessClaim $assess)
    {
    }

    /**
     * @param array<array-key, mixed> $input {tariffIds: list<string>, contract: {...}, claims: {name: facts}}
     *
     * @return array{verdicts: array<string, array<string, array<string, mixed>>>}
     */
    public function __invoke(array $input): array
    {
        $tariffs = self::tariffIds($input['tariffIds'] ?? null);
        $contract = self::contract($input['contract'] ?? null);
        $claims = self::claims($input['claims'] ?? null);

        $verdicts = [];
        foreach ($tariffs as $tariff) {
            foreach ($claims as $name => $claim) {
                $verdict = ($this->assess)($tariff, $claim + $contract);
                unset($verdict['tariffId']);
                $verdict['citations'] = array_map(
                    static function (mixed $citation): mixed {
                        if (\is_array($citation)) {
                            unset($citation['text']);
                        }

                        return $citation;
                    },
                    \is_array($verdict['citations'] ?? null) ? $verdict['citations'] : [],
                );
                $verdicts[$tariff][$name] = $verdict;
            }
        }

        return ['verdicts' => $verdicts];
    }

    /**
     * @return non-empty-list<string>
     */
    private static function tariffIds(mixed $value): array
    {
        if (!\is_array($value) || !array_is_list($value) || [] === $value || \count($value) > self::MAX_TARIFFS) {
            throw self::refused('tariffIds must list 1 to '.self::MAX_TARIFFS.' tariffs.');
        }
        $ids = [];
        foreach ($value as $id) {
            if (!\is_string($id) || 1 !== preg_match(self::TARIFF_ID, $id) || \in_array($id, $ids, true)) {
                throw self::refused('tariffIds must be distinct tariff ids.');
            }
            $ids[] = $id;
        }

        return $ids;
    }

    /**
     * @return array<string, mixed>
     */
    private static function contract(mixed $value): array
    {
        if (!\is_array($value) || [] !== array_diff(array_keys($value), self::CONTRACT_FIELDS)) {
            throw self::refused('contract must hold only '.implode(', ', self::CONTRACT_FIELDS).'.');
        }
        $contract = [];
        foreach ($value as $field => $fact) {
            $contract[(string) $field] = $fact;
        }

        return $contract;
    }

    /**
     * @return non-empty-array<string, array<string, mixed>>
     */
    private static function claims(mixed $value): array
    {
        if (!\is_array($value) || [] === $value || array_is_list($value) || \count($value) > self::MAX_CLAIMS) {
            throw self::refused('claims must name 1 to '.self::MAX_CLAIMS.' described claims.');
        }
        $claims = [];
        foreach ($value as $name => $facts) {
            if (!\is_string($name) || 1 !== preg_match(self::CLAIM_NAME, $name) || !\is_array($facts)) {
                throw self::refused('Each claim needs a short lower-case name and an object of facts.');
            }
            $claim = [];
            foreach ($facts as $field => $fact) {
                if (\in_array($field, self::CONTRACT_FIELDS, true)) {
                    throw self::refused("{$field} belongs to the contract, not to a claim.");
                }
                $claim[(string) $field] = $fact;
            }
            $claims[$name] = $claim;
        }

        return $claims;
    }

    private static function refused(string $detail): Failure
    {
        return Failure::invalid('INVALID_SCENARIO_BATCH', $detail);
    }
}
