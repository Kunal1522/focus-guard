import { extractOriginalUrl, hostnameFromUrl, normalizeDomain } from '../lib/domains.js';
import { remainingMs, formatCountdown, isSessionLive } from '../lib/session.js';

const originalUrl = extractOriginalUrl(location.href);
const hostname    = hostnameFromUrl(originalUrl);
const domain      = normalizeDomain(hostname || originalUrl);

document.getElementById('domain').textContent = domain || 'blocked site';

let session = null;
let settings = null;

const actionsBox  = document.getElementById('actions');
const btnPass     = document.getElementById('btn-pass');
const btnBack     = document.getElementById('btn-back');
const timerEl     = document.getElementById('timer');

async function init() {
  if (domain) {
    chrome.runtime.sendMessage({ type: 'blockedHit', domain });
  }

  await refreshState();
  startTimer();
}

async function refreshState() {
  await chrome.runtime.sendMessage({ type: 'expireSessionIfNeeded' });
  const res = await chrome.runtime.sendMessage({ type: 'getState' });
  if (!res.ok) return;
  session  = res.session;
  settings = res.settings;
  updateUI();
}

function updateUI() {
  const live = isSessionLive(session, Date.now());
  const count = session?.blockedCounts?.[domain] ?? 0;
  const countEl = document.getElementById('count');

  if (!live) {
    timerEl.textContent = 'Session ended — you can visit this site again';
    btnPass.style.display = 'none';
    btnBack.textContent = originalUrl ? 'Continue to site →' : '← Close tab';
    return;
  }

  btnPass.style.display = '';
  btnBack.textContent = '← Back to work';
  if (count > 1) {
    countEl.textContent = `${count}× blocked this session — that's the point 🙂`;
  } else if (count === 1) {
    countEl.textContent = 'First time blocked this session.';
  }
}

function startTimer() {
  function tick() {
    if (!session) {
      timerEl.textContent = 'Session ended — you can visit this site again';
      return;
    }
    const rem = remainingMs(session, Date.now());
    if (rem <= 0) {
      timerEl.textContent = 'Session ended — you can visit this site again';
      chrome.runtime.sendMessage({ type: 'expireSessionIfNeeded' }).then(() => refreshState());
      return;
    }
    timerEl.textContent = `${formatCountdown(rem)} remaining in session`;
  }
  tick();
  setInterval(tick, 1000);
}

btnBack.addEventListener('click', () => {
  if (!isSessionLive(session, Date.now()) && originalUrl) {
    location.href = originalUrl;
    return;
  }
  if (history.length > 1) history.back();
  else window.close();
});

btnPass.addEventListener('click', () => {
  if (!isSessionLive(session, Date.now())) return;
  startPassCountdown(settings?.passFrictionSec ?? 20);
});

function startPassCountdown(totalSec) {
  const frictionBox = document.getElementById('friction-box');
  const numEl       = document.getElementById('friction-num');
  const cancelBtn   = document.getElementById('btn-cancel');

  actionsBox.style.display  = 'none';
  frictionBox.style.display = 'flex';

  let remaining = totalSec;
  numEl.textContent = remaining;

  let cancelled = false;
  const timer = setInterval(() => {
    remaining--;
    numEl.textContent = remaining;
    if (remaining <= 0) {
      clearInterval(timer);
      if (!cancelled) grantPass();
    }
  }, 1000);

  cancelBtn.addEventListener('click', () => {
    cancelled = true;
    clearInterval(timer);
    frictionBox.style.display = 'none';
    actionsBox.style.display  = 'flex';
  }, { once: true });
}

async function grantPass() {
  const res = await chrome.runtime.sendMessage({ type: 'requestPass', domain });
  if (res.ok && originalUrl) {
    location.href = originalUrl;
  } else if (res.ok) {
    location.href = `https://${domain}/`;
  }
}

init();
