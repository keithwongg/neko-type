import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  createEngine,
  createInputSync,
  INPUT_SENTINEL,
  normalizeTypingText,
  scoreRun,
  MAX_EXTRA_CHARS,
  STREAK_STEP_WORDS,
  STREAK_MAX_TENTHS,
  streakMultTenths,
  WPM_WINDOW_MS,
  ACC_WINDOW_KEYSTROKES,
  SOULS_IDLE_LIMIT_MS,
} from '../static/js/typing-engine.js';
import { createTypingView } from '../static/js/typing-view.js';

test('starts only on first valid character and guards double-space', () => {
  const eng = createEngine(['cat', 'jump', 'soft'], 30);
  assert.equal(eng.getSnapshot(0).status, 'idle');
  assert.equal(eng.handleSpace(100).advanced, false);
  assert.equal(eng.handleChar(' ', 100).accepted, false);
  assert.equal(eng.getSnapshot(100).status, 'idle');

  assert.deepEqual(eng.handleChar('c', 1000), { accepted: true, error: false });
  assert.equal(eng.getSnapshot(1000).status, 'running');
  assert.equal(eng.handleChar('a', 1100).error, false);
  assert.equal(eng.handleChar('t', 1200).error, false);
  assert.equal(eng.handleSpace(1300).advanced, true);
  // Double-space on empty word must be ignored
  assert.equal(eng.handleSpace(1350).advanced, false);
  assert.equal(eng.getSnapshot(1350).activeIndex, 1);
});

test('backspace locks clean previous words but allows stepping back into errored words', () => {
  const eng = createEngine(['cat', 'jump', 'soft'], 30);
  for (const ch of 'cat') eng.handleChar(ch, 1000);
  eng.handleSpace(1100);
  // Previous word 'cat' was clean -> cannot step back
  assert.deepEqual(eng.handleBackspace(), { changed: false, steppedBack: false });

  // Type errored word 'jamp' and advance
  for (const ch of 'jamp') eng.handleChar(ch, 1200);
  eng.handleSpace(1300);
  assert.equal(eng.getSnapshot(1300).activeIndex, 2);

  // Can step back into errored word 'jamp'
  assert.deepEqual(eng.handleBackspace(), { changed: true, steppedBack: true });
  assert.equal(eng.getSnapshot(1300).activeIndex, 1);

  // Alt/Ctrl+Backspace clears active word in one stroke
  assert.deepEqual(eng.handleDeleteWord(), { changed: true, steppedBack: false });
  assert.equal(eng.getSnapshot(1300).typed[1], '');
});

test('caps extra characters and keeps track progress monotonic on mistakes', () => {
  const eng = createEngine(['cat', 'dog'], 30);
  for (const ch of 'cat') eng.handleChar(ch, 1000);
  const progressBefore = eng.getSnapshot(1000).trackChars;
  assert.equal(progressBefore, 3);

  for (let i = 0; i < MAX_EXTRA_CHARS; i++) {
    assert.equal(eng.handleChar('x', 1050).accepted, true);
  }
  // +11th extra char rejected
  assert.equal(eng.handleChar('x', 1060).accepted, false);
  // Track progress never went backward despite mistake
  assert.equal(eng.getSnapshot(1060).trackChars, 3);
});

test('tick finishes test at duration and matches canonical Rust scoring formula', () => {
  const words = ['cat', 'jump', 'soft', 'warm'];
  const eng = createEngine(words, 30);
  for (const ch of 'cat') eng.handleChar(ch, 1000);
  eng.handleSpace(1500);
  for (const ch of 'jamp') eng.handleChar(ch, 2000);
  eng.handleSpace(2500);
  for (const ch of 'so') eng.handleChar(ch, 3000);
  eng.handleSpace(3500);
  for (const ch of 'wa') eng.handleChar(ch, 4000);

  assert.equal(eng.tick(15_000), false);
  assert.equal(eng.tick(31_000), true);
  assert.equal(eng.getSnapshot(31_000).status, 'finished');
  assert.equal(eng.getSnapshot(31_000).wpmSamples.length, 30);

  const sub = eng.getSubmission('r1');
  assert.deepEqual(sub.completed_words, ['cat', 'jamp', 'so']);
  assert.equal(sub.current_word, 'wa');

  // Verify parity with Rust score_run unit test case
  const res = scoreRun(words, 30, ['cat', 'jamp', 'so'], 'wa', 30_000, { correct: 11, incorrect: 3 });
  assert.deepEqual(res, {
    net_wpm: 2,
    raw_wpm: 6,
    accuracy: 78.6,
    chars: { correct: 10, incorrect: 1, extra: 0, missed: 2 },
    laps: 0.04,
    points_preview: 6,
    streak_bonus_points: 0,
    max_streak_words: 0,
  });

  // Untimed short quote mirrors Rust compute_base_points (1.2 pts/char) with no slow-quote drift
  const shortWords = Array.from({ length: 13 }, () => 'abcdef'); // 13 * 7 = 91 chars incl. spaces
  assert.equal(scoreRun(shortWords, 0, shortWords, '', 12_000, { correct: 91, incorrect: 0 }).points_preview, 109);
  assert.equal(scoreRun(shortWords, 0, shortWords, '', 600_000, { correct: 91, incorrect: 0 }).points_preview, 109);
});

test('startNow begins battle timer immediately without waiting for first keypress', () => {
  const eng = createEngine(['cat', 'jump'], 30);
  assert.equal(eng.startNow(5000), true);
  assert.equal(eng.startNow(5100), false);
  assert.equal(eng.getSnapshot(15_000).status, 'running');
  assert.equal(eng.getSnapshot(15_000).remainingSecs, 20);
  assert.equal(eng.tick(35_000), true);
  assert.equal(eng.getSnapshot(35_000).status, 'finished');
  assert.equal(eng.getLocalResult().net_wpm, 0);
});

test('untimed story passage auto-finishes on final character and never times out', () => {
  const words = ['warm', 'tea', 'cat'];
  const eng = createEngine(words, 0);
  for (const ch of 'warm') eng.handleChar(ch, 1000);
  eng.handleSpace(1500);
  assert.equal(eng.tick(45_000), false);
  for (const ch of 'tea') eng.handleChar(ch, 46_000);
  eng.handleSpace(47_000);
  assert.equal(eng.handleChar('c', 50_000).finished, undefined);
  assert.equal(eng.handleChar('a', 55_000).finished, undefined);
  const last = eng.handleChar('t', 61_000);
  assert.equal(last.finished, true);
  assert.equal(eng.getSnapshot(61_000).status, 'finished');
  const sub = eng.getSubmission('story-1');
  assert.deepEqual(sub.completed_words, words);
  assert.equal(sub.current_word, '');
  assert.equal(sub.elapsed_ms, 60_000);
  assert.equal(eng.getLocalResult().net_wpm, 3); // (5+4+4)/5 = 2.6 -> 3 wpm in 1 min
});

test('smart backspace steps back across correct words to fix an earlier wrong word, then re-locks', () => {
  const eng = createEngine(['Hello,', 'warm', 'tea!'], 0);
  // Word 0 wrong ('Helo,'), Word 1 correct ('warm')
  for (const ch of 'Helo,') eng.handleChar(ch, 1000);
  eng.handleSpace(1100);
  for (const ch of 'warm') eng.handleChar(ch, 1200);
  eng.handleSpace(1300);
  assert.equal(eng.getSnapshot(1300).activeIndex, 2);

  // Even though word 1 ('warm') is correct, word 0 is wrong -> can step back into word 1!
  assert.deepEqual(eng.handleBackspace(), { changed: true, steppedBack: true });
  assert.equal(eng.getSnapshot(1300).activeIndex, 1);
  // Clear word 1 and step back again into word 0!
  assert.deepEqual(eng.handleDeleteWord(), { changed: true, steppedBack: false });
  assert.deepEqual(eng.handleBackspace(), { changed: true, steppedBack: true });
  assert.equal(eng.getSnapshot(1300).activeIndex, 0);

  // Fix word 0 to 'Hello,' and advance through word 1 cleanly
  eng.handleDeleteWord();
  for (const ch of 'Hello,') eng.handleChar(ch, 1500);
  eng.handleSpace(1600);
  for (const ch of 'warm') eng.handleChar(ch, 1700);
  eng.handleSpace(1800);

  // Now all prior words are clean -> backspace locks again
  assert.deepEqual(eng.handleBackspace(), { changed: false, steppedBack: false });
});

test('timed 10s duel short quote auto-finishes on exact final character and scores by elapsed time', () => {
  const words = ['Quiet', 'cats', 'win.'];
  const eng = createEngine(words, 10);
  eng.startNow(1000);
  for (const ch of 'Quiet') eng.handleChar(ch, 1500);
  eng.handleSpace(2000);
  for (const ch of 'cats') eng.handleChar(ch, 3000);
  eng.handleSpace(3500);
  for (const ch of 'win') assert.equal(eng.handleChar(ch, 5000).finished, undefined);
  const last = eng.handleChar('.', 6000);
  assert.equal(last.finished, true);
  assert.equal(eng.getSnapshot(6000).status, 'finished');
  const sub = eng.getSubmission('duel-r1');
  assert.deepEqual(sub.completed_words, words);
  assert.equal(sub.current_word, '');
  assert.equal(sub.elapsed_ms, 5000);
  const res = eng.getLocalResult();
  // (6 + 5 + 5) = 16 chars / 5 = 3.2 words in 5s (1/12 min) -> 38.4 -> 38 WPM, 100% acc
  assert.equal(res.net_wpm, 38);
  assert.equal(res.accuracy, 100);
});

test('mobile IME composition syncs by diff without duplicating chars or mutating input mid-composition', () => {
  // Exact screenshot 2 reproduction: target 'life', Samsung Keyboard composes 'm' -> 'me' -> 'meo' -> 'meow'
  const eng = createEngine(['life', 'magic'], 60);
  const sync = createInputSync();
  assert.equal(sync.reset(eng.getCurrentWord()), ' ');
  sync.setComposing(true);

  for (const [step, raw, expected] of [
    [1, ' m', 'm'],
    [2, ' me', 'me'],
    [3, ' meo', 'meo'],
    [4, ' meow', 'meow'],
  ]) {
    const out = sync.applyInput(eng, raw, { isComposing: true, nowMs: step * 100 });
    assert.equal(eng.getCurrentWord(), expected, `step ${step} must not duplicate prior composed chars`);
    assert.equal(out.syncValue, null, 'must not overwrite inputEl.value mid-composition');
    assert.equal(out.hadError, true);
  }
  assert.equal(eng.getSnapshot(500).typed[0], 'meow'); // 4 chars, 0 extra (NOT 'mmemeomeow')

  // Screenshot 1 alignment check: target 'ready', typing 'meow' marks 'e' at index 1 correct (not shifted)
  const eng2 = createEngine(['ready', 'magic'], 60);
  const sync2 = createInputSync();
  sync2.reset();
  sync2.setComposing(true);
  for (const [i, raw] of [' m', ' me', ' meo', ' meow'].entries()) {
    sync2.applyInput(eng2, raw, { isComposing: true, nowMs: (i + 1) * 100 });
  }
  assert.equal(eng2.getCurrentWord(), 'meow');
  const sub2 = eng2.getSubmission('r2');
  assert.deepEqual(sub2.keystrokes, { correct: 1, incorrect: 3 });
});

test('mobile backspace, swipe-delete, autocorrect, composing space, and smart punctuation stay in sync', () => {
  const eng = createEngine(['jamp', 'ready', "don't", 'cat'], 60);
  const sync = createInputSync();
  sync.reset();

  // Type 'jamx ' (word 0 has error) via Android composing commit + space
  sync.setComposing(true);
  sync.applyInput(eng, ' jamx', { isComposing: true, nowMs: 100 });
  // Space arrives while still composing (anchor tracks committed prefix without mutating DOM)
  const spOut = sync.applyInput(eng, ' jamx r', { isComposing: true, nowMs: 200 });
  assert.equal(spOut.syncValue, null);
  assert.equal(eng.getActiveIndex(), 1);
  assert.equal(eng.getCurrentWord(), 'r');

  // Autocorrect mid-composition: 'r' -> 'rw' (error) -> 'rea'
  const errOut = sync.applyInput(eng, ' jamx rw', { isComposing: true, nowMs: 250 });
  assert.equal(errOut.hadError, true);
  assert.equal(eng.getCurrentWord(), 'rw');
  sync.applyInput(eng, ' jamx rea', { isComposing: true, nowMs: 300 });
  assert.equal(eng.getCurrentWord(), 'rea');

  // Composition ends (Safari/Chrome): flushes and resets input to sentinel + current word
  const endOut = sync.endComposition(eng, ' jamx rea', 310);
  assert.equal(endOut.syncValue, ' rea');
  assert.equal(eng.getCurrentWord(), 'rea');
  // Trailing duplicate input after compositionend is a no-op
  const dupOut = sync.applyInput(eng, ' rea', { isComposing: false, nowMs: 315 });
  assert.equal(dupOut.touched.size, 0);
  assert.equal(dupOut.syncValue, null);

  // Android backspace shrinks ' rea' -> ' re' -> ' r' -> ' ' -> '' (steps back into errored word 0 'jamx')
  sync.applyInput(eng, ' re', { isComposing: false, nowMs: 320 });
  assert.equal(eng.getCurrentWord(), 're');
  // Swipe-delete clears non-empty word + sentinel without stepping back to word 0
  const swipeOut = sync.applyInput(eng, '', { isComposing: false, nowMs: 330 });
  assert.equal(eng.getActiveIndex(), 1);
  assert.equal(eng.getCurrentWord(), '');
  assert.equal(swipeOut.syncValue, ' ');
  // Backspace on already-empty word deletes sentinel -> steps back into errored word 0 ('jamx')
  const backOut = sync.applyInput(eng, '', { isComposing: false, nowMs: 340 });
  assert.equal(eng.getActiveIndex(), 0);
  assert.equal(eng.getCurrentWord(), 'jamx');
  assert.equal(backOut.syncValue, ' jamx');

  // Fix word 0 -> 'jamp ' and word 1 -> 'ready ', then test smart apostrophe + emoji on word 2 ("don't")
  sync.applyInput(eng, ' jamp ', { isComposing: false, nowMs: 400 });
  sync.applyInput(eng, ' ready ', { isComposing: false, nowMs: 500 });
  assert.equal(eng.getActiveIndex(), 2);
  const smartOut = sync.applyInput(eng, ' don\u2019t😻', { isComposing: false, nowMs: 600 });
  assert.equal(eng.getCurrentWord(), "don't");
  assert.equal(smartOut.hadError, false);
  assert.equal(smartOut.syncValue, " don't");

  // Displaced sentinel (cursor at 0 on ' ', user types 'c' -> 'c ' with data 'c') must NOT trigger space
  sync.applyInput(eng, " don't ", { isComposing: false, nowMs: 700 });
  assert.equal(eng.getActiveIndex(), 3);
  const dispOut = sync.applyInput(eng, 'c ', { isComposing: false, data: 'c', nowMs: 800 });
  assert.equal(eng.getActiveIndex(), 3);
  assert.equal(eng.getCurrentWord(), 'c');
  assert.equal(dispOut.syncValue, ' c');
  // Finishing on exact final character while composing clears buffer cleanly
  sync.setComposing(true);
  const finOut = sync.applyInput(eng, ' cat', { isComposing: true, nowMs: 900 });
  assert.equal(finOut.finishedNow, true);
  assert.equal(finOut.syncValue, '');
  assert.equal(eng.getSnapshot(900).status, 'finished');
  assert.equal(normalizeTypingText('\u2018\u2019\u201C\u201D\u2013\u2014\u00A0'), "''\"\"-- ");
  assert.equal(INPUT_SENTINEL, ' ');
});

test('mobile composing backspace across space boundary respects errored vs locked words', () => {
  const eng = createEngine(['cat', 'dog'], 60);
  const sync = createInputSync();
  sync.reset();
  sync.setComposing(true);
  // Word 0 correct ('cat ') -> locked; backspacing past space must NOT re-type 'cat' into word 1
  sync.applyInput(eng, ' cat ', { isComposing: true, nowMs: 100 });
  assert.equal(eng.getActiveIndex(), 1);
  sync.applyInput(eng, ' cat', { isComposing: true, nowMs: 150 });
  assert.equal(eng.getActiveIndex(), 1);
  assert.equal(eng.getCurrentWord(), '');

  // Word 0 errored ('cax ') -> unlocked; backspacing past space steps back cleanly into 'cax'
  const eng2 = createEngine(['cat', 'dog'], 60);
  const sync2 = createInputSync();
  sync2.reset();
  sync2.setComposing(true);
  sync2.applyInput(eng2, ' cax ', { isComposing: true, nowMs: 100 });
  assert.equal(eng2.getActiveIndex(), 1);
  sync2.applyInput(eng2, ' cax', { isComposing: true, nowMs: 150 });
  assert.equal(eng2.getActiveIndex(), 0);
  assert.equal(eng2.getCurrentWord(), 'cax');
  sync2.applyInput(eng2, ' cat', { isComposing: true, nowMs: 200 });
  assert.equal(eng2.getCurrentWord(), 'cat');
});

test('index.html and app.js wire mobile IME-safe input handling', () => {
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="typing-input"[\s\S]*?autocapitalize="none"/);
  const appSrc = fs.readFileSync(new URL('../static/js/app.js', import.meta.url), 'utf8');
  assert.ok(appSrc.includes('createInputSync'), 'app.js must use createInputSync');
  assert.ok(appSrc.includes('e.isComposing || e.keyCode === 229'), 'keydown must defer composing/Android 229 events to input');
  assert.ok(appSrc.includes("addEventListener('compositionstart'") && appSrc.includes("addEventListener('compositionend'"));
});

test('infinite mode never auto-finishes, appends streamed words, finishes on demand, and scales points linearly', () => {
  const eng = createEngine(['cat', 'dog'], 0, { infinite: true });
  let t = 1000;
  for (const ch of 'cat') eng.handleChar(ch, t += 100);
  eng.handleSpace(t += 100);
  for (const ch of 'dog') {
    const res = eng.handleChar(ch, t += 100);
    assert.equal(res.finished, undefined, 'infinite mode must NOT auto-finish on last loaded word');
  }
  assert.equal(eng.getSnapshot(t).status, 'running');
  // Space before extend arrives waits safely without finishing
  assert.deepEqual(eng.handleSpace(t += 100), { advanced: false, error: false, finished: false });

  // Stream next batch -> Space advances seamlessly into appended words
  assert.equal(eng.appendWords(['sun', 'moon']), 4);
  assert.equal(eng.getWordCount(), 4);
  const sp = eng.handleSpace(t += 100);
  assert.equal(sp.advanced, true);
  assert.equal(sp.finished, false);
  for (const ch of 'sun') eng.handleChar(ch, t += 100);
  eng.handleSpace(t += 100);
  for (const ch of 'moon') eng.handleChar(ch, t += 100);

  // User finishes manually at 2 minutes (121_000ms after start at 1100ms)
  assert.equal(eng.finishNow(121_100), true);
  assert.equal(eng.getSnapshot(121_100).status, 'finished');
  assert.equal(eng.finishNow(122_000), false, 'finishNow is idempotent once finished');
  const res = eng.getLocalResult();
  // Exact correct chars: 'cat '(4) + 'dog '(4) + 'sun '(4) + 'moon'(4) = 16 -> round(16 * 1.2) = 19 pts
  assert.equal(res.points_preview, 19);
  assert.equal(res.accuracy, 100);

  // Verify UI & Stealth infinite wiring
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('data-duration="0"'), 'Speed duration bar must include infinite pill');
  assert.ok(html.includes('data-quote-len="infinite"'), 'Chat quote bar must include infinite pill');
  assert.ok(html.includes('id="finish-run-btn"'), 'controls-row must include finish-run-btn');
  assert.ok(
    html.indexOf('id="res-wpm"') < html.indexOf('id="res-time-box"')
    && html.indexOf('id="res-time-box"') < html.indexOf('id="res-acc"'),
    'results hero must place #res-time-box between WPM and ACC',
  );
  const appSrc = fs.readFileSync(new URL('../static/js/app.js', import.meta.url), 'utf8');
  assert.ok(appSrc.includes('/api/runs/extend'), 'app.js must call /api/runs/extend');
  assert.ok(appSrc.includes('endInfiniteRun'), 'app.js must wire endInfiniteRun');
  const stealthSrc = fs.readFileSync(new URL('../static/js/stealth.js', import.meta.url), 'utf8');
  assert.ok(stealthSrc.includes("id: 'speed-inf'"), 'stealth.js must include speed-inf mode');
  const statsSrc = fs.readFileSync(new URL('../static/js/stats.js', import.meta.url), 'utf8');
  assert.ok(statsSrc.includes("r.mode === 'quote_infinite'"), 'stats.js must format quote_infinite runs');
});

test('accuracy streak multiplier banks per-word, resets on typo, caps at 2.0x, and stays disabled in training/battle', () => {
  assert.equal(STREAK_STEP_WORDS, 10);
  assert.equal(STREAK_MAX_TENTHS, 20);
  assert.equal(streakMultTenths(0), 10);
  assert.equal(streakMultTenths(9), 10);
  assert.equal(streakMultTenths(10), 11);
  assert.equal(streakMultTenths(20), 12);
  assert.equal(streakMultTenths(100), 20);
  assert.equal(streakMultTenths(180), 20);

  // Solo run (streakBonus: true): 25 flawless 4-char words -> words 1-10 @1.0x, 11-20 @1.1x, 21-25 @1.2x
  // Mirrors Rust test `accuracy_streak_multiplier_banks_per_word_resets_on_typo_caps_at_2x_and_guards_tampering`
  const words = Array.from({ length: 40 }, () => 'neko');
  const eng = createEngine(words, 60, { streakBonus: true });
  let t = 1000;
  for (let i = 0; i < 25; i++) {
    for (const ch of 'neko') eng.handleChar(ch, t += 40);
    eng.handleSpace(t += 40);
    const snap = eng.getSnapshot(t);
    if (i < 9) assert.equal(snap.streakMultTenths, 10);
    else if (i < 19) assert.equal(snap.streakMultTenths, 11);
    else assert.equal(snap.streakMultTenths, 12);
  }
  // Mid-run snapshot before any typo: 100% acc, 25 clean words -> 1.2x
  assert.equal(eng.getSnapshot(t).liveAccuracy, 100);
  assert.equal(eng.getSnapshot(t).cleanStreak, 25);
  assert.equal(eng.getSnapshot(t).streakMultTenths, 12);

  // Exact Rust parity at 25 flawless 4-char words (50*1.0 + 50*1.1 + 25*1.2 = 135 weighted chars -> 162 pts vs 150 base)
  const midRes = eng.getLocalResult();
  assert.equal(midRes.points_preview, 162);
  assert.equal(midRes.streak_bonus_points, 12);
  assert.equal(midRes.max_streak_words, 25);

  // Typo on word 25 ('nxko', fixed via backspace -> 'neko'): immediately resets live streak to 1.0x,
  // records word 25 in dirty_words, and clamps liveAccuracy strictly below 100% (never green 100%).
  eng.handleChar('n', t += 40);
  eng.handleChar('x', t += 40);
  assert.equal(eng.getSnapshot(t).cleanStreak, 0);
  assert.equal(eng.getSnapshot(t).streakMultTenths, 10);
  assert.ok(eng.getSnapshot(t).liveAccuracy < 100, 'a single typo must never round up to 100%');
  eng.handleBackspace();
  for (const ch of 'eko') eng.handleChar(ch, t += 40);
  eng.handleSpace(t += 40);
  // Fixed dirty word does NOT restart streak
  assert.equal(eng.getSnapshot(t).cleanStreak, 0);
  assert.equal(eng.getSnapshot(t).streakMultTenths, 10);

  // Build a fresh streak: 10 clean words (indices 26..35) -> bumps back to 1.1x; word 36 earns 1.1x
  for (let i = 0; i < 11; i++) {
    for (const ch of 'neko') eng.handleChar(ch, t += 40);
    eng.handleSpace(t += 40);
  }
  assert.equal(eng.getSnapshot(t).cleanStreak, 11);
  assert.equal(eng.getSnapshot(t).streakMultTenths, 11);

  const sub = eng.getSubmission('streak-1');
  assert.deepEqual(sub.dirty_words, [25]);

  // Banked bonus from the first 25-word streak + the new 11th word is preserved after typo!
  const finalRes = eng.getLocalResult();
  assert.equal(finalRes.max_streak_words, 25);
  assert.ok(finalRes.streak_bonus_points >= 10, 'prior banked streak bonus must survive typo reset');
  // Tampered dirty_words=[] with incorrect keystrokes must be rejected (matches Rust anti-tamper guard)
  const tampered = scoreRun(
    words,
    60,
    sub.completed_words,
    sub.current_word,
    30_000,
    sub.keystrokes,
    { streakBonus: true, dirtyWords: [] },
  );
  assert.equal(tampered.streak_bonus_points, 0);
  assert.equal(tampered.max_streak_words, 0);

  // Training / Battle (default streakBonus: false): multiplier stays 1.0x and no streak bonus awarded
  const trainEng = createEngine(words, 60);
  for (let i = 0; i < 25; i++) {
    for (const ch of 'neko') trainEng.handleChar(ch, t += 40);
    trainEng.handleSpace(t += 40);
  }
  assert.equal(trainEng.getSnapshot(t).streakBonusEnabled, false);
  assert.equal(trainEng.getSnapshot(t).streakMultTenths, 10);
  assert.equal(trainEng.getLocalResult().streak_bonus_points, 0);
  assert.equal(trainEng.getLocalResult().points_preview, 150);
});

test('typing-view renders live accuracy color bands, multiplier pill, progressive card aura, and results breakdown', () => {
  function makeClassList() {
    const set = new Set();
    return {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      toggle: (c, force) => (force === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (force ? set.add(c) : set.delete(c))),
      contains: (c) => set.has(c),
    };
  }
  function makeEl() {
    return {
      textContent: '',
      innerHTML: '',
      hidden: false,
      dataset: {},
      style: {},
      offsetWidth: 0,
      classList: makeClassList(),
      replaceChildren(...nodes) { this._children = nodes; },
    };
  }
  const resPointsSub = makeEl();
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: true }) };
  globalThis.document = {
    body: { classList: makeClassList() },
    getElementById: (id) => (id === 'res-points-sub' ? resPointsSub : null),
  };
  try {
    const liveWpmEl = makeEl();
    const liveAccEl = makeEl();
    const liveMultEl = makeEl();
    const typingSectionEl = makeEl();
    const view = createTypingView({
      stageEl: makeEl(),
      wordsInnerEl: makeEl(),
      caretEl: makeEl(),
      focusOverlayEl: makeEl(),
      timerEl: makeEl(),
      timerLabelEl: makeEl(),
      liveWpmEl,
      liveAccEl,
      liveMultEl,
      resultsEl: makeEl(),
      typingSectionEl,
      resWpmEl: makeEl(),
      resAccEl: makeEl(),
      resRawEl: makeEl(),
      resCharsEl: makeEl(),
      resLapsEl: makeEl(),
      resPointsEl: makeEl(),
      resNoteEl: makeEl(),
      resChartEl: makeEl(),
      errorBannerEl: makeEl(),
    });

    const baseSnap = {
      status: 'running',
      durationSecs: 30,
      remainingSecs: 25,
      elapsedSecs: 5,
      liveWpm: 72,
      liveAccuracy: 100,
      totalKeystrokes: 40,
      streakBonusEnabled: true,
      cleanStreak: 0,
      streakMultTenths: 10,
    };

    // Idle before first keystroke: accuracy and multiplier pills stay hidden
    view.updateHud({ ...baseSnap, status: 'idle', totalKeystrokes: 0 });
    assert.equal(liveAccEl.textContent, '');
    assert.equal(liveMultEl.textContent, '');

    // 100% accuracy -> green band, no multiplier yet
    view.updateHud(baseSnap);
    assert.equal(liveAccEl.textContent, '100%');
    assert.equal(liveAccEl.classList.contains('acc-perfect'), true);
    assert.equal(liveMultEl.textContent, '');
    assert.equal(typingSectionEl.dataset.streakTier, undefined); // stays at initial '0'

    // Tier 1 (x1.1), Tier 2 (x1.4), Tier 3 (x1.8)
    view.updateHud({ ...baseSnap, streakMultTenths: 11 });
    assert.equal(liveMultEl.textContent, '×1.1');
    assert.equal(liveMultEl.dataset.tier, '1');
    assert.equal(liveMultEl.classList.contains('is-pop'), true);
    assert.equal(typingSectionEl.dataset.streakTier, '1');

    view.updateHud({ ...baseSnap, streakMultTenths: 14 });
    assert.equal(liveMultEl.textContent, '×1.4');
    assert.equal(liveMultEl.dataset.tier, '2');
    assert.equal(typingSectionEl.dataset.streakTier, '2');

    view.updateHud({ ...baseSnap, streakMultTenths: 18 });
    assert.equal(liveMultEl.textContent, '×1.8');
    assert.equal(liveMultEl.dataset.tier, '3');
    assert.equal(typingSectionEl.dataset.streakTier, '3');

    // Yellow accuracy band (70% - 99.9%) + typo resets multiplier pill and card aura cleanly
    view.updateHud({ ...baseSnap, liveAccuracy: 94.5, streakMultTenths: 10 });
    assert.equal(liveAccEl.textContent, '94.5%');
    assert.equal(liveAccEl.classList.contains('acc-warn'), true);
    assert.equal(liveAccEl.classList.contains('acc-perfect'), false);
    assert.equal(liveMultEl.textContent, '');
    assert.equal(liveMultEl.dataset.tier, undefined);
    assert.equal(typingSectionEl.dataset.streakTier, '0');

    // Boundary check: 70.0% is still yellow, 69.9% switches to red
    view.updateHud({ ...baseSnap, liveAccuracy: 70.0, streakMultTenths: 10 });
    assert.equal(liveAccEl.classList.contains('acc-warn'), true);
    view.updateHud({ ...baseSnap, liveAccuracy: 69.9, streakMultTenths: 10 });
    assert.equal(liveAccEl.textContent, '69.9%');
    assert.equal(liveAccEl.classList.contains('acc-low'), true);

    // Training / Battle (streakBonusEnabled: false): still shows accuracy pill, suppresses multiplier & aura
    view.updateHud({ ...baseSnap, liveAccuracy: 100, streakBonusEnabled: false, streakMultTenths: 15 });
    assert.equal(liveAccEl.textContent, '100%');
    assert.equal(liveAccEl.classList.contains('acc-perfect'), true);
    assert.equal(liveMultEl.textContent, '');
    assert.equal(typingSectionEl.dataset.streakTier, '0');

    // Results screen clears aura and reports '+N accuracy' breakdown
    view.updateHud({ ...baseSnap, streakMultTenths: 15 });
    assert.equal(typingSectionEl.dataset.streakTier, '2');
    view.showResults({
      net_wpm: 80,
      raw_wpm: 82,
      accuracy: 98.5,
      chars: { correct: 120, incorrect: 1, extra: 0, missed: 0 },
      laps: 0.8,
      points_awarded: 160,
      streak_bonus_points: 12,
    }, [70, 80]);
    assert.equal(typingSectionEl.dataset.streakTier, '0');
    assert.ok(resPointsSub._children.includes('+12 accuracy'));
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }

  // Static DOM / wiring checks across index.html, app.js, and styles.css
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="live-acc"') && html.includes('id="live-mult"'));
  assert.match(html, /id="live-mult"[^>]*data-tooltip="[^"]*100% accuracy/i);
  const appSrc = fs.readFileSync(new URL('../static/js/app.js', import.meta.url), 'utf8');
  assert.ok(appSrc.includes("liveAccEl: document.getElementById('live-acc')"));
  assert.ok(appSrc.includes("liveMultEl: document.getElementById('live-mult')"));
  assert.equal((appSrc.match(/streakBonus:\s*true/g) || []).length, 4, 'Solo Speed, Chat, Journey, and Souls-like must enable streakBonus (excluding Train/Battle)');
  const css = fs.readFileSync(new URL('../static/styles.css', import.meta.url), 'utf8');
  for (const sel of [
    '.typing-card[data-streak-tier="1"]',
    '.typing-card[data-streak-tier="2"]',
    '.typing-card[data-streak-tier="3"]',
    '.hud-mult[data-tooltip]::after',
    '.hud-mult[data-tier="1"]',
    '.hud-acc.acc-perfect',
    '.hud-acc.acc-warn',
    '.hud-acc.acc-low',
  ]) {
    assert.ok(css.includes(sel), `styles.css must style ${sel}`);
  }
  assert.match(css, /\.typing-card\[data-streak-tier="1"\][\s\S]*?conic-gradient\(from var\(--rainbow-angle\)/);
  assert.match(css, /\.hud-mult\[data-tier="1"\][\s\S]*?conic-gradient\(from var\(--rainbow-angle\)/);
});

test('liveWpm and liveAccuracy track rolling current pace and recent accuracy while final result stays overall', () => {
  assert.equal(WPM_WINDOW_MS, 5000);
  assert.equal(ACC_WINDOW_KEYSTROKES, 30);

  // 1) Rolling WPM: type slowly (~36 WPM) for 5s, then burst (~120 WPM) for 5s, then pause 5s
  const words = Array.from({ length: 60 }, () => 'neko');
  const eng = createEngine(words, 60, { streakBonus: true });
  let t = 1000;
  // 3 words of 'neko ' (15 chars) across 5000ms -> 36 WPM
  for (let w = 0; w < 3; w++) {
    for (const ch of 'neko') { eng.handleChar(ch, t); t += 333; }
    eng.handleSpace(t); t += 334;
  }
  const slowSnap = eng.getSnapshot(6000);
  assert.equal(slowSnap.liveWpm, 36);

  // Burst 10 words of 'neko ' (50 chars) across 5000ms (t = 6100..11000) -> 120 WPM current, ~78 WPM overall
  t = 6100;
  for (let w = 0; w < 10; w++) {
    for (const ch of 'neko') { eng.handleChar(ch, t); t += 100; }
    eng.handleSpace(t); t += 100;
  }
  const burstSnap = eng.getSnapshot(11_000);
  assert.equal(burstSnap.liveWpm, 120, 'rolling current WPM must reflect the recent 5s burst, not cumulative average');

  // Pause 5 full seconds (11000 -> 16000) -> current WPM drops cleanly to 0 while overall result keeps full run
  assert.equal(eng.getSnapshot(16_000).liveWpm, 0);
  assert.equal(eng.getLocalResult().net_wpm > 0, true);

  // 2) Rolling Accuracy: early typos recover to 100% after 30 clean keystrokes, then recent typos drop immediately
  const engAcc = createEngine(words, 60, { streakBonus: true });
  let ta = 1000;
  // Make 3 typos on word 0 ('xxx' + backspace x3 -> 'neko ')
  for (const ch of 'xxx') engAcc.handleChar(ch, ta += 100);
  for (let i = 0; i < 3; i++) engAcc.handleBackspace();
  for (const ch of 'neko') engAcc.handleChar(ch, ta += 100);
  engAcc.handleSpace(ta += 100);
  assert.equal(engAcc.getSnapshot(ta).liveAccuracy, 62.5); // 5/8 recent keystrokes

  // Type 5 clean words (25 chars, total 33 keystrokes -> 2 typos evicted, 1 still in window? Wait: 5+25=30 clean after the 3 typos!)
  for (let w = 0; w < 5; w++) {
    for (const ch of 'neko') engAcc.handleChar(ch, ta += 100);
    engAcc.handleSpace(ta += 100);
  }
  // Last 30 keystrokes are all clean -> current accuracy recovers to 100%, while overall run accuracy stays < 100%
  assert.equal(engAcc.getSnapshot(ta).liveAccuracy, 100);
  assert.ok(engAcc.getLocalResult().accuracy < 100, 'overall result accuracy must still include the earlier typos');

  // Now mash 10 typos right away -> current accuracy drops immediately to 66.7% (red band), even after a clean streak
  for (let i = 0; i < 10; i++) engAcc.handleChar('z', ta += 50);
  assert.equal(engAcc.getSnapshot(ta).liveAccuracy, 66.7);
});

test('souls-like mode ends immediately on typo or 5s idle, clamps idle duration, enforces 15s/20wpm, and wires leaderboard UI', () => {
  assert.equal(SOULS_IDLE_LIMIT_MS, 5000);
  const words = Array.from({ length: 40 }, () => 'neko');

  // 1) Typo ends immediately with clean submission, backspace is blocked, <15s gets 0 points
  const eng = createEngine(words, 0, { infinite: true, streakBonus: true, soulsLike: true });
  let t = 1000;
  for (const ch of 'neko') eng.handleChar(ch, t += 150);
  assert.deepEqual(eng.handleBackspace(), { changed: false, steppedBack: false });
  eng.handleSpace(t += 150);
  eng.handleChar('n', t += 150);
  const fatal = eng.handleChar('x', t += 150);
  assert.equal(fatal.finished, true);
  assert.equal(fatal.failReason, 'typo');
  assert.equal(eng.getSnapshot(t).status, 'finished');
  assert.equal(eng.getSnapshot(t).failReason, 'typo');
  const sub = eng.getSubmission('sl-1');
  assert.deepEqual(sub.completed_words, ['neko']);
  assert.equal(sub.current_word, 'n');
  assert.equal(sub.keystrokes.incorrect, 0);
  assert.deepEqual(sub.dirty_words, []);
  assert.equal(eng.getLocalResult().points_preview, 0, 'under 15s souls-like run earns 0 points');

  // 2) Premature Space on incomplete word ends immediately via mobile inputSync too
  const engSp = createEngine(words, 0, { infinite: true, streakBonus: true, soulsLike: true });
  const sync = createInputSync();
  sync.reset();
  const spOut = sync.applyInput(engSp, ' ne ', { isComposing: false, nowMs: 1000 });
  assert.equal(spOut.finishedNow, true);
  assert.equal(spOut.hadError, true);
  assert.equal(engSp.getSnapshot(1000).failReason, 'typo');

  // 3) 5s idle death timer freezes duration at last active keystroke (no +5s AFK padding) & 15s+ @ >=20 WPM scores streak points
  const engIdle = createEngine(words, 0, { infinite: true, streakBonus: true, soulsLike: true });
  let ti = 1000;
  // Type 20 clean words across 20s (t = 1000..21000, ~60 WPM)
  for (let w = 0; w < 20; w++) {
    for (const ch of 'neko') engIdle.handleChar(ch, ti += 200);
    engIdle.handleSpace(ti += 200);
  }
  const lastActive = ti; // 21000 -> 20s survived
  assert.equal(engIdle.tick(lastActive + 3000), false);
  assert.equal(engIdle.getSnapshot(lastActive + 3000).idleMs, 3000);
  assert.equal(engIdle.getSnapshot(lastActive + 3000).idleRemainingMs, 2000);
  assert.equal(engIdle.tick(lastActive + 5000), true);
  assert.equal(engIdle.getSnapshot(lastActive + 5000).failReason, 'idle');
  const idleSub = engIdle.getSubmission('sl-2');
  assert.equal(idleSub.elapsed_ms, lastActive - 1200, 'idle death must freeze at last active keystroke, not +5s later');
  const idleRes = engIdle.getLocalResult();
  assert.ok(idleRes.points_preview > 0 && idleRes.streak_bonus_points > 0, '15s+ >=20 WPM souls-like run awards streak-boosted points');

  // 4) HUD idle warning pill + 'survived' timer label + Leaderboard & HTML wiring
  const makeEl = () => ({ textContent: '', innerHTML: '', hidden: false, dataset: {}, style: {}, offsetWidth: 0, classList: { add() {}, remove() {}, toggle() {} }, replaceChildren() {} });
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: true }) };
  globalThis.document = { body: { classList: { toggle() {}, remove() {} } }, getElementById: () => null };
  try {
    const timerLabelEl = makeEl();
    const liveIdleEl = makeEl();
    const view = createTypingView({
      stageEl: makeEl(), wordsInnerEl: makeEl(), caretEl: makeEl(), focusOverlayEl: makeEl(),
      timerEl: makeEl(), timerLabelEl, liveWpmEl: makeEl(), liveAccEl: makeEl(), liveMultEl: makeEl(), liveIdleEl,
      resultsEl: makeEl(), typingSectionEl: makeEl(), resWpmEl: makeEl(), resAccEl: makeEl(), resRawEl: makeEl(),
      resCharsEl: makeEl(), resLapsEl: makeEl(), resPointsEl: makeEl(), resNoteEl: makeEl(), resChartEl: makeEl(), errorBannerEl: makeEl(),
    });
    view.updateHud({ status: 'running', durationSecs: 0, elapsedSecs: 10, remainingSecs: 10, liveWpm: 60, liveAccuracy: 100, totalKeystrokes: 50, soulsLike: true, idleMs: 3200, idleRemainingMs: 1800, streakBonusEnabled: true, streakMultTenths: 11 });
    assert.equal(timerLabelEl.textContent, 'survived');
    assert.equal(liveIdleEl.textContent, 'idle 2s');
    view.updateHud({ status: 'running', durationSecs: 0, elapsedSecs: 11, remainingSecs: 11, liveWpm: 60, liveAccuracy: 100, totalKeystrokes: 55, soulsLike: true, idleMs: 400, idleRemainingMs: 4600, streakBonusEnabled: true, streakMultTenths: 11 });
    assert.equal(liveIdleEl.textContent, '');
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }

  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('data-lb-metric="souls_like"'), 'Leaderboard must include souls like metric pill');
  assert.ok(html.includes('id="live-idle"'), 'HUD must include #live-idle warning pill');
  assert.ok(html.includes('id="souls-stage-wrap"') && html.includes('id="souls-canvas"'), 'Souls-like must render its dedicated sword-parry stage');
  const lbSrc = fs.readFileSync(new URL('../static/js/leaderboard.js', import.meta.url), 'utf8');
  assert.ok(lbSrc.includes("metric === 'souls_like'"), 'leaderboard.js must format souls_like durations');
  const statsSrc = fs.readFileSync(new URL('../static/js/stats.js', import.meta.url), 'utf8');
  assert.ok(statsSrc.includes("r.mode === 'souls_like'"), 'stats.js must format souls_like history rows');
  const appSrc = fs.readFileSync(new URL('../static/js/app.js', import.meta.url), 'utf8');
  assert.ok(appSrc.includes('createSoulsScene') && appSrc.includes('soulsScene.parry()') && appSrc.includes('soulsScene.iaiSlash(') && appSrc.includes('soulsScene.fail('));
});

test('souls-scene renders ruins duel arena, parries on each keystroke, triggers Iai slash on multiplier step-up, and shows guard-break / stall defeat', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancel = globalThis.cancelAnimationFrame;
  let fillCalls = 0;
  const callouts = [];
  const makeCtx = () => ({
    imageSmoothingEnabled: true,
    fillStyle: '#000',
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
    clearRect() {},
    fillRect() { fillCalls += 1; },
    fillText(txt) { callouts.push(txt); },
    drawImage() { fillCalls += 1; },
  });
  const makeCanvas = () => ({ width: 0, height: 0, getContext: () => makeCtx() });
  globalThis.document = {
    createElement: () => makeCanvas(),
    hidden: false,
    addEventListener() {},
  };
  globalThis.window = { matchMedia: () => ({ matches: false }) };
  let rafCb = null;
  globalThis.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
  globalThis.cancelAnimationFrame = () => { rafCb = null; };
  try {
    const { createSoulsScene } = await import('../static/js/souls-scene.js');
    const canvas = makeCanvas();
    const badge = { textContent: '' };
    const scene = createSoulsScene(canvas, badge);
    assert.equal(canvas.width, 360);
    assert.equal(canvas.height, 96);
    assert.ok(fillCalls > 20, 'initial ruins backdrop + two cats should draw');
    assert.match(badge.textContent, /PARRIES 0$/);

    scene.start();
    scene.parry();
    scene.parry();
    assert.equal(scene.getParryCount(), 2);
    assert.match(badge.textContent, /PARRIES 2$/);
    if (rafCb) rafCb(100);
    if (rafCb) rafCb(150);

    // Every +0.1x multiplier increase triggers the Iai dash-through slash animation
    scene.iaiSlash(11);
    assert.equal(scene.isIaiActive(), true);
    assert.equal(scene.getParryCount(), 3);
    // Advance 18 frames at 50ms (0.90s > 0.78s IAI_DURATION) through dash -> Iai cut -> return arc
    for (let f = 1; f <= 18; f++) {
      if (rafCb) rafCb(150 + f * 50);
    }
    assert.ok(callouts.includes('IAI! ×1.1'), 'Iai slash must render ×1.1 callout');
    assert.equal(scene.isIaiActive(), false, 'Iai animation settles cleanly back to normal parrying');

    scene.setIdleThreat(0.8);
    if (rafCb) rafCb(1200);

    scene.fail('typo');
    assert.equal(scene.isFailed(), true);
    assert.match(badge.textContent, /GUARD BROKEN$/);
    // Further parry/iai calls after guard break must be ignored
    scene.parry();
    scene.iaiSlash(12);
    assert.equal(scene.getParryCount(), 3);

    scene.reset();
    assert.equal(scene.isFailed(), false);
    assert.equal(scene.getParryCount(), 0);
    assert.match(badge.textContent, /PARRIES 0$/);

    scene.fail('idle');
    assert.match(badge.textContent, /STALLED OUT$/);
    scene.stop();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancel;
  }
});

test('passive bigram telemetry tracks hits, misses, clamps pauses, and resets cleanly', () => {
  // Basic within-word hits + no cross-word pair
  const e1 = createEngine(['cat', 'dog'], 30);
  e1.handleChar('c', 1000);
  e1.handleChar('a', 1120);
  e1.handleChar('t', 1270);
  e1.handleSpace(1350);
  e1.handleChar('d', 1500);
  e1.handleChar('o', 9500); // 8000ms pause -> clamped to 2000ms
  e1.handleChar('g', 9505); // 5ms -> clamped to 20ms
  assert.deepEqual(e1.getPairStats(), {
    ca: [1, 0, 120],
    at: [1, 0, 150],
    do: [1, 0, 2000],
    og: [1, 0, 20],
  });
  assert.equal(e1.getPairStats().td, undefined, 'Space must not create cross-word pair');
  assert.deepEqual(e1.getSubmission('run-1').pair_stats, e1.getPairStats());

  // Uppercase lowercases cleanly; punctuation resets prevCorrectChar
  const e2 = createEngine(['The', "it's"], 30);
  e2.handleChar('T', 100);
  e2.handleChar('h', 210);
  e2.handleChar('e', 330);
  e2.handleSpace(400);
  e2.handleChar('i', 500);
  e2.handleChar('t', 600);
  e2.handleChar("'", 700);
  e2.handleChar('s', 800);
  assert.deepEqual(e2.getPairStats(), {
    th: [1, 0, 110],
    he: [1, 0, 120],
    it: [1, 0, 100],
  });
  assert.equal(e2.getPairStats().ts, undefined, 'Punctuation must reset prevCorrectChar');

  // Review Focus #4: typo records miss on expected pair & resets prevCorrectChar; backspace/deleteWord reset
  const e3 = createEngine(['cat', 'bar'], 30);
  e3.handleChar('c', 100);
  e3.handleChar('x', 220); // miss on 'ca'
  e3.handleChar('t', 320); // recovery keystroke must NOT record 'at' or 'xt'
  e3.handleBackspace();
  e3.handleBackspace();
  e3.handleChar('a', 450); // after backspace prevCorrectChar is null -> no 'ca' hit
  e3.handleChar('t', 550); // 'a' was correct so 'at' records hit
  e3.handleDeleteWord();
  e3.handleChar('c', 700);
  assert.deepEqual(e3.getPairStats(), {
    ca: [0, 1, 0],
    at: [1, 0, 100],
  });

  // Souls-like instant fail on typo still captures the missed pair
  const e4 = createEngine(['cat', 'dog'], 0, { infinite: true, soulsLike: true });
  e4.handleChar('c', 100);
  const res = e4.handleChar('x', 240);
  assert.equal(res.finished, true);
  assert.equal(res.failReason, 'typo');
  assert.deepEqual(e4.getPairStats(), { ca: [0, 1, 0] });
  assert.deepEqual(e4.getSubmission('souls-1').pair_stats, { ca: [0, 1, 0] });
});
