<?php

declare(strict_types=1);

namespace App\Domain\Binding;

/**
 * The token is not one we issued, was changed, or is past its time.
 */
final class InvalidQuoteToken extends \DomainException
{
}
