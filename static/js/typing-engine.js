export const MAX_EXTRA_CHARS = 10;
export const LAP_CHARS = 150;
export const INPUT_SENTINEL = ' ';
export const STREAK_STEP_WORDS = 10;
export const STREAK_MAX_TENTHS = 20;
const MAX_UNTIMED_SAMPLE_SECS = 600;

export function streakMultTenths(cleanStreak) {
  return Math.min(STREAK_MAX_TENTHS, 10 + Math.floor(Math.max(0, cleanStreak) / STREAK_STEP_WORDS));
}

const PRINTABLE_ASCII_RE = /^[!-~]$/;
const SMART_PUNCT_RE = /[\u2018\u2019\u2032\u201C\u201D\u2033\u2013\u2014\u00A0]/g;
const SMART_PUNCT_MAP = {
  '\u2018': "'",
  '\u2019': "'",
  '\u2032': "'",
  '\u201C': '"',
  '\u201D': '"',
  '\u2033': '"',
  '\u2013': '-',
  '\u2014': '-',
  '\u00A0': ' ',
};

export function normalizeTypingText(raw) {
  return String(raw ?? '').replace(SMART_PUNCT_RE, (ch) => SMART_PUNCT_MAP[ch]);
}

function calcAccuracy(keystrokes) {
  const totalKs = keystrokes.correct + keystrokes.incorrect;
  if (totalKs === 0) return 0;
  const raw = Math.round((keystrokes.correct / totalKs) * 1000) / 10;
  return keystrokes.incorrect > 0 ? Math.min(99.9, raw) : raw;
}

// Mirrors src/runs.rs::score_run_full so local fallback matches canonical server scores.
export function scoreRun(
  targetWords,
  durationSecs,
  completedWords,
  currentWord,
  elapsedMs,
  keystrokes,
  { streakBonus = false, dirtyWords = [] } = {},
) {
  const chars = { correct: 0, incorrect: 0, extra: 0, missed: 0 };
  const dirtySet = new Set(dirtyWords);
  let wpmCorrectChars = 0;
  let weightedCharsTenths = 0;
  let cleanStreak = 0;
  let maxStreakWords = 0;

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
    if (typed === target) {
      const wordChars = target.length + 1;
      wpmCorrectChars += wordChars;
      if (dirtySet.has(i)) {
        cleanStreak = 0;
        weightedCharsTenths += wordChars * 10;
      } else {
        weightedCharsTenths += wordChars * streakMultTenths(cleanStreak);
        cleanStreak += 1;
        if (cleanStreak > maxStreakWords) maxStreakWords = cleanStreak;
      }
    } else {
      dirtySet.add(i);
      cleanStreak = 0;
    }
  }

  if (currentWord && completedWords.length < targetWords.length) {
    const curIdx = completedWords.length;
    const target = targetWords[curIdx];
    const common = Math.min(target.length, currentWord.length);
    for (let j = 0; j < common; j++) {
      if (target[j] === currentWord[j]) chars.correct += 1;
      else chars.incorrect += 1;
    }
    if (currentWord.length > target.length) chars.extra += currentWord.length - target.length;
    if (target.startsWith(currentWord)) {
      wpmCorrectChars += currentWord.length;
      const mult = dirtySet.has(curIdx) ? 10 : streakMultTenths(cleanStreak);
      weightedCharsTenths += currentWord.length * mult;
    } else {
      dirtySet.add(curIdx);
    }
  }

  const finishedEarly = durationSecs === 0 || completedWords.length === targetWords.length;
  const minutes = finishedEarly ? Math.max(1000, elapsedMs) / 60_000 : durationSecs / 60;
  const netWpm = Math.round((wpmCorrectChars / 5) / minutes);
  const totalKs = keystrokes.correct + keystrokes.incorrect;
  const rawWpm = Math.round((totalKs / 5) / minutes);
  const hasErrors = chars.incorrect > 0 || chars.extra > 0 || chars.missed > 0 || keystrokes.incorrect > 0;
  const rawAcc = totalKs === 0 ? 0 : Math.round((keystrokes.correct / totalKs) * 1000) / 10;
  const accuracy = hasErrors ? Math.min(99.9, rawAcc) : rawAcc;
  const laps = Math.round((wpmCorrectChars / LAP_CHARS) * 100) / 100;
  const basePoints = netWpm === 0 || accuracy < 50
    ? 0
    : Math.max(1, Math.round(wpmCorrectChars * 1.2 * (accuracy / 100)));
  const streakValid = streakBonus && (keystrokes.incorrect === 0 || dirtySet.size > 0);
  const weightedPoints = !streakValid || netWpm === 0 || accuracy < 50 || weightedCharsTenths === 0
    ? basePoints
    : Math.max(basePoints, Math.round((weightedCharsTenths / 10) * 1.2 * (accuracy / 100)));
  const streakBonusPoints = Math.max(0, weightedPoints - basePoints);

  return {
    net_wpm: netWpm,
    raw_wpm: rawWpm,
    accuracy,
    chars,
    laps,
    points_preview: weightedPoints,
    streak_bonus_points: streakBonusPoints,
    max_streak_words: streakValid ? maxStreakWords : 0,
  };
}

export function createEngine(initialWords, durationSecs, { infinite = false, streakBonus = false } = {}) {
  const words = Array.from(initialWords);
  let status = 'idle';
  let activeIndex = 0;
  const typed = [''];
  const dirtyWords = new Set();
  let cleanStreak = 0;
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

  function recomputeLiveStreak() {
    if (dirtyWords.has(activeIndex)) {
      cleanStreak = 0;
      return;
    }
    let s = 0;
    for (let i = activeIndex - 1; i >= 0; i -= 1) {
      if (typed[i] === words[i] && !dirtyWords.has(i)) s += 1;
      else break;
    }
    cleanStreak = s;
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
      dirtyWords.add(activeIndex);
      cleanStreak = 0;
      return { accepted: false, error: true };
    }
    const isCorrect = cur.length < target.length && ch === target[cur.length];
    typed[activeIndex] = cur + ch;
    if (isCorrect) {
      keystrokes.correct += 1;
    } else {
      keystrokes.incorrect += 1;
      dirtyWords.add(activeIndex);
      cleanStreak = 0;
    }

    // Finish immediately on the exact last char of the last word (story, quotes, and 10s duel rounds)
    if (!infinite && activeIndex === words.length - 1 && typed[activeIndex] === target) {
      completedWpmChars += target.length + 1;
      if (!dirtyWords.has(activeIndex)) cleanStreak += 1;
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
    if (infinite && activeIndex + 1 >= words.length) {
      return { advanced: false, error: false, finished: false };
    }

    const exact = cur === words[activeIndex];
    if (exact) {
      keystrokes.correct += 1;
      completedWpmChars += words[activeIndex].length + 1;
      if (dirtyWords.has(activeIndex)) cleanStreak = 0;
      else cleanStreak += 1;
    } else {
      keystrokes.incorrect += 1;
      dirtyWords.add(activeIndex);
      cleanStreak = 0;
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
      recomputeLiveStreak();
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
      recomputeLiveStreak();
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

  function appendWords(moreWords) {
    if (status === 'finished' || !Array.isArray(moreWords) || moreWords.length === 0) return words.length;
    for (const w of moreWords) {
      if (typeof w === 'string' && w.length > 0) words.push(w);
    }
    return words.length;
  }

  function finishNow(nowMs) {
    if (status !== 'running') return false;
    elapsedMs = Math.max(1000, Math.round(nowMs - startedAtMs));
    status = 'finished';
    syncTrackProgress();
    const mins = elapsedMs / 60_000;
    wpmSamples.push(Math.round((currentWpmChars() / 5) / mins));
    return true;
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
      infinite,
      activeIndex,
      typed,
      remainingSecs,
      elapsedSecs,
      liveWpm,
      liveAccuracy: calcAccuracy(keystrokes),
      totalKeystrokes: keystrokes.correct + keystrokes.incorrect,
      streakBonusEnabled: streakBonus,
      cleanStreak,
      streakMultTenths: streakBonus ? streakMultTenths(cleanStreak) : 10,
      wpmChars,
      trackChars: maxTrackChars,
      wpmSamples,
    };
  }

  function getSubmission(runId) {
    const dirtyList = [];
    for (const idx of dirtyWords) {
      if (idx <= activeIndex) dirtyList.push(idx);
    }
    dirtyList.sort((a, b) => a - b);
    return {
      run_id: runId,
      completed_words: completedSlice(),
      current_word: currentWord(),
      elapsed_ms: Math.round(elapsedMs),
      keystrokes: { ...keystrokes },
      dirty_words: dirtyList,
    };
  }

  function getLocalResult() {
    return scoreRun(words, durationSecs, completedSlice(), currentWord(), elapsedMs, keystrokes, {
      streakBonus,
      dirtyWords: Array.from(dirtyWords),
    });
  }

  return {
    startNow,
    handleChar,
    handleSpace,
    handleBackspace,
    handleDeleteWord,
    tick,
    appendWords,
    finishNow,
    getActiveIndex: () => activeIndex,
    getWordCount: () => words.length,
    getCurrentWord: currentWord,
    getSnapshot,
    getSubmission,
    getLocalResult,
  };
}

export function createInputSync() {
  let anchor = INPUT_SENTINEL;
  let composing = false;

  function reset(curWord = '') {
    anchor = INPUT_SENTINEL;
    composing = false;
    return INPUT_SENTINEL + curWord;
  }

  function applyInput(engine, rawValue, { isComposing = false, data = null, nowMs = 0 } = {}) {
    const inComp = Boolean(isComposing || composing);
    const touched = new Set();
    let hadError = false;
    let finishedNow = false;

    if (rawValue === '') {
      const prevIdx = engine.getActiveIndex();
      const cur = engine.getCurrentWord();
      const res = cur.length > 0 ? engine.handleDeleteWord() : engine.handleBackspace();
      if (res.changed) {
        touched.add(prevIdx);
        touched.add(engine.getActiveIndex());
      }
      anchor = INPUT_SENTINEL;
      composing = false;
      return {
        touched,
        hadError,
        finishedNow,
        syncValue: INPUT_SENTINEL + engine.getCurrentWord(),
      };
    }

    const normalized = normalizeTypingText(rawValue);
    let body;
    let matchedAnchor = false;
    if (anchor && normalized.startsWith(anchor)) {
      body = normalized.slice(anchor.length);
      matchedAnchor = true;
    } else if (!anchor) {
      body = normalized;
      matchedAnchor = true;
    } else if (anchor.length > 1 && anchor.startsWith(normalized)) {
      const prevIdx = engine.getActiveIndex();
      if (engine.getCurrentWord().length > 0) {
        const del = engine.handleDeleteWord();
        if (del.changed) touched.add(prevIdx);
      }
      const back = engine.handleBackspace();
      if (back.changed) {
        touched.add(prevIdx);
        touched.add(engine.getActiveIndex());
      }
      if (back.steppedBack) {
        const prevSpace = normalized.lastIndexOf(' ');
        anchor = prevSpace >= 0 ? normalized.slice(0, prevSpace + 1) : '';
        body = normalized.slice(anchor.length);
      } else {
        anchor = normalized;
        body = '';
      }
      matchedAnchor = true;
    } else if (
      anchor === INPUT_SENTINEL
      && normalized.endsWith(INPUT_SENTINEL)
      && typeof data === 'string'
      && !normalizeTypingText(data).endsWith(' ')
    ) {
      body = normalized.slice(0, -1);
    } else {
      body = normalized;
    }

    function syncWord(partRaw) {
      let desired = '';
      for (const ch of partRaw) {
        if (PRINTABLE_ASCII_RE.test(ch)) desired += ch;
      }
      const curWord = engine.getCurrentWord();
      let p = 0;
      const limit = Math.min(curWord.length, desired.length);
      while (p < limit && curWord[p] === desired[p]) p += 1;

      const idx = engine.getActiveIndex();
      for (let k = curWord.length; k > p; k -= 1) {
        const res = engine.handleBackspace();
        if (res.changed) touched.add(idx);
      }
      for (let k = p; k < desired.length; k += 1) {
        const res = engine.handleChar(desired[k], nowMs);
        if (res.accepted) touched.add(idx);
        if (res.error) hadError = true;
        if (res.finished) {
          finishedNow = true;
          break;
        }
      }
    }

    const parts = body.split(' ');
    syncWord(parts[0]);
    for (let s = 1; s < parts.length && !finishedNow; s += 1) {
      const spIdx = engine.getActiveIndex();
      const sp = engine.handleSpace(nowMs);
      if (sp.advanced) {
        touched.add(spIdx);
        touched.add(spIdx + 1);
        if (sp.error) hadError = true;
        if (sp.finished) {
          finishedNow = true;
          break;
        }
      }
      if (parts[s]) syncWord(parts[s]);
    }

    let syncValue = null;
    if (finishedNow) {
      anchor = INPUT_SENTINEL;
      composing = false;
      syncValue = '';
    } else if (inComp) {
      if (parts.length > 1) {
        anchor = normalized.slice(0, normalized.lastIndexOf(' ') + 1);
      } else if (!matchedAnchor) {
        anchor = '';
      }
    } else {
      anchor = INPUT_SENTINEL;
      const desiredVal = INPUT_SENTINEL + engine.getCurrentWord();
      syncValue = rawValue === desiredVal ? null : desiredVal;
    }

    return { touched, hadError, finishedNow, syncValue };
  }

  function endComposition(engine, rawValue, nowMs = 0) {
    composing = false;
    return applyInput(engine, rawValue, { isComposing: false, nowMs });
  }

  return {
    reset,
    isComposing: () => composing,
    setComposing: (flag) => { composing = Boolean(flag); },
    applyInput,
    endComposition,
  };
}
