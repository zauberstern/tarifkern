<?php

declare(strict_types=1);

namespace App\Application\Reference;

use App\Application\Catalogue\PlzFactsProvider;
use App\Application\Shared\Failure;
use App\Domain\Shared\Plz;

/**
 * The public reference data behind a postal code, for the browser's loss
 * model (docs/assumptions.md). Nothing here is about a person.
 */
final readonly class PlzReference
{
    public function __construct(private PlzFactsProvider $facts)
    {
    }

    /**
     * @return array{plz: string, rainClass: int, burglaryQuintile: int, burglariesPer100k: int}
     */
    public function __invoke(string $plz): array
    {
        try {
            $facts = $this->facts->for(Plz::of($plz));
        } catch (\InvalidArgumentException) {
            $facts = null;
        }
        if (null === $facts) {
            throw Failure::notFound('UNKNOWN_PLZ', 'This postal code is not in use.');
        }

        return [
            'plz' => $facts->plz->value,
            'rainClass' => $facts->rainClass,
            'burglaryQuintile' => $facts->burglaryQuintile,
            'burglariesPer100k' => $facts->burglariesPer100k,
        ];
    }
}
