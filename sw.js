// Focus Guard — Service Worker
// Event wiring only. All logic lives in lib/.
import { normalizeDomain } from './lib/domains.js';
import { buildBlockRule, buildPassRule, domainRegex } from './lib/rules.js';
import { reconcileActions, isSessionLive } from './lib/session.js';
import { appendEvent, trimEvents } from './lib/events.js';

const DEFAULTS = {
  blocklist: ['x.com', 'reddit.com', 'youtube.com', 'instagram.com', 'news.ycombinator.com'],
  settings: { passDurationMin: 5, passFrictionSec: 20, leaveFrictionSec: 60, defaultMinutes: 90 },
};

// ── Storage helpers ──────────────────────────────────────────────────────────

async function getStorage(...keys) {
  return chrome.storage.local.get(keys.length === 1 ? keys[0] : keys);
}

async function loadState() {
  const data = await chrome.storage.local.get(['session', 'blocklist', 'settings', 'events']);
  return {
    session: data.session ?? null,
    blocklist: data.blocklist ?? DEFAULTS.blocklist,
    settings: { ...DEFAULTS.settings, ...(data.settings ?? {}) },
    events: data.events ?? [],
  };
}

// ── Rule helpers ─────────────────────────────────────────────────────────────

function blockRulesForList(blocklist) {
  const base = chrome.runtime.getURL('pages/blocked.html');
  return blocklist.map((d, i) => buildBlockRule(d, i, base));
}

function passRuleForDomain(domain, blocklist) {
  const idx = [...blocklist].sort().indexOf(normalizeDomain(domain));
  return buildPassRule(domain, idx === -1 ? blocklist.length : idx);
}

async function applyBlockRules(blocklist) {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeIds = existing.map(r => r.id);
  const addRules = blockRulesForList([...blocklist].sort());
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: removeIds, addRules });
}

async function removeAllRules() {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  if (existing.length === 0) return;
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map(r => r.id),
    addRules: [],
  });
}

async function addPassRule(domain, blocklist) {
  const rule = passRuleForDomain(domain, [...blocklist].sort());
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [rule.id],
    addRules: [rule],
  });
}

async function removePassRule(domain, blocklist) {
  const rule = passRuleForDomain(domain, [...blocklist].sort());
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [rule.id],
    addRules: [],
  });
}

// ── Session lifecycle ────────────────────────────────────────────────────────

/** End session + remove rules when endsAt has passed (alarm may have been missed). */
async function ensureExpiredSessionEnded() {
  const { session } = await loadState();
  if (session && !isSessionLive(session, Date.now())) {
    await endSession('finished', '');
  }
}

async function startSession(minutes) {
  const { blocklist, settings } = await loadState();
  const now = Date.now();
  const session = {
    startedAt: now,
    endsAt: now + minutes * 60 * 1000,
    minutes,
    blockedCounts: {},
    passes: {},
  };
  const { events: storedEvents } = await getStorage('events');
  const newEvents = appendEvent(storedEvents ?? [], { ts: now, type: 'session_start', minutes });
  await chrome.storage.local.set({ session, events: newEvents });
  await applyBlockRules(blocklist);
  await chrome.alarms.create('session_end', { when: session.endsAt });
  // Kick out any already-open tabs for blocked domains
  await redirectOpenBlockedTabs(blocklist);
}

async function endSession(reason, note) {
  const { session, events } = await loadState();
  if (!session) return;
  const ev = { ts: Date.now(), type: 'session_end', reason };
  if (note) ev.note = note;
  const newEvents = appendEvent(events, ev);
  await chrome.storage.local.set({ session: null, events: newEvents });
  await removeAllRules();
  await chrome.alarms.clear('session_end');

  const totalBlocked = Object.values(session.blockedCounts).reduce((a, b) => a + b, 0);
  if (reason === 'finished') {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon48.png'),
      title: 'Focus Guard — Session complete',
      message: `${totalBlocked} blocked attempt${totalBlocked !== 1 ? 's' : ''}. Good work.`,
    });
  }
}

// ── Startup reconciliation ───────────────────────────────────────────────────

async function reconcile() {
  const { session, blocklist } = await loadState();
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const currentIds = new Set(existing.map(r => r.id));
  const sortedList = [...blocklist].sort();
  const actions = reconcileActions(session, Date.now(), currentIds, sortedList);

  for (const action of actions) {
    if (action === 'end_session') {
      await endSession('finished', '');
      return;
    } else if (action === 'remove_all_rules') {
      await removeAllRules();
    } else if (action === 'apply_block_rules') {
      await applyBlockRules(sortedList);
    }
  }

  // Belt-and-braces: sweep expired passes (live session only)
  const live = await loadState();
  if (live.session && isSessionLive(live.session, Date.now())) {
    const now = Date.now();
    let changed = false;
    for (const [domain, expiry] of Object.entries(live.session.passes ?? {})) {
      if (expiry < now) {
        await removePassRule(domain, live.blocklist);
        delete live.session.passes[domain];
        changed = true;
      }
    }
    if (changed) await chrome.storage.local.set({ session: live.session });
  }
}

// ── Message dispatcher ───────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  handleMessage(msg).then(sendResponse).catch(e => sendResponse({ ok: false, error: e.message }));
  return true; // keep channel open for async response
});

async function handleMessage(msg) {
  const state = await loadState();

  switch (msg.type) {

    case 'getState': {
      await ensureExpiredSessionEnded();
      const fresh = await loadState();
      const session = isSessionLive(fresh.session, Date.now()) ? fresh.session : null;
      return { ok: true, session, blocklist: fresh.blocklist, settings: fresh.settings };
    }

    case 'expireSessionIfNeeded': {
      await ensureExpiredSessionEnded();
      return { ok: true };
    }

    case 'startSession': {
      if (state.session) return { ok: false, error: 'session already running' };
      await startSession(Number(msg.minutes) || state.settings.defaultMinutes);
      return { ok: true };
    }

    case 'endSession': {
      if (!state.session) return { ok: false, error: 'no session' };
      if (msg.reason === 'leave_early' && !(msg.note ?? '').trim()) {
        return { ok: false, error: 'note required for early exit' };
      }
      await endSession(msg.reason, msg.note ?? '');
      return { ok: true };
    }

    case 'blockedHit': {
      if (!state.session) return { ok: true };
      const domain = normalizeDomain(msg.domain);
      state.session.blockedCounts[domain] = (state.session.blockedCounts[domain] ?? 0) + 1;
      const newEvents = appendEvent(state.events, { ts: Date.now(), type: 'blocked', domain });
      await chrome.storage.local.set({ session: state.session, events: newEvents });
      return { ok: true };
    }

    case 'requestPass': {
      if (!state.session) return { ok: false, error: 'no session' };
      const domain = normalizeDomain(msg.domain);
      const expiry = Date.now() + state.settings.passDurationMin * 60 * 1000;
      state.session.passes[domain] = expiry;
      const newEvents = appendEvent(state.events, { ts: Date.now(), type: 'pass_granted', domain });
      await chrome.storage.local.set({ session: state.session, events: newEvents });
      await addPassRule(domain, state.blocklist);
      await chrome.alarms.create(`pass:${domain}`, { when: expiry });
      return { ok: true };
    }

    case 'addBlockedDomain': {
      const domain = normalizeDomain(msg.domain);
      if (!domain) return { ok: false, error: 'invalid domain' };
      if (state.blocklist.includes(domain)) return { ok: true };
      const newList = [...state.blocklist, domain];
      await chrome.storage.local.set({ blocklist: newList });
      if (state.session) {
        await applyBlockRules(newList);
        await redirectOpenBlockedTabs(newList);
      }
      return { ok: true };
    }

    case 'removeBlockedDomain': {
      if (state.session) return { ok: false, error: 'cannot remove during session' };
      const domain = normalizeDomain(msg.domain);
      await chrome.storage.local.set({ blocklist: state.blocklist.filter(d => d !== domain) });
      return { ok: true };
    }

    case 'getEvents': {
      const since = msg.since ?? 0;
      return { ok: true, events: state.events.filter(e => e.ts >= since) };
    }

    case 'saveSettings': {
      const cur = state.settings;
      const next = { ...cur, ...msg.settings };
      if (state.session) {
        if (next.passFrictionSec < cur.passFrictionSec || next.leaveFrictionSec < cur.leaveFrictionSec) {
          return { ok: false, error: 'cannot lower friction during session' };
        }
      }
      await chrome.storage.local.set({ settings: next });
      return { ok: true };
    }

    default:
      return { ok: false, error: `unknown message type: ${msg.type}` };
  }
}

// ── Alarm handler ────────────────────────────────────────────────────────────

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'session_end') {
    await endSession('finished', '');
    return;
  }
  if (alarm.name.startsWith('pass:')) {
    const domain = alarm.name.slice(5);
    const { session, blocklist } = await loadState();
    if (session && session.passes) {
      delete session.passes[domain];
      await chrome.storage.local.set({ session });
    }
    await removePassRule(domain, blocklist);
    // Reblock any open tabs for this domain without waiting for a refresh
    await redirectOpenBlockedTabs(blocklist);
    return;
  }
});

// ── Tab redirector ───────────────────────────────────────────────────────────
// Redirect any currently-open tabs whose URL matches a blocked domain.
// Called on session start and on pass expiry so open tabs get kicked out
// without the user needing to refresh.

async function redirectOpenBlockedTabs(blocklist, excludeDomain = null) {
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
  const blockedPage = chrome.runtime.getURL('pages/blocked.html');
  for (const tab of tabs) {
    if (!tab.url || tab.url.startsWith(blockedPage)) continue;
    let tabDomain;
    try { tabDomain = normalizeDomain(new URL(tab.url).hostname); } catch { continue; }
    if (excludeDomain && tabDomain === normalizeDomain(excludeDomain)) continue;
    const shouldBlock = blocklist.some(d => tabDomain === d || tabDomain.endsWith('.' + d));
    if (shouldBlock) {
      await chrome.tabs.update(tab.id, {
        url: blockedPage + '?url=' + encodeURIComponent(tab.url),
      });
    }
  }
}

// ── Tab guards (belt-and-braces + anti-cheat) ────────────────────────────────

async function checkAndRedirectTab(tabId, url) {
  if (!url) return;
  const blockedPage = chrome.runtime.getURL('pages/blocked.html');
  if (url.startsWith(blockedPage) || url.startsWith('chrome-extension://')) return;

  // Anti-cheat: chrome://extensions
  if (url.startsWith('chrome://extensions')) {
    const { session } = await loadState();
    if (!isSessionLive(session, Date.now())) return;
    await chrome.tabs.update(tabId, { url: blockedPage + '?url=' + encodeURIComponent(url) });
    return;
  }

  // Belt-and-braces: catch any http/https tab on a blocked domain
  if (!url.startsWith('http://') && !url.startsWith('https://')) return;
  const { session, blocklist } = await loadState();
  if (!isSessionLive(session, Date.now())) return;
  let tabDomain;
  try { tabDomain = normalizeDomain(new URL(url).hostname); } catch { return; }
  const list = (blocklist ?? DEFAULTS.blocklist);
  // Skip if domain has an active pass
  const hasPass = session.passes && session.passes[tabDomain] && session.passes[tabDomain] > Date.now();
  if (hasPass) return;
  const shouldBlock = list.some(d => tabDomain === d || tabDomain.endsWith('.' + d));
  if (shouldBlock) {
    await chrome.tabs.update(tabId, { url: blockedPage + '?url=' + encodeURIComponent(url) });
  }
}

// Fires when a tab navigates (catches anything DNR might miss on existing tabs)
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'loading') return;
  await checkAndRedirectTab(tabId, tab.url ?? changeInfo.url ?? '');
});

// Fires when user switches to a tab — catches pre-existing open tabs
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    await checkAndRedirectTab(tabId, tab.url ?? '');
  } catch { /* tab may have closed */ }
});

// ── Boot ─────────────────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.local.get(['blocklist', 'settings', 'events']);
  const patch = {};
  if (!data.blocklist) patch.blocklist = DEFAULTS.blocklist;
  if (!data.settings) patch.settings = DEFAULTS.settings;
  if (!data.events) patch.events = [];
  if (Object.keys(patch).length) await chrome.storage.local.set(patch);
  await reconcile();
});

chrome.runtime.onStartup.addListener(async () => {
  const { events } = await loadState();
  const trimmed = trimEvents(events);
  if (trimmed.length !== events.length) await chrome.storage.local.set({ events: trimmed });
  await reconcile();
});

// Reconcile on every SW wake (top-level await not available in MV3 service workers
// as modules; use an IIFE instead).
(async () => { await reconcile(); })();
