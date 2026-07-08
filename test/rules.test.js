import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { domainRegex, buildBlockRule, buildPassRule, expectedBlockRuleIds } from '../lib/rules.js';

// RE2 regex matching via Node's built-in RegExp (compatible subset)
function matches(domain, url) {
  return new RegExp(domainRegex(domain)).test(url);
}

describe('domainRegex', () => {
  // x.com — should match
  it('matches bare domain http',     () => assert.ok(matches('x.com', 'http://x.com/')));
  it('matches bare domain https',    () => assert.ok(matches('x.com', 'https://x.com/')));
  it('matches www subdomain',        () => assert.ok(matches('x.com', 'https://www.x.com/')));
  it('matches mobile subdomain',     () => assert.ok(matches('x.com', 'https://mobile.x.com/home?q=1')));
  it('matches with path',            () => assert.ok(matches('x.com', 'https://x.com/status/123')));
  it('matches with query',           () => assert.ok(matches('x.com', 'https://x.com/?t=1')));
  it('matches root no trailing slash', () => assert.ok(matches('x.com', 'https://x.com')));

  // x.com — should NOT match
  it('rejects notx.com',             () => assert.ok(!matches('x.com', 'https://notx.com/')));
  it('rejects x.company.com',        () => assert.ok(!matches('x.com', 'https://x.company.com/')));
  it('rejects prefix-domain',        () => assert.ok(!matches('x.com', 'https://myxcom.net/')));

  // reddit.com
  it('matches old.reddit.com',       () => assert.ok(matches('reddit.com', 'https://old.reddit.com/r/prog')));
  it('rejects notreddit.com',        () => assert.ok(!matches('reddit.com', 'https://notreddit.com/')));

  // youtube.com
  it('matches music.youtube.com',    () => assert.ok(matches('youtube.com', 'https://music.youtube.com/')));
});

describe('buildBlockRule', () => {
  const base = 'chrome-extension://abc123/pages/blocked.html';
  const rule = buildBlockRule('x.com', 0, base);

  it('has correct id (BLOCK_BASE + index)', () => assert.equal(rule.id, 1000));
  it('has priority 1',    () => assert.equal(rule.priority, 1));
  it('action is redirect', () => assert.equal(rule.action.type, 'redirect'));
  it('substitution contains base url + ?url=\\0', () =>
    assert.equal(rule.action.redirect.regexSubstitution, base + '?url=\\0'));
  it('condition resourceTypes is main_frame', () =>
    assert.deepEqual(rule.condition.resourceTypes, ['main_frame']));
  it('regex matches x.com', () =>
    assert.ok(new RegExp(rule.condition.regexFilter).test('https://x.com/')));

  it('second domain gets id 1001', () => {
    const r2 = buildBlockRule('reddit.com', 1, base);
    assert.equal(r2.id, 1001);
  });
});

describe('buildPassRule', () => {
  const rule = buildPassRule('x.com', 0);

  it('has correct id (PASS_BASE + index)', () => assert.equal(rule.id, 5000));
  it('has priority 2', () => assert.equal(rule.priority, 2));
  it('action is allow', () => assert.equal(rule.action.type, 'allow'));
  it('regex matches x.com', () =>
    assert.ok(new RegExp(rule.condition.regexFilter).test('https://x.com/')));
});

describe('expectedBlockRuleIds', () => {
  it('empty list', () => assert.deepEqual(expectedBlockRuleIds([]), []));
  it('two domains', () => assert.deepEqual(expectedBlockRuleIds(['a.com', 'b.com']), [1000, 1001]));
});
