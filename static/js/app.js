import { createEngine } from './typing-engine.js';
import { createTypingView } from './typing-view.js';
import { createTrainingTrack } from './training-track.js';
import { createJourneyScene, THEME_COLORS } from './journey-scene.js';
import { createBongoCat, hydrateCatalogCats, hydrateProfileOutfits, renderCatPreview } from './cat-sprites.js';
import { createBattleController, loadSavedCatId } from './battle.js';
import { createGachaController } from './gacha.js';
import { createCatsController } from './cats.js';
import { createHouseController } from './house.js';
import { createStatsController } from './stats.js';

const STORAGE_SEEN_WELCOME = 'neko_seen_welcome';
const STORAGE_CB_MODE = 'neko_cb_mode';

const inputEl = document.getElementById('typing-input');
const stageEl = document.getElementById('typing-stage');
const soloTrackWrap = document.getElementById('solo-track-wrap');
const soloSubmodeBar = document.getElementById('solo-submode-bar');
const soloSubmodeButtons = Array.from(document.querySelectorAll('[data-solo-submode]'));
const journeyBackBtn = document.getElementById('btn-journey-back');
const journeyMapPanel = document.getElementById('journey-map-panel');
const journeyProgressBadge = document.getElementById('journey-progress-badge');
const journeyChaptersGrid = document.getElementById('journey-chapters-grid');
const journeyTrackWrap = document.getElementById('journey-track-wrap');
const resStoryBanner = document.getElementById('res-story-banner');
const resStoryTitle = document.getElementById('res-story-title');
const resStoryStars = document.getElementById('res-story-stars');
const resStorySub = document.getElementById('res-story-sub');
const nextChapterBtn = document.getElementById('next-chapter-btn');
const journeyChaptersBtn = document.getElementById('journey-chapters-btn');
const controlsRowEl = document.getElementById('controls-row');
const durationNavEl = document.getElementById('duration-nav');
const topPointsEl = document.getElementById('hud-top-points');
const topStreakEl = document.getElementById('hud-top-streak');
const cbToggleBtn = document.getElementById('btn-toggle-cb');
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
const landingBackupBtn = document.getElementById('btn-landing-backup-restore');
const landingBackupInput = document.getElementById('landing-backup-input');
const landingSyncMsg = document.getElementById('landing-sync-msg');

const view = createTypingView({
  stageEl,
  wordsInnerEl: document.getElementById('words-inner'),
  caretEl: document.getElementById('caret'),
  focusOverlayEl: document.getElementById('focus-overlay'),
  timerEl: document.getElementById('timer'),
  timerLabelEl: document.getElementById('timer-label'),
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
const journeyScene = createJourneyScene(
  document.getElementById('journey-canvas'),
  document.getElementById('journey-badge'),
  initialCatId,
);
const bongoCat = createBongoCat(document.getElementById('bongo-canvas'), initialCatId);

let catalogData = null;
let profileData = null;
let navMode = 'solo'; // 'guide' | 'solo' | 'battle' | 'gacha' | 'cats' | 'house' | 'stats'
let soloSubMode = 'free'; // 'free' | 'journey'
let activeStoryChapter = null;
let nextUnlockedChapterId = null;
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
  journeyScene.setCat(prof.active_cat_id);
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
  if (navMode === 'solo' && soloSubMode === 'journey' && !journeyMapPanel.hidden) {
    renderJourneyMap();
  }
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

function isJourneyRun() {
  return navMode === 'solo' && soloSubMode === 'journey' && activeStoryChapter !== null;
}

function calcStoryProgress(snap) {
  const words = currentRun?.words;
  if (!words || words.length === 0) return 0;
  let total = 0;
  let done = 0;
  for (let i = 0; i < words.length; i++) {
    const wLen = words[i].length + (i < words.length - 1 ? 1 : 0);
    total += wLen;
    if (i < snap.activeIndex) {
      done += wLen;
    } else if (i === snap.activeIndex) {
      done += Math.min(words[i].length, (snap.typed[i] ?? '').length);
    }
  }
  return total > 0 ? Math.min(1, done / total) : 0;
}

function renderStarsMarkup(stars) {
  return [1, 2, 3]
    .map((n) => `<span class="${n <= stars ? 'star-on' : 'star-off'}">★</span>`)
    .join('');
}

function updateSoloSubmodeButtons() {
  for (const btn of soloSubmodeButtons) {
    const active = btn.dataset.soloSubmode === soloSubMode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function renderStoryResult(story, chapter) {
  nextUnlockedChapterId = null;
  if (!chapter) {
    resStoryBanner.hidden = true;
    journeyChaptersBtn.hidden = true;
    nextChapterBtn.hidden = true;
    nextTestBtn.textContent = 'next test ↻';
    nextTestBtn.className = 'btn-primary';
    return;
  }

  journeyChaptersBtn.hidden = false;
  nextTestBtn.textContent = 'replay chapter ↻';

  if (!story) {
    resStoryBanner.hidden = true;
    nextChapterBtn.hidden = true;
    nextTestBtn.className = 'btn-primary';
    return;
  }

  resStoryBanner.hidden = false;
  resStoryBanner.classList.toggle('is-failed', !story.cleared);
  resStoryStars.innerHTML = renderStarsMarkup(story.stars);
  resStoryTitle.textContent = story.cleared
    ? `CH. ${chapter.id} · ${chapter.title.toUpperCase()} · CLEARED!`
    : `CH. ${chapter.id} · ${chapter.title.toUpperCase()} · TRY AGAIN`;

  if (!story.cleared) {
    resStorySub.textContent = 'Complete all words with at least 75% accuracy to clear this chapter and continue the trail.';
    nextChapterBtn.hidden = true;
    nextTestBtn.className = 'btn-primary';
    return;
  }

  const parts = [];
  if (story.first_clear) {
    parts.push(`First clear bonus: +${story.bonus_points} pts!`);
  } else {
    parts.push('Chapter replayed — best stars & WPM updated.');
  }
  if (story.unlocked_accessory) {
    parts.push('Unlocked Explorer Cap — equip it in Cats!');
  }
  if (story.stars === 1) {
    parts.push(`Reach ${chapter.star2_wpm} WPM & ${chapter.star2_acc}% acc for 2★.`);
  } else if (story.stars === 2) {
    parts.push(`Reach ${chapter.star3_wpm} WPM & ${chapter.star3_acc}% acc for 3★.`);
  }
  resStorySub.textContent = parts.join(' ');

  if (story.next_chapter_id) {
    nextUnlockedChapterId = story.next_chapter_id;
    nextChapterBtn.hidden = false;
    nextTestBtn.className = 'btn-secondary';
  } else {
    nextChapterBtn.hidden = true;
    nextTestBtn.className = 'btn-primary';
  }
}

function renderJourneyMap() {
  const chapters = catalogData?.story_chapters || [];
  const progressList = profileData?.story_progress || [];
  const progMap = new Map(progressList.map((p) => [p.chapter_id, p]));

  let clearedCount = 0;
  let totalStars = 0;
  for (const ch of chapters) {
    const p = progMap.get(ch.id);
    if (p) {
      clearedCount += 1;
      totalStars += p.best_stars;
    }
  }
  journeyProgressBadge.textContent = `${clearedCount} / ${chapters.length} chapters · ${totalStars} / ${chapters.length * 3} ★`;

  journeyChaptersGrid.replaceChildren();
  for (const ch of chapters) {
    const prog = progMap.get(ch.id) || null;
    const unlocked = ch.id === 1 || progMap.has(ch.id - 1);
    const stars = prog ? prog.best_stars : 0;
    const tc = THEME_COLORS[ch.theme] || THEME_COLORS.cafe;

    const card = document.createElement('article');
    card.className = `journey-card${unlocked ? '' : ' is-locked'}${prog ? ' is-cleared' : ''}`;

    const bar = document.createElement('div');
    bar.className = 'journey-theme-bar';
    bar.style.background = `linear-gradient(90deg, ${tc.bg}, ${tc.accent})`;

    const body = document.createElement('div');
    body.className = 'journey-card-body';

    const top = document.createElement('div');
    top.className = 'journey-card-top';
    const tag = document.createElement('span');
    tag.className = 'journey-ch-tag';
    tag.textContent = `CHAPTER ${ch.id}`;
    const starSpan = document.createElement('span');
    starSpan.className = 'journey-stars';
    starSpan.innerHTML = renderStarsMarkup(stars);
    top.append(tag, starSpan);

    const title = document.createElement('h3');
    title.className = 'journey-card-title';
    title.textContent = ch.title;

    const sub = document.createElement('p');
    sub.className = 'journey-card-sub';
    sub.textContent = ch.subtitle;

    const goals = document.createElement('div');
    goals.className = 'journey-card-goals';
    goals.textContent = `2★ ${ch.star2_wpm} wpm (${ch.star2_acc}%) · 3★ ${ch.star3_wpm} wpm (${ch.star3_acc}%)`;

    const foot = document.createElement('div');
    foot.className = 'journey-card-foot';

    const reward = document.createElement('span');
    reward.className = `journey-reward-pill${ch.reward_accessory ? ' is-exclusive' : ''}`;
    if (prog) {
      reward.textContent = ch.reward_accessory
        ? `best ${prog.best_wpm} wpm · Explorer Cap ✓`
        : `best ${prog.best_wpm} wpm`;
    } else {
      reward.textContent = ch.reward_accessory
        ? `+${ch.first_clear_bonus} pts + Explorer Cap`
        : `+${ch.first_clear_bonus} pts first clear`;
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = unlocked ? (prog ? 'btn-secondary' : 'btn-primary') : 'btn-ghost';
    btn.textContent = unlocked ? (prog ? 'replay' : 'play →') : '🔒 locked';
    btn.disabled = !unlocked;
    if (unlocked) {
      btn.addEventListener('click', () => startJourneyChapter(ch.id));
    }

    foot.append(reward, btn);
    body.append(top, title, sub, goals, foot);
    card.append(bar, body);
    journeyChaptersGrid.appendChild(card);
  }
}

function openJourneyMap() {
  stopTickLoop();
  track.stop();
  journeyScene.stop();
  bongoCat.reset();
  finishing = false;
  activeStoryChapter = null;
  nextUnlockedChapterId = null;
  engine = null;
  currentRun = null;

  durationNavEl.hidden = true;
  soloTrackWrap.hidden = true;
  journeyTrackWrap.hidden = true;
  journeyBackBtn.hidden = true;
  journeyMapPanel.hidden = false;
  document.getElementById('typing-section').hidden = true;
  document.getElementById('results-card').hidden = true;
  document.body.classList.remove('is-typing');
  view.showError('');
  retryBtn.hidden = true;
  inputEl.blur();
  renderJourneyMap();
}

async function startJourneyChapter(chapterId) {
  const ch = catalogData?.story_chapters?.find((c) => c.id === chapterId);
  if (!ch) return;

  stopTickLoop();
  track.stop();
  finishing = false;
  activeStoryChapter = ch;
  nextUnlockedChapterId = null;

  durationNavEl.hidden = true;
  soloTrackWrap.hidden = true;
  journeyMapPanel.hidden = true;
  journeyTrackWrap.hidden = false;
  journeyBackBtn.hidden = false;
  controlsRowEl.hidden = false;
  restartBtn.textContent = '↻ restart chapter';
  view.showError('');
  retryBtn.hidden = true;
  view.showTypingView();
  bongoCat.reset();

  journeyScene.setCat(profileData ? profileData.active_cat_id : initialCatId);
  journeyScene.setChapter(ch);
  journeyScene.start();

  try {
    const res = await fetch('/api/runs/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ story_chapter: chapterId }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `start failed (${res.status})`);
    if (navMode !== 'solo' || soloSubMode !== 'journey' || activeStoryChapter?.id !== chapterId) return;
    currentRun = data;
    engine = createEngine(currentRun.words, 0);
    view.renderWords(currentRun.words);
    view.updateHud(engine.getSnapshot(performance.now()));
    inputEl.value = '';
    inputEl.focus();
    view.setFocused(true);
  } catch (err) {
    if (navMode !== 'solo' || soloSubMode !== 'journey') return;
    engine = null;
    view.showError(err.message || 'Could not start story chapter.');
    retryBtn.hidden = false;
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

    if (isJourneyRun()) {
      journeyScene.updateTelemetry({
        progress: calcStoryProgress(snap),
        liveWpm: snap.liveWpm,
        active: snap.status === 'running',
      });
    } else if (navMode === 'solo') {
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

  const inStory = isJourneyRun();
  const storyChapter = inStory ? activeStoryChapter : null;
  if (inStory) {
    journeyScene.updateTelemetry({ progress: 1, liveWpm: 0, active: false });
  }

  const runId = currentRun.run_id;
  inputEl.blur();
  const sub = engine.getSubmission(runId);
  const samples = engine.getSnapshot(performance.now()).wpmSamples;
  const localFallback = engine.getLocalResult();
  if (!inStory) prefetchRun(durationSecs);

  try {
    const res = await fetch('/api/runs/finish', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(sub),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const canonical = await res.json();
    view.showResults(canonical, samples, '');
    renderStoryResult(canonical.story || null, storyChapter);
    refreshProfile();
  } catch {
    view.showResults(localFallback, samples, 'Offline or session expired — showing local score.');
    renderStoryResult(null, storyChapter);
  } finally {
    finishing = false;
  }
}

async function loadSoloRun(dur = durationSecs) {
  stopTickLoop();
  journeyScene.stop();
  finishing = false;
  activeStoryChapter = null;
  nextUnlockedChapterId = null;
  durationSecs = dur;
  updateDurationButtons(dur, false);

  durationNavEl.hidden = false;
  soloTrackWrap.hidden = false;
  journeyMapPanel.hidden = true;
  journeyTrackWrap.hidden = true;
  journeyBackBtn.hidden = true;
  controlsRowEl.hidden = false;
  restartBtn.textContent = '↻ new words';
  renderStoryResult(null, null);
  view.showError('');
  retryBtn.hidden = true;
  view.showTypingView();
  track.reset();
  bongoCat.reset();

  try {
    currentRun = await consumeRun(dur);
    if (navMode !== 'solo' || soloSubMode !== 'free') return;
    engine = createEngine(currentRun.words, currentRun.duration_secs);
    view.renderWords(currentRun.words);
    view.updateHud(engine.getSnapshot(performance.now()));
    inputEl.value = '';
    inputEl.focus();
    view.setFocused(true);
    prefetchRun(dur);
  } catch {
    if (navMode !== 'solo' || soloSubMode !== 'free') return;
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
  soloSubmodeBar.hidden = target !== 'solo';
  durationNavEl.hidden = (target !== 'solo' || soloSubMode !== 'free') && target !== 'battle';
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
    updateSoloSubmodeButtons();
    if (soloSubMode === 'journey') {
      openJourneyMap();
    } else {
      journeyMapPanel.hidden = true;
      journeyTrackWrap.hidden = true;
      journeyBackBtn.hidden = true;
      journeyScene.stop();
      track.start();
      loadSoloRun(durationSecs);
    }
    return;
  }

  stopTickLoop();
  track.stop();
  journeyScene.stop();
  bongoCat.reset();
  finishing = false;
  activeStoryChapter = null;
  soloTrackWrap.hidden = true;
  journeyMapPanel.hidden = true;
  journeyTrackWrap.hidden = true;
  journeyBackBtn.hidden = true;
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

  if (isJourneyRun()) {
    journeyScene.updateTelemetry({
      progress: calcStoryProgress(snap),
      liveWpm: snap.liveWpm,
      active: snap.status === 'running',
    });
    if (hadError) journeyScene.triggerError();
    if (finishedNow) {
      finishSoloRun();
    } else if (snap.status === 'running') {
      startTickLoop();
    }
  } else if (navMode === 'solo') {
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
      if (res.finished) {
        finishedNow = true;
        break;
      }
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

function applyCbMode(enabled) {
  document.documentElement.classList.toggle('cb-mode', enabled);
  cbToggleBtn.classList.toggle('active', enabled);
  cbToggleBtn.setAttribute('aria-pressed', String(enabled));
  cbToggleBtn.title = enabled
    ? 'Color-Blind High-Contrast Mode: ON (click to disable)'
    : 'Toggle Color-Blind / High-Contrast Mode';
  try {
    localStorage.setItem(STORAGE_CB_MODE, enabled ? '1' : '0');
  } catch { /* ignore */ }
}

try {
  applyCbMode(localStorage.getItem(STORAGE_CB_MODE) === '1');
} catch {
  applyCbMode(false);
}

cbToggleBtn.addEventListener('click', () => {
  applyCbMode(!document.documentElement.classList.contains('cb-mode'));
});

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

landingBackupBtn.addEventListener('click', () => {
  landingBackupInput.value = '';
  landingBackupInput.click();
});

landingBackupInput.addEventListener('change', async () => {
  const file = landingBackupInput.files?.[0];
  landingBackupInput.value = '';
  if (!file) return;
  landingSyncMsg.textContent = '';
  if (file.size > 540 * 1024) {
    landingSyncMsg.textContent = 'Backup file is too large.';
    return;
  }
  try {
    const text = await file.text();
    const res = await fetch('/api/profile/backup/restore', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: text,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'invalid backup file');
    applyProfileEverywhere(data.profile);
    landingSyncMsg.textContent = data.mode === 'relinked'
      ? `Welcome back, ${data.profile.nickname}! Linked to your live account.`
      : `Welcome back, ${data.profile.nickname}! Signed backup restored.`;
    markWelcomeSeen();
  } catch (err) {
    landingSyncMsg.textContent = err.message;
  }
});

topStreakEl.addEventListener('click', () => switchNav('stats'));
topPointsEl.addEventListener('click', () => switchNav('gacha'));

for (const btn of soloSubmodeButtons) {
  btn.addEventListener('click', () => {
    const next = btn.dataset.soloSubmode;
    if (next === soloSubMode && (next === 'free' || !journeyMapPanel.hidden)) return;
    soloSubMode = next;
    updateSoloSubmodeButtons();
    if (navMode !== 'solo') return;
    if (soloSubMode === 'journey') {
      openJourneyMap();
    } else {
      track.start();
      loadSoloRun(durationSecs);
    }
  });
}

journeyBackBtn.addEventListener('click', () => openJourneyMap());
journeyChaptersBtn.addEventListener('click', () => openJourneyMap());
nextChapterBtn.addEventListener('click', () => {
  if (nextUnlockedChapterId) startJourneyChapter(nextUnlockedChapterId);
});

const reloadCurrentSolo = () => {
  if (isJourneyRun()) startJourneyChapter(activeStoryChapter.id);
  else loadSoloRun(durationSecs);
};

restartBtn.addEventListener('click', reloadCurrentSolo);
nextTestBtn.addEventListener('click', reloadCurrentSolo);
retryBtn.addEventListener('click', reloadCurrentSolo);

await bootstrapCatalogAndProfile();

const roomMatch = window.location.pathname.match(/^\/room\/([A-Za-z0-9]{4,10})\/?$/);
if (roomMatch) {
  switchNav('battle', roomMatch[1].toUpperCase());
} else if (!hasSeenWelcome()) {
  switchNav('guide');
} else {
  switchNav('solo');
}
