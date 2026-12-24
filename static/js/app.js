import { createEngine, createInputSync } from './typing-engine.js';
import { createTypingView } from './typing-view.js';
import { createTrainingTrack } from './training-track.js';
import { createCoffeeScene } from './coffee-scene.js';
import { createSoulsScene } from './souls-scene.js';
import { createJourneyScene, renderFinishFlag, renderJourneyStopIcon, THEME_COLORS } from './journey-scene.js';
import { createBongoCat, getCat, hydrateCatalogCats, hydrateProfileOutfits, renderAccessoryPreview, renderCatPreview } from './cat-sprites.js';
import { createLandingHero, renderCardArt } from './landing-hero.js';
import { createBattleController, loadSavedCatId } from './battle.js';
import { createLeaderboardController } from './leaderboard.js';
import { createGachaController } from './gacha.js';
import { createCatsController } from './cats.js';
import { createSocialController } from './social.js';
import { createIcon } from './icons.js';
import { fetchJson } from './http.js';
import { createHouseController } from './house.js';
import { createSpecialEventsController } from './special-events.js';
import { createRedesignNoticeController, isExistingPlayerForRedesign } from './redesign-notice.js';
import { createStatsController } from './stats.js';
import { createOnboardingController } from './onboarding.js';
import { createTrainController, renderDrillResults } from './train.js';
import { wireSyncControls } from './sync-ui.js';
import { createStealthController, isStealthBlockedState, sanitizeStealthSkin, shouldShowStealthHint } from './stealth.js';

const STORAGE_SEEN_WELCOME = 'neko_seen_welcome';
const STORAGE_CB_MODE = 'neko_cb_mode';
const STORAGE_DARK_MODE = 'neko_dark_mode';
const STORAGE_STEALTH_ACTIVE = 'neko_stealth_active';
const STORAGE_STEALTH_SKIN = 'neko_stealth_skin';
const STORAGE_STEALTH_HINT_DISMISSED = 'neko_stealth_hint_dismissed';
const STORAGE_APP_ICON = 'neko_app_icon';
const STORAGE_DISMISSED_EVENTS = 'neko_dismissed_event_banners';
const dismissedEventsMem = new Set();
const appEventBannerEl = document.getElementById('app-event-banner');
const landingEventBannerEl = document.getElementById('landing-event-banner');
const offlineBannerEl = document.getElementById('offline-banner');
const offlineRetryBtn = document.getElementById('btn-offline-retry');

const inputEl = document.getElementById('typing-input');
const inputSync = createInputSync();
const stageEl = document.getElementById('typing-stage');
const soloTrackWrap = document.getElementById('solo-track-wrap');
const coffeeStageWrap = document.getElementById('coffee-stage-wrap');
const soulsStageWrap = document.getElementById('souls-stage-wrap');
const soloSubmodeBar = document.getElementById('solo-submode-bar');
const soloSubmodeButtons = Array.from(document.querySelectorAll('[data-solo-submode]'));
const soloTrainPanel = document.getElementById('solo-train-panel');
const trainDrillBannerEl = document.getElementById('train-drill-banner');
const trainDrillBadgeEl = document.getElementById('train-drill-badge');
const trainDrillPairsEl = document.getElementById('train-drill-pairs');
const trainBackBtn = document.getElementById('btn-train-back');
const resultTrainPairsEl = document.getElementById('result-train-pairs');
const trainBoardBtn = document.getElementById('btn-train-board');
const journeyBackBtn = document.getElementById('btn-journey-back');
const journeyMapPanel = document.getElementById('journey-map-panel');
const journeyProgressBadge = document.getElementById('journey-progress-badge');
const journeyTrailStage = document.getElementById('journey-trail-stage');
const journeyTrailSvg = document.getElementById('journey-trail-svg');
const journeyChaptersGrid = document.getElementById('journey-chapters-grid');
const journeyTrackWrap = document.getElementById('journey-track-wrap');
const quoteSourceLine = document.getElementById('quote-source-line');
const resQuoteSource = document.getElementById('res-quote-source');
const resGridEl = document.getElementById('res-grid');
const resLapsBox = document.getElementById('res-laps-box');
const resTimeBox = document.getElementById('res-time-box');
const resTimeEl = document.getElementById('res-time');
const resStoryBanner = document.getElementById('res-story-banner');
const resStoryTitle = document.getElementById('res-story-title');
const resStoryStars = document.getElementById('res-story-stars');
const resStorySub = document.getElementById('res-story-sub');
const nextChapterBtn = document.getElementById('next-chapter-btn');
const journeyChaptersBtn = document.getElementById('journey-chapters-btn');
const controlsRowEl = document.getElementById('controls-row');
const finishRunBtn = document.getElementById('finish-run-btn');
const shortcutHintEl = document.getElementById('shortcut-hint');
const durationNavEl = document.getElementById('duration-nav');
const quoteLengthNavEl = document.getElementById('quote-length-nav');
const quoteLengthButtons = Array.from(document.querySelectorAll('[data-quote-len]'));
const topPointsEl = document.getElementById('hud-top-points');
const topStreakEl = document.getElementById('hud-top-streak');
const cbToggleBtn = document.getElementById('btn-toggle-cb');
const darkToggleBtn = document.getElementById('btn-toggle-dark');
const stealthShellEl = document.getElementById('stealth-shell');
const stealthHintModal = document.getElementById('stealth-hint-modal');
const stealthHintOkBtn = document.getElementById('btn-stealth-hint-ok');
const stealthHintDismissBtn = document.getElementById('btn-stealth-hint-dismiss');
const stealthHintTriggerRightEl = document.getElementById('stealth-hint-trigger-r');
const stealthHintTriggerLeftEl = document.getElementById('stealth-hint-trigger-l');
const stealthMenuWrap = document.getElementById('stealth-menu-wrap');
const stealthMenuBtn = document.getElementById('btn-stealth-menu');
const stealthMenuPopover = document.getElementById('stealth-menu-popover');
const guideBtn = document.getElementById('btn-open-guide');
const restartBtn = document.getElementById('restart-btn');
const nextTestBtn = document.getElementById('next-test-btn');
const retryBtn = document.getElementById('retry-btn');
const modeButtons = Array.from(document.querySelectorAll('[data-duration]'));
const navButtons = Array.from(document.querySelectorAll('[data-nav]'));
const navSocialBadgeEl = document.getElementById('nav-social-badge');
const brandHomeBtn = document.getElementById('btn-brand-home');
const navPlayBtn = document.getElementById('btn-nav-play');
const houseWelcomeEl = document.getElementById('house-welcome');

// Play hub (Solo / Multiplayer) & solo back button
const playHubEl = document.getElementById('play-hub');
const playSoloBtn = document.getElementById('btn-play-solo');
const playMultiBtn = document.getElementById('btn-play-multi');
const soloModeHubEl = document.getElementById('solo-mode-hub');
const soloHubBackBtn = document.getElementById('btn-solo-hub-back');
const soloPickButtons = Array.from(document.querySelectorAll('[data-solo-pick]'));
const soloBackModesBtn = document.getElementById('btn-solo-back-modes');

// Full-viewport Landing / Guide view elements
const landingRootEl = document.getElementById('landing-root');
const landingHeroCanvas = document.getElementById('landing-hero-canvas');
const landingCbBtn = document.getElementById('btn-landing-cb');
const landingDarkBtn = document.getElementById('btn-landing-dark');
const landingBackBtn = document.getElementById('btn-landing-back');
const landingPlayTopBtn = document.getElementById('btn-landing-play-top');
const landingScrollBtn = document.getElementById('btn-landing-scroll');
const landingFeaturesEl = document.getElementById('landing-features');
const landingNameInput = document.getElementById('landing-name-input');
const landingGenSyncBtn = document.getElementById('btn-landing-gen-sync');
const landingCodeRow = document.getElementById('landing-code-row');
const landingSyncCodeEl = document.getElementById('landing-sync-code');
const landingCopySyncBtn = document.getElementById('btn-landing-copy-sync');
const landingGenMsg = document.getElementById('landing-gen-msg');
const landingStartBtn = document.getElementById('btn-landing-start');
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
  liveAccEl: document.getElementById('live-acc'),
  liveMultEl: document.getElementById('live-mult'),
  liveIdleEl: document.getElementById('live-idle'),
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
const coffeeScene = createCoffeeScene(
  document.getElementById('coffee-canvas'),
  document.getElementById('coffee-badge'),
  initialCatId,
);
const soulsScene = createSoulsScene(
  document.getElementById('souls-canvas'),
  document.getElementById('souls-badge'),
  initialCatId,
);
const bongoCat = createBongoCat(document.getElementById('bongo-canvas'), initialCatId);
const landingHero = createLandingHero(landingHeroCanvas);

let catalogData = null;
let profileData = null;
let navMode = 'guide'; // 'guide' | 'play' | 'solo' | 'battle' | 'leaderboard' | 'gacha' | 'cats' | 'house' | 'stats'
let lastAppNav = 'house';
let soloSubMode = 'hub'; // 'hub' | 'free' (speed) | 'quotes' (chat) | 'train' | 'journey' | 'souls'
let quoteLength = 'all'; // 'all' | 'short' | 'medium' | 'long'
let lastQuoteId = null;
let activeQuoteMeta = null;
let companionIdx = 0;
let activeStoryChapter = null;
let nextUnlockedChapterId = null;
let lastTrailCols = 4;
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

function clearWelcomeSeen() {
  try {
    localStorage.removeItem(STORAGE_SEEN_WELCOME);
  } catch { /* ignore */ }
}

function shouldSkipLanding() {
  return hasSeenWelcome() || Boolean(profileData?.is_synced) || (profileData?.total_runs ?? 0) > 0;
}

function refreshCardArt(catId = profileData ? profileData.active_cat_id : initialCatId) {
  for (const cv of document.querySelectorAll('[data-card-art]')) {
    renderCardArt(cv, cv.dataset.cardArt, catId);
  }
}

let socialUnreadEpoch = 0;

function updateSocialBadge(count, epoch = ++socialUnreadEpoch) {
  if (!navSocialBadgeEl || epoch < socialUnreadEpoch) return;
  const n = profileData?.is_synced ? Math.max(0, Number(count) || 0) : 0;
  navSocialBadgeEl.textContent = n > 99 ? '99+' : String(n);
  navSocialBadgeEl.hidden = n <= 0;
}

function renderTopEconomy() {
  if (!profileData) return;
  topPointsEl.replaceChildren(createIcon('points'), Number(profileData.points || 0).toLocaleString('en-US'));
  topStreakEl.replaceChildren(createIcon('streak'), `${profileData.streak_days}d`);
  topStreakEl.classList.toggle('claimed', profileData.daily_claimed_today);
  topStreakEl.title = profileData.daily_claimed_today
    ? `Daily claimed! Best streak: ${profileData.best_streak}d`
    : `Complete 1 test today to grow your streak! Best: ${profileData.best_streak}d`;
}

function pickCompanionCatId(activeCatId) {
  const ownedOthers = (profileData?.cats || [])
    .map((c) => c.cat_id)
    .filter((id) => id !== activeCatId);
  if (ownedOthers.length > 0) {
    return ownedOthers[companionIdx % ownedOthers.length];
  }
  return activeCatId === 'latte' ? 'tofu' : 'latte';
}

function applyProfileEverywhere(prof, badgeEpoch = null) {
  const prev = profileData;
  const accountChanged = (prev?.player_id || '') !== (prof.player_id || '')
    || Boolean(prev?.is_synced) !== Boolean(prof.is_synced);
  const lbChanged = prev && (
    accountChanged
    || prev.active_badge_id !== prof.active_badge_id
    || prev.nickname !== prof.nickname
    || prev.active_cat_id !== prof.active_cat_id
    || prev.total_runs !== prof.total_runs
    || prev.best_wpm !== prof.best_wpm
    || prev.points !== prof.points
  );
  profileData = prof;
  hydrateProfileOutfits(prof.cats);
  renderTopEconomy();
  track.setCat(prof.active_cat_id);
  journeyScene.setCat(prof.active_cat_id);
  coffeeScene.setCats(prof.active_cat_id, pickCompanionCatId(prof.active_cat_id));
  soulsScene.setCat(prof.active_cat_id);
  bongoCat.setCat(prof.active_cat_id);
  if (!landingRootEl.hidden) {
    landingHero.refresh();
    refreshCardArt(prof.active_cat_id);
  } else if (!playHubEl.hidden || (soloModeHubEl && !soloModeHubEl.hidden)) {
    refreshCardArt(prof.active_cat_id);
  }
  if (prof.nickname) {
    houseWelcomeEl.textContent = `Welcome back, ${prof.nickname}`;
    houseWelcomeEl.hidden = false;
  }
  if (document.activeElement !== landingNameInput && prof.nickname) {
    landingNameInput.value = prof.nickname;
  }
  const isSynced = Boolean(prof.is_synced);
  landingGenSyncBtn.hidden = isSynced;
  if (!isSynced) {
    landingCodeRow.hidden = true;
    landingSyncCodeEl.textContent = '';
  }
  battle.syncFromProfile(prof);
  gacha.setData(catalogData, prof);
  cats.setData(catalogData, prof);
  social.setData(catalogData, prof);
  house.setData(catalogData, prof);
  stats.setProfile(prof);
  if (lbChanged) leaderboard.invalidate();
  updateSocialBadge(prof.social_unread || 0, accountChanged || badgeEpoch === null ? ++socialUnreadEpoch : badgeEpoch);
  if (navMode === 'solo' && soloSubMode === 'journey' && !journeyMapPanel.hidden) {
    renderJourneyMap();
  }
  if (isAppOffline) setOffline(false);
  if (prev?.player_id && prev.player_id !== prof.player_id) {
    onboardingPersistEpoch += 1;
    onboarding.handleAccountSwitch(prof.player_id);
  }
  if (accountChanged) specialEvents.resetForAccount();
  specialEvents.setCatalog(catalogData);
  specialEvents.syncPending(prof.pending_special_events || []);
  redesignNotice.setProfile(prof);
  if (navMode !== 'guide') redesignNotice.maybeOpen(prof);
  if (stealth.isActive()) {
    stealth.syncNav(navOpts());
    syncStealthStatus();
  }
}

function getDismissedEventTokens() {
  const tokens = new Set(dismissedEventsMem);
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_DISMISSED_EVENTS) || '[]');
    if (Array.isArray(raw)) raw.forEach((t) => typeof t === 'string' && tokens.add(t));
  } catch { /* ignore */ }
  return tokens;
}

function dismissEventToken(token) {
  dismissedEventsMem.add(token);
  try {
    const tokens = getDismissedEventTokens();
    tokens.add(token);
    localStorage.setItem(STORAGE_DISMISSED_EVENTS, JSON.stringify([...tokens]));
  } catch { /* ignore */ }
}

function renderEventBanner(el, event, isLanding) {
  if (!el) return;
  const token = event ? `${event.id}:${event.claimed_by ? 'claimed' : 'open'}` : null;
  if (!event || getDismissedEventTokens().has(token)) {
    el.hidden = true;
    el.replaceChildren();
    return;
  }
  const cat = getCat(event.cat_id);
  const claimed = Boolean(event.claimed_by);
  el.className = `event-banner theme-${event.theme}${isLanding ? ' event-banner-landing' : ''}${claimed ? ' is-claimed' : ''}`;
  el.replaceChildren();

  const cv = document.createElement('canvas');
  cv.className = 'event-banner-cat';
  cv.setAttribute('aria-hidden', 'true');
  renderCatPreview(cv, cat, null, { friendship: false });

  const copy = document.createElement('div');
  copy.className = 'event-banner-copy';
  const eyebrow = document.createElement('span');
  eyebrow.className = 'event-banner-eyebrow';
  eyebrow.textContent = `${event.season_label.toUpperCase()} · ${claimed ? 'CLAIMED' : '1 OF 1 EVENT'}`;
  const title = document.createElement('strong');
  title.className = 'event-banner-title';
  title.textContent = claimed
    ? `${cat.name} was claimed by ${event.claimed_by.nickname}!`
    : `${cat.name} is here!`;
  const text = document.createElement('p');
  text.className = 'event-banner-text';
  text.textContent = claimed
    ? "This season's 1-of-1 event cat has found its owner. Check the leaderboard to celebrate!"
    : `Only 1 player can ever own ${cat.name} (${event.rate_pct}% drop). Earn Neko Points and roll Gacha before someone claims it!`;
  copy.append(eyebrow, title, text);

  const actions = document.createElement('div');
  actions.className = 'event-banner-actions';
  const cta = document.createElement('button');
  cta.type = 'button';
  cta.className = 'event-banner-cta';
  cta.textContent = claimed ? 'view winner →' : (isLanding ? 'play & roll →' : 'go to gacha →');
  cta.addEventListener('click', () => {
    markWelcomeSeen();
    switchNav(claimed ? 'leaderboard' : 'gacha');
  });
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'event-banner-close';
  closeBtn.setAttribute('aria-label', 'Dismiss event banner');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => {
    dismissEventToken(token);
    renderEventBanners();
  });
  actions.append(cta, closeBtn);

  el.append(cv, copy, actions);
  el.hidden = false;
}

function renderEventBanners() {
  const active = catalogData?.events?.find((e) => e.active) ?? null;
  renderEventBanner(appEventBannerEl, active, false);
  renderEventBanner(landingEventBannerEl, active, true);
}

let catalogReqSeq = 0;
let profileReqSeq = 0;
let equipReqSeq = 0;
let soloRunReqSeq = 0;

async function refreshCatalog() {
  const seq = ++catalogReqSeq;
  try {
    const { res, data: nextCat } = await fetchJson('/api/catalog');
    if (!res.ok || seq !== catalogReqSeq) return;
    catalogData = nextCat;
    hydrateCatalogCats(catalogData.cats);
    renderEventBanners();
    if (profileData) {
      gacha.setData(catalogData, profileData);
      cats.setData(catalogData, profileData);
      social.setData(catalogData, profileData);
      house.setData(catalogData, profileData);
    }
  } catch { /* ignore */ }
}

async function refreshProfile() {
  const seq = ++profileReqSeq;
  const epoch = socialUnreadEpoch;
  try {
    const { res, data: prof } = await fetchJson('/api/profile');
    if (!res.ok || seq !== profileReqSeq) return;
    applyProfileEverywhere(prof, epoch);
  } catch { /* offline fallback */ }
}

async function equipCatServer(catId) {
  const seq = ++equipReqSeq;
  try {
    const { res, data: prof } = await fetchJson('/api/profile/update', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ active_cat_id: catId }),
    });
    if (!res.ok || seq !== equipReqSeq) return;
    applyProfileEverywhere(prof);
  } catch { /* ignore */ }
}

async function bootstrapCatalogAndProfile() {
  try {
    const [cat, prof] = await Promise.all([
      fetchJson('/api/catalog'),
      fetchJson('/api/profile'),
    ]);
    if (cat.res.ok) {
      catalogData = cat.data;
      hydrateCatalogCats(catalogData.cats);
      renderEventBanners();
      landingHero.refresh();
      refreshCardArt(initialCatId);
    }
    if (prof.res.ok) {
      applyProfileEverywhere(prof.data);
    }
  } catch {
    landingHero.refresh();
    refreshCardArt(initialCatId);
    setOffline(true);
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
  const body = dur === 0 ? { infinite: true } : { duration_secs: dur };
  const { res, data } = await fetchJson('/api/runs/start', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(data.error || `start failed (${res.status})`);
  return data;
}

function prefetchRun(dur) {
  if (dur === 0 || prefetched.has(dur)) return;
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

function isQuoteRun() {
  return navMode === 'solo' && soloSubMode === 'quotes';
}

function isInfiniteRun() {
  return Boolean(currentRun?.infinite);
}

function isSoulsLikeRun() {
  return navMode === 'solo' && soloSubMode === 'souls';
}

function isTrainRun() {
  return navMode === 'solo' && soloSubMode === 'train';
}

let lastTrainConfig = { mode: 'auto', pairs: [], words: 25 };

function hideTrainChrome() {
  soloTrainPanel.hidden = true;
  if (trainDrillBannerEl) trainDrillBannerEl.hidden = true;
  if (trainBoardBtn) trainBoardBtn.hidden = true;
  renderDrillResults(resultTrainPairsEl, []);
}

let activeQuoteRanges = [];
let extendingRunId = null;
let extendCapReached = false;
let lastSoulsMultTenths = 10;

function syncInfiniteControls(snap = null) {
  const souls = isSoulsLikeRun() || Boolean(currentRun?.souls_like);
  const inf = isInfiniteRun() && !souls && navMode === 'solo' && !isBattleTypingMode();
  if (finishRunBtn) {
    finishRunBtn.hidden = !inf;
    finishRunBtn.disabled = !inf || finishing || snap?.status !== 'running';
  }
  if (shortcutHintEl) {
    shortcutHintEl.textContent = souls
      ? '100% accuracy · 5s idle limit · tab + enter restart'
      : inf ? 'shift + enter finish · tab + enter restart' : 'tab + enter';
  }
}

function syncActiveQuoteSource(activeIdx) {
  if (!isInfiniteRun() || !isQuoteRun() || activeQuoteRanges.length === 0) return;
  let match = activeQuoteRanges[0];
  for (let i = 1; i < activeQuoteRanges.length; i++) {
    if (activeQuoteRanges[i].start_word <= activeIdx) match = activeQuoteRanges[i];
    else break;
  }
  if (match?.quote) {
    activeQuoteMeta = match.quote;
    lastQuoteId = match.quote.id;
    quoteSourceLine.textContent = `— ${match.quote.source} · ${match.quote.tier} (∞)`;
    quoteSourceLine.hidden = false;
  }
}

async function maybeExtendInfiniteRun() {
  if (!isInfiniteRun() || !engine || !currentRun || finishing || extendCapReached) return;
  const threshold = isQuoteRun() ? 25 : 40;
  if (engine.getWordCount() - engine.getActiveIndex() > threshold) return;
  const runId = currentRun.run_id;
  if (extendingRunId === runId) return;
  extendingRunId = runId;
  try {
    const { res, data } = await fetchJson('/api/runs/extend', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ run_id: runId }),
    });
    if (currentRun?.run_id !== runId || !engine || finishing) return;
    if (res.status === 400) {
      extendCapReached = true;
      return;
    }
    if (!res.ok || !Array.isArray(data?.words) || data.words.length === 0) return;
    engine.appendWords(data.words);
    view.appendWords(data.words);
    if (data.quote_range) activeQuoteRanges.push(data.quote_range);
  } catch { /* retry on next keystroke */ } finally {
    if (extendingRunId === runId) extendingRunId = null;
  }
}

function endInfiniteRun() {
  if (!isInfiniteRun() || !engine || finishing || !isInputAllowed()) return;
  const now = performance.now();
  if (engine.getSnapshot(now).status !== 'running') return;
  if (engine.finishNow(now)) {
    finishSoloRun();
  }
}

function isBattleTypingMode() {
  return navMode === 'battle';
}

function updateQuoteLengthButtons() {
  for (const btn of quoteLengthButtons) {
    const active = btn.dataset.quoteLen === quoteLength;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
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

function drawJourneyTrailConnectors() {
  if (journeyMapPanel.hidden) return;
  const stageRect = journeyTrailStage.getBoundingClientRect();
  if (!stageRect.width || !stageRect.height) return;

  const stopEls = Array.from(journeyChaptersGrid.querySelectorAll('.trail-stop'));
  if (stopEls.length < 2) {
    journeyTrailSvg.replaceChildren();
    return;
  }

  const w = Math.round(stageRect.width);
  const h = Math.round(stageRect.height);
  journeyTrailSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);

  const ns = 'http://www.w3.org/2000/svg';
  const frag = document.createDocumentFragment();
  const cols = lastTrailCols;

  for (let i = 0; i < stopEls.length - 1; i++) {
    const aEl = stopEls[i];
    const bEl = stopEls[i + 1];
    const mA = aEl.querySelector('.trail-medallion').getBoundingClientRect();
    const mB = bEl.querySelector('.trail-medallion').getBoundingClientRect();
    const x1 = mA.left + mA.width / 2 - stageRect.left;
    const y1 = mA.top + mA.height / 2 - stageRect.top;
    const x2 = mB.left + mB.width / 2 - stageRect.left;
    const y2 = mB.top + mB.height / 2 - stageRect.top;

    let d;
    if (Math.abs(y2 - y1) < 12) {
      d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    } else {
      const row = Math.floor(i / cols);
      const turnRight = row % 2 === 0;
      const ry = Math.max(24, (y2 - y1) / 2);
      const avail = turnRight ? (w - x1 - 10) : (x1 - 10);
      const rx = Math.max(20, Math.min(ry * 0.72, avail));
      const sweep = turnRight ? 1 : 0;
      d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${rx.toFixed(1)} ${ry.toFixed(1)} 0 0 ${sweep} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    }

    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    const unlockedSeg = bEl.dataset.trailUnlocked === '1';
    path.setAttribute('class', unlockedSeg ? 'trail-path trail-path-active' : 'trail-path trail-path-locked');
    frag.appendChild(path);
  }
  journeyTrailSvg.replaceChildren(frag);
}

function renderJourneyMap() {
  const chapters = catalogData?.story_chapters || [];
  const progressList = profileData?.story_progress || [];
  const ownedAcc = profileData?.owned_accessories || [];
  const progMap = new Map(progressList.map((p) => [p.chapter_id, p]));
  const activeCatId = profileData ? profileData.active_cat_id : initialCatId;
  const activeCat = getCat(activeCatId);
  const capClaimed = progMap.has(8) || ownedAcc.includes('traveler_cap');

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

  const stageW = journeyTrailStage.clientWidth || 680;
  const cols = stageW <= 500 ? 2 : 4;
  lastTrailCols = cols;
  journeyChaptersGrid.style.setProperty('--trail-cols', String(cols));
  journeyChaptersGrid.replaceChildren();

  const stops = [
    { kind: 'start' },
    ...chapters.map((ch) => ({ kind: 'chapter', ch })),
    { kind: 'end' },
  ];

  stops.forEach((item, idx) => {
    const row = Math.floor(idx / cols);
    const posInRow = idx % cols;
    const gridCol = row % 2 === 0 ? posInRow + 1 : cols - posInRow;
    const gridRow = row + 1;

    if (item.kind === 'start') {
      const node = document.createElement('div');
      node.className = 'trail-stop trail-stop-start';
      node.dataset.trailUnlocked = '1';
      node.style.gridRow = String(gridRow);
      node.style.gridColumn = String(gridCol);

      const med = document.createElement('div');
      med.className = 'trail-medallion is-start';
      const canvas = document.createElement('canvas');
      canvas.className = 'trail-cat-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      renderCatPreview(canvas, activeCatId);
      med.appendChild(canvas);

      const title = document.createElement('span');
      title.className = 'trail-title';
      title.textContent = `Start · ${activeCat.name}`;
      const sub = document.createElement('span');
      sub.className = 'trail-sub';
      sub.textContent = 'equipped cat';

      node.append(med, title, sub);
      journeyChaptersGrid.appendChild(node);
      return;
    }

    if (item.kind === 'end') {
      const node = document.createElement('div');
      node.className = `trail-stop trail-stop-end${capClaimed ? ' is-claimed' : ' is-locked'}`;
      node.dataset.trailUnlocked = capClaimed ? '1' : '0';
      node.style.gridRow = String(gridRow);
      node.style.gridColumn = String(gridCol);

      const med = document.createElement('div');
      med.className = `trail-medallion is-end${capClaimed ? ' is-claimed' : ''}`;
      const canvas = document.createElement('canvas');
      canvas.className = capClaimed ? 'trail-icon-canvas' : 'trail-cap-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      if (capClaimed) {
        renderFinishFlag(canvas);
      } else {
        renderAccessoryPreview(canvas, 'traveler_cap');
      }
      med.appendChild(canvas);

      const title = document.createElement('span');
      title.className = 'trail-title';
      title.textContent = capClaimed ? 'Finish Line!' : 'Explorer Cap';
      const sub = document.createElement('span');
      sub.className = 'trail-sub';
      sub.textContent = capClaimed ? 'cap claimed ✓' : 'clear ch. 8';

      node.append(med, title, sub);
      journeyChaptersGrid.appendChild(node);
      return;
    }

    const ch = item.ch;
    const prog = progMap.get(ch.id) || null;
    const unlocked = ch.id === 1 || progMap.has(ch.id - 1);
    const stars = prog ? prog.best_stars : 0;
    const tc = THEME_COLORS[ch.theme] || THEME_COLORS.cafe;
    const isNext = unlocked && !prog;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `trail-stop trail-stop-chapter${unlocked ? '' : ' is-locked'}${prog ? ' is-cleared' : ''}${isNext ? ' is-next' : ''}`;
    btn.dataset.trailUnlocked = unlocked ? '1' : '0';
    btn.disabled = !unlocked;
    btn.style.gridRow = String(gridRow);
    btn.style.gridColumn = String(gridCol);
    btn.title = unlocked
      ? `Chapter ${ch.id}: ${ch.title} — ${ch.subtitle} (2★ ${ch.star2_wpm} wpm · 3★ ${ch.star3_wpm} wpm)`
      : `Clear Chapter ${ch.id - 1} to unlock ${ch.title}`;

    const med = document.createElement('span');
    med.className = 'trail-medallion';
    med.style.setProperty('--stop-bg', tc.bg);
    med.style.setProperty('--stop-accent', tc.accent);
    const canvas = document.createElement('canvas');
    canvas.className = 'trail-icon-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    renderJourneyStopIcon(canvas, ch.theme);
    const numBadge = document.createElement('span');
    numBadge.className = 'trail-num-badge';
    if (unlocked) numBadge.textContent = String(ch.id);
    else numBadge.replaceChildren(createIcon('lock'));
    med.append(canvas, numBadge);

    const title = document.createElement('span');
    title.className = 'trail-title';
    title.textContent = `${ch.id}. ${ch.title}`;

    const starSpan = document.createElement('span');
    starSpan.className = 'trail-stars';
    starSpan.innerHTML = renderStarsMarkup(stars);

    const sub = document.createElement('span');
    sub.className = 'trail-sub';
    sub.textContent = prog
      ? `best ${prog.best_wpm} wpm`
      : unlocked
        ? `+${ch.first_clear_bonus} pts`
        : 'locked';

    btn.append(med, title, starSpan, sub);
    if (unlocked) {
      btn.addEventListener('click', () => startJourneyChapter(ch.id));
    }
    journeyChaptersGrid.appendChild(btn);
  });

  requestAnimationFrame(drawJourneyTrailConnectors);
}

if (typeof ResizeObserver !== 'undefined') {
  const ro = new ResizeObserver(() => {
    if (journeyMapPanel.hidden) return;
    const w = journeyTrailStage.clientWidth || 680;
    const wantCols = w <= 500 ? 2 : 4;
    if (wantCols !== lastTrailCols) {
      renderJourneyMap();
    } else {
      drawJourneyTrailConnectors();
    }
  });
  ro.observe(journeyTrailStage);
}

function openJourneyMap() {
  stopTickLoop();
  track.stop();
  coffeeScene.stop();
  soulsScene.stop();
  journeyScene.stop();
  bongoCat.reset();
  finishing = false;
  activeStoryChapter = null;
  activeQuoteMeta = null;
  nextUnlockedChapterId = null;
  engine = null;
  currentRun = null;

  durationNavEl.hidden = true;
  quoteLengthNavEl.hidden = true;
  soloTrackWrap.hidden = true;
  coffeeStageWrap.hidden = true;
  soulsStageWrap.hidden = true;
  hideTrainChrome();
  journeyTrackWrap.hidden = true;
  journeyBackBtn.hidden = true;
  quoteSourceLine.hidden = true;
  resQuoteSource.hidden = true;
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
  const seq = ++soloRunReqSeq;

  stopTickLoop();
  track.stop();
  coffeeScene.stop();
  soulsScene.stop();
  finishing = false;
  resetStealthRunMeta();
  activeStoryChapter = ch;
  activeQuoteMeta = null;
  nextUnlockedChapterId = null;

  durationNavEl.hidden = true;
  quoteLengthNavEl.hidden = true;
  soloTrackWrap.hidden = true;
  coffeeStageWrap.hidden = true;
  soulsStageWrap.hidden = true;
  hideTrainChrome();
  journeyMapPanel.hidden = true;
  journeyTrackWrap.hidden = false;
  journeyBackBtn.hidden = false;
  quoteSourceLine.hidden = true;
  resQuoteSource.hidden = true;
  controlsRowEl.hidden = false;
  restartBtn.textContent = '↻ restart chapter';
  view.showError('');
  retryBtn.hidden = true;
  view.showTypingView();
  bongoCat.reset();

  journeyScene.setCat(profileData ? profileData.active_cat_id : initialCatId);
  journeyScene.setChapter(ch);
  if (!stealth.isActive()) journeyScene.start();

  try {
    const { res, data } = await fetchJson('/api/runs/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ story_chapter: chapterId }),
    });
    if (!res.ok) throw new Error(data.error || `start failed (${res.status})`);
    if (seq !== soloRunReqSeq || navMode !== 'solo' || soloSubMode !== 'journey' || activeStoryChapter?.id !== chapterId) return;
    currentRun = data;
    activeQuoteRanges = [];
    extendingRunId = null;
    extendCapReached = false;
    engine = createEngine(currentRun.words, 0, { streakBonus: true });
    view.renderWords(currentRun.words);
    view.updateHud(engine.getSnapshot(performance.now()));
    syncInfiniteControls();
    syncInputBuffer({ focus: true });
    view.setFocused(true);
    afterSoloRunLoaded();
  } catch (err) {
    if (seq !== soloRunReqSeq || navMode !== 'solo' || soloSubMode !== 'journey') return;
    engine = null;
    view.showError(err.message || 'Could not start story chapter.');
    retryBtn.hidden = false;
    markStealthOffline();
  }
}

async function loadQuoteRun(len = quoteLength) {
  const seq = ++soloRunReqSeq;
  stopTickLoop();
  track.stop();
  journeyScene.stop();
  soulsScene.stop();
  finishing = false;
  resetStealthRunMeta();
  quoteLength = len;
  activeStoryChapter = null;
  activeQuoteMeta = null;
  nextUnlockedChapterId = null;
  companionIdx += 1;
  updateQuoteLengthButtons();

  durationNavEl.hidden = true;
  quoteLengthNavEl.hidden = false;
  soloTrackWrap.hidden = true;
  soulsStageWrap.hidden = true;
  hideTrainChrome();
  journeyMapPanel.hidden = true;
  journeyTrackWrap.hidden = true;
  journeyBackBtn.hidden = true;
  coffeeStageWrap.hidden = false;
  controlsRowEl.hidden = false;
  restartBtn.textContent = len === 'infinite' ? '↻ restart ∞' : '↻ next quote';
  quoteSourceLine.textContent = '';
  quoteSourceLine.hidden = true;
  resQuoteSource.hidden = true;
  activeQuoteRanges = [];
  extendingRunId = null;
  extendCapReached = false;
  syncInfiniteControls();
  renderStoryResult(null, null);
  view.showError('');
  retryBtn.hidden = true;
  view.showTypingView();
  bongoCat.reset();

  const activeCatId = profileData ? profileData.active_cat_id : initialCatId;
  coffeeScene.setCats(activeCatId, pickCompanionCatId(activeCatId));
  coffeeScene.reset();
  if (!stealth.isActive()) coffeeScene.start();

  try {
    const { res, data } = await fetchJson('/api/runs/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        quote_length: len,
        infinite: len === 'infinite',
        exclude_quote_id: lastQuoteId,
      }),
    });
    if (!res.ok) throw new Error(data.error || `start failed (${res.status})`);
    if (seq !== soloRunReqSeq || navMode !== 'solo' || soloSubMode !== 'quotes') return;
    currentRun = data;
    activeQuoteRanges = Array.isArray(data.quote_ranges) ? [...data.quote_ranges] : [];
    activeQuoteMeta = data.quote || null;
    if (currentRun.infinite && activeQuoteRanges.length > 0) {
      syncActiveQuoteSource(0);
    } else if (activeQuoteMeta) {
      lastQuoteId = activeQuoteMeta.id;
      quoteSourceLine.textContent = `— ${activeQuoteMeta.source} · ${activeQuoteMeta.tier}`;
      quoteSourceLine.hidden = false;
    }
    engine = createEngine(currentRun.words, 0, { infinite: Boolean(currentRun.infinite), streakBonus: true });
    view.renderWords(currentRun.words);
    const initSnap = engine.getSnapshot(performance.now());
    view.updateHud(initSnap);
    syncInfiniteControls(initSnap);
    syncInputBuffer({ focus: true });
    view.setFocused(true);
    afterSoloRunLoaded();
  } catch (err) {
    if (seq !== soloRunReqSeq || navMode !== 'solo' || soloSubMode !== 'quotes') return;
    engine = null;
    view.showError(err.message || 'Could not load quote.');
    retryBtn.hidden = false;
    markStealthOffline();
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
    if (stealth.isActive() && now - lastStealthTickMs >= 200) {
      lastStealthTickMs = now;
      syncStealthStatus(snap);
    }

    if (isJourneyRun()) {
      journeyScene.updateTelemetry({
        progress: calcStoryProgress(snap),
        liveWpm: snap.liveWpm,
        active: snap.status === 'running',
      });
    } else if (isQuoteRun() || isTrainRun()) {
      // Coffee-chat talking is keystroke-driven; Train drills use a clean no-track layout.
    } else if (isSoulsLikeRun()) {
      const idleThreat = snap.idleMs >= 2500 ? Math.min(1, (snap.idleMs - 2500) / 2500) : 0;
      soulsScene.setIdleThreat(idleThreat);
      soulsScene.setStreakTier(snap.streakMultTenths >= 11 ? 1 : 0);
    } else if (navMode === 'solo' && !isBattleTypingMode()) {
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
      if (isSoulsLikeRun()) soulsScene.fail(snap.failReason || 'idle');
      if (navMode === 'solo' && !isBattleTypingMode()) {
        finishSoloRun();
      } else {
        battleTypingLocked = true;
        inputEl.blur();
        syncStealthLock();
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
  syncStealthLock();
  stopTickLoop();
  bongoCat.reset();
  coffeeScene.reset();

  const inStory = isJourneyRun();
  const inQuote = isQuoteRun();
  const inSouls = isSoulsLikeRun() || Boolean(currentRun?.souls_like);
  const inTrain = isTrainRun() || Boolean(currentRun?.train_mode);
  const inInfinite = isInfiniteRun();
  syncInfiniteControls();
  const storyChapter = inStory ? activeStoryChapter : null;
  const quoteMeta = inQuote && !inInfinite ? activeQuoteMeta : null;
  if (inStory) {
    journeyScene.updateTelemetry({ progress: 1, liveWpm: 0, active: false });
  }

  const runId = currentRun.run_id;
  inputEl.blur();
  const sub = engine.getSubmission(runId);
  const finSnap = engine.getSnapshot(performance.now());
  const samples = finSnap.wpmSamples;
  const failReason = finSnap.failReason;
  const localFallback = engine.getLocalResult();
  if (!inStory && !inQuote && !inInfinite && !inSouls && !inTrain) prefetchRun(durationSecs);

  const formatTotalDuration = (ms, floorSecs = false) => {
    const total = floorSecs ? Math.max(0, Math.floor(ms / 1000)) : Math.max(1, Math.round(ms / 1000));
    if (total < 60) return `${total}s`;
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${m}:${String(s).padStart(2, '0')}`;
  };

  const showQuoteMeta = (q, pairSummary = []) => {
    const hideLaps = inStory || inQuote || inSouls || inTrain;
    resLapsBox.hidden = hideLaps;
    resGridEl.classList.toggle('no-laps', hideLaps);
    if (resTimeBox && resTimeEl) {
      resTimeBox.hidden = !(inInfinite || inSouls || inTrain);
      if (inSouls) resTimeEl.textContent = formatTotalDuration(sub.elapsed_ms, true);
      else if (inInfinite || inTrain) resTimeEl.textContent = formatTotalDuration(sub.elapsed_ms);
    }
    if (trainDrillBannerEl) trainDrillBannerEl.hidden = true;
    if (trainBoardBtn) trainBoardBtn.hidden = !inTrain;
    renderDrillResults(resultTrainPairsEl, inTrain ? pairSummary : []);

    if (inTrain) {
      resQuoteSource.hidden = true;
      nextTestBtn.textContent = 'drill again ↻';
    } else if (inSouls) {
      resQuoteSource.hidden = true;
      nextTestBtn.textContent = 'try again ↻';
    } else if (inInfinite) {
      resQuoteSource.hidden = true;
      nextTestBtn.textContent = inQuote ? 'new ∞ chat ↻' : 'new ∞ speed ↻';
    } else if (q) {
      resQuoteSource.textContent = `— ${q.source} · ${q.tier}`;
      resQuoteSource.hidden = false;
      nextTestBtn.textContent = 'next quote ↻';
    } else {
      resQuoteSource.hidden = true;
      nextTestBtn.textContent = 'next test ↻';
    }
  };

  try {
    const { res, data: canonical } = await fetchJson('/api/runs/finish', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(sub),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    if (currentRun?.run_id !== runId) return;
    let shortNote = '';
    if (inTrain) {
      shortNote = 'Train drill — points awarded (excluded from leaderboards).';
    } else if (inSouls) {
      const durText = formatTotalDuration(sub.elapsed_ms, true);
      const reason = failReason === 'idle' ? 'Ended by 5s idle stall' : 'Ended on first typo';
      if (canonical.counted_for_leaderboard === false) {
        shortNote = sub.elapsed_ms < 15_000
          ? `${reason} (${durText}) — under 15s earns 0 points and does not rank.`
          : `${reason} (${durText}) — pace below 20 WPM earns 0 points and does not rank.`;
      } else {
        shortNote = `${reason} after ${durText} — recorded on the Souls-like leaderboard!`;
      }
    } else if (inInfinite && canonical.counted_for_leaderboard === false) {
      shortNote = 'Under 15s infinite session — points awarded (15s+ counts toward leaderboards & stats).';
    }
    view.showResults(canonical, samples, shortNote);
    renderStoryResult(canonical.story || null, storyChapter);
    showQuoteMeta(canonical.quote || quoteMeta, canonical.pair_summary || []);
    lastStealthDelta = canonical.points_awarded ?? canonical.points_preview ?? 0;
    lastStealthStory = canonical.story || null;
    lastStealthAcc = canonical.accuracy;
    lastStealthWpm = canonical.net_wpm;
    syncStealthStatus();
    if (canonical.counted_for_leaderboard) leaderboard.invalidate();
    refreshProfile();
  } catch {
    if (currentRun?.run_id !== runId) return;
    view.showResults(localFallback, samples, 'Offline or session expired — showing local score.');
    renderStoryResult(null, storyChapter);
    showQuoteMeta(quoteMeta, []);
    lastStealthDelta = localFallback.points_preview ?? 0;
    lastStealthStory = null;
    lastStealthAcc = localFallback.accuracy;
    lastStealthWpm = localFallback.net_wpm;
    syncStealthStatus();
  } finally {
    if (!currentRun || currentRun.run_id === runId) finishing = false;
    syncStealthLock();
  }
}

async function loadSoulsLikeRun() {
  const seq = ++soloRunReqSeq;
  stopTickLoop();
  track.stop();
  journeyScene.stop();
  coffeeScene.stop();
  finishing = false;
  resetStealthRunMeta();
  activeStoryChapter = null;
  activeQuoteMeta = null;
  nextUnlockedChapterId = null;

  durationNavEl.hidden = true;
  quoteLengthNavEl.hidden = true;
  soloTrackWrap.hidden = true;
  coffeeStageWrap.hidden = true;
  soulsStageWrap.hidden = false;
  hideTrainChrome();
  journeyMapPanel.hidden = true;
  journeyTrackWrap.hidden = true;
  journeyBackBtn.hidden = true;
  quoteSourceLine.hidden = true;
  resQuoteSource.hidden = true;
  controlsRowEl.hidden = false;
  restartBtn.textContent = '↻ restart';
  activeQuoteRanges = [];
  extendingRunId = null;
  extendCapReached = false;
  lastSoulsMultTenths = 10;
  syncInfiniteControls();
  renderStoryResult(null, null);
  view.showError('');
  retryBtn.hidden = true;
  view.showTypingView();
  soulsScene.setCat(profileData?.active_cat_id || initialCatId);
  soulsScene.reset();
  if (!stealth.isActive()) soulsScene.start();
  bongoCat.reset();

  try {
    const { res, data: nextRun } = await fetchJson('/api/runs/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ souls_like: true }),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    if (seq !== soloRunReqSeq || navMode !== 'solo' || soloSubMode !== 'souls') return;
    currentRun = nextRun;
    engine = createEngine(currentRun.words, 0, { infinite: true, streakBonus: true, soulsLike: true });
    view.renderWords(currentRun.words);
    const initSnap = engine.getSnapshot(performance.now());
    view.updateHud(initSnap);
    syncInfiniteControls(initSnap);
    syncInputBuffer({ focus: true });
    view.setFocused(true);
    afterSoloRunLoaded();
  } catch {
    if (seq !== soloRunReqSeq || navMode !== 'solo' || soloSubMode !== 'souls') return;
    engine = null;
    view.showError('Could not reach the Neko Type server.');
    retryBtn.hidden = false;
    markStealthOffline();
  }
}

async function loadSoloRun(dur = durationSecs) {
  const seq = ++soloRunReqSeq;
  stopTickLoop();
  journeyScene.stop();
  coffeeScene.stop();
  soulsScene.stop();
  finishing = false;
  resetStealthRunMeta();
  activeStoryChapter = null;
  activeQuoteMeta = null;
  nextUnlockedChapterId = null;
  durationSecs = dur;
  updateDurationButtons(dur, false);

  durationNavEl.hidden = false;
  quoteLengthNavEl.hidden = true;
  soloTrackWrap.hidden = false;
  coffeeStageWrap.hidden = true;
  soulsStageWrap.hidden = true;
  hideTrainChrome();
  journeyMapPanel.hidden = true;
  journeyTrackWrap.hidden = true;
  journeyBackBtn.hidden = true;
  quoteSourceLine.hidden = true;
  resQuoteSource.hidden = true;
  controlsRowEl.hidden = false;
  restartBtn.textContent = dur === 0 ? '↻ restart ∞' : '↻ new words';
  activeQuoteRanges = [];
  extendingRunId = null;
  extendCapReached = false;
  syncInfiniteControls();
  renderStoryResult(null, null);
  view.showError('');
  retryBtn.hidden = true;
  view.showTypingView();
  track.reset();
  bongoCat.reset();

  try {
    const nextRun = await consumeRun(dur);
    if (seq !== soloRunReqSeq || navMode !== 'solo' || soloSubMode !== 'free') return;
    currentRun = nextRun;
    engine = createEngine(currentRun.words, currentRun.duration_secs, { infinite: Boolean(currentRun.infinite), streakBonus: true });
    view.renderWords(currentRun.words);
    const initSnap = engine.getSnapshot(performance.now());
    view.updateHud(initSnap);
    syncInfiniteControls(initSnap);
    syncInputBuffer({ focus: true });
    view.setFocused(true);
    afterSoloRunLoaded();
    if (dur > 0) prefetchRun(dur);
  } catch {
    if (seq !== soloRunReqSeq || navMode !== 'solo' || soloSubMode !== 'free') return;
    if (navMode !== 'solo' || soloSubMode !== 'free') return;
    engine = null;
    view.showError('Could not reach the Neko Type server.');
    retryBtn.hidden = false;
    markStealthOffline();
  }
}

const typingHost = {
  prepareBattleWords(words, dur, quoteSource = '') {
    stopTickLoop();
    battleTypingLocked = true;
    battleCallbacks = null;
    engine = createEngine(words, dur);
    controlsRowEl.hidden = true;
    bongoCat.reset();
    if (quoteSource) {
      quoteSourceLine.textContent = `— ${quoteSource}`;
      quoteSourceLine.hidden = false;
    } else {
      quoteSourceLine.hidden = true;
    }
    view.showTypingView();
    view.renderWords(words);
    view.updateHud(engine.getSnapshot(performance.now()));
    view.setFocused(true);
    syncInputBuffer();
    syncStealthLock();
  },
  startBattleTyping(callbacks) {
    if (!engine) return;
    battleCallbacks = callbacks;
    battleTypingLocked = false;
    syncStealthLock();
    const now = performance.now();
    engine.startNow(now);
    view.updateHud(engine.getSnapshot(now));
    syncInputBuffer({ focus: true });
    view.setFocused(true);
    startTickLoop();
  },
  lockBattleTyping() {
    battleTypingLocked = true;
    stopTickLoop();
    bongoCat.reset();
    inputEl.blur();
    syncStealthLock();
  },
  collectSubmission() {
    if (!engine) return null;
    battleTypingLocked = true;
    stopTickLoop();
    bongoCat.reset();
    inputEl.blur();
    syncStealthLock();
    return engine.getSubmission('');
  },
  forceCollectSubmission(durSecs) {
    if (!engine) return null;
    battleTypingLocked = true;
    stopTickLoop();
    bongoCat.reset();
    inputEl.blur();
    syncStealthLock();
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
    quoteSourceLine.hidden = true;
    if (isBattleTypingMode()) {
      engine = null;
      document.getElementById('typing-section').hidden = true;
      document.body.classList.remove('is-typing');
      inputEl.blur();
    }
    syncStealthLock();
  },
};

const battle = createBattleController({
  typingHost,
  onDurationLock(locked, activeDur) {
    if (isBattleTypingMode()) {
      updateDurationButtons(activeDur, locked);
    }
  },
  onCatChange(catId) {
    equipCatServer(catId);
  },
  onProfileRefresh: refreshProfile,
  onBackToPlay() {
    switchNav('play');
  },
});

const train = createTrainController({
  container: soloTrainPanel,
  onStartDrill: (cfg) => loadTrainDrill(cfg),
});

async function loadTrainDrill(cfg = lastTrainConfig) {
  const safeCfg = {
    mode: cfg?.mode === 'custom' && Array.isArray(cfg.pairs) && cfg.pairs.length > 0 ? 'custom' : 'auto',
    pairs: Array.isArray(cfg?.pairs) ? [...cfg.pairs] : [],
    words: cfg?.words === 50 ? 50 : 25,
  };
  lastTrainConfig = safeCfg;
  const seq = ++soloRunReqSeq;
  stopTickLoop();
  track.stop();
  journeyScene.stop();
  coffeeScene.stop();
  soulsScene.stop();
  finishing = false;
  resetStealthRunMeta();
  activeStoryChapter = null;
  activeQuoteMeta = null;
  nextUnlockedChapterId = null;

  durationNavEl.hidden = true;
  quoteLengthNavEl.hidden = true;
  soloTrackWrap.hidden = true;
  coffeeStageWrap.hidden = true;
  soulsStageWrap.hidden = true;
  hideTrainChrome();
  journeyMapPanel.hidden = true;
  journeyTrackWrap.hidden = true;
  journeyBackBtn.hidden = true;
  quoteSourceLine.hidden = true;
  resQuoteSource.hidden = true;
  controlsRowEl.hidden = false;
  restartBtn.textContent = '↻ new drill';
  activeQuoteRanges = [];
  extendingRunId = null;
  extendCapReached = false;
  syncInfiniteControls();
  renderStoryResult(null, null);
  view.showError('');
  retryBtn.hidden = true;
  view.showTypingView();
  bongoCat.reset();

  try {
    const { res, data } = await fetchJson('/api/runs/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        train_mode: true,
        train_pairs: safeCfg.mode === 'custom' ? safeCfg.pairs : [],
        train_words: safeCfg.words,
      }),
    });
    if (!res.ok) throw new Error(data.error || `start failed (${res.status})`);
    if (seq !== soloRunReqSeq || navMode !== 'solo' || soloSubMode !== 'train') return;
    currentRun = data;
    const pairs = Array.isArray(data.train_pairs) ? data.train_pairs : [];
    if (trainDrillBannerEl) {
      trainDrillBannerEl.hidden = false;
      if (trainDrillBadgeEl) {
        trainDrillBadgeEl.textContent = `${data.train_calibration ? 'CALIBRATION' : 'DRILL'} · ${data.words.length} WORDS`;
      }
      if (trainDrillPairsEl) {
        trainDrillPairsEl.textContent = pairs.map((p) => p.toUpperCase()).join(' · ');
      }
    }
    engine = createEngine(currentRun.words, 0, { infinite: false, streakBonus: true, soulsLike: false });
    view.renderWords(currentRun.words);
    const initSnap = engine.getSnapshot(performance.now());
    view.updateHud(initSnap);
    syncInfiniteControls(initSnap);
    syncInputBuffer({ focus: true });
    view.setFocused(true);
    afterSoloRunLoaded();
  } catch (err) {
    if (seq !== soloRunReqSeq || navMode !== 'solo' || soloSubMode !== 'train') return;
    engine = null;
    if (trainDrillBannerEl) trainDrillBannerEl.hidden = true;
    view.showError(err.message || 'Could not start training drill.');
    retryBtn.hidden = false;
    markStealthOffline();
  }
}

function openTrainPanel() {
  soloRunReqSeq += 1;
  stopTickLoop();
  track.stop();
  journeyScene.stop();
  coffeeScene.stop();
  soulsScene.stop();
  battle.exit();
  bongoCat.reset();
  finishing = false;
  activeStoryChapter = null;
  activeQuoteMeta = null;
  nextUnlockedChapterId = null;
  engine = null;
  currentRun = null;

  durationNavEl.hidden = true;
  quoteLengthNavEl.hidden = true;
  soloTrackWrap.hidden = true;
  coffeeStageWrap.hidden = true;
  soulsStageWrap.hidden = true;
  journeyMapPanel.hidden = true;
  journeyTrackWrap.hidden = true;
  journeyBackBtn.hidden = true;
  quoteSourceLine.hidden = true;
  resQuoteSource.hidden = true;
  hideTrainChrome();
  soloTrainPanel.hidden = false;
  document.getElementById('typing-section').hidden = true;
  document.getElementById('results-card').hidden = true;
  document.body.classList.remove('is-typing');
  view.showError('');
  retryBtn.hidden = true;
  inputEl.blur();
  train.resetConfirmState();
  train.open();
}

const leaderboard = createLeaderboardController();

const gacha = createGachaController({
  onProfileRefresh: refreshProfile,
  onCatalogRefresh: refreshCatalog,
  onEquipCat: equipCatServer,
  onOpenSync() {
    switchNav('stats');
    const btn = document.getElementById('stats-gen-sync');
    btn?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    btn?.focus?.({ preventScroll: true });
  },
});

const cats = createCatsController({
  onProfileRefresh: refreshProfile,
  onEquipCat: equipCatServer,
});

const social = createSocialController({
  onProfileRefresh: refreshProfile,
  onUnreadChange: updateSocialBadge,
  onOpenSync() {
    switchNav('stats');
    const btn = document.getElementById('stats-gen-sync');
    btn?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    btn?.focus?.({ preventScroll: true });
  },
});

const house = createHouseController({
  onProfileRefresh: refreshProfile,
});

const specialEvents = createSpecialEventsController({
  onClaimed: (prof) => applyProfileEverywhere(prof),
  isBlocked: () => stealth.isActive()
    || onboarding.isActive()
    || (engine?.getSnapshot(performance.now()).status === 'running')
    || Boolean(document.querySelector('dialog[open]')),
});

const redesignNotice = createRedesignNoticeController({
  hasSeenWelcome,
  isBlocked: () => navMode === 'guide'
    || stealth.isActive()
    || onboarding.isActive()
    || specialEvents.isOpen()
    || (engine?.getSnapshot(performance.now()).status === 'running')
    || Boolean(document.querySelector('dialog[open]')),
  onClosed: () => {
    setTimeout(() => onboarding.maybeStartAutoTour(), 0);
  },
});

let onboardingPersistEpoch = 0;

const stats = createStatsController({
  onProfileRefresh: (prof) => (prof?.player_id ? applyProfileEverywhere(prof) : refreshProfile()),
  onLogout() {
    onboardingPersistEpoch += 1;
    onboarding.handleAccountSwitch(null);
    clearWelcomeSeen();
    lastAppNav = 'house';
    switchNav('guide');
  },
  onboarding: {
    getTopics: () => onboarding.getTopics(),
    onReplayAll: () => onboarding.startFullTour({ returnNav: 'stats' }),
    onReplayTopic: (id) => onboarding.startTopic(id, { returnNav: 'stats' }),
    onResetOnboarding: () => onboarding.resetOnboarding(),
  },
});

const onboarding = createOnboardingController({
  navigateTo(nav) {
    if (nav === 'solo-hub') {
      soloSubMode = 'hub';
      switchNav('solo', null, { skipProfileRefresh: true });
    } else {
      switchNav(nav, null, { skipProfileRefresh: true });
    }
  },
  prepareStepView(step) {
    if (step.nav === 'cats') {
      const grid = document.getElementById('cats-grid-view');
      if (grid?.hidden) document.getElementById('btn-cats-back')?.click();
    } else if (step.nav === 'house') {
      const catsTab = document.querySelector('[data-house-tab="cats"]');
      if (catsTab && !catsTab.classList.contains('active')) catsTab.click();
    } else if (step.nav === 'social') {
      const visitView = document.getElementById('social-visit-view');
      if (visitView && !visitView.hidden) document.getElementById('btn-visit-back')?.click();
      const friendsTab = document.querySelector('[data-social-tab="friends"]');
      if (friendsTab && !friendsTab.classList.contains('active')) friendsTab.click();
    }
  },
  getProfile: () => profileData,
  getCurrentNav: () => navMode,
  canAutoStart: () => !stealth.isActive()
    && navMode !== 'guide'
    && navMode !== 'battle'
    && navMode !== 'stats'
    && navMode !== 'solo'
    && !finishing
    && engine?.getSnapshot(performance.now()).status !== 'running'
    && !document.querySelector('dialog[open]')
    && !stats.hasRevealedSyncCode(),
  async persistSeen(ids) {
    const expectedPlayerId = profileData?.player_id || '';
    if (!expectedPlayerId) return;
    const myEpoch = onboardingPersistEpoch;
    const { res, data } = await fetchJson('/api/profile/update', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ onboarding_seen_add: ids }),
    });
    if (
      res.ok
      && data?.player_id === expectedPlayerId
      && profileData?.player_id === expectedPlayerId
      && myEpoch === onboardingPersistEpoch
    ) {
      applyProfileEverywhere(data);
    }
  },
  async persistReset() {
    const expectedPlayerId = profileData?.player_id || '';
    const myEpoch = ++onboardingPersistEpoch;
    const { res, data } = await fetchJson('/api/profile/update', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ onboarding_reset: true }),
    });
    if (!res.ok) throw new Error(data?.error || 'Could not reset onboarding.');
    if (
      data?.player_id === expectedPlayerId
      && profileData?.player_id === expectedPlayerId
      && myEpoch === onboardingPersistEpoch
    ) {
      applyProfileEverywhere(data);
    }
  },
  onLocalSeenChange(seen) {
    if (!profileData) return;
    profileData = { ...profileData, onboarding_seen: seen };
    stats.setProfile(profileData);
  },
});

document.getElementById('special-event-modal')?.addEventListener('close', () => {
  setTimeout(() => {
    redesignNotice.maybeOpen();
    if (!redesignNotice.isOpen()) onboarding.maybeStartAutoTour();
  }, 0);
});

function switchNav(target, roomCode = null, { skipProfileRefresh = false } = {}) {
  const prevNav = navMode;
  navMode = target;
  if (prevNav === 'guide' && target !== 'guide' && profileData && !isExistingPlayerForRedesign(profileData, { hasSeenWelcome: hasSeenWelcome() })) {
    redesignNotice.markSeen();
  }
  if (target !== 'guide') {
    lastAppNav = target;
  }
  const isLanding = target === 'guide';
  const isPlayFlow = target === 'play' || target === 'solo' || target === 'battle';
  document.body.classList.toggle('is-landing', isLanding);

  for (const btn of navButtons) {
    const active = btn.dataset.nav === target;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  navPlayBtn.classList.toggle('active', isPlayFlow);
  navPlayBtn.setAttribute('aria-pressed', String(isPlayFlow));
  guideBtn.classList.toggle('active', isLanding);
  playHubEl.hidden = target !== 'play';
  if (soloModeHubEl) soloModeHubEl.hidden = !(target === 'solo' && soloSubMode === 'hub');
  soloSubmodeBar.hidden = !(target === 'solo' && soloSubMode !== 'hub');
  durationNavEl.hidden = !(target === 'solo' && soloSubMode === 'free');
  quoteLengthNavEl.hidden = !(target === 'solo' && soloSubMode === 'quotes');
  view.showError('');
  retryBtn.hidden = true;

  if (target !== 'battle') battle.exit();
  if (target !== 'leaderboard') leaderboard.hide();
  if (target !== 'gacha') gacha.hide();
  if (target !== 'cats') cats.hide();
  if (target !== 'social') social.hide();
  if (target !== 'house') house.hide();
  if (target !== 'stats') stats.hide();
  landingRootEl.hidden = !isLanding;
  if (!isLanding) landingHero.stop();

  if (target === 'solo') {
    markWelcomeSeen();
    if (soloSubMode === 'hub') {
      openSoloHub();
    } else {
      enterSoloSubmode(soloSubMode, { force: true });
    }
    syncStealthLock();
    return;
  }

  stopTickLoop();
  track.stop();
  journeyScene.stop();
  coffeeScene.stop();
  soulsScene.stop();
  bongoCat.reset();
  finishing = false;
  activeStoryChapter = null;
  activeQuoteMeta = null;
  soloTrackWrap.hidden = true;
  coffeeStageWrap.hidden = true;
  soulsStageWrap.hidden = true;
  hideTrainChrome();
  journeyMapPanel.hidden = true;
  journeyTrackWrap.hidden = true;
  journeyBackBtn.hidden = true;
  quoteSourceLine.hidden = true;
  resQuoteSource.hidden = true;
  document.getElementById('results-card').hidden = true;
  document.getElementById('typing-section').hidden = true;
  document.body.classList.remove('is-typing');
  inputEl.blur();

  if (target === 'guide') {
    landingSyncMsg.textContent = '';
    landingGenMsg.textContent = '';
    landingGenMsg.hidden = true;
    landingCodeRow.hidden = true;
    landingSyncCodeEl.textContent = '';
    landingGenSyncBtn.hidden = Boolean(profileData?.is_synced);
    landingBackBtn.hidden = !hasSeenWelcome();
    refreshCardArt();
    if (!stealth.isActive()) landingHero.start();
    window.scrollTo?.({ top: 0, behavior: 'instant' });
  } else if (target === 'play') {
    markWelcomeSeen();
    refreshCardArt();
  } else if (target === 'battle') {
    markWelcomeSeen();
    const battleDur = durationSecs === 60 ? 60 : 30;
    updateDurationButtons(battleDur, false);
    battle.enter({ durationSecs: battleDur, roomCode });
  } else if (target === 'leaderboard') {
    markWelcomeSeen();
    leaderboard.show();
  } else if (target === 'gacha') {
    markWelcomeSeen();
    gacha.show();
    if (!skipProfileRefresh) refreshProfile();
  } else if (target === 'cats') {
    markWelcomeSeen();
    cats.show();
    if (!skipProfileRefresh) refreshProfile();
  } else if (target === 'social') {
    markWelcomeSeen();
    social.show();
    if (!skipProfileRefresh) refreshProfile();
  } else if (target === 'house') {
    markWelcomeSeen();
    house.show();
    if (!skipProfileRefresh) refreshProfile();
  } else if (target === 'stats') {
    markWelcomeSeen();
    stats.show();
    if (!skipProfileRefresh) refreshProfile();
  }
  syncStealthLock();
  if (target !== 'guide' && target !== 'battle') {
    redesignNotice.maybeOpen();
  }
  if (target !== 'guide' && target !== 'battle' && target !== 'stats' && !redesignNotice.isOpen() && !onboarding.isActive()) {
    onboarding.maybeStartAutoTour();
  }
}

function isInputAllowed() {
  if (onboarding.isActive() || redesignNotice.isOpen()) return false;
  if (navMode !== 'solo' && navMode !== 'battle') return false;
  if (!engine || finishing) return false;
  if (isBattleTypingMode() && battleTypingLocked) return false;
  return true;
}

function handleAfterMutation(touchedIndices, hadError, finishedNow = false) {
  const now = performance.now();
  const snap = engine.getSnapshot(now);
  view.syncSnapshot(snap, touchedIndices);
  bongoCat.hit();
  syncStealthLock(snap);
  if (isInfiniteRun()) {
    syncInfiniteControls(snap);
    syncActiveQuoteSource(snap.activeIndex);
    maybeExtendInfiniteRun();
  }
  if (stealth.isActive()) {
    lastStealthTickMs = now;
    syncStealthStatus(snap);
  }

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
  } else if (isQuoteRun()) {
    coffeeScene.hit();
    if (finishedNow) {
      finishSoloRun();
    } else if (snap.status === 'running') {
      startTickLoop();
    }
  } else if (isSoulsLikeRun()) {
    if (hadError || finishedNow) {
      soulsScene.fail(snap.failReason || 'typo');
    } else {
      soulsScene.setIdleThreat(0);
      const curTenths = snap.streakMultTenths || 10;
      soulsScene.setStreakTier(curTenths >= 17 ? 3 : curTenths >= 14 ? 2 : curTenths >= 11 ? 1 : 0);
      if (curTenths > lastSoulsMultTenths) {
        lastSoulsMultTenths = curTenths;
        soulsScene.iaiSlash(curTenths);
      } else {
        soulsScene.parry();
      }
    }
    if (finishedNow) {
      finishSoloRun();
    } else if (snap.status === 'running') {
      startTickLoop();
    }
  } else if (navMode === 'solo' && !isBattleTypingMode()) {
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
    else battleCallbacks.onHit?.();
    if (finishedNow) {
      battleTypingLocked = true;
      bongoCat.reset();
      inputEl.blur();
      syncStealthLock();
      battleCallbacks.onFinish();
    }
  }
}

function setInputValueAndCaret(val) {
  if (inputEl.value !== val) inputEl.value = val;
  if (document.activeElement === inputEl && inputEl.setSelectionRange) {
    inputEl.setSelectionRange(val.length, val.length);
  }
}

function syncInputBuffer({ focus = false } = {}) {
  const val = inputSync.reset(engine ? engine.getCurrentWord() : '');
  setInputValueAndCaret(val);
  if (focus) {
    inputEl.focus();
    if (inputEl.setSelectionRange) inputEl.setSelectionRange(val.length, val.length);
  }
}

function applySyncedInput(out) {
  if (out.syncValue !== null) {
    setInputValueAndCaret(out.syncValue);
  }
  if (out.touched.size > 0 || out.hadError || out.finishedNow) {
    handleAfterMutation(out.touched, out.hadError, out.finishedNow);
  }
}

inputEl.addEventListener('keydown', (e) => {
  if (!isInputAllowed()) return;
  if (e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && isInfiniteRun() && !isSoulsLikeRun()) {
    if (engine.getSnapshot(performance.now()).status === 'running') {
      e.preventDefault();
      endInfiniteRun();
      return;
    }
  }
  if (e.isComposing || e.keyCode === 229) return;
  if (e.metaKey && e.key !== 'Backspace') return;

  if (e.key === 'Backspace') {
    e.preventDefault();
    const prevIdx = engine.getActiveIndex();
    const res = (e.altKey || e.ctrlKey || e.metaKey)
      ? engine.handleDeleteWord()
      : engine.handleBackspace();
    syncInputBuffer();
    if (res.changed) {
      const nextIdx = engine.getActiveIndex();
      handleAfterMutation([prevIdx, nextIdx], false);
    }
    return;
  }

  if (e.key === ' ') {
    e.preventDefault();
    const prevIdx = engine.getActiveIndex();
    const res = engine.handleSpace(performance.now());
    if (res.advanced || res.finished) {
      if (res.finished) {
        inputSync.reset();
        setInputValueAndCaret('');
      } else {
        syncInputBuffer();
      }
      handleAfterMutation(res.advanced ? [prevIdx, prevIdx + 1] : [prevIdx], res.error, res.finished);
    } else {
      syncInputBuffer();
    }
  }
});

inputEl.addEventListener('compositionstart', () => {
  if (!isInputAllowed()) return;
  inputSync.setComposing(true);
});

inputEl.addEventListener('compositionend', () => {
  if (!isInputAllowed()) {
    inputSync.reset();
    inputEl.value = '';
    return;
  }
  applySyncedInput(inputSync.endComposition(engine, inputEl.value, performance.now()));
});

inputEl.addEventListener('input', (e) => {
  if (!isInputAllowed()) {
    inputSync.reset();
    inputEl.value = '';
    return;
  }
  applySyncedInput(inputSync.applyInput(engine, inputEl.value, {
    isComposing: Boolean(e.isComposing),
    data: e.data ?? null,
    nowMs: performance.now(),
  }));
});

inputEl.addEventListener('focus', () => {
  view.setFocused(true);
  if (!inputSync.isComposing() && isInputAllowed()) {
    syncInputBuffer();
  }
});
inputEl.addEventListener('blur', () => {
  inputSync.setComposing(false);
  bongoCat.reset();
  coffeeScene.reset();
  if (isInputAllowed() && engine.getSnapshot(performance.now()).status !== 'finished') {
    view.setFocused(false);
  }
});

stageEl.addEventListener('click', () => {
  if (isInputAllowed()) inputEl.focus();
});

document.addEventListener('keydown', (e) => {
  if (document.activeElement === inputEl) return;
  if (stealthHintModal?.open || specialEvents.isOpen() || redesignNotice.isOpen() || onboarding.isActive()) return;
  if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
  if (e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && isInfiniteRun() && !isSoulsLikeRun() && isInputAllowed()) {
    if (engine?.getSnapshot(performance.now()).status === 'running') {
      e.preventDefault();
      endInfiniteRun();
      return;
    }
  }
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
    if (navMode === 'solo' && soloSubMode === 'free') {
      loadSoloRun(dur);
    } else if (navMode === 'battle') {
      updateDurationButtons(dur, false);
      battle.setDuration(dur);
    }
  });
}

const QUOTE_LENGTH_ORDER = ['all', 'short', 'medium', 'long', 'infinite'];
let stealthPrevView = null;
let lastStealthDelta = null;
let lastStealthStory = null;
let lastStealthAcc = null;
let lastStealthWpm = null;
let stealthOffline = false;
let isAppOffline = false;
let lastStealthTickMs = 0;

function readSavedStealthSkin() {
  try {
    return sanitizeStealthSkin(localStorage.getItem(STORAGE_STEALTH_SKIN));
  } catch {
    return 'vscode';
  }
}

function persistStealth(active, skin) {
  try {
    localStorage.setItem(STORAGE_STEALTH_ACTIVE, active ? '1' : '0');
    if (skin) localStorage.setItem(STORAGE_STEALTH_SKIN, sanitizeStealthSkin(skin));
  } catch { /* ignore */ }
}

let stealthHintDismissed = false;
try {
  stealthHintDismissed = localStorage.getItem(STORAGE_STEALTH_HINT_DISMISSED) === '1';
} catch { /* ignore */ }

let skipNextHintPulse = false;

function closeStealthHint({ skipPulse = false } = {}) {
  if (!stealthHintModal) return;
  skipNextHintPulse = skipPulse;
  if (typeof stealthHintModal.close === 'function') {
    if (stealthHintModal.open) stealthHintModal.close();
  } else {
    const wasOpen = stealthHintModal.hasAttribute('open');
    stealthHintModal.removeAttribute('open');
    if (wasOpen && !skipPulse && stealth.isActive()) stealth.pulseSwitcher();
  }
}

function openStealthHint(skin = stealth.getSkin()) {
  if (!stealthHintModal) return;
  const rightTriggers = { vscode: 'code ▾', excel: 'sheet ▾', obsidian: 'note ▾' };
  const leftTriggers = { chatgpt: 'gpt ▾', claude: 'claude ▾' };
  if (stealthHintTriggerRightEl) stealthHintTriggerRightEl.textContent = rightTriggers[skin] || 'code ▾';
  if (stealthHintTriggerLeftEl) stealthHintTriggerLeftEl.textContent = leftTriggers[skin] || 'claude ▾';
  if (typeof stealthHintModal.showModal === 'function') {
    if (!stealthHintModal.open) stealthHintModal.showModal();
  } else {
    stealthHintModal.setAttribute('open', '');
  }
}

stealthHintOkBtn?.addEventListener('click', () => closeStealthHint());
stealthHintDismissBtn?.addEventListener('click', () => {
  stealthHintDismissed = true;
  try {
    localStorage.setItem(STORAGE_STEALTH_HINT_DISMISSED, '1');
  } catch { /* ignore */ }
  closeStealthHint();
});
stealthHintModal?.addEventListener('close', () => {
  const shouldPulse = !skipNextHintPulse;
  skipNextHintPulse = false;
  if (shouldPulse && stealth.isActive()) stealth.pulseSwitcher();
  if (stealth.isActive() && isInputAllowed() && engine?.getSnapshot(performance.now()).status !== 'finished') {
    inputEl.focus();
  }
});

function closeStealthMenu() {
  if (!stealthMenuPopover || !stealthMenuBtn) return;
  stealthMenuPopover.hidden = true;
  stealthMenuBtn.setAttribute('aria-expanded', 'false');
}

function getUnlockedChapterSet() {
  const cleared = new Set((profileData?.story_progress || []).map((p) => p.chapter_id));
  const unlocked = new Set([1]);
  for (let id = 2; id <= 8; id++) {
    if (cleared.has(id - 1)) unlocked.add(id);
  }
  return unlocked;
}

function highestUnlockedChapter() {
  return Math.max(...getUnlockedChapterSet());
}

function currentStealthModeId() {
  if (isJourneyRun()) return `journey-${activeStoryChapter.id}`;
  if (isQuoteRun()) return 'quotes';
  if (durationSecs === 0) return 'speed-inf';
  return durationSecs === 60 ? 'speed-60' : 'speed-30';
}

function isStealthBlocked(snap = null) {
  const s = snap || (engine ? engine.getSnapshot(performance.now()) : null);
  return isStealthBlockedState({
    finishing,
    engineStatus: s ? s.status : null,
    isBattleTyping: isBattleTypingMode(),
    battleTypingLocked,
  });
}

function buildStealthStatus(snap = null) {
  const s = snap || (engine ? engine.getSnapshot(performance.now()) : null);
  const phase = s?.status || 'idle';
  return {
    phase,
    seconds: s ? s.remainingSecs : (soloSubMode === 'free' ? durationSecs : 0),
    wpm: phase === 'finished' && lastStealthWpm != null ? lastStealthWpm : (s?.liveWpm ?? 0),
    acc: phase === 'finished' && lastStealthAcc != null
      ? lastStealthAcc
      : (s && phase !== 'idle' ? s.liveAccuracy : 0),
    totalPoints: profileData?.points ?? 0,
    lastDelta: lastStealthDelta,
    story: lastStealthStory,
    offline: stealthOffline,
  };
}

function currentActiveLine(snap = null) {
  if (currentRun?.words && engine) {
    const idx = snap ? snap.activeIndex : engine.getActiveIndex();
    const slice = currentRun.words.slice(idx, idx + 8).join(' ');
    if (slice) return slice;
  }
  return 'Q4 notes';
}

function navOpts() {
  const snap = engine ? engine.getSnapshot(performance.now()) : null;
  return {
    modeId: currentStealthModeId(),
    unlockedChapters: getUnlockedChapterSet(),
    quoteLength,
    cbMode: document.documentElement.classList.contains('cb-mode'),
    status: buildStealthStatus(snap),
    activeLine: currentActiveLine(snap),
  };
}

function resetStealthRunMeta() {
  lastStealthDelta = null;
  lastStealthStory = null;
  lastStealthAcc = null;
  lastStealthWpm = null;
  stealthOffline = false;
  syncStealthLock();
}

function syncStealthStatus(snap = null) {
  if (!stealth.isActive()) return;
  const s = snap || (engine ? engine.getSnapshot(performance.now()) : null);
  stealth.updateStatus(buildStealthStatus(s), currentActiveLine(s));
}

function afterSoloRunLoaded() {
  if (isAppOffline) setOffline(false);
  syncStealthLock();
  if (!stealth.isActive()) return;
  stealth.syncNav(navOpts());
  syncStealthStatus();
  requestAnimationFrame(() => view.syncLayout());
}

function markStealthOffline() {
  setOffline(true);
}

const stealth = createStealthController({
  shellEl: stealthShellEl,
  stageEl,
  inputEl,
  onSelectMode(modeId) {
    if (isStealthBlocked()) return;
    if (modeId === 'speed-30' || modeId === 'speed-60' || modeId === 'speed-inf') {
      durationSecs = modeId === 'speed-60' ? 60 : modeId === 'speed-inf' ? 0 : 30;
      if (navMode === 'solo' && soloSubMode === 'free') loadSoloRun(durationSecs);
      else enterSoloSubmode('free', { force: true });
    } else if (modeId === 'quotes') {
      enterSoloSubmode('quotes', { force: true });
    } else if (modeId.startsWith('journey-')) {
      const chId = Number(modeId.slice('journey-'.length));
      if (!getUnlockedChapterSet().has(chId)) return;
      if (!catalogData?.story_chapters?.some((c) => c.id === chId)) {
        markStealthOffline();
        return;
      }
      soloSubMode = 'journey';
      if (soloModeHubEl) soloModeHubEl.hidden = true;
      soloSubmodeBar.hidden = false;
      updateSoloSubmodeButtons();
      startJourneyChapter(chId);
    }
    stealth.syncNav(navOpts());
  },
  onCycleQuoteLength() {
    if (isStealthBlocked() || !isQuoteRun()) return;
    const nextIdx = (QUOTE_LENGTH_ORDER.indexOf(quoteLength) + 1) % QUOTE_LENGTH_ORDER.length;
    quoteLength = QUOTE_LENGTH_ORDER[nextIdx];
    loadQuoteRun(quoteLength);
    stealth.syncNav(navOpts());
  },
  onSelectSkin(skin) {
    if (isStealthBlocked()) return;
    persistStealth(true, skin);
    stealth.setSkin(skin, navOpts());
    syncStealthStatus();
  },
  onToggleCb() {
    toggleCbMode();
  },
  onRestart() {
    if (finishing) return;
    if (
      isJourneyRun()
      && engine?.getSnapshot(performance.now()).status === 'finished'
      && nextUnlockedChapterId
      && nextUnlockedChapterId <= 8
    ) {
      startJourneyChapter(nextUnlockedChapterId);
    } else {
      reloadCurrentSolo();
    }
  },
  onExit() {
    exitStealth();
  },
  onLayoutSync() {
    requestAnimationFrame(() => view.syncLayout());
  },
});

function syncStealthLock(snap = null) {
  const blocked = isStealthBlocked(snap);
  if (stealthMenuBtn) stealthMenuBtn.disabled = blocked;
  if (blocked) closeStealthMenu();
  stealth.setLocked(blocked);
}

function enterStealth(rawSkin, { fromReload = false, roomCode = null } = {}) {
  if (!fromReload && isStealthBlocked()) return;
  onboarding.abortForStealth();
  const skin = sanitizeStealthSkin(rawSkin);
  closeStealthMenu();
  stealthPrevView = fromReload
    ? { navMode: roomCode ? 'battle' : 'house', roomCode, soloSubMode: 'free', chapterId: null }
    : { navMode, roomCode: null, soloSubMode, chapterId: activeStoryChapter?.id ?? null };
  track.stop();
  coffeeScene.stop();
  soulsScene.stop();
  journeyScene.stop();
  landingHero.stop();
  persistStealth(true, skin);
  stealth.enter(skin, navOpts());

  if (!fromReload && navMode === 'solo' && (soloSubMode === 'free' || soloSubMode === 'quotes' || soloSubMode === 'souls') && engine) {
    // Keep active idle/finished run intact
  } else if (!fromReload && navMode === 'solo' && soloSubMode === 'journey' && journeyMapPanel.hidden && activeStoryChapter && engine) {
    // Keep active idle/finished Journey chapter intact
  } else if (!fromReload && navMode === 'solo' && soloSubMode === 'journey' && !journeyMapPanel.hidden) {
    startJourneyChapter(highestUnlockedChapter());
  } else {
    markWelcomeSeen();
    durationSecs = 30;
    soloSubMode = 'free';
    switchNav('solo');
  }
  stealth.syncNav(navOpts());
  syncStealthStatus();
  syncStealthLock();
  if (shouldShowStealthHint({ fromReload, dismissed: stealthHintDismissed })) {
    openStealthHint(skin);
  }
}

function exitStealth() {
  if (!stealth.isActive() || isStealthBlocked()) return;
  closeStealthHint({ skipPulse: true });
  persistStealth(false, stealth.getSkin());
  const saved = stealthPrevView;
  stealthPrevView = null;
  stealth.exit();

  if (!saved || saved.navMode !== 'solo') {
    switchNav(saved?.navMode || 'house', saved?.roomCode || null);
  } else if (saved.soloSubMode === 'hub' || saved.soloSubMode === 'train') {
    soloSubMode = saved.soloSubMode;
    switchNav('solo');
  } else if (saved.soloSubMode === 'journey' && saved.chapterId == null) {
    soloSubMode = 'journey';
    switchNav('solo');
  } else if (saved.soloSubMode === soloSubMode && (soloSubMode !== 'journey' || activeStoryChapter?.id === saved.chapterId)) {
    if (document.getElementById('results-card').hidden) {
      if (isJourneyRun()) journeyScene.start();
      else if (isQuoteRun()) coffeeScene.start();
      else if (isSoulsLikeRun()) soulsScene.start();
      else track.start();
    }
    requestAnimationFrame(() => view.syncLayout());
  } else if (saved.soloSubMode === 'journey') {
    soloSubMode = 'journey';
    updateSoloSubmodeButtons();
    startJourneyChapter(saved.chapterId);
  } else {
    enterSoloSubmode(saved.soloSubMode, { force: true });
  }
  syncStealthLock();
  syncThemeColor();
  syncAppIcon();
  specialEvents.maybeOpenNext();
  redesignNotice.maybeOpen();
  if (!redesignNotice.isOpen()) onboarding.maybeStartAutoTour();
}

const APP_ICON_IDS = ['paw', 'paw-dark', 'code', 'sheet', 'chat', 'spark', 'note'];
const appIconButtons = Array.from(document.querySelectorAll('[data-app-icon]'));

function sanitizeAppIcon(raw) {
  return APP_ICON_IDS.includes(raw) ? raw : 'paw';
}

function readSavedAppIcon() {
  try {
    return sanitizeAppIcon(localStorage.getItem(STORAGE_APP_ICON));
  } catch {
    return 'paw';
  }
}

function syncAppIcon(id = readSavedAppIcon()) {
  const safe = sanitizeAppIcon(id);
  const png = safe === 'paw' ? '/icons/icon-192.png' : `/icons/icon-${safe}-192.png`;
  const manifest = document.querySelector('link[rel="manifest"]');
  if (manifest) manifest.setAttribute('href', safe === 'paw' ? '/manifest.webmanifest' : `/manifest.webmanifest?icon=${safe}`);
  const apple = document.querySelector('link[rel="apple-touch-icon"]');
  if (apple) apple.setAttribute('href', safe === 'paw' ? '/icons/apple-touch-icon.png' : png);
  if (!stealth.isActive() && !document.documentElement.dataset.stealth) {
    const fav = document.querySelector('link[rel="icon"]');
    if (fav) {
      fav.setAttribute('type', safe === 'paw' ? 'image/svg+xml' : 'image/png');
      fav.setAttribute('href', safe === 'paw' ? '/favicon.svg' : png);
    }
  }
  for (const btn of appIconButtons) {
    const active = btn.dataset.appIcon === safe;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function applyAppIcon(id) {
  const safe = sanitizeAppIcon(id);
  try {
    localStorage.setItem(STORAGE_APP_ICON, safe);
  } catch { /* ignore */ }
  syncAppIcon(safe);
}

for (const btn of appIconButtons) {
  btn.addEventListener('click', () => applyAppIcon(btn.dataset.appIcon));
}
syncAppIcon();

function syncThemeColor() {
  if (stealth.isActive() || document.documentElement.dataset.stealth) return;
  const tc = document.querySelector('meta[name="theme-color"]');
  if (!tc) return;
  const dk = document.documentElement.classList.contains('dark-mode');
  const cb = document.documentElement.classList.contains('cb-mode');
  tc.setAttribute('content', dk ? (cb ? '#10131a' : '#19130f') : (cb ? '#eef2f6' : '#f4ece0'));
}

function setOffline(offline) {
  isAppOffline = Boolean(offline);
  stealthOffline = isAppOffline;
  if (offlineBannerEl) offlineBannerEl.hidden = !isAppOffline;
  syncStealthStatus();
}

function handleReconnect() {
  if (!catalogData) bootstrapCatalogAndProfile();
  if (navMode === 'solo' && !engine && (soloSubMode === 'free' || soloSubMode === 'quotes' || soloSubMode === 'souls' || activeStoryChapter)) {
    reloadCurrentSolo();
  }
}

offlineRetryBtn?.addEventListener('click', async () => {
  offlineRetryBtn.disabled = true;
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    if (res.ok) {
      setOffline(false);
      handleReconnect();
    }
  } catch { /* stay offline */ } finally {
    offlineRetryBtn.disabled = false;
  }
});

window.addEventListener('offline', () => setOffline(true));
window.addEventListener('online', () => {
  setOffline(false);
  handleReconnect();
});
if (typeof navigator !== 'undefined' && navigator.onLine === false) {
  setOffline(true);
}

stealthMenuBtn?.addEventListener('click', () => {
  if (isStealthBlocked() || !stealthMenuPopover) return;
  const open = stealthMenuPopover.hidden;
  stealthMenuPopover.hidden = !open;
  stealthMenuBtn.setAttribute('aria-expanded', String(open));
});

stealthMenuPopover?.addEventListener('click', (e) => {
  const item = e.target?.closest?.('[data-stealth-skin]');
  if (!item) return;
  closeStealthMenu();
  enterStealth(item.dataset.stealthSkin);
});

document.addEventListener('click', (e) => {
  if (stealthMenuWrap && !stealthMenuWrap.contains(e.target)) closeStealthMenu();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeStealthMenu();
  if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyS') {
    e.preventDefault();
    if (isStealthBlocked()) return;
    if (stealth.isActive()) exitStealth();
    else enterStealth(readSavedStealthSkin());
  }
}, { capture: true });

function applyCbMode(enabled) {
  document.documentElement.classList.toggle('cb-mode', enabled);
  const tip = enabled
    ? 'Color-Blind High-Contrast Mode: ON (click to disable)'
    : 'Toggle Color-Blind / High-Contrast Mode';
  for (const btn of [cbToggleBtn, landingCbBtn]) {
    if (!btn) continue;
    btn.classList.toggle('active', enabled);
    btn.setAttribute('aria-pressed', String(enabled));
    btn.title = tip;
  }
  try {
    localStorage.setItem(STORAGE_CB_MODE, enabled ? '1' : '0');
  } catch { /* ignore */ }
  if (stealth.isActive()) stealth.syncNav(navOpts());
  else syncThemeColor();
}

try {
  applyCbMode(localStorage.getItem(STORAGE_CB_MODE) === '1');
} catch {
  applyCbMode(false);
}

const toggleCbMode = () => applyCbMode(!document.documentElement.classList.contains('cb-mode'));
cbToggleBtn.addEventListener('click', toggleCbMode);
landingCbBtn.addEventListener('click', toggleCbMode);

function applyDarkMode(enabled) {
  document.documentElement.classList.toggle('dark-mode', enabled);
  const tip = enabled ? 'Dark Mode: ON (click to disable)' : 'Toggle Dark Mode';
  for (const btn of [darkToggleBtn, landingDarkBtn]) {
    if (!btn) continue;
    btn.classList.toggle('active', enabled);
    btn.setAttribute('aria-pressed', String(enabled));
    btn.replaceChildren(createIcon(enabled ? 'sun' : 'moon'));
    btn.title = tip;
  }
  try {
    localStorage.setItem(STORAGE_DARK_MODE, enabled ? '1' : '0');
  } catch { /* ignore */ }
  syncThemeColor();
}

try {
  applyDarkMode(localStorage.getItem(STORAGE_DARK_MODE) === '1');
} catch {
  applyDarkMode(false);
}

for (const el of document.querySelectorAll('[data-ui-icon]')) {
  el.replaceWith(createIcon(el.dataset.uiIcon, { inline: el.dataset.uiIconInline === '1' }));
}

const toggleDarkMode = () => applyDarkMode(!document.documentElement.classList.contains('dark-mode'));
darkToggleBtn?.addEventListener('click', toggleDarkMode);
landingDarkBtn?.addEventListener('click', toggleDarkMode);

brandHomeBtn.addEventListener('click', () => {
  if (navMode !== 'house') switchNav('house');
});

navPlayBtn.addEventListener('click', () => {
  if (navMode !== 'play') switchNav('play');
});

function openSoloHub() {
  stopTickLoop();
  track.stop();
  journeyScene.stop();
  coffeeScene.stop();
  soulsScene.stop();
  battle.exit();
  bongoCat.reset();
  finishing = false;
  activeStoryChapter = null;
  activeQuoteMeta = null;
  nextUnlockedChapterId = null;
  engine = null;
  currentRun = null;

  soloSubMode = 'hub';
  soloSubmodeBar.hidden = true;
  durationNavEl.hidden = true;
  quoteLengthNavEl.hidden = true;
  soloTrackWrap.hidden = true;
  coffeeStageWrap.hidden = true;
  soulsStageWrap.hidden = true;
  hideTrainChrome();
  journeyMapPanel.hidden = true;
  journeyTrackWrap.hidden = true;
  journeyBackBtn.hidden = true;
  quoteSourceLine.hidden = true;
  resQuoteSource.hidden = true;
  if (soloModeHubEl) soloModeHubEl.hidden = false;
  document.getElementById('typing-section').hidden = true;
  document.getElementById('results-card').hidden = true;
  document.body.classList.remove('is-typing');
  view.showError('');
  retryBtn.hidden = true;
  inputEl.blur();
  refreshCardArt();
  syncStealthLock();
}

function enterSoloSubmode(next, { force = false } = {}) {
  if (
    !force
    && next === soloSubMode
    && (next !== 'journey' || !journeyMapPanel.hidden)
    && (next !== 'train' || !soloTrainPanel.hidden)
  ) return;
  soloSubMode = next;
  if (soloModeHubEl) soloModeHubEl.hidden = true;
  soloSubmodeBar.hidden = false;
  updateSoloSubmodeButtons();
  if (navMode !== 'solo') return;
  if (soloSubMode === 'journey') {
    openJourneyMap();
  } else if (soloSubMode === 'train') {
    openTrainPanel();
  } else if (soloSubMode === 'quotes') {
    loadQuoteRun(quoteLength);
  } else if (soloSubMode === 'souls') {
    track.stop();
    journeyScene.stop();
    coffeeScene.stop();
    loadSoulsLikeRun();
  } else {
    journeyScene.stop();
    coffeeScene.stop();
    soulsScene.stop();
    if (!stealth.isActive()) track.start();
    loadSoloRun(durationSecs);
  }
}

playSoloBtn.addEventListener('click', () => {
  soloSubMode = 'hub';
  switchNav('solo');
});

playMultiBtn.addEventListener('click', () => {
  switchNav('battle');
});

if (soloHubBackBtn) {
  soloHubBackBtn.addEventListener('click', () => {
    switchNav('play');
  });
}

for (const btn of soloPickButtons) {
  btn.addEventListener('click', () => {
    const next = btn.dataset.soloPick;
    if (!next) return;
    if (navMode !== 'solo') {
      soloSubMode = next;
      switchNav('solo');
    } else {
      enterSoloSubmode(next, { force: true });
    }
  });
}

soloBackModesBtn.addEventListener('click', () => {
  openSoloHub();
});

guideBtn.addEventListener('click', () => {
  switchNav(navMode === 'guide' ? (lastAppNav || 'house') : 'guide');
});

landingBackBtn.addEventListener('click', () => {
  switchNav(lastAppNav || 'house');
});

landingScrollBtn.addEventListener('click', () => {
  landingFeaturesEl.scrollIntoView({ behavior: 'smooth' });
});

const landingCardInfos = [...landingRootEl.querySelectorAll('.landing-card-info')];
function closeLandingCardInfos(except = null) {
  for (const el of landingCardInfos) {
    if (el === except) continue;
    el.classList.remove('is-open');
    el.querySelector('.card-info-btn').setAttribute('aria-expanded', 'false');
  }
}
for (const el of landingCardInfos) {
  const btn = el.querySelector('.card-info-btn');
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const next = !el.classList.contains('is-open');
    closeLandingCardInfos(el);
    el.classList.toggle('is-open', next);
    btn.setAttribute('aria-expanded', String(next));
  });
}
document.addEventListener('click', (e) => {
  if (!landingRootEl.hidden && !e.target.closest('.landing-card-info')) closeLandingCardInfos();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || landingRootEl.hidden) return;
  closeLandingCardInfos();
  if (document.activeElement?.classList.contains('card-info-btn')) document.activeElement.blur();
});

async function saveLandingNameIfChanged() {
  const nick = landingNameInput.value.trim().slice(0, 16);
  if (nick && (!profileData || nick !== profileData.nickname)) {
    try {
      const { res, data } = await fetchJson('/api/profile/update', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nickname: nick }),
      });
      if (res.ok && data?.player_id) applyProfileEverywhere(data);
    } catch { /* continue with current profile */ }
  }
}

async function enterPlayFromLanding() {
  if (!isExistingPlayerForRedesign(profileData, { hasSeenWelcome: hasSeenWelcome() })) {
    redesignNotice.markSeen();
  }
  await saveLandingNameIfChanged();
  markWelcomeSeen();
  switchNav('play');
}

landingPlayTopBtn.addEventListener('click', enterPlayFromLanding);
landingStartBtn.addEventListener('click', enterPlayFromLanding);

wireSyncControls({
  genBtn: landingGenSyncBtn,
  copyBtn: landingCopySyncBtn,
  codeEl: landingSyncCodeEl,
  codeRowEl: landingCodeRow,
  genMsgEl: landingGenMsg,
  linkInput: landingSyncInput,
  linkBtn: landingSyncBtn,
  backupBtn: landingBackupBtn,
  backupInput: landingBackupInput,
  linkMsgEl: landingSyncMsg,
  emptyLinkMsg: 'Paste your sync code first.',
  beforeGenerate: saveLandingNameIfChanged,
  onGenerated: refreshProfile,
  onLinked(data) {
    applyProfileEverywhere(data);
    landingSyncMsg.textContent = `Welcome back, ${data.nickname}! Your cats, house & stats are restored.`;
    markWelcomeSeen();
    switchNav('house', null, { skipProfileRefresh: true });
  },
  onRestored(data) {
    applyProfileEverywhere(data.profile);
    landingSyncMsg.textContent = data.mode === 'relinked'
      ? `Welcome back, ${data.profile.nickname}! Linked to your live account.`
      : `Welcome back, ${data.profile.nickname}! Signed backup restored.`;
    markWelcomeSeen();
    switchNav('house', null, { skipProfileRefresh: true });
  },
});

topStreakEl.addEventListener('click', () => switchNav('stats'));
topPointsEl.addEventListener('click', () => switchNav('gacha'));

for (const btn of quoteLengthButtons) {
  btn.addEventListener('click', () => {
    quoteLength = btn.dataset.quoteLen;
    if (navMode === 'solo' && soloSubMode === 'quotes') {
      loadQuoteRun(quoteLength);
    }
  });
}

for (const btn of soloSubmodeButtons) {
  btn.addEventListener('click', () => {
    const next = btn.dataset.soloSubmode;
    if (next) enterSoloSubmode(next);
  });
}

journeyBackBtn.addEventListener('click', () => openJourneyMap());
journeyChaptersBtn.addEventListener('click', () => openJourneyMap());
trainBackBtn?.addEventListener('click', () => openTrainPanel());
trainBoardBtn?.addEventListener('click', () => openTrainPanel());
nextChapterBtn.addEventListener('click', () => {
  if (nextUnlockedChapterId) startJourneyChapter(nextUnlockedChapterId);
});

const reloadCurrentSolo = () => {
  if (isJourneyRun()) startJourneyChapter(activeStoryChapter.id);
  else if (isQuoteRun()) loadQuoteRun(quoteLength);
  else if (isSoulsLikeRun()) loadSoulsLikeRun();
  else if (isTrainRun()) loadTrainDrill(lastTrainConfig);
  else loadSoloRun(durationSecs);
};

restartBtn.addEventListener('click', reloadCurrentSolo);
finishRunBtn?.addEventListener('click', endInfiniteRun);
nextTestBtn.addEventListener('click', reloadCurrentSolo);
retryBtn.addEventListener('click', reloadCurrentSolo);

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  const registerSw = () => navigator.serviceWorker.register('/sw.js').catch(() => {});
  if (document.readyState === 'complete') registerSw();
  else window.addEventListener('load', registerSw, { once: true });
}

await bootstrapCatalogAndProfile();

const roomMatch = window.location.pathname.match(/^\/room\/([A-Za-z0-9]{4,10})\/?$/);
const initialStealth = document.documentElement.dataset.stealth;
if (initialStealth) {
  enterStealth(initialStealth, { fromReload: true, roomCode: roomMatch ? roomMatch[1].toUpperCase() : null });
} else if (roomMatch) {
  switchNav('battle', roomMatch[1].toUpperCase());
} else if (shouldSkipLanding()) {
  markWelcomeSeen();
  switchNav('house', null, { skipProfileRefresh: true });
} else {
  switchNav('guide');
}
