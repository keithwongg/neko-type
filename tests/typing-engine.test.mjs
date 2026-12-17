import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, scoreRun, MAX_EXTRA_CHARS } from '../static/js/typing-engine.js';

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
