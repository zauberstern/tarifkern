<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

enum Degradation: string
{
    /** No complete answer within the time budget. */
    case TimedOut = 'timeout';
    /** The answer could not be read, or its figures do not add up. */
    case SchemaRejected = 'schema';
    /** Recent failures; the carrier is not being called for now. */
    case CircuitOpen = 'circuit_open';
    /** Connection error or a server error from the carrier. */
    case Unavailable = 'unavailable';
}
