<?php

declare(strict_types=1);

namespace App\Domain\Binding;

use App\Domain\Pricing\ProductLine;

/**
 * A salted reference to what is insured: the address for the property
 * lines, the holder themself for liability. The ledger stores this hash
 * instead of an address, so it stays meaningful after the person is erased.
 */
final class RiskLocation
{
    public static function hashHex(#[\SensitiveParameter] string $salt, ProductLine $line, Applicant $applicant): string
    {
        if (\strlen($salt) < 16) {
            throw new \InvalidArgumentException('The risk location salt must be at least 16 bytes.');
        }
        $what = ProductLine::Privathaftpflicht === $line ? 'person' : 'address|'.$applicant->addressKey();

        return hash('sha256', $salt.'|'.$what);
    }
}
