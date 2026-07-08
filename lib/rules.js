// Pure rule construction — no Chrome APIs, fully testable in Node.
import { normalizeDomain } from './domains.js';

const BLOCK_BASE_ID = 1000;
const PASS_BASE_ID  = 5000;

/**
 * Build the RE2-safe regex that matches a domain and its subdomains on
 * http or https, with any path, but NOT domains that merely end in the
 * same string (e.g. "notx.com" must not match "x.com").
 *
 * Pattern: ^https?://([^/]+\.)?ESCAPED\.DOMAIN(/|$)
 */
export function domainRegex(domain) {
  const escaped = normalizeDomain(domain).replace(/\./g, '\\.');
  return `^https?://([^/]+\\.)?${escaped}(/|$)`;
}

/**
 * Build a block rule (redirect to block page) for a domain.
 * @param {string} domain
 * @param {number} sortedIndex  — index in the sorted blocklist, for stable IDs
 * @param {string} blockedPageBase — full URL to blocked.html (from chrome.runtime.getURL)
 */
export function buildBlockRule(domain, sortedIndex, blockedPageBase) {
  return {
    id: BLOCK_BASE_ID + sortedIndex,
    priority: 1,
    action: {
      type: 'redirect',
      redirect: {
        regexSubstitution: blockedPageBase + '?url=\\0',
      },
    },
    condition: {
      regexFilter: domainRegex(domain),
      resourceTypes: ['main_frame'],
    },
  };
}

/**
 * Build a temporary-pass allow rule for a domain.
 * Higher priority than block rules so it wins.
 * @param {string} domain
 * @param {number} sortedIndex — same stable indexing as buildBlockRule
 */
export function buildPassRule(domain, sortedIndex) {
  return {
    id: PASS_BASE_ID + sortedIndex,
    priority: 2,
    action: { type: 'allow' },
    condition: {
      regexFilter: domainRegex(domain),
      resourceTypes: ['main_frame'],
    },
  };
}

/** IDs of the block rules that should exist for a given sorted blocklist. */
export function expectedBlockRuleIds(sortedBlocklist) {
  return sortedBlocklist.map((_, i) => BLOCK_BASE_ID + i);
}
