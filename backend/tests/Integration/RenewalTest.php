<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use App\Application\Renewal\AuditRenewal;
use App\Application\Shared\Failure;
use App\Domain\Rules\UngroundedVerdict;
use PHPUnit\Framework\Attributes\Group;

#[Group('integration')]
final class RenewalTest extends DatabaseTestCase
{
    public function testThe2027PremiumFollowsTheAdjustmentFactorAndCitesTheWording(): void
    {
        $renewal = $this->service(AuditRenewal::class)(50_000);

        self::assertSame([2026, 2027, 2763, 2895], [$renewal['fromYear'], $renewal['toYear'], $renewal['factorFrom'], $renewal['factorTo']]);
        self::assertSame([50_000, 52_389, 478], [$renewal['currentCents'], $renewal['renewedCents'], $renewal['changeBasisPoints']]);
        self::assertSame('secondary', $renewal['sourceQuality']);
        self::assertSame(['A 13.1.3', 'A 15', 'A 15'], array_column($renewal['citations'], 'sectionRef'));
        self::assertStringContainsString('Wird der Versicherungsschutz nach A 13.1.3 angepasst, verändert sich der Beitrag.', $renewal['citations'][1]['quote']);
    }

    public function testAPrimarySourceForBothYearsIsLabelledPrimary(): void
    {
        $this->pdo()->exec("UPDATE public_reference_building_index SET source_quality = 'primary'");

        self::assertSame('primary', $this->service(AuditRenewal::class)(50_000)['sourceQuality']);
    }

    public function testWithoutTheWordingThereIsNoAnswer(): void
    {
        $this->pdo()->exec("UPDATE public_reference_gdv_clauses SET verbatim_text = 'gekürzt' WHERE clause_id = 'gdv_vgb_2022:A15'");

        $this->expectException(UngroundedVerdict::class);
        $this->service(AuditRenewal::class)(50_000);
    }

    public function testWithoutFactorsThereIsNoAnswer(): void
    {
        $this->pdo()->exec('DELETE FROM public_reference_building_index WHERE year = 2026');

        try {
            $this->service(AuditRenewal::class)(50_000);
            self::fail('Expected a refusal.');
        } catch (Failure $failure) {
            self::assertSame('NO_BUILDING_INDEX', $failure->errorCode);
        }
    }

    public function testAPremiumOutOfRangeIsRefused(): void
    {
        foreach ([0, AuditRenewal::MAX_PREMIUM_CENTS + 1, '500', null] as $premium) {
            try {
                $this->service(AuditRenewal::class)($premium);
                self::fail('Expected a refusal.');
            } catch (Failure $failure) {
                self::assertSame('INVALID_RENEWAL_REQUEST', $failure->errorCode);
            }
        }
    }
}
