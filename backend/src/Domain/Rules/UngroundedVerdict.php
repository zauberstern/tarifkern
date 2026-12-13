<?php

declare(strict_types=1);

namespace App\Domain\Rules;

/** A verdict that does not rest on clause text as stored. It is never shown (INV-10). */
final class UngroundedVerdict extends \DomainException
{
}
