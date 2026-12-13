<?php

declare(strict_types=1);

namespace App\Application\Binding;

use App\Domain\Binding\CoverPeriod;
use App\Domain\Pricing\AuditedQuote;
use App\Domain\Pricing\ProductLine;
use App\Domain\Pricing\RiskProfile;

/**
 * Durable state of the bind path (ADR 0003): people, snapshots, attempts,
 * the outbox and the ledger of bound policies.
 */
interface BindingLedger
{
    /**
     * Runs the work in one database transaction; an exception undoes all of it.
     *
     * @template T
     *
     * @param \Closure(): T $work
     *
     * @return T
     */
    public function transactional(\Closure $work): mixed;

    /**
     * Makes concurrent requests with the same idempotency key take turns
     * until the surrounding transaction ends.
     */
    public function serialise(string $idempotencyKey): void;

    public function attemptByKey(string $idempotencyKey): ?AttemptView;

    /**
     * Stores the person under the given id (a returning holder) or a new one.
     *
     * @param array<string, string> $pii
     *
     * @return string the policyholder id
     */
    public function savePolicyholder(?string $policyholderId, array $pii): string;

    /**
     * Does this holder already have a bound policy for this risk and line in
     * that period (§ 78 VVG)?
     */
    public function overlaps(string $policyholderId, string $riskLocationHashHex, ProductLine $line, CoverPeriod $period): bool;

    /**
     * @return string the snapshot id; the same token always yields the same snapshot
     */
    public function saveSnapshot(string $tokenHashHex, RiskProfile $risk, AuditedQuote $quote): string;

    /**
     * Records the attempt as INITIATED and queues its submission to the carrier.
     *
     * @return string the attempt id
     */
    public function openAttempt(NewAttempt $attempt, string $carrierCode): string;

    /**
     * @return array{personOnFile: bool, policies: list<array<string, mixed>>, attempts: list<array<string, mixed>>}
     */
    public function wallet(string $policyholderId): array;

    /**
     * Deletes the person. Policies, attempts and snapshots stay.
     */
    public function erasePerson(string $policyholderId): void;
}
