<?php

declare(strict_types=1);

namespace App\Presentation\Cli;

use App\Application\Binding\OutboxProcessor;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Output\OutputInterface;

#[AsCommand(name: 'app:outbox:run', description: 'Carries queued bind and cancel requests to the carriers until the time limit.')]
final readonly class RunOutboxCommand
{
    private const int BATCH = 20;
    private const int IDLE_MICROSECONDS = 150_000;

    public function __construct(private OutboxProcessor $processor)
    {
    }

    public function __invoke(OutputInterface $output, #[Option(description: 'Stop after this many seconds')] int $timeLimit = 3600): int
    {
        $stopAt = hrtime(true) + $timeLimit * 1_000_000_000;
        $handled = 0;
        while (hrtime(true) < $stopAt) {
            $batch = $this->processor->processBatch(self::BATCH);
            $handled += $batch;
            if (0 === $batch) {
                usleep(self::IDLE_MICROSECONDS);
            }
        }
        $output->writeln("Handled {$handled} outbox events.");

        return Command::SUCCESS;
    }
}
