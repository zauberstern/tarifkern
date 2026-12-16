<?php

declare(strict_types=1);

namespace App\Domain\Shared;

final class Uuid
{
    /** Lowercase and hyphenated, as browsers and PostgreSQL write it. */
    public const string PATTERN = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D';
}
