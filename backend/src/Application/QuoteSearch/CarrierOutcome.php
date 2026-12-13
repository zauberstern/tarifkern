<?php

declare(strict_types=1);

namespace App\Application\QuoteSearch;

/**
 * What came back for one tariff or one carrier: Quoted, Ineligible or
 * CarrierFailed. Carrier trouble is a value here, never an exception.
 */
interface CarrierOutcome
{
}
