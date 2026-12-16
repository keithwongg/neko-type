import { createEngine } from './typing-engine.js';
import { createTypingView } from './typing-view.js';
import { createTrainingTrack } from './training-track.js';
import { createBongoCat, hydrateCatalogCats } from './cat-sprites.js';
import { createBattleController, loadSavedCatId } from './battle.js';
import { createGachaController } from './gacha.js';
import { createHouseController } from './house.js';

const inputEl = document.getElementById('typing-input');
const stageEl = document.getElementById('typing-stage');
const soloTrackWrap = document.getElementById('solo-track-wrap');
const controlsRowEl = document.getElementById('controls-row');
const durationNavEl = document.getElementById('duration-nav');
const topPointsEl = document.getElementById('hud-top-points');
const topStreakEl = document.getElementById('hud-top-streak');
const restartBtn = document.getElementById('restart-btn');
const nextTestBtn = document.getElementById('next-test-btn');
const retryBtn = document.getElementById('retry-btn');
const modeButtons = Array.from(document.querySelectorAll('[data-duration]'));
const navButtons = Array.from(document.querySelectorAll('[data-nav]'));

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
let navMode = 'solo'; // 'solo' | 'battle' | 'gacha' | 'house'
let durationSecs = 30;
let currentRun = null;
let engine = null;
let prefetched = new Map();
let tickRafId = null;
let finishing = false;
let battleTypingLocked = true;
let battleCallbacks = null;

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
  renderTopEconomy();
  track.setCat(prof.active_cat_id);
  bongoCat.setCat(prof.active_cat_id);
  battle.syncFromProfile(prof);
  gacha.setData(catalogData, prof);
  house.setData(catalogData, prof);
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
  } catch { /* solo remains playable even if catalog fetch blips */ }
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

const house = createHouseController({
  onProfileRefresh: refreshProfile,
});

function switchNav(target, roomCode = null) {
  navMode = target;
  for (const btn of navButtons) {
    const active = btn.dataset.nav === target;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  durationNavEl.hidden = target === 'gacha' || target === 'house';
  view.showError('');
  retryBtn.hidden = true;

  // Cleanly tear down previous views
  if (target !== 'battle') battle.exit();
  if (target !== 'gacha') gacha.hide();
  if (target !== 'house') house.hide();

  if (target === 'solo') {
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

  if (target === 'battle') {
    battle.enter({ durationSecs, roomCode });
  } else if (target === 'gacha') {
    gacha.show();
    refreshProfile();
  } else if (target === 'house') {
    house.show();
    refreshProfile();
  }
}

function isInputAllowed() {
  if (navMode === 'gacha' || navMode === 'house') return false;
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

topStreakEl.addEventListener('click', () => switchNav('gacha'));
topPointsEl.addEventListener('click', () => switchNav('gacha'));

restartBtn.addEventListener('click', () => loadSoloRun(durationSecs));
nextTestBtn.addEventListener('click', () => loadSoloRun(durationSecs));
retryBtn.addEventListener('click', () => loadSoloRun(durationSecs));

await bootstrapCatalogAndProfile();

const roomMatch = window.location.pathname.match(/^\/room\/([A-Za-z0-9]{4,10})\/?$/);
if (roomMatch) {
  switchNav('battle', roomMatch[1].toUpperCase());
} else {
  switchNav('solo');
}
