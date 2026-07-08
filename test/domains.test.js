import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDomain, domainMatches, extractOriginalUrl, hostnameFromUrl } from '../lib/domains.js';

describe('normalizeDomain', () => {
  it('lowercases', () => assert.equal(normalizeDomain('X.COM'), 'x.com'));
  it('strips https scheme', () => assert.equal(normalizeDomain('https://x.com'), 'x.com'));
  it('strips http scheme', () => assert.equal(normalizeDomain('http://x.com/path'), 'x.com'));
  it('strips path', () => assert.equal(normalizeDomain('x.com/some/path'), 'x.com'));
  it('strips query', () => assert.equal(normalizeDomain('x.com?q=1'), 'x.com'));
  it('strips hash', () => assert.equal(normalizeDomain('x.com#anchor'), 'x.com'));
  it('strips www.', () => assert.equal(normalizeDomain('www.x.com'), 'x.com'));
  it('strips www. with scheme', () => assert.equal(normalizeDomain('HTTPS://WWW.X.com/a?b'), 'x.com'));
  it('handles empty string', () => assert.equal(normalizeDomain(''), ''));
  it('handles null', () => assert.equal(normalizeDomain(null), ''));
  it('strips port', () => assert.equal(normalizeDomain('x.com:8080'), 'x.com'));
  it('strips trailing dot', () => assert.equal(normalizeDomain('x.com.'), 'x.com'));
});

describe('domainMatches', () => {
  it('exact match', () => assert.ok(domainMatches('x.com', 'x.com')));
  it('subdomain matches', () => assert.ok(domainMatches('www.x.com', 'x.com')));
  it('deep subdomain matches', () => assert.ok(domainMatches('mobile.x.com', 'x.com')));
  it('with path in host', () => assert.ok(domainMatches('mobile.x.com/home?q=1', 'x.com')));
  it('rejects non-subdomain suffix', () => assert.ok(!domainMatches('notx.com', 'x.com')));
  it('rejects parent-domain suffix', () => assert.ok(!domainMatches('x.company.com', 'x.com')));
  it('rejects empty', () => assert.ok(!domainMatches('', 'x.com')));
  it('reddit subdomain', () => assert.ok(domainMatches('old.reddit.com', 'reddit.com')));
  it('youtube subdomain', () => assert.ok(domainMatches('music.youtube.com', 'youtube.com')));
});

describe('extractOriginalUrl', () => {
  it('simple URL', () => {
    const href = 'chrome-extension://abc/pages/blocked.html?url=https://x.com/';
    assert.equal(extractOriginalUrl(href), 'https://x.com/');
  });
  it('URL with query string', () => {
    const href = 'chrome-extension://abc/pages/blocked.html?url=https://reddit.com/r/prog?sort=top&t=day';
    assert.equal(extractOriginalUrl(href), 'https://reddit.com/r/prog?sort=top&t=day');
  });
  it('URL with hash', () => {
    const href = 'chrome-extension://abc/pages/blocked.html?url=https://x.com/home#feed';
    assert.equal(extractOriginalUrl(href), 'https://x.com/home#feed');
  });
  it('URL with percent encoding', () => {
    const href = 'chrome-extension://abc/pages/blocked.html?url=https://x.com/search?q=hello%20world';
    assert.equal(extractOriginalUrl(href), 'https://x.com/search?q=hello%20world');
  });
  it('returns empty string if marker absent', () => {
    assert.equal(extractOriginalUrl('chrome-extension://abc/pages/blocked.html'), '');
  });
  it('deep reddit path', () => {
    const orig = 'https://www.reddit.com/r/programming/comments/abc/xyz/?sort=top';
    const href = 'chrome-extension://abc/pages/blocked.html?url=' + orig;
    assert.equal(extractOriginalUrl(href), orig);
  });
  it('decodes encodeURIComponent redirects from tab guard', () => {
    const orig = 'https://www.linkedin.com/';
    const href = 'chrome-extension://abc/pages/blocked.html?url=' + encodeURIComponent(orig);
    assert.equal(extractOriginalUrl(href), orig);
  });
});

describe('hostnameFromUrl', () => {
  it('extracts hostname', () => assert.equal(hostnameFromUrl('https://x.com/path'), 'x.com'));
  it('includes subdomain', () => assert.equal(hostnameFromUrl('https://www.reddit.com/r/prog'), 'www.reddit.com'));
  it('returns empty for garbage', () => assert.equal(hostnameFromUrl('not-a-url'), ''));
});
