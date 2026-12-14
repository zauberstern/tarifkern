/** Cubic ease in and out on [0, 1]. */
export function ease(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** The eased value at `now` of a change from `from` to `to` that starts at `startMs`. */
export function tweenValue(from: number, to: number, startMs: number, durationMs: number, now: number): number {
  if (durationMs <= 0) {
    return now >= startMs ? to : from;
  }
  const t = Math.min(1, Math.max(0, (now - startMs) / durationMs));
  return t === 1 ? to : from + (to - from) * ease(t);
}
