<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

/**
 * A carrier answer that does not add up. It is never shown to a customer.
 */
final class InconsistentOffer extends \DomainException
{
}
