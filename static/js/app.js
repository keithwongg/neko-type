import { createEngine } from './typing-engine.js';
import { createTypingView } from './typing-view.js';
import { createTrainingTrack } from './training-track.js';
import { createBongoCat, hydrateCatalogCats, hydrateProfileOutfits, renderCatPreview } from './cat-sprites.js';
import { createBattleController, loadSavedCatId } from './battle.js';
import { createGachaController } from './gacha.js';
import { createCatsController } from './cats.js';
import { createHouseController } from './house.js';
import { createStatsController } from './stats.js';

const STORAGE_SEEN_WELCOME = 'neko_seen_welcome';

const inputEl = document.getElementById('typing-input');
const stageEl = document.getElementById('typing-stage');
const soloTrackWrap = document.getElementById('solo-track-wrap');
const controlsRowEl = document.getElementById('controls-row');
const durationNavEl = document.getElementById('duration-nav');
const topPointsEl = document.getElementById('hud-top-points');
const topStreakEl = document.getElementById('hud-top-streak');
const guideBtn = document.getElementById('btn-open-guide');
const restartBtn = document.getElementById('restart-btn');
const nextTestBtn = document.getElementById('next-test-btn');
const retryBtn = document.getElementById('retry-btn');
const modeButtons = Array.from(document.querySelectorAll('[data-duration]'));
const navButtons = Array.from(document.querySelectorAll('[data-nav]'));

// Landing / Guide view elements
const landingRootEl = document.getElementById('landing-root');
const landingCatCanvas = document.getElementById('landing-cat-canvas');
const landingNameInput = document.getElementById('landing-name-input');
const landingStartBtn = document.getElementById('btn-landing-start');
const landingRestoreToggle = document.getElementById('btn-landing-restore-toggle');
const landingRestoreRow = document.getElementById('landing-restore-row');
const landingSyncInput = document.getElementById('landing-sync-input');
const landingSyncBtn = document.getElementById('btn-landing-sync');
const landingSyncMsg = document.getElementById('landing-sync-msg');

const view = createTypingView({
  stageEl,
  wordsInnerEl: document.getElementById('words-inner'),
  caretEl: document.getElementById('caret'),
  focusOverlayEl: document.getElementById('focus-overlay'),
  timerEl: document.getElementById('timer'),
  liveWpmEl: document.getElementById('live-wpm'),
  resultsEl: document.getElementById('results-card'),
  typingSectionEl: document.getElementById('typing-section'),
  resWpmEl: document.getElementById('res-wpm'),
  resAccEl: document.getElementById('res-acc'),
  resRawEl: document.getElementById('res-raw'),
  resCharsEl: document.getElementById('res-chars'),
  resLapsEl: document.getElementById('res-laps'),
  resPointsEl: document.getElementById('res-points'),
  resNoteEl: document.getElementById('res-note'),
  resChartEl: document.getElementById('res-chart'),
  errorBannerEl: document.getElementById('error-banner'),
});

const initialCatId = loadSavedCatId();
const track = createTrainingTrack(
  document.getElementById('track-canvas'),
  document.getElementById('track-badge'),
  null,
  initialCatId,
);
const bongoCat = createBongoCat(document.getElementById('bongo-canvas'), initialCatId);

let catalogData = null;
let profileData = null;
let navMode = 'solo'; // 'guide' | 'solo' | 'battle' | 'gacha' | 'house' | 'stats'
let durationSecs = 30;
let currentRun = null;
let engine = null;
let prefetched = new Map();
let tickRafId = null;
let finishing = false;
let battleTypingLocked = true;
let battleCallbacks = null;

function hasSeenWelcome() {
  try {
    return localStorage.getItem(STORAGE_SEEN_WELCOME) === '1';
  } catch {
    return false;
  }
}

function markWelcomeSeen() {
  try {
    localStorage.setItem(STORAGE_SEEN_WELCOME, '1');
  } catch { /* ignore */ }
}

function renderTopEconomy() {
  if (!profileData) return;
  topPointsEl.textContent = `★ ${profileData.points}`;
  topStreakEl.textContent = `🔥 ${profileData.streak_days}d`;
  topStreakEl.classList.toggle('claimed', profileData.daily_claimed_today);
  topStreakEl.title = profileData.daily_claimed_today
    ? `Daily claimed! Best streak: ${profileData.best_streak}d`
    : `Complete 1 test today to grow your streak! Best: ${profileData.best_streak}d`;
}

function applyProfileEverywhere(prof) {
  profileData = prof;
  hydrateProfileOutfits(prof.cats);
  renderTopEconomy();
  track.setCat(prof.active_cat_id);
  bongoCat.setCat(prof.active_cat_id);
  renderCatPreview(landingCatCanvas, prof.active_cat_id);
  if (document.activeElement !== landingNameInput && prof.nickname) {
    landingNameInput.value = prof.nickname;
  }
  battle.syncFromProfile(prof);
  gacha.setData(catalogData, prof);
  cats.setData(catalogData, prof);
  house.setData(catalogData, prof);
  stats.setProfile(prof);
}

async function refreshProfile() {
  try {
    const res = await fetch('/api/profile');
    if (!res.ok) return;
    const prof = await res.json();
    applyProfileEverywhere(prof);
  } catch { /* offline fallback */ }
}

async function equipCatServer(catId) {
  try {
    const res = await fetch('/api/profile/update', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ active_cat_id: catId }),
    });
    if (!res.ok) return;
    const prof = await res.json();
    applyProfileEverywhere(prof);
  } catch { /* ignore */ }
}

async function bootstrapCatalogAndProfile() {
  try {
    const [catRes, profRes] = await Promise.all([
      fetch('/api/catalog'),
      fetch('/api/profile'),
    ]);
    if (catRes.ok) {
      catalogData = await catRes.json();
      hydrateCatalogCats(catalogData.cats);
    }
    if (profRes.ok) {
      const prof = await profRes.json();
      applyProfileEverywhere(prof);
    }
  } catch {
    renderCatPreview(landingCatCanvas, initialCatId);
  }
}

function updateDurationButtons(dur, locked = false) {
  for (const btn of modeButtons) {
    const active = Number(btn.dataset.duration) === dur;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.disabled = locked;
  }
}

async function fetchNewRun(dur) {
  const res = await fetch('/api/runs/start', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ duration_secs: dur }),
  });
  if (!res.ok) throw new Error(`start failed (${res.status})`);
  return res.json();
}

function prefetchRun(dur) {
  if (prefetched.has(dur)) return;
  const p = fetchNewRun(dur)
    .then((run) => {
      if (prefetched.get(dur) === p) prefetched.set(dur, run);
      return run;
    })
    .catch(() => {
      if (prefetched.get(dur) === p) prefetched.delete(dur);
    });
  prefetched.set(dur, p);
}

async function consumeRun(dur) {
  const cached = prefetched.get(dur);
  prefetched.delete(dur);
  if (cached) {
    const resolved = await cached;
    if (resolved) return resolved;
  }
  return fetchNewRun(dur);
}

function stopTickLoop() {
  if (tickRafId !== null) {
    cancelAnimationFrame(tickRafId);
    tickRafId = null;
  }
}

function startTickLoop() {
  if (tickRafId !== null) return;
  const step = () => {
    if (!engine) return;
    const now = performance.now();
    const justFinished = engine.tick(now);
    const snap = engine.getSnapshot(now);
    view.updateHud(snap);

    if (navMode === 'solo') {
      track.updateTelemetry({
        trackChars: snap.trackChars,
        liveWpm: snap.liveWpm,
        active: snap.status === 'running',
      });
    } else if (battleCallbacks) {
      battleCallbacks.onProgress({
        trackChars: snap.trackChars,
        liveWpm: snap.liveWpm,
        remainingSecs: snap.remainingSecs,
      });
    }

    if (justFinished) {
      stopTickLoop();
      bongoCat.reset();
      if (navMode === 'solo') {
        finishSoloRun();
      } else {
        battleTypingLocked = true;
        inputEl.blur();
        if (battleCallbacks) battleCallbacks.onFinish();
      }
      return;
    }
    if (snap.status === 'running') {
      tickRafId = requestAnimationFrame(step);
    } else {
      tickRafId = null;
    }
  };
  tickRafId = requestAnimationFrame(step);
}

async function finishSoloRun() {
  if (finishing || !engine || !currentRun) return;
  finishing = true;
  stopTickLoop();
  bongoCat.reset();

  const runId = currentRun.run_id;
  inputEl.blur();
  const sub = engine.getSubmission(runId);
  const samples = engine.getSnapshot(performance.now()).wpmSamples;
  const localFallback = engine.getLocalResult();
  prefetchRun(durationSecs);

  try {
    const res = await fetch('/api/runs/finish', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(sub),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const canonical = await res.json();
    view.showResults(canonical, samples, '');
    refreshProfile();
  } catch {
    view.showResults(localFallback, samples, 'Offline or session expired — showing local score.');
  } finally {
    finishing = false;
  }
}

async function loadSoloRun(dur = durationSecs) {
  stopTickLoop();
  finishing = false;
  durationSecs = dur;
  updateDurationButtons(dur, false);

  soloTrackWrap.hidden = false;
  controlsRowEl.hidden = false;
  view.showError('');
  retryBtn.hidden = true;
  view.showTypingView();
  track.reset();
  bongoCat.reset();

  try {
    currentRun = await consumeRun(dur);
    if (navMode !== 'solo') return;
    engine = createEngine(currentRun.words, currentRun.duration_secs);
    view.renderWords(currentRun.words);
    view.updateHud(engine.getSnapshot(performance.now()));
    inputEl.value = '';
    inputEl.focus();
    view.setFocused(true);
    prefetchRun(dur);
  } catch {
    if (navMode !== 'solo') return;
    engine = null;
    view.showError('Could not reach the Neko Type server.');
    retryBtn.hidden = false;
  }
}

const typingHost = {
  prepareBattleWords(words, dur) {
    stopTickLoop();
    battleTypingLocked = true;
    battleCallbacks = null;
    engine = createEngine(words, dur);
    controlsRowEl.hidden = true;
    bongoCat.reset();
    view.showTypingView();
    view.renderWords(words);
    view.updateHud(engine.getSnapshot(performance.now()));
    view.setFocused(true);
    inputEl.value = '';
  },
  startBattleTyping(callbacks) {
    if (!engine) return;
    battleCallbacks = callbacks;
    battleTypingLocked = false;
    const now = performance.now();
    engine.startNow(now);
    view.updateHud(engine.getSnapshot(now));
    inputEl.value = '';
    inputEl.focus();
    view.setFocused(true);
    startTickLoop();
  },
  collectSubmission() {
    if (!engine) return null;
    battleTypingLocked = true;
    stopTickLoop();
    bongoCat.reset();
    inputEl.blur();
    return engine.getSubmission('');
  },
  forceCollectSubmission(durSecs) {
    if (!engine) return null;
    battleTypingLocked = true;
    stopTickLoop();
    bongoCat.reset();
    inputEl.blur();
    const now = performance.now();
    engine.tick(now);
    const sub = engine.getSubmission('');
    if (sub.elapsed_ms < durSecs * 1000) {
      sub.elapsed_ms = durSecs * 1000;
    }
    return sub;
  },
  clearBattleTyping() {
    stopTickLoop();
    battleTypingLocked = true;
    battleCallbacks = null;
    bongoCat.reset();
    if (navMode === 'battle') {
      engine = null;
      document.getElementById('typing-section').hidden = true;
      document.body.classList.remove('is-typing');
      inputEl.blur();
    }
  },
};

const battle = createBattleController({
  typingHost,
  onDurationLock(locked, activeDur) {
    if (navMode === 'battle') {
      updateDurationButtons(activeDur, locked);
    }
  },
  onCatChange(catId) {
    equipCatServer(catId);
  },
  onProfileRefresh: refreshProfile,
});

const gacha = createGachaController({
  onProfileRefresh: refreshProfile,
  onEquipCat: equipCatServer,
});

const cats = createCatsController({
  onProfileRefresh: refreshProfile,
  onEquipCat: equipCatServer,
});

const house = createHouseController({
  onProfileRefresh: refreshProfile,
});

const stats = createStatsController({
  onProfileRefresh: refreshProfile,
});

function switchNav(target, roomCode = null) {
  navMode = target;
  for (const btn of navButtons) {
    const active = btn.dataset.nav === target;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  guideBtn.classList.toggle('active', target === 'guide');
  durationNavEl.hidden = target !== 'solo' && target !== 'battle';
  view.showError('');
  retryBtn.hidden = true;

  if (target !== 'battle') battle.exit();
  if (target !== 'gacha') gacha.hide();
  if (target !== 'cats') cats.hide();
  if (target !== 'house') house.hide();
  if (target !== 'stats') stats.hide();
  landingRootEl.hidden = target !== 'guide';

  if (target === 'solo') {
    markWelcomeSeen();
    track.start();
    loadSoloRun(durationSecs);
    return;
  }

  stopTickLoop();
  track.stop();
  bongoCat.reset();
  finishing = false;
  soloTrackWrap.hidden = true;
  document.getElementById('results-card').hidden = true;
  document.getElementById('typing-section').hidden = true;
  document.body.classList.remove('is-typing');
  inputEl.blur();

  if (target === 'guide') {
    landingSyncMsg.textContent = '';
    renderCatPreview(landingCatCanvas, profileData ? profileData.active_cat_id : initialCatId);
  } else if (target === 'battle') {
    markWelcomeSeen();
    battle.enter({ durationSecs, roomCode });
  } else if (target === 'gacha') {
    markWelcomeSeen();
    gacha.show();
    refreshProfile();
  } else if (target === 'cats') {
    markWelcomeSeen();
    cats.show();
    refreshProfile();
  } else if (target === 'house') {
    markWelcomeSeen();
    house.show();
    refreshProfile();
  } else if (target === 'stats') {
    markWelcomeSeen();
    stats.show();
    refreshProfile();
  }
}

function isInputAllowed() {
  if (navMode !== 'solo' && navMode !== 'battle') return false;
  if (!engine || finishing) return false;
  if (navMode === 'battle' && battleTypingLocked) return false;
  return true;
}

function handleAfterMutation(touchedIndices, hadError, finishedNow = false) {
  const now = performance.now();
  const snap = engine.getSnapshot(now);
  view.syncSnapshot(snap, touchedIndices);
  bongoCat.hit();

  if (navMode === 'solo') {
    track.updateTelemetry({
      trackChars: snap.trackChars,
      liveWpm: snap.liveWpm,
      active: snap.status === 'running',
    });
    if (hadError) track.triggerError();
    if (finishedNow) {
      finishSoloRun();
    } else if (snap.status === 'running') {
      startTickLoop();
    }
  } else if (battleCallbacks) {
    battleCallbacks.onProgress({
      trackChars: snap.trackChars,
      liveWpm: snap.liveWpm,
      remainingSecs: snap.remainingSecs,
    });
    if (hadError) battleCallbacks.onError();
    if (finishedNow) {
      battleTypingLocked = true;
      bongoCat.reset();
      inputEl.blur();
      battleCallbacks.onFinish();
    }
  }
}

inputEl.addEventListener('keydown', (e) => {
  if (!isInputAllowed()) return;
  if (e.metaKey && e.key !== 'Backspace') return;

  if (e.key === 'Backspace') {
    e.preventDefault();
    const prevIdx = engine.getSnapshot(performance.now()).activeIndex;
    const res = (e.altKey || e.ctrlKey || e.metaKey)
      ? engine.handleDeleteWord()
      : engine.handleBackspace();
    if (res.changed) {
      const nextIdx = engine.getSnapshot(performance.now()).activeIndex;
      handleAfterMutation([prevIdx, nextIdx], false);
    }
    return;
  }

  if (e.key === ' ') {
    e.preventDefault();
    const prevIdx = engine.getSnapshot(performance.now()).activeIndex;
    const res = engine.handleSpace(performance.now());
    if (res.advanced) {
      handleAfterMutation([prevIdx, prevIdx + 1], res.error, res.finished);
    }
  }
});

inputEl.addEventListener('input', () => {
  if (!isInputAllowed()) {
    inputEl.value = '';
    return;
  }
  const text = inputEl.value;
  inputEl.value = '';
  if (!text) return;

  const now = performance.now();
  const touched = new Set();
  let hadError = false;
  let finishedNow = false;

  for (const ch of text) {
    const curIdx = engine.getSnapshot(now).activeIndex;
    if (ch === ' ') {
      const res = engine.handleSpace(now);
      if (res.advanced) {
        touched.add(curIdx);
        touched.add(curIdx + 1);
        if (res.error) hadError = true;
        if (res.finished) {
          finishedNow = true;
          break;
        }
      }
    } else {
      const res = engine.handleChar(ch, now);
      if (res.accepted) touched.add(curIdx);
      if (res.error) hadError = true;
    }
  }

  if (touched.size > 0 || hadError) {
    handleAfterMutation(touched, hadError, finishedNow);
  }
});

inputEl.addEventListener('focus', () => view.setFocused(true));
inputEl.addEventListener('blur', () => {
  bongoCat.reset();
  if (isInputAllowed() && engine.getSnapshot(performance.now()).status !== 'finished') {
    view.setFocused(false);
  }
});

stageEl.addEventListener('click', () => {
  if (isInputAllowed()) inputEl.focus();
});

document.addEventListener('keydown', (e) => {
  if (document.activeElement === inputEl) return;
  if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key.length === 1 && e.key !== ' ' && isInputAllowed() && engine.getSnapshot(performance.now()).status !== 'finished') {
    inputEl.focus();
  }
});

for (const btn of navButtons) {
  btn.addEventListener('click', () => {
    const target = btn.dataset.nav;
    if (target !== navMode) switchNav(target);
  });
}

for (const btn of modeButtons) {
  btn.addEventListener('click', () => {
    const dur = Number(btn.dataset.duration);
    durationSecs = dur;
    if (navMode === 'solo') {
      loadSoloRun(dur);
    } else if (navMode === 'battle') {
      updateDurationButtons(dur, false);
      battle.setDuration(dur);
    }
  });
}

guideBtn.addEventListener('click', () => {
  switchNav(navMode === 'guide' ? 'solo' : 'guide');
});

landingStartBtn.addEventListener('click', async () => {
  const nick = landingNameInput.value.trim().slice(0, 16);
  if (nick && (!profileData || nick !== profileData.nickname)) {
    try {
      const res = await fetch('/api/profile/update', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nickname: nick }),
      });
      if (res.ok) applyProfileEverywhere(await res.json());
    } catch { /* continue into solo */ }
  }
  markWelcomeSeen();
  switchNav('solo');
});

landingRestoreToggle.addEventListener('click', () => {
  landingRestoreRow.hidden = !landingRestoreRow.hidden;
  landingSyncMsg.textContent = '';
});

landingSyncBtn.addEventListener('click', async () => {
  const code = landingSyncInput.value.trim().toUpperCase();
  if (!code) return;
  landingSyncMsg.textContent = '';
  try {
    const res = await fetch('/api/profile/link', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sync_code: code }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'invalid sync code');
    applyProfileEverywhere(data);
    landingSyncInput.value = '';
    landingSyncMsg.textContent = `Welcome back, ${data.nickname}! Your cats, house & stats are restored.`;
    markWelcomeSeen();
  } catch (err) {
    landingSyncMsg.textContent = err.message;
  }
});

topStreakEl.addEventListener('click', () => switchNav('stats'));
topPointsEl.addEventListener('click', () => switchNav('gacha'));

restartBtn.addEventListener('click', () => loadSoloRun(durationSecs));
nextTestBtn.addEventListener('click', () => loadSoloRun(durationSecs));
retryBtn.addEventListener('click', () => loadSoloRun(durationSecs));

await bootstrapCatalogAndProfile();

const roomMatch = window.location.pathname.match(/^\/room\/([A-Za-z0-9]{4,10})\/?$/);
if (roomMatch) {
  switchNav('battle', roomMatch[1].toUpperCase());
} else if (!hasSeenWelcome()) {
  switchNav('guide');
} else {
  switchNav('solo');
}
