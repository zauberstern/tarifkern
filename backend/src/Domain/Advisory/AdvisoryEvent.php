<?php

declare(strict_types=1);

namespace App\Domain\Advisory;

final readonly class AdvisoryEvent
{
    /**
     * @param non-empty-array<string, bool|int|string> $data
     * @param string                                   $at   UTC, second precision, e.g. 2027-01-15T10:00:00Z
     */
    public function __construct(
        public int $seqNo,
        public string $type,
        public string $at,
        public array $data,
        public string $prevHashHex,
        public string $eventHashHex,
    ) {
    }

    /**
     * @return array{seq: int, type: string, at: string, data: non-empty-array<string, bool|int|string>, prevHash: string, hash: string}
     */
    public function toPayload(): array
    {
        return ['seq' => $this->seqNo, 'type' => $this->type, 'at' => $this->at, 'data' => $this->data, 'prevHash' => $this->prevHashHex, 'hash' => $this->eventHashHex];
    }
}
