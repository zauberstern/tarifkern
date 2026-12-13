<?php

declare(strict_types=1);

namespace App\Domain\Rules;

enum EffectType: string
{
    case None = 'none';
    /** Pays at most a fixed amount. */
    case CapCents = 'cap_cents';
    /** Pays at most a share of the sum insured. */
    case CapPercentOfSum = 'cap_percent_of_sum';
    /** Pays in the ratio of two facts (underinsurance). */
    case Proportional = 'proportional';
    /** The insurer may reduce; by how much depends on fault and is not computable. */
    case Open = 'open';
    /** A reduction the tariff gives up. Changes nothing, but is part of the answer. */
    case Waived = 'waived';
}
