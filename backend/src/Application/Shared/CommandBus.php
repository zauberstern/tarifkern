<?php

declare(strict_types=1);

namespace App\Application\Shared;

/**
 * Hands a message to a consumer; returns before it is handled.
 */
interface CommandBus
{
    public function dispatch(object $message): void;
}
