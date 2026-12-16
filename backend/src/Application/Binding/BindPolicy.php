<?php

declare(strict_types=1);

namespace App\Application\Binding;

use App\Application\Advisory\AdvisoryRecord;
use App\Application\Catalogue\PlzFactsProvider;
use App\Application\Catalogue\TariffCatalogue;
use App\Application\Shared\Failure;
use App\Domain\Advisory\AdvisoryEventType;
use App\Domain\Binding\Applicant;
use App\Domain\Binding\AttemptStatus;
use App\Domain\Binding\CoverPeriod;
use App\Domain\Binding\InvalidQuoteToken;
use App\Domain\Binding\QuoteTokenCodec;
use App\Domain\Binding\RiskLocation;
use App\Domain\Binding\WalletToken;
use App\Domain\Pricing\InconsistentOffer;
use App\Domain\Pricing\PricingKernel;
use App\Domain\Pricing\ProductLine;
use App\Domain\Shared\CanonicalJson;
use App\Domain\Shared\ClockPort;
use App\Domain\Shared\Uuid;

/**
 * Accepts a request to take out the quoted contract. Everything happens in
 * one transaction and nothing is sent to the carrier here: the attempt is
 * recorded and its submission queued (INV-08).
 */
final readonly class BindPolicy
{
    public function __construct(
        private BindingLedger $ledger,
        private TariffCatalogue $catalogue,
        private PlzFactsProvider $plzFacts,
        private QuoteTokenCodec $tokens,
        private WalletToken $wallets,
        private ClockPort $clock,
        private AdvisoryRecord $advisory,
        #[\SensitiveParameter] private string $riskLocationSalt,
    ) {
    }

    /**
     * @param array<array-key, mixed> $body         quoteToken, person, address, startDate, optional advisorySession
     * @param string|null             $chaosVisitor a visitor with fault switches on: the carrier call obeys their switches
     */
    public function __invoke(string $idempotencyKey, array $body, ?string $walletToken, ?string $chaosVisitor = null): BindingReceipt
    {
        $idempotencyKey = strtolower($idempotencyKey);
        if (1 !== preg_match(Uuid::PATTERN, $idempotencyKey)) {
            throw Failure::invalid('INVALID_IDEMPOTENCY_KEY', 'The Idempotency-Key header must be a UUID.');
        }
        $returningHolder = null === $walletToken ? null : $this->wallets->open($walletToken);
        try {
            $payloadHash = hash('sha256', CanonicalJson::encode($body));
        } catch (\InvalidArgumentException) {
            throw Failure::invalid('INVALID_BINDING_REQUEST', 'The request holds values that are not allowed (numbers must be whole).');
        }

        return $this->ledger->transactional(function () use ($idempotencyKey, $body, $returningHolder, $payloadHash, $chaosVisitor): BindingReceipt {
            $this->ledger->serialise($idempotencyKey);
            $known = $this->ledger->attemptByKey($idempotencyKey);
            if (null !== $known) {
                // The first answer hands out the wallet, so a retry may come with or without it
                // (the answer may have been lost), but never with somebody else's. The key is
                // therefore a secret of the client that chose it: 122 random bits, sent over TLS only.
                $foreignWallet = null !== $returningHolder && $returningHolder !== $known->policyholderId;
                if ($foreignWallet || !hash_equals($known->payloadHashHex, $payloadHash)) {
                    throw Failure::conflict('IDEMPOTENCY_CONFLICT', 'This Idempotency-Key was already used for a different request.');
                }

                return $this->receipt($known->attemptId, $known->policyholderId, $known->status, $known->failureReason, $known->policyNumber, true);
            }

            return $this->recordAttempt($idempotencyKey, $payloadHash, $body, $returningHolder, $chaosVisitor);
        });
    }

    /**
     * @param array<array-key, mixed> $body
     */
    private function recordAttempt(string $idempotencyKey, string $payloadHash, array $body, ?string $returningHolder, ?string $chaosVisitor): BindingReceipt
    {
        $now = $this->clock->now();
        try {
            $applicant = Applicant::fromPayload(
                \is_array($body['person'] ?? null) ? $body['person'] : [],
                \is_array($body['address'] ?? null) ? $body['address'] : [],
                $now,
            );
            $period = CoverPeriod::startingOn(\is_string($body['startDate'] ?? null) ? $body['startDate'] : '', $now);
        } catch (\InvalidArgumentException $invalid) {
            throw Failure::invalid('INVALID_BINDING_REQUEST', $invalid->getMessage());
        }

        try {
            $sealed = $this->tokens->open(\is_string($body['quoteToken'] ?? null) ? $body['quoteToken'] : '', $now);
            $tariff = $this->catalogue->byId($sealed->tariffId) ?? throw new InvalidQuoteToken('tariff withdrawn');
            $facts = null === $sealed->risk->plz ? null : $this->plzFacts->for($sealed->risk->plz);
            // Pricing the sealed offer again proves the figures still hold against today's catalogue.
            $quote = PricingKernel::priceAndAudit($sealed->risk, $tariff, $facts, $sealed->offer);
        } catch (InvalidQuoteToken|InconsistentOffer) {
            throw Failure::conflict('PRICE_DRIFT_DETECTED', 'The quote is no longer valid. Please compare again.');
        }

        if (ProductLine::Privathaftpflicht !== $tariff->line && $applicant->plz->value !== $sealed->risk->plz?->value) {
            throw Failure::invalid('ADDRESS_RISK_MISMATCH', 'The quote was calculated for a different postal code than the address given.');
        }

        $holder = $this->ledger->savePolicyholder($returningHolder, $applicant->toPii());
        $location = RiskLocation::hashHex($this->riskLocationSalt, $tariff->line, $applicant);
        if ($this->ledger->overlaps($holder, $location, $tariff->line, $period)) {
            throw Failure::conflict('DOUBLE_INSURANCE_OVERLAP', 'A contract for this risk already exists in the chosen period (§ 78 VVG).');
        }

        $snapshot = $this->ledger->saveSnapshot($sealed->tokenHashHex, $sealed->risk, $quote);
        $attemptId = $this->ledger->openAttempt(
            new NewAttempt($idempotencyKey, $payloadHash, $snapshot, $holder, $tariff, $period, $location, $chaosVisitor),
            $tariff->carrierCode,
        );

        // The decision goes on the advisory record in the same transaction as the attempt (ADR 0006).
        $this->advisory->note(\is_string($body['advisorySession'] ?? null) ? $body['advisorySession'] : null, AdvisoryEventType::BindDecision, [
            'attemptId' => $attemptId,
            'tariffId' => $tariff->tariffId,
            'grossCents' => $quote->price->gross->value,
            'quoteTokenHash' => $sealed->tokenHashHex,
        ]);

        return $this->receipt($attemptId, $holder, AttemptStatus::Initiated, null, null, false);
    }

    private function receipt(string $attemptId, string $holder, AttemptStatus $status, ?string $failureReason, ?string $policyNumber, bool $replayed): BindingReceipt
    {
        return new BindingReceipt($attemptId, $status->value, $failureReason, $policyNumber, $this->wallets->issue($holder), BindingEvents::walletTopic($holder), $replayed);
    }
}
