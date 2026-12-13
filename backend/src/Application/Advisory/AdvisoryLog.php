<?php

declare(strict_types=1);

namespace App\Application\Advisory;

use App\Domain\Advisory\AdvisoryEvent;

interface AdvisoryLog
{
    /**
     * Appends under a per-session lock, so sequence numbers have no gaps
     * and each event links to the one before it. Joins the caller's
     * transaction if there is one.
     *
     * @param \Closure(?AdvisoryEvent $last, int $count): AdvisoryEvent $next
     */
    public function append(string $sessionId, \Closure $next): AdvisoryEvent;

    /**
     * @return list<AdvisoryEvent>
     */
    public function events(string $sessionId): array;
}
