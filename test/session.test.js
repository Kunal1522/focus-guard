import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { reconcileActions, remainingMs, formatCountdown, isSessionLive } from '../lib/session.js';

const NOW = 1_000_000_000_000; // fixed "now" for all tests

const liveSession = { startedAt: NOW - 1000, endsAt: NOW + 60_000, minutes: 1 };
const expiredSession = { startedAt: NOW - 120_000, endsAt: NOW - 1000, minutes: 1 };
const blocklist = ['reddit.com', 'x.com']; // sorted
const expectedIds = new Set([1000, 1001]);  // BLOCK_BASE + 0, 1

describe('reconcileActions — no session', () => {
  it('no session + no rules → no actions', () => {
    assert.deepEqual(reconcileActions(null, NOW, new Set(), blocklist), []);
  });
  it('no session + stale rules → remove_all_rules', () => {
    assert.deepEqual(reconcileActions(null, NOW, new Set([1000]), blocklist), ['remove_all_rules']);
  });
});

describe('reconcileActions — expired session', () => {
  it('expired session → end_session', () => {
    assert.deepEqual(reconcileActions(expiredSession, NOW, expectedIds, blocklist), ['end_session']);
  });
  it('expired session even with no rules → end_session', () => {
    assert.deepEqual(reconcileActions(expiredSession, NOW, new Set(), blocklist), ['end_session']);
  });
});

describe('reconcileActions — live session', () => {
  it('live session + all rules present → no actions', () => {
    assert.deepEqual(reconcileActions(liveSession, NOW, expectedIds, blocklist), []);
  });
  it('live session + missing rules → apply_block_rules', () => {
    assert.deepEqual(reconcileActions(liveSession, NOW, new Set([1000]), blocklist), ['apply_block_rules']);
  });
  it('live session + no rules → apply_block_rules', () => {
    assert.deepEqual(reconcileActions(liveSession, NOW, new Set(), blocklist), ['apply_block_rules']);
  });
});

describe('remainingMs', () => {
  it('no session → 0', () => assert.equal(remainingMs(null, NOW), 0));
  it('live session', () => assert.equal(remainingMs(liveSession, NOW), 60_000));
  it('expired session → 0', () => assert.equal(remainingMs(expiredSession, NOW), 0));
});

describe('isSessionLive', () => {
  it('null → false', () => assert.equal(isSessionLive(null, NOW), false));
  it('live → true', () => assert.equal(isSessionLive(liveSession, NOW), true));
  it('expired → false', () => assert.equal(isSessionLive(expiredSession, NOW), false));
  it('exactly at endsAt → false', () => {
    const s = { endsAt: NOW };
    assert.equal(isSessionLive(s, NOW), false);
  });
});

describe('formatCountdown', () => {
  it('zero', () => assert.equal(formatCountdown(0), '00:00'));
  it('one second', () => assert.equal(formatCountdown(1000), '00:01'));
  it('90 minutes', () => assert.equal(formatCountdown(90 * 60 * 1000), '90:00'));
  it('rounds up partial second', () => assert.equal(formatCountdown(1500), '00:02'));
  it('59:59', () => assert.equal(formatCountdown(59 * 60 * 1000 + 59 * 1000), '59:59'));
});
