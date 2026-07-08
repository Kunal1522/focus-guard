import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { appendEvent, trimEvents } from '../lib/events.js';

const NOW = 1_000_000_000_000;
const SEC = 1000;

describe('appendEvent — non-blocked events', () => {
  it('appends session_start unconditionally', () => {
    const ev = { ts: NOW, type: 'session_start', minutes: 90 };
    const result = appendEvent([], ev);
    assert.equal(result.length, 1);
    assert.deepEqual(result[0], ev);
  });
  it('appends pass_granted unconditionally', () => {
    const ev = { ts: NOW, type: 'pass_granted', domain: 'x.com' };
    const result = appendEvent([], ev);
    assert.equal(result.length, 1);
  });
  it('appends two different-type events', () => {
    const a = { ts: NOW, type: 'session_start', minutes: 90 };
    const b = { ts: NOW + 1, type: 'session_end', reason: 'finished' };
    const result = appendEvent([a], b);
    assert.equal(result.length, 2);
  });
  it('does not mutate input array', () => {
    const original = [{ ts: NOW, type: 'session_start', minutes: 90 }];
    appendEvent(original, { ts: NOW + 1, type: 'pass_granted', domain: 'x.com' });
    assert.equal(original.length, 1);
  });
});

describe('appendEvent — blocked event deduplication', () => {
  it('first block event always appended', () => {
    const ev = { ts: NOW, type: 'blocked', domain: 'x.com' };
    assert.equal(appendEvent([], ev).length, 1);
  });
  it('two blocks of same domain 30s apart → 1 event', () => {
    const ev1 = { ts: NOW, type: 'blocked', domain: 'x.com' };
    const ev2 = { ts: NOW + 30 * SEC, type: 'blocked', domain: 'x.com' };
    const after1 = appendEvent([], ev1);
    const after2 = appendEvent(after1, ev2);
    assert.equal(after2.length, 1); // deduplicated
  });
  it('two blocks of same domain 61s apart → 2 events', () => {
    const ev1 = { ts: NOW, type: 'blocked', domain: 'x.com' };
    const ev2 = { ts: NOW + 61 * SEC, type: 'blocked', domain: 'x.com' };
    const after1 = appendEvent([], ev1);
    const after2 = appendEvent(after1, ev2);
    assert.equal(after2.length, 2);
  });
  it('two blocks of different domains 1s apart → 2 events', () => {
    const ev1 = { ts: NOW, type: 'blocked', domain: 'x.com' };
    const ev2 = { ts: NOW + SEC, type: 'blocked', domain: 'reddit.com' };
    const after1 = appendEvent([], ev1);
    const after2 = appendEvent(after1, ev2);
    assert.equal(after2.length, 2);
  });
  it('exactly at 60s boundary → NOT deduplicated (open right end)', () => {
    // window is ts_diff < 60s; at exactly 60s we start a new window → 2 events
    const ev1 = { ts: NOW, type: 'blocked', domain: 'x.com' };
    const ev2 = { ts: NOW + 60 * SEC, type: 'blocked', domain: 'x.com' };
    const result = appendEvent(appendEvent([], ev1), ev2);
    assert.equal(result.length, 2);
  });
  it('different domain between same-domain blocks does not affect dedup', () => {
    const ev1 = { ts: NOW, type: 'blocked', domain: 'x.com' };
    const mid = { ts: NOW + 10 * SEC, type: 'blocked', domain: 'reddit.com' };
    const ev2 = { ts: NOW + 20 * SEC, type: 'blocked', domain: 'x.com' };
    const result = appendEvent(appendEvent(appendEvent([], ev1), mid), ev2);
    assert.equal(result.length, 2); // x.com deduplicated, reddit.com separate
  });
});

describe('trimEvents', () => {
  it('does not trim when under limit', () => {
    const events = Array.from({ length: 100 }, (_, i) => ({ ts: i, type: 'blocked', domain: 'x.com' }));
    assert.equal(trimEvents(events).length, 100);
  });
  it('trims to 5000 newest', () => {
    const events = Array.from({ length: 6000 }, (_, i) => ({ ts: i, type: 'blocked', domain: 'x.com' }));
    const trimmed = trimEvents(events);
    assert.equal(trimmed.length, 5000);
    assert.equal(trimmed[0].ts, 1000); // oldest of kept = index 1000
    assert.equal(trimmed[4999].ts, 5999); // newest
  });
  it('returns same reference when no trimming needed', () => {
    const events = [{ ts: 1, type: 'session_start', minutes: 90 }];
    assert.strictEqual(trimEvents(events), events);
  });
});
