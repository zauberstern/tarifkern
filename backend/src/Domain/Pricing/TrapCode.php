<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

/**
 * Contract terms that cost customers money at claim time (INV-05).
 */
enum TrapCode: string
{
    /** § 75 VVG: sum insured below the insured value; claims are paid pro rata. */
    case Underinsurance = 'UNDERINSURANCE';
    /** § 81 VVG: the carrier may reduce the payout after gross negligence. */
    case NoGrossNegligenceWaiver = 'NO_GROSS_NEGLIGENCE_WAIVER';
    /** Wohngebäude: declining the yearly adjustment ends the underinsurance waiver. */
    case RenewalAdjustment = 'RENEWAL_ADJUSTMENT';
    /** No natural-hazard cover in an area with above-average heavy rain. */
    case ElementarGap = 'ELEMENTAR_GAP';
}
