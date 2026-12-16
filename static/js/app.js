import { createEngine } from './typing-engine.js';
import { createTypingView } from './typing-view.js';
import { createTrainingTrack } from './training-track.js';

const inputEl = document.getElementById('typing-input');
const stageEl = document.getElementById('typing-stage');
const restartBtn = document.getElementById('restart-btn');
const nextTestBtn = document.getElementById('next-test-btn');
const retryBtn = document.getElementById('retry-btn');
const modeButtons = Array.from(document.querySelectorAll('[data-duration]'));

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

const track = createTrainingTrack(
  document.getElementById('track-canvas'),
  document.getElementById('track-badge'),
);

let durationSecs = 30;
let currentRun = null;
let engine = null;
let prefetched = new Map(); // durationSecs -> Promise | run object
let tickRafId = null;
let finishing = false;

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
    track.updateTelemetry({
      trackChars: snap.trackChars,
      liveWpm: snap.liveWpm,
      active: snap.status === 'running',
    });
    if (justFinished) {
      stopTickLoop();
      finishActiveRun();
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

async function finishActiveRun() {
  if (finishing || !engine || !currentRun) return;
  finishing = true;
  stopTickLoop();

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
  } catch {
    view.showResults(localFallback, samples, 'Offline or session expired — showing local score.');
  } finally {
    finishing = false;
  }
}

async function loadRun(dur = durationSecs) {
  stopTickLoop();
  finishing = false;
  durationSecs = dur;
  for (const btn of modeButtons) {
    const active = Number(btn.dataset.duration) === dur;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  view.showError('');
  retryBtn.hidden = true;
  view.showTypingView();
  track.reset();

  try {
    currentRun = await consumeRun(dur);
    engine = createEngine(currentRun.words, currentRun.duration_secs);
    view.renderWords(currentRun.words);
    view.updateHud(engine.getSnapshot(performance.now()));
    inputEl.value = '';
    inputEl.focus();
    view.setFocused(true);
    prefetchRun(dur);
  } catch {
    engine = null;
    view.showError('Could not reach the Neko Type server.');
    retryBtn.hidden = false;
  }
}

function handleAfterMutation(touchedIndices, hadError, finishedNow = false) {
  const now = performance.now();
  const snap = engine.getSnapshot(now);
  view.syncSnapshot(snap, touchedIndices);
  track.updateTelemetry({
    trackChars: snap.trackChars,
    liveWpm: snap.liveWpm,
    active: snap.status === 'running',
  });
  if (hadError) track.triggerError();
  if (finishedNow) {
    finishActiveRun();
  } else if (snap.status === 'running') {
    startTickLoop();
  }
}

inputEl.addEventListener('keydown', (e) => {
  if (!engine || finishing) return;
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
  if (!engine || finishing) {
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
  if (!finishing && engine && engine.getSnapshot(performance.now()).status !== 'finished') {
    view.setFocused(false);
  }
});

stageEl.addEventListener('click', () => inputEl.focus());

document.addEventListener('keydown', (e) => {
  if (document.activeElement === inputEl) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key.length === 1 && e.key !== ' ' && engine && engine.getSnapshot(performance.now()).status !== 'finished') {
    inputEl.focus();
  }
});

for (const btn of modeButtons) {
  btn.addEventListener('click', () => loadRun(Number(btn.dataset.duration)));
}
restartBtn.addEventListener('click', () => loadRun(durationSecs));
nextTestBtn.addEventListener('click', () => loadRun(durationSecs));
retryBtn.addEventListener('click', () => loadRun(durationSecs));

loadRun(30);
