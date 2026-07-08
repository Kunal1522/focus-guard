// Pure event log helpers — no Chrome APIs, fully testable in Node.

const MAX_EVENTS = 5000;
const BLOCK_DEDUPE_MS = 60 * 1000; // one 'blocked' event per domain per 60s

/**
 * Append an event to the log, with deduplication for 'blocked' events.
 * Returns a NEW array (does not mutate input).
 *
 * @param {object[]} events  — existing event log
 * @param {object}   event   — { ts, type, ...fields }
 */
export function appendEvent(events, event) {
  if (event.type === 'blocked') {
    // Find the most recent blocked event for this domain
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      if (e.type === 'blocked' && e.domain === event.domain) {
        if (event.ts - e.ts < BLOCK_DEDUPE_MS) {
          // Within dedupe window — skip the event but blockedCounts still increments (in sw.js)
          return events;
        }
        break; // found last blocked event, it's old enough
      }
    }
  }
  return [...events, event];
}

/**
 * Trim the event log to the most recent MAX_EVENTS entries.
 * Returns a new array.
 */
export function trimEvents(events) {
  if (events.length <= MAX_EVENTS) return events;
  return events.slice(events.length - MAX_EVENTS);
}
