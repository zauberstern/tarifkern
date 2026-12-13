<?php

declare(strict_types=1);

namespace App\Domain\Rules;

use App\Domain\Shared\Cents;

/** The answer to "would this be paid, and how much", with everything it rests on. */
final readonly class ClauseVerdict
{
    /**
     * @param list<Reduction> $reductions in the order applied
     * @param list<Citation>  $citations
     * @param list<string>    $ruleChain  ids of the rules that decided, in order
     */
    public function __construct(
        public Outcome $outcome,
        public Cents $claimed,
        public Cents $payout,
        public Cents $deductibleApplied,
        public array $reductions,
        public array $citations,
        public array $ruleChain,
    ) {
    }
}
