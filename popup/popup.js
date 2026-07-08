import { remainingMs, formatCountdown, isSessionLive } from '../lib/session.js';

let state = null;
let selectedMin = 30;

// ── Init ──────────────────────────────────────────────────────────────────────
async function init() {
  const res = await chrome.runtime.sendMessage({ type: 'getState' });
  if (!res.ok) return;
  state = res;
  render();
  setInterval(tickCountdown, 1000);
}

// ── Duration picker ───────────────────────────────────────────────────────────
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

// ── Start session ─────────────────────────────────────────────────────────────
document.getElementById('btn-start').addEventListener('click', async () => {
  const minutes = parseInt(document.getElementById('custom-min').value) || selectedMin;
  const res = await chrome.runtime.sendMessage({ type: 'startSession', minutes });
  if (res.ok) {
    const fresh = await chrome.runtime.sendMessage({ type: 'getState' });
    state = fresh;
    render();
  } else {
    document.getElementById('start-error').textContent = res.error ?? 'Failed to start';
  }
});

// ── Leave early ───────────────────────────────────────────────────────────────
document.getElementById('btn-leave').addEventListener('click', () => {
  const dashUrl = chrome.runtime.getURL('pages/dashboard.html') + '#leave';
  chrome.tabs.create({ url: dashUrl });
  window.close();
});

// ── Dashboard link ────────────────────────────────────────────────────────────
document.getElementById('dash-link').addEventListener('click', e => {
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL('pages/dashboard.html') });
  window.close();
});

// ── Render ────────────────────────────────────────────────────────────────────
function render() {
  const isRunning = isSessionLive(state?.session, Date.now());
  document.getElementById('idle-view').style.display    = isRunning ? 'none' : '';
  document.getElementById('running-view').style.display = isRunning ? '' : 'none';
  if (isRunning) {
    tickCountdown();
    const total = Object.values(state.session.blockedCounts ?? {}).reduce((a, b) => a + b, 0);
    document.getElementById('block-count').textContent =
      total ? `${total} blocked attempt${total !== 1 ? 's' : ''}` : '';
  }
}

function tickCountdown() {
  if (!state?.session) return;
  const rem = remainingMs(state.session, Date.now());
  document.getElementById('countdown').textContent = formatCountdown(rem);
  if (rem <= 0) {
    chrome.runtime.sendMessage({ type: 'expireSessionIfNeeded' }).then(async () => {
      const fresh = await chrome.runtime.sendMessage({ type: 'getState' });
      if (fresh.ok) { state = fresh; render(); }
    });
  }
}

init();
