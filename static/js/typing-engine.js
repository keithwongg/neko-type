export const MAX_EXTRA_CHARS = 10;
export const LAP_CHARS = 150;
const MAX_UNTIMED_SAMPLE_SECS = 600;

const PRINTABLE_ASCII_RE = /^[!-~]$/;

function calcAccuracy(keystrokes) {
  const totalKs = keystrokes.correct + keystrokes.incorrect;
  return totalKs === 0 ? 0 : Math.round((keystrokes.correct / totalKs) * 1000) / 10;
}

// Mirrors src/runs.rs::score_run so local fallback matches canonical server scores.
export function scoreRun(targetWords, durationSecs, completedWords, currentWord, elapsedMs, keystrokes) {
  const chars = { correct: 0, incorrect: 0, extra: 0, missed: 0 };
  let wpmCorrectChars = 0;

  for (let i = 0; i < completedWords.length; i++) {
    const target = targetWords[i];
    const typed = completedWords[i];
    const common = Math.min(target.length, typed.length);
    for (let j = 0; j < common; j++) {
      if (target[j] === typed[j]) chars.correct += 1;
      else chars.incorrect += 1;
    }
    if (typed.length > target.length) chars.extra += typed.length - target.length;
    else if (typed.length < target.length) chars.missed += target.length - typed.length;
    if (typed === target) wpmCorrectChars += target.length + 1;
  }

  if (currentWord && completedWords.length < targetWords.length) {
    const target = targetWords[completedWords.length];
    const common = Math.min(target.length, currentWord.length);
    for (let j = 0; j < common; j++) {
      if (target[j] === currentWord[j]) chars.correct += 1;
      else chars.incorrect += 1;
    }
    if (currentWord.length > target.length) chars.extra += currentWord.length - target.length;
    if (target.startsWith(currentWord)) wpmCorrectChars += currentWord.length;
  }

  const finishedEarly = durationSecs === 0 || completedWords.length === targetWords.length;
  const minutes = finishedEarly ? Math.max(1000, elapsedMs) / 60_000 : durationSecs / 60;
  const netWpm = Math.round((wpmCorrectChars / 5) / minutes);
  const totalKs = keystrokes.correct + keystrokes.incorrect;
  const rawWpm = Math.round((totalKs / 5) / minutes);
  const accuracy = totalKs === 0 ? 0 : Math.round((keystrokes.correct / totalKs) * 1000) / 10;
  const laps = Math.round((wpmCorrectChars / LAP_CHARS) * 100) / 100;
  const pointsPreview = netWpm === 0 || accuracy < 50
    ? 0
    : Math.max(1, Math.round(wpmCorrectChars * 1.2 * (accuracy / 100)));

  return {
    net_wpm: netWpm,
    raw_wpm: rawWpm,
    accuracy,
    chars,
    laps,
    points_preview: pointsPreview,
  };
}

export function createEngine(words, durationSecs) {
  let status = 'idle';
  let activeIndex = 0;
  const typed = [''];
  let startedAtMs = null;
  let elapsedMs = 0;
  const keystrokes = { correct: 0, incorrect: 0 };
  const wpmSamples = [];
  let lastSampleSec = 0;
  let completedWpmChars = 0;
  let maxTrackChars = 0;

  function completedSlice() {
    return activeIndex === words.length ? typed.slice(0, words.length) : typed.slice(0, activeIndex);
  }

  function currentWord() {
    return activeIndex < words.length ? (typed[activeIndex] ?? '') : '';
  }

  function currentWpmChars() {
    let c = completedWpmChars;
    if (activeIndex < words.length) {
      const cur = typed[activeIndex] ?? '';
      if (cur && words[activeIndex].startsWith(cur)) c += cur.length;
    }
    return c;
  }

  function syncTrackProgress() {
    const c = currentWpmChars();
    if (c > maxTrackChars) maxTrackChars = c;
  }

  function startNow(nowMs) {
    if (status !== 'idle') return false;
    status = 'running';
    startedAtMs = nowMs;
    return true;
  }

  function handleChar(ch, nowMs) {
    if (status === 'finished' || !PRINTABLE_ASCII_RE.test(ch)) {
      return { accepted: false, error: false };
    }
    if (status === 'idle') {
      status = 'running';
      startedAtMs = nowMs;
    }
    const target = words[activeIndex];
    const cur = typed[activeIndex];
    if (cur.length >= target.length + MAX_EXTRA_CHARS) {
      return { accepted: false, error: true };
    }
    const isCorrect = cur.length < target.length && ch === target[cur.length];
    typed[activeIndex] = cur + ch;
    if (isCorrect) keystrokes.correct += 1;
    else keystrokes.incorrect += 1;

    // Finish immediately on the exact last char of the last word (story, quotes, and 10s duel rounds)
    if (activeIndex === words.length - 1 && typed[activeIndex] === target) {
      completedWpmChars += target.length + 1;
      activeIndex = words.length;
      elapsedMs = Math.max(1000, Math.round(nowMs - startedAtMs));
      status = 'finished';
      syncTrackProgress();
      const mins = elapsedMs / 60_000;
      wpmSamples.push(Math.round((currentWpmChars() / 5) / mins));
      return { accepted: true, error: false, finished: true };
    }

    syncTrackProgress();
    return { accepted: true, error: !isCorrect };
  }

  function handleSpace(nowMs) {
    if (status !== 'running') return { advanced: false, error: false, finished: false };
    const cur = typed[activeIndex];
    if (cur.length === 0) return { advanced: false, error: false, finished: false };

    const exact = cur === words[activeIndex];
    if (exact) {
      keystrokes.correct += 1;
      completedWpmChars += words[activeIndex].length + 1;
    } else {
      keystrokes.incorrect += 1;
    }
    activeIndex += 1;

    if (activeIndex >= words.length) {
      elapsedMs = Math.max(1000, Math.round(nowMs - startedAtMs));
      status = 'finished';
      syncTrackProgress();
      const mins = elapsedMs / 60_000;
      wpmSamples.push(Math.round((currentWpmChars() / 5) / mins));
      return { advanced: true, error: !exact, finished: true };
    }

    typed[activeIndex] = '';
    syncTrackProgress();
    return { advanced: true, error: !exact, finished: false };
  }

  function canStepBack() {
    for (let i = activeIndex - 1; i >= 0; i -= 1) {
      if (typed[i] !== words[i]) return true;
    }
    return false;
  }

  function handleBackspace() {
    if (status !== 'running') return { changed: false, steppedBack: false };
    const cur = typed[activeIndex];
    if (cur.length > 0) {
      typed[activeIndex] = cur.slice(0, -1);
      syncTrackProgress();
      return { changed: true, steppedBack: false };
    }
    if (canStepBack()) {
      typed.pop();
      activeIndex -= 1;
      if (typed[activeIndex] === words[activeIndex]) {
        completedWpmChars -= words[activeIndex].length + 1;
      }
      return { changed: true, steppedBack: true };
    }
    return { changed: false, steppedBack: false };
  }

  function handleDeleteWord() {
    if (status !== 'running') return { changed: false, steppedBack: false };
    if (typed[activeIndex].length > 0) {
      typed[activeIndex] = '';
      syncTrackProgress();
      return { changed: true, steppedBack: false };
    }
    if (canStepBack()) {
      typed.pop();
      activeIndex -= 1;
      if (typed[activeIndex] === words[activeIndex]) {
        completedWpmChars -= words[activeIndex].length + 1;
      }
      typed[activeIndex] = '';
      return { changed: true, steppedBack: true };
    }
    return { changed: false, steppedBack: false };
  }

  function tick(nowMs) {
    if (status !== 'running') return false;
    elapsedMs = Math.max(0, nowMs - startedAtMs);
    const wholeSec = durationSecs === 0
      ? Math.min(MAX_UNTIMED_SAMPLE_SECS, Math.floor(elapsedMs / 1000))
      : Math.min(durationSecs, Math.floor(elapsedMs / 1000));
    if (lastSampleSec < wholeSec) {
      const wpmChars = currentWpmChars();
      while (lastSampleSec < wholeSec) {
        lastSampleSec += 1;
        const sampleWpm = Math.round((wpmChars / 5) / (lastSampleSec / 60));
        wpmSamples.push(sampleWpm);
      }
    }
    if (durationSecs > 0 && elapsedMs >= durationSecs * 1000) {
      elapsedMs = Math.round(elapsedMs);
      status = 'finished';
      return true;
    }
    return false;
  }

  function getSnapshot(nowMs) {
    const curElapsed = status === 'running' && startedAtMs !== null
      ? Math.max(0, nowMs - startedAtMs)
      : elapsedMs;
    const elapsedSecs = Math.floor(curElapsed / 1000);
    const remainingSecs = durationSecs === 0
      ? elapsedSecs
      : status === 'idle'
        ? durationSecs
        : status === 'finished'
          ? 0
          : Math.ceil(Math.max(0, durationSecs * 1000 - curElapsed) / 1000);
    const wpmChars = currentWpmChars();
    const liveWpm = curElapsed >= 500 ? Math.round((wpmChars / 5) / (curElapsed / 60_000)) : 0;

    return {
      status,
      durationSecs,
      activeIndex,
      typed,
      remainingSecs,
      elapsedSecs,
      liveWpm,
      liveAccuracy: calcAccuracy(keystrokes),
      wpmChars,
      trackChars: maxTrackChars,
      wpmSamples,
    };
  }

  function getSubmission(runId) {
    return {
      run_id: runId,
      completed_words: completedSlice(),
      current_word: currentWord(),
      elapsed_ms: Math.round(elapsedMs),
      keystrokes: { ...keystrokes },
    };
  }

  function getLocalResult() {
    return scoreRun(words, durationSecs, completedSlice(), currentWord(), elapsedMs, keystrokes);
  }

  return {
    startNow,
    handleChar,
    handleSpace,
    handleBackspace,
    handleDeleteWord,
    tick,
    getActiveIndex: () => activeIndex,
    getSnapshot,
    getSubmission,
    getLocalResult,
  };
}
