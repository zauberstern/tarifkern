/**
 * Puts numbered events back in order and drops repeats. The same event can
 * arrive twice (once from the event log, once from the stream) and out of
 * order; consumers see each sequence number once, ascending, without gaps.
 */
export class Sequencer<T extends { seq: number }> {
  private next = 1;
  private readonly waiting = new Map<number, T>();

  constructor(private readonly deliver: (event: T) => void) {}

  push(event: T): void {
    if (event.seq < this.next || this.waiting.has(event.seq)) {
      return;
    }
    this.waiting.set(event.seq, event);
    for (let ready = this.waiting.get(this.next); ready !== undefined; ready = this.waiting.get(this.next)) {
      this.waiting.delete(this.next);
      this.next += 1;
      this.deliver(ready);
    }
  }
}
