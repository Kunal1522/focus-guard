import { normalizeDomain } from '../lib/domains.js';
import { remainingMs, formatCountdown } from '../lib/session.js';

let state = null;
let leavePhase = 0;
let leaveTimer = null;
let leaveReason = '';

// ── Boot ──────────────────────────────────────────────────────────────────────
async function init() {
  await refresh();
  setInterval(tickCountdown, 1000);
  if (location.hash === '#leave' && state?.session) openLeaveModal();
}

async function refresh() {
  const res = await chrome.runtime.sendMessage({ type: 'getState' });
  if (!res.ok) return;
  state = res;
  renderSession();
  renderBlocklist();
  renderSettings();
  await loadEvents();
}

// ── DOM helpers (no innerHTML with user data) ─────────────────────────────────
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// ── Session rendering ────────────────────────────────────────────────────────
function renderSession() {
  const isRunning = state?.session != null;
  document.getElementById('running-section').style.display = isRunning ? '' : 'none';
  document.getElementById('start-section').style.display   = isRunning ? 'none' : '';

  if (!isRunning) return;

  const total = Object.values(state.session.blockedCounts ?? {}).reduce((a, b) => a + b, 0);
  document.getElementById('dash-blocked').textContent = total;
  tickCountdown();

  const entries = Object.entries(state.session.blockedCounts ?? {})
    .filter(([, c]) => c > 0)
    .sort(([, a], [, b]) => b - a);

  const summarySection = document.getElementById('summary-section');
  if (entries.length === 0) { summarySection.style.display = 'none'; return; }

  summarySection.style.display = '';
  const list = document.getElementById('summary-list');
  list.innerHTML = '';
  const max = entries[0][1];
  entries.slice(0, 8).forEach(([domain, count]) => {
    const row = el('div', 'sum-row');
    const d = el('span', 'sum-domain', domain);
    const bg = el('div', 'sum-bar-bg');
    const bar = el('div', 'sum-bar');
    bar.style.width = Math.round(count / max * 100) + '%';
    bg.appendChild(bar);
    const c = el('span', 'sum-count', String(count));
    row.append(d, bg, c);
    list.appendChild(row);
  });
}

function tickCountdown() {
  if (!state?.session) return;
  const rem = remainingMs(state.session, Date.now());
  document.getElementById('dash-countdown').textContent = formatCountdown(rem);
  if (rem <= 0) refresh();
}

// ── Duration picker ───────────────────────────────────────────────────────────
let selectedMin = 30;
document.querySelectorAll('.dur-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.dur-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    selectedMin = parseInt(btn.dataset.min);
    document.getElementById('custom-min').value = '';
  });
});
document.getElementById('custom-min').addEventListener('input', e => {
  document.querySelectorAll('.dur-btn').forEach(b => b.classList.remove('active'));
  selectedMin = parseInt(e.target.value) || 30;
});

document.getElementById('btn-start').addEventListener('click', async () => {
  const min = parseInt(document.getElementById('custom-min').value) || selectedMin;
  const res = await chrome.runtime.sendMessage({ type: 'startSession', minutes: min });
  if (res.ok) { await refresh(); }
  else { document.getElementById('start-err').textContent = res.error ?? 'Error'; }
});

// ── Leave-early modal ────────────────────────────────────────────────────────
document.getElementById('btn-leave-open').addEventListener('click', openLeaveModal);

function openLeaveModal() {
  leavePhase = 1;
  document.getElementById('leave-modal').classList.add('open');
  setLeavePhase(1);
}

function closeLeaveModal() {
  if (leaveTimer) clearInterval(leaveTimer);
  leaveTimer = null;
  leavePhase = 0;
  leaveReason = '';
  document.getElementById('leave-modal').classList.remove('open');
  document.getElementById('leave-reason').value = '';
  document.getElementById('btn-leave-next').disabled = true;
  // Don't call setLeavePhase(0) — leave phase 1 visible so reopening works
}

function setLeavePhase(phase) {
  document.getElementById('leave-phase-reason').style.display  = phase === 1 ? '' : 'none';
  document.getElementById('leave-phase-count').style.display   = phase === 2 ? '' : 'none';
  document.getElementById('leave-phase-confirm').style.display = phase === 3 ? '' : 'none';
}

const reasonEl   = document.getElementById('leave-reason');
const nextBtn    = document.getElementById('btn-leave-next');
const cancel1    = document.getElementById('btn-leave-cancel1');
const cancel2    = document.getElementById('btn-leave-cancel2');
const cancel3    = document.getElementById('btn-leave-cancel3');
const confirmBtn = document.getElementById('btn-leave-confirm');

reasonEl.addEventListener('input', () => {
  nextBtn.disabled = reasonEl.value.trim().length < 10;
});

cancel1.addEventListener('click', closeLeaveModal);
cancel2.addEventListener('click', () => {
  if (leaveTimer) clearInterval(leaveTimer);
  leaveTimer = null;
  setLeavePhase(1);
});
cancel3.addEventListener('click', closeLeaveModal);

nextBtn.addEventListener('click', () => {
  leaveReason = reasonEl.value.trim();
  setLeavePhase(2);

  let remaining = state?.settings?.leaveFrictionSec ?? 60;
  document.getElementById('leave-countdown-big').textContent = remaining;

  leaveTimer = setInterval(() => {
    remaining--;
    document.getElementById('leave-countdown-big').textContent = remaining;
    if (remaining <= 0) {
      clearInterval(leaveTimer);
      leaveTimer = null;
      setLeavePhase(3);
    }
  }, 1000);
});

confirmBtn.addEventListener('click', async () => {
  const res = await chrome.runtime.sendMessage({ type: 'endSession', reason: 'leave_early', note: leaveReason });
  if (res.ok) { closeLeaveModal(); await refresh(); }
});

// ── Blocklist ─────────────────────────────────────────────────────────────────
function renderBlocklist() {
  const list = state?.blocklist ?? [];
  const isRunning = state?.session != null;
  const container = document.getElementById('blocklist-items');
  container.innerHTML = '';

  if (list.length === 0) {
    container.appendChild(el('div', null, 'No domains blocked yet.')).style.cssText =
      'font-size:13px;color:var(--dim);padding:4px';
    return;
  }

  list.forEach(domain => {
    const item = el('div', 'bl-item');
    item.appendChild(el('span', null, domain));
    const btn = el('button', null, '✕');
    btn.title = isRunning ? 'Cannot remove during a session' : 'Remove';
    btn.disabled = isRunning;
    btn.dataset.domain = domain;
    btn.addEventListener('click', async () => {
      const res = await chrome.runtime.sendMessage({ type: 'removeBlockedDomain', domain });
      const errEl = document.getElementById('bl-err');
      if (res.ok) { errEl.textContent = ''; await refresh(); }
      else { errEl.textContent = res.error ?? 'Cannot remove now'; }
    });
    item.appendChild(btn);
    container.appendChild(item);
  });
}

document.getElementById('btn-add-domain').addEventListener('click', async () => {
  const input = document.getElementById('bl-input');
  const domain = normalizeDomain(input.value.trim());
  const errEl = document.getElementById('bl-err');
  if (!domain) { errEl.textContent = 'Enter a valid domain'; return; }
  const res = await chrome.runtime.sendMessage({ type: 'addBlockedDomain', domain });
  if (res.ok) { input.value = ''; errEl.textContent = ''; await refresh(); }
  else { errEl.textContent = res.error ?? 'Error adding domain'; }
});

// ── Settings ──────────────────────────────────────────────────────────────────
function renderSettings() {
  const s = state?.settings ?? {};
  document.getElementById('set-default-min').value    = s.defaultMinutes ?? 90;
  document.getElementById('set-pass-friction').value  = s.passFrictionSec ?? 20;
  document.getElementById('set-leave-friction').value = s.leaveFrictionSec ?? 60;
}

document.getElementById('btn-save-settings').addEventListener('click', async () => {
  const errEl = document.getElementById('settings-err');
  const settings = {
    defaultMinutes:   parseInt(document.getElementById('set-default-min').value)    || 90,
    passFrictionSec:  parseInt(document.getElementById('set-pass-friction').value)  || 20,
    leaveFrictionSec: parseInt(document.getElementById('set-leave-friction').value) || 60,
  };
  const res = await chrome.runtime.sendMessage({ type: 'saveSettings', settings });
  if (res.ok) { errEl.textContent = ''; await refresh(); }
  else { errEl.textContent = res.error ?? 'Failed to save settings'; }
});

// ── Activity feed ─────────────────────────────────────────────────────────────
async function loadEvents() {
  const res = await chrome.runtime.sendMessage({ type: 'getEvents', since: 0 });
  if (!res.ok) return;
  const events = [...res.events].reverse();
  const feed = document.getElementById('event-feed');
  feed.innerHTML = '';

  if (events.length === 0) {
    const empty = el('div', null, 'No events yet.');
    empty.style.cssText = 'padding:12px;color:var(--dim);font-size:13px';
    feed.appendChild(empty);
    return;
  }

  events.slice(0, 200).forEach(ev => {
    const time = new Date(ev.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const row  = el('div', 'ev');
    const dot  = el('div', 'dot');
    const body = el('div', 'body');
    const ts   = el('div', 'ts', time);

    if (ev.type === 'blocked') {
      dot.classList.add('dot-blocked');
      body.textContent = 'Blocked ';
      body.appendChild(el('strong', null, ev.domain));
    } else if (ev.type === 'pass_granted') {
      dot.classList.add('dot-pass');
      body.textContent = 'Pass granted for ';
      body.appendChild(el('strong', null, ev.domain));
    } else if (ev.type === 'session_start') {
      dot.classList.add('dot-session');
      body.textContent = `Session started (${ev.minutes}m)`;
    } else if (ev.type === 'session_end') {
      dot.classList.add('dot-end');
      if (ev.reason === 'leave_early') {
        body.textContent = 'Left early: ';
        const em = el('em', null, `"${ev.note ?? ''}"`);
        body.appendChild(em);
      } else {
        body.textContent = 'Session finished';
      }
    } else {
      dot.classList.add('dot-session');
      body.textContent = ev.type;
    }

    row.append(dot, body, ts);
    feed.appendChild(row);
  });
}

init();
