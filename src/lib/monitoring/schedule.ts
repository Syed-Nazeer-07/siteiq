/** The scheduler calls in this often, so no monitor can ask for a shorter interval. */
export const MIN_MONITOR_MINUTES = 15;

/**
 * How early a check may start. A 15-minute monitor becomes due a few seconds after the
 * 15-minute timer fires, and without this it would wait for the next one.
 */
const EARLY_MS = 2 * 60_000;

/**
 * When a claimed monitor may be taken again if its check dies before recording a result.
 * A check that finishes sets the real next time, a full interval away.
 */
export function retryAt(now = Date.now()): string {
  return new Date(now + MIN_MONITOR_MINUTES * 60_000).toISOString();
}

export function dueCutoff(now = Date.now()): string {
  return new Date(now + EARLY_MS).toISOString();
}
