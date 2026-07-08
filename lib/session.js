// Pure session state machine — no Chrome APIs, fully testable in Node.
import { expectedBlockRuleIds } from './rules.js';

/**
 * Decide what actions the service worker must take on startup/wake
 * to bring the browser's rule state in sync with stored session state.
 *
 * Returns an array of action strings (order matters):
 *   'end_session'      — session expired; end it
 *   'remove_all_rules' — no session but stale rules remain
 *   'apply_block_rules'— live session but some block rules are missing
 *
 * Pure function: takes state as arguments, returns actions, touches nothing.
 *
 * @param {object|null} session    — stored session object or null
 * @param {number}      now        — current timestamp in ms
 * @param {Set<number>} currentRuleIds — set of IDs currently in DNR
 * @param {string[]}    sortedBlocklist — sorted array of domains
 */
export function reconcileActions(session, now, currentRuleIds, sortedBlocklist) {
  const actions = [];

  if (!session) {
    // No session — there should be no rules
    if (currentRuleIds.size > 0) actions.push('remove_all_rules');
    return actions;
  }

  if (session.endsAt <= now) {
    // Session has expired
    actions.push('end_session');
    return actions;
  }

  // Live session — verify block rules are present
  const expected = expectedBlockRuleIds(sortedBlocklist);
  const missingAny = expected.some(id => !currentRuleIds.has(id));
  if (missingAny) actions.push('apply_block_rules');

  return actions;
}

/** True when session exists and has not yet reached endsAt. */
export function isSessionLive(session, now) {
  return session != null && session.endsAt > now;
}

/**
 * Calculate remaining ms in a session. Returns 0 if no session or expired.
 */
export function remainingMs(session, now) {
  if (!isSessionLive(session, now)) return 0;
  return session.endsAt - now;
}

/**
 * Format ms into MM:SS string.
 */
export function formatCountdown(ms) {
  const totalSec = Math.ceil(ms / 1000);
  const mm = Math.floor(totalSec / 60).toString().padStart(2, '0');
  const ss = (totalSec % 60).toString().padStart(2, '0');
  return `${mm}:${ss}`;
}
