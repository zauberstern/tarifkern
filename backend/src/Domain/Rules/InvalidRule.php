<?php

declare(strict_types=1);

namespace App\Domain\Rules;

/** A rule that cannot be read or evaluated. Data error, never a user error. */
final class InvalidRule extends \DomainException
{
}
