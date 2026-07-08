// Pure domain helpers — no Chrome APIs, fully testable in Node.

/**
 * Normalize a domain string: lowercase, strip scheme, strip path/query,
 * strip leading "www.", trim dots.
 * "HTTPS://WWW.X.com/a?b" → "x.com"
 */
export function normalizeDomain(input) {
  if (!input) return '';
  let s = String(input).trim().toLowerCase();
  // strip scheme
  s = s.replace(/^https?:\/\//, '');
  // strip user info
  s = s.replace(/^[^@]+@/, '');
  // take only the host part (before first / ? # :)
  s = s.split(/[/?#:]/)[0];
  // strip leading www.
  s = s.replace(/^www\./, '');
  // strip trailing dots
  s = s.replace(/\.+$/, '');
  return s;
}

/**
 * Return true if `host` is exactly `domain` or a subdomain of `domain`.
 * "mobile.x.com" matches "x.com" ✓
 * "x.company.com" does NOT match "x.com" ✗
 * "notx.com" does NOT match "x.com" ✗
 */
export function domainMatches(host, domain) {
  const h = normalizeDomain(host);
  const d = normalizeDomain(domain);
  if (!h || !d) return false;
  return h === d || h.endsWith('.' + d);
}

/**
 * Extract the raw original URL from a block-page location.
 * Input:  location.href of the block page, e.g.
 *   "chrome-extension://abc/pages/blocked.html?url=https://x.com/path?q=1&foo=bar"
 * Output: "https://x.com/path?q=1&foo=bar"
 *
 * We CANNOT use URLSearchParams because the original URL contains & and ?
 * which URLSearchParams would split on. We take the raw substring after "url=".
 */
export function extractOriginalUrl(blockPageHref) {
  const marker = '?url=';
  const idx = blockPageHref.indexOf(marker);
  if (idx === -1) return '';
  let raw = blockPageHref.slice(idx + marker.length);
  // Tab-guard redirects use encodeURIComponent; DNR redirects pass the raw URL.
  if (!/^https?:\/\//i.test(raw) && raw.includes('%')) {
    try {
      const decoded = decodeURIComponent(raw);
      if (/^https?:\/\//i.test(decoded)) raw = decoded;
    } catch { /* keep raw */ }
  }
  return raw;
}

/**
 * Extract just the hostname from a full URL string (scheme://host/path...).
 * Does not normalize www. — use normalizeDomain on the result if needed.
 */
export function hostnameFromUrl(url) {
  try {
    return new URL(url).hostname;
  } catch {
    // URL() not available in Node test environment without globals; fallback:
    const m = url.match(/^https?:\/\/([^/?#:]+)/i);
    return m ? m[1] : '';
  }
}
