<?php

declare(strict_types=1);

namespace App\Domain\Pricing;

enum ProductLine: string
{
    case Hausrat = 'hausrat';
    case Wohngebaeude = 'wohngebaeude';
    case Privathaftpflicht = 'privathaftpflicht';

    /**
     * Property lines insure a thing at a place; liability does not.
     */
    public function insuresProperty(): bool
    {
        return self::Privathaftpflicht !== $this;
    }
}
