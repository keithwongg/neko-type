import { createBadgePill } from './badges.js';
import { CAT_ROSTER, compareCatsByRarity, getCat, renderCatPreview } from './cat-sprites.js';
import { createDuelArena } from './duel-arena.js';
import { fetchJson } from './http.js';
import { createIcon } from './icons.js';
import { renderCardArt } from './landing-hero.js';
import { createRaceTrack, normalizeRaceTheme } from './race-track.js';
import { createTrainingTrack, renderStylePreview } from './training-track.js';
import { renderWeaponPreview, sanitizeWeapon, weaponLabel, WEAPONS } from './weapons.js';

const STORAGE_NAME = 'neko_type_name';
const STORAGE_CAT = 'neko_type_cat';
const STORAGE_STYLE = 'neko_type_battle_style';
const STORAGE_MULTI_STYLE = 'neko_type_multi_style';
const STORAGE_WEAPON = 'neko_battle_weapon';
const PARRY_QTE_STRAY_GRACE_MS = 250;

const MULTI_STYLES = new Set(['space', 'track', 'beach', 'city', 'jungle', 'mountain']);

function sanitizeMultiStyle(raw) {
  if (raw === 'nyan') return 'space';
  return MULTI_STYLES.has(raw) ? raw : 'space';
}

function sanitizeBattleStyle(raw) {
  if (raw === 'duel') return 'duel';
  return sanitizeMultiStyle(raw);
}

export function loadSavedCatId() {
  try {
    return getCat(localStorage.getItem(STORAGE_CAT) || 'mochi').id;
  } catch {
    return 'mochi';
  }
}

function loadProfile() {
  let name = '';
  let catId = 'mochi';
  let style = 'space';
  let multiStyle = 'space';
  let weapon = 'sword';
  try {
    name = localStorage.getItem(STORAGE_NAME) || '';
    catId = localStorage.getItem(STORAGE_CAT) || 'mochi';
    style = sanitizeBattleStyle(localStorage.getItem(STORAGE_STYLE) || 'space');
    multiStyle = sanitizeMultiStyle(localStorage.getItem(STORAGE_MULTI_STYLE) || (style === 'duel' ? 'space' : style));
    weapon = sanitizeWeapon(localStorage.getItem(STORAGE_WEAPON) || 'sword');
  } catch { /* ignore private browsing storage blocks */ }
  if (!name) {
    name = `Guest-Neko-${Math.floor(1000 + Math.random() * 9000)}`;
    try { localStorage.setItem(STORAGE_NAME, name); } catch { /* ignore */ }
  }
  return { name, catId: getCat(catId).id, style, multiStyle, weapon };
}

function saveProfile(name, catId, style, multiStyle, weapon = 'sword') {
  try {
    localStorage.setItem(STORAGE_NAME, name);
    localStorage.setItem(STORAGE_CAT, catId);
    localStorage.setItem(STORAGE_STYLE, style);
    localStorage.setItem(STORAGE_MULTI_STYLE, multiStyle);
    localStorage.setItem(STORAGE_WEAPON, sanitizeWeapon(weapon));
  } catch { /* ignore */ }
}

export function createBattleController({ typingHost, onDurationLock, onCatChange, onProfileRefresh, onBackToPlay, onExitPractice }) {
  const rootEl = document.getElementById('battle-root');
  const errorEl = document.getElementById('battle-error');

  // Multiplayer format hub (1v1 vs Many)
  const modeHubEl = document.getElementById('battle-mode-hub');
  const modeBackBtn = document.getElementById('btn-battle-mode-back');
  const multi1v1Btn = document.getElementById('btn-multi-1v1');
  const multiManyBtn = document.getElementById('btn-multi-many');

  // Entry lobby
  const entryEl = document.getElementById('battle-entry');
  const entryBadgeEl = document.getElementById('battle-entry-badge');
  const entryBackBtn = document.getElementById('btn-battle-entry-back');
  const nameInput = document.getElementById('battle-name-input');
  const durGroupEl = document.getElementById('battle-dur-group');
  const catGridEl = document.getElementById('cat-picker-grid');
  const multiStyleSectionEl = document.getElementById('multi-style-section');
  const duelModeCardEl = document.getElementById('duel-mode-card');
  const entryWeaponRowEl = document.getElementById('entry-weapon-row');
  const entryWeaponGridEl = document.getElementById('entry-weapon-grid');
  const styleButtons = Array.from(document.querySelectorAll('[data-battle-style]'));
  const quickBtn = document.getElementById('btn-quick-battle');
  const createPrivBtn = document.getElementById('btn-create-private');
  const joinCodeInput = document.getElementById('join-code-input');
  const joinCodeBtn = document.getElementById('btn-join-code');

  // Waiting room
  const waitingEl = document.getElementById('battle-waiting');
  const roomBadgeEl = document.getElementById('battle-room-badge');
  const roomStatusEl = document.getElementById('battle-room-status');
  const shareCardEl = document.getElementById('battle-share-card');
  const shareInviteLabelEl = document.getElementById('share-invite-label');
  const qrImgEl = document.getElementById('room-qr-img');
  const shareUrlEl = document.getElementById('share-url-text');
  const copyLinkBtn = document.getElementById('btn-copy-link');
  const rosterEl = document.getElementById('battle-roster');
  const waitCatStripEl = document.getElementById('wait-cat-strip');
  const waitWeaponRowEl = document.getElementById('wait-weapon-row');
  const waitWeaponGridEl = document.getElementById('wait-weapon-grid');
  const pingBannerEl = document.getElementById('battle-ping-banner');
  const pingTextEl = document.getElementById('battle-ping-text');
  const pingReadyBtn = document.getElementById('btn-ping-ready');
  const pingDismissBtn = document.getElementById('btn-ping-dismiss');
  const guestReadyControlsEl = document.getElementById('guest-ready-controls');
  const toggleReadyBtn = document.getElementById('btn-toggle-ready');
  const hostStyleRowEl = document.getElementById('host-style-row');
  const hostStyleButtons = Array.from(document.querySelectorAll('[data-host-style]'));
  const hostControlsEl = document.getElementById('host-controls');
  const addBotBtn = document.getElementById('btn-add-bot');
  const startRaceBtn = document.getElementById('btn-start-race');
  const leaveRoomBtn = document.getElementById('btn-leave-room');
  const spectateBannerEl = document.getElementById('battle-spectate-banner');
  const spectateLeaveBtn = document.getElementById('btn-spectate-leave');

  // Racing / Duel stage
  const raceWrapEl = document.getElementById('battle-race-wrap');
  const nyanStageEl = document.getElementById('nyan-race-stage');
  const ovalStageEl = document.getElementById('oval-race-stage');
  const duelStageEl = document.getElementById('duel-race-stage');
  const countdownEl = document.getElementById('race-countdown');

  const nyanTrack = createRaceTrack(
    document.getElementById('race-canvas'),
    document.getElementById('race-rank-badge'),
    document.getElementById('race-labels'),
  );
  const ovalBattleTrack = createTrainingTrack(
    document.getElementById('battle-track-canvas'),
    document.getElementById('battle-track-badge'),
    document.getElementById('battle-track-laps'),
  );

  const duelArena = createDuelArena(document.getElementById('duel-canvas'), {
    leftNameEl: document.getElementById('duel-left-name'),
    leftHpEl: document.getElementById('duel-left-hp'),
    leftHpBarEl: document.getElementById('duel-left-hp-bar'),
    leftProgEl: document.getElementById('duel-left-prog'),
    leftStatusEl: document.getElementById('duel-left-status'),
    rightNameEl: document.getElementById('duel-right-name'),
    rightHpEl: document.getElementById('duel-right-hp'),
    rightHpBarEl: document.getElementById('duel-right-hp-bar'),
    rightProgEl: document.getElementById('duel-right-prog'),
    rightStatusEl: document.getElementById('duel-right-status'),
    roundBadgeEl: document.getElementById('duel-round-badge'),
    bannerEl: document.getElementById('duel-banner'),
  });

  // Results
  const resultsEl = document.getElementById('battle-results');
  const resultsSubEl = document.getElementById('battle-results-sub');
  const standingsEl = document.getElementById('battle-standings');
  const rematchBtn = document.getElementById('btn-rematch');
  const rematchWaitEl = document.getElementById('rematch-wait-note');
  const playAgainBtn = document.getElementById('btn-play-again-public');
  const backLobbyBtn = document.getElementById('btn-back-lobby');

  const profile = loadProfile();
  let preferredDuration = 30;
  let active = false;
  let activeRaceStyle = profile.style; // 'space' | 'track' | 'beach' | 'city' | 'duel'
  let ws = null;
  let pendingSend = null;
  let needsGuestSession = false;
  let sessionInitPromise = null;
  let connectGen = 0;
  let pendingConnectGen = -1;
  let lastPlayerId = null;
  let youId = null;
  let roomState = null;
  let waitTimerId = null;
  let waitEndsAtMs = 0;
  let progressTimerId = null;
  let lastProgress = { trackChars: 0, liveWpm: 0 };
  let submittedThisRace = false;
  let lastLoadedWordsKey = '';
  let lastStartedRaceKey = '';
  let ownedCatIds = ['mochi'];
  let activeParryQte = null; // { round, receivedAt, isDefender, sent }
  let practiceConfig = null; // { weapon, dummyWpm } | null
  const pingCooldownUntil = new Map();
  const pingCooldownTimers = new Map();
  const weaponPickers = new Map(); // container -> { buttons, infos }

  nameInput.value = profile.name;
  if (pingBannerEl) pingBannerEl.hidden = true;
  if (spectateBannerEl) spectateBannerEl.hidden = true;

  function persistProfile() {
    saveProfile(profile.name, profile.catId, profile.style, profile.multiStyle, profile.weapon);
  }

  function clearPingCooldowns() {
    for (const id of pingCooldownTimers.values()) clearTimeout(id);
    pingCooldownTimers.clear();
    pingCooldownUntil.clear();
  }

  function hidePingBanner() {
    if (pingBannerEl) pingBannerEl.hidden = true;
  }

  function getLocalRacer(state = roomState) {
    if (!state || !youId || !Array.isArray(state.racers)) return null;
    return state.racers.find((r) => r.id === youId) || null;
  }

  function isLocalSpectating(state = roomState) {
    return Boolean(getLocalRacer(state)?.spectating);
  }

  const WEAPON_INFO_ICON_SVG = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.5" r="1.4" fill="currentColor"/><path d="M12 11.5v5.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';

  function promptForLocal(state) {
    return {
      words: state.words || [],
      quoteSource: state.quote_source || '',
    };
  }

  function closeWeaponInfos(except = null) {
    for (const { infos } of weaponPickers.values()) {
      for (const { info, btn } of infos) {
        if (info === except) continue;
        info.classList.remove('is-open');
        btn.setAttribute('aria-expanded', 'false');
      }
    }
  }

  function buildWeaponCards(container) {
    if (!container) return;
    container.replaceChildren();
    const prefix = container.id || 'weapons';
    const buttons = [];
    const infos = [];
    for (const w of WEAPONS) {
      const wrap = document.createElement('div');
      wrap.className = 'weapon-card-wrap';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'weapon-card';
      btn.dataset.weaponId = w.id;

      const cv = document.createElement('canvas');
      cv.className = 'weapon-preview-canvas';
      cv.setAttribute('aria-hidden', 'true');
      renderWeaponPreview(cv, w.id);

      const title = document.createElement('span');
      title.className = 'weapon-card-name';
      title.textContent = w.label;

      const sub = document.createElement('span');
      sub.className = 'weapon-card-sub';
      sub.textContent = w.summary;

      btn.append(cv, title, sub);
      btn.addEventListener('click', () => selectWeapon(w.id));

      const tipId = `${prefix}-tip-${w.id}`;
      const info = document.createElement('div');
      info.className = 'weapon-card-info';

      const infoBtn = document.createElement('button');
      infoBtn.type = 'button';
      infoBtn.className = 'card-info-btn weapon-info-btn';
      infoBtn.setAttribute('aria-label', `How to use ${w.label}`);
      infoBtn.setAttribute('aria-expanded', 'false');
      infoBtn.setAttribute('aria-controls', tipId);
      infoBtn.setAttribute('aria-describedby', tipId);
      infoBtn.innerHTML = WEAPON_INFO_ICON_SVG;
      infoBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = !info.classList.contains('is-open');
        closeWeaponInfos(info);
        info.classList.toggle('is-open', next);
        infoBtn.setAttribute('aria-expanded', String(next));
      });

      const tip = document.createElement('p');
      tip.id = tipId;
      tip.className = 'weapon-card-tip';
      tip.setAttribute('role', 'tooltip');
      const strong = document.createElement('strong');
      strong.textContent = `${w.label}:`;
      tip.append(strong, ` ${w.description}`);

      info.append(infoBtn, tip);
      wrap.append(btn, info);
      container.appendChild(wrap);
      buttons.push(btn);
      infos.push({ info, btn: infoBtn });
    }
    weaponPickers.set(container, { buttons, infos });
  }

  function syncWeaponSelectionUI() {
    for (const { buttons } of weaponPickers.values()) {
      for (const btn of buttons) {
        const selected = btn.dataset.weaponId === profile.weapon;
        btn.classList.toggle('selected', selected);
        btn.setAttribute('aria-pressed', String(selected));
      }
    }
  }

  function selectWeapon(weaponId) {
    closeWeaponInfos();
    profile.weapon = sanitizeWeapon(weaponId);
    persistProfile();
    syncWeaponSelectionUI();
    if (roomState && roomState.phase === 'waiting' && roomState.race_style === 'duel') {
      sendMsg({ type: 'set_weapon', weapon: profile.weapon });
    }
  }

  function clearParryQte() {
    activeParryQte = null;
    duelArena.clearParryQte();
  }

  function trySendParryPress() {
    if (!activeParryQte || !activeParryQte.isDefender || activeParryQte.sent) return;
    if (performance.now() - activeParryQte.receivedAt < PARRY_QTE_STRAY_GRACE_MS) return;
    activeParryQte.sent = true;
    sendMsg({ type: 'parry_press', round: activeParryQte.round });
  }

  function onParryKeydown(e) {
    if (!activeParryQte || !activeParryQte.isDefender) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code !== 'Space' && e.key !== ' ') return;
    e.preventDefault();
    if (e.repeat) return;
    trySendParryPress();
  }

  function showBattleError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  }

  function buildCatCards(container, compact = false) {
    container.replaceChildren();
    const ownedSet = new Set(ownedCatIds);
    const list = CAT_ROSTER.filter((c) => ownedSet.has(c.id)).sort(compareCatsByRarity);
    const catsToShow = list.length > 0 ? list : [getCat('mochi')];
    for (const cat of catsToShow) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `${compact ? 'cat-chip' : 'cat-card'} rarity-${cat.rarity}`;
      btn.dataset.catId = cat.id;

      const cv = document.createElement('canvas');
      cv.className = compact ? 'cat-chip-canvas' : 'cat-preview-canvas';
      renderCatPreview(cv, cat);

      const label = document.createElement('span');
      label.className = 'cat-card-name';
      label.textContent = cat.name;

      btn.appendChild(cv);
      btn.appendChild(label);

      if (!compact) {
        const swatch = document.createElement('span');
        swatch.className = 'trail-swatch';
        for (const color of cat.trail) {
          const dot = document.createElement('i');
          dot.style.background = color;
          swatch.appendChild(dot);
        }
        btn.appendChild(swatch);
      }

      btn.addEventListener('click', () => selectCat(cat.id));
      container.appendChild(btn);
    }
  }

  let catsDirty = false;

  function flushCatPickers() {
    catsDirty = false;
    buildCatCards(catGridEl, false);
    buildCatCards(waitCatStripEl, true);
    syncCatSelectionUI();
    refreshStylePreviews();
  }

  function syncFromProfile(serverProfile) {
    if (!serverProfile) return;
    const nextPlayerId = serverProfile.player_id || null;
    if (lastPlayerId && nextPlayerId !== lastPlayerId) {
      clearNameSaveTimer();
    }
    lastPlayerId = nextPlayerId;
    needsGuestSession = !serverProfile.player_id;
    ownedCatIds = serverProfile.cats.map((c) => c.cat_id);
    if (serverProfile.nickname) {
      profile.name = serverProfile.nickname;
      if (document.activeElement !== nameInput) nameInput.value = profile.name;
    }
    if (serverProfile.active_cat_id && ownedCatIds.includes(serverProfile.active_cat_id)) {
      profile.catId = serverProfile.active_cat_id;
    } else if (!ownedCatIds.includes(profile.catId)) {
      profile.catId = 'mochi';
    }
    persistProfile();
    if (!rootEl.hidden) {
      flushCatPickers();
    } else {
      catsDirty = true;
    }
  }

  function syncCatSelectionUI() {
    for (const btn of document.querySelectorAll('[data-cat-id]')) {
      const selected = btn.dataset.catId === profile.catId;
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-pressed', String(selected));
    }
  }

  function syncStyleSelectionUI() {
    const isDuel = profile.style === 'duel';
    if (entryBadgeEl) entryBadgeEl.textContent = isDuel ? 'MULTIPLAYER · 1V1 CAT DUEL' : 'MULTIPLAYER · MANY';
    if (durGroupEl) durGroupEl.hidden = isDuel;
    if (multiStyleSectionEl) multiStyleSectionEl.hidden = isDuel;
    if (duelModeCardEl) duelModeCardEl.hidden = !isDuel;
    if (entryWeaponRowEl) entryWeaponRowEl.hidden = !isDuel;

    for (const btn of styleButtons) {
      const selected = btn.dataset.battleStyle === profile.multiStyle;
      btn.classList.toggle('active', selected);
      btn.setAttribute('aria-pressed', String(selected));
    }
    syncQuickButtonText();
  }

  function refreshStylePreviews() {
    for (const cv of document.querySelectorAll('[data-style-preview]')) {
      renderStylePreview(cv, cv.dataset.stylePreview, profile.catId);
    }
    for (const cv of rootEl.querySelectorAll('[data-card-art]')) {
      renderCardArt(cv, cv.dataset.cardArt, profile.catId);
    }
  }

  function selectCat(catId) {
    profile.catId = getCat(catId).id;
    persistProfile();
    syncCatSelectionUI();
    refreshStylePreviews();
    if (onCatChange) onCatChange(profile.catId);
    if (roomState && roomState.phase === 'waiting') {
      sendMsg({ type: 'update_profile', name: profile.name, cat_id: profile.catId });
    }
  }

  let nameSaveTimer = null;
  function clearNameSaveTimer() {
    if (nameSaveTimer !== null) {
      clearTimeout(nameSaveTimer);
      nameSaveTimer = null;
    }
  }
  nameInput.addEventListener('input', () => {
    profile.name = nameInput.value.trim().slice(0, 16) || 'Neko';
    persistProfile();
    clearNameSaveTimer();
    nameSaveTimer = setTimeout(() => {
      nameSaveTimer = null;
      fetch('/api/profile/update', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nickname: profile.name }),
      }).catch(() => {});
    }, 500);
  });

  function clearWaitTimer() {
    if (waitTimerId !== null) {
      clearInterval(waitTimerId);
      waitTimerId = null;
    }
  }

  function clearProgressTimer() {
    if (progressTimerId !== null) {
      clearInterval(progressTimerId);
      progressTimerId = null;
    }
  }

  function setUrlPath(path) {
    if (window.location.pathname !== path) {
      window.history.replaceState(null, '', path);
    }
  }

  function stopRaceRenderers() {
    nyanTrack.stop();
    ovalBattleTrack.stop();
    duelArena.stop();
  }

  function activateRaceRenderer(style) {
    activeRaceStyle = sanitizeBattleStyle(style);
    const isTrack = activeRaceStyle === 'track';
    const isDuel = activeRaceStyle === 'duel';
    const isSprint = !isTrack && !isDuel;

    nyanStageEl.hidden = !isSprint;
    ovalStageEl.hidden = !isTrack;
    duelStageEl.hidden = !isDuel;

    raceWrapEl.classList.remove('race-wrap-space', 'race-wrap-beach', 'race-wrap-city', 'race-wrap-jungle', 'race-wrap-mountain', 'race-wrap-oval', 'race-wrap-duel');
    if (isDuel) {
      raceWrapEl.classList.add('race-wrap-duel');
      nyanTrack.stop();
      ovalBattleTrack.stop();
      duelArena.start();
    } else if (isTrack) {
      raceWrapEl.classList.add('race-wrap-oval');
      nyanTrack.stop();
      duelArena.stop();
      ovalBattleTrack.start();
    } else {
      const theme = normalizeRaceTheme(activeRaceStyle);
      raceWrapEl.classList.add(`race-wrap-${theme}`);
      nyanTrack.setTheme(theme);
      ovalBattleTrack.stop();
      duelArena.stop();
      nyanTrack.start();
    }
  }

  function showSubView(view, style = activeRaceStyle) {
    closeWeaponInfos();
    modeHubEl.hidden = view !== 'mode';
    entryEl.hidden = view !== 'entry';
    waitingEl.hidden = view !== 'waiting';
    raceWrapEl.hidden = view !== 'race';
    resultsEl.hidden = view !== 'results';
    if (view !== 'waiting') hidePingBanner();
    if (view !== 'race' && spectateBannerEl) spectateBannerEl.hidden = true;
    if (view === 'race') {
      activateRaceRenderer(style);
    } else {
      stopRaceRenderers();
    }
    if (view !== 'race') {
      typingHost.clearBattleTyping();
    }
  }

  function ensureSocket(onOpenMsg) {
    showBattleError('');
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(onOpenMsg));
      return;
    }
    pendingSend = onOpenMsg;
    if (ws && ws.readyState === WebSocket.CONNECTING) return;

    const openSocketNow = () => {
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${proto}//${window.location.host}/ws/rooms`);
      ws = socket;

      socket.addEventListener('open', () => {
        if (ws !== socket) return;
        if (pendingSend) {
          socket.send(JSON.stringify(pendingSend));
          pendingSend = null;
        }
      });

      socket.addEventListener('message', (evt) => {
        if (ws !== socket) return;
        let msg;
        try { msg = JSON.parse(evt.data); } catch { return; }
        handleServerMsg(msg);
      });

      socket.addEventListener('close', () => {
        if (ws !== socket) return;
        const hadPendingJoin = Boolean(pendingSend) || window.location.pathname.startsWith('/room/');
        ws = null;
        pendingSend = null;
        clearWaitTimer();
        clearProgressTimer();
        clearPingCooldowns();
        hidePingBanner();
        clearParryQte();
        if (spectateBannerEl) spectateBannerEl.hidden = true;
        if (active && (roomState || hadPendingJoin)) {
          const wasInRoom = Boolean(roomState);
          const wasPractice = Boolean(practiceConfig || roomState?.is_practice);
          roomState = null;
          practiceConfig = null;
          onDurationLock(false, preferredDuration);
          if (wasPractice) {
            showSubView('none');
            onExitPractice?.();
          } else {
            showSubView('mode');
          }
          setUrlPath('/');
          showBattleError(wasInRoom
            ? 'Disconnected from battle server. Try rejoining.'
            : 'Could not connect to battle server. Try rejoining.');
        }
      });
    };

    if (needsGuestSession) {
      pendingConnectGen = connectGen;
      if (!sessionInitPromise) {
        sessionInitPromise = fetchJson('/api/profile/update', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{}',
        })
          .then(({ res, data }) => { if (res.ok && data?.player_id) syncFromProfile(data); })
          .catch(() => {})
          .finally(() => {
            sessionInitPromise = null;
            if (active && pendingSend && pendingConnectGen === connectGen) openSocketNow();
          });
      }
      return;
    }

    openSocketNow();
  }

  function sendMsg(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function submitFinalWords(forced = false) {
    if (submittedThisRace || !roomState || isLocalSpectating()) return;
    submittedThisRace = true;
    clearProgressTimer();
    const sub = forced
      ? typingHost.forceCollectSubmission(roomState.duration_secs)
      : typingHost.collectSubmission();
    if (!sub) return;
    sendMsg({
      type: 'submit',
      completed_words: sub.completed_words,
      current_word: sub.current_word,
      elapsed_ms: sub.elapsed_ms,
      keystrokes: sub.keystrokes,
    });
  }

  function styleLabel(style) {
    switch (sanitizeBattleStyle(style)) {
      case 'track': return 'RUNNING TRACK';
      case 'beach': return 'BEACH';
      case 'city': return 'CITY';
      case 'jungle': return 'JUNGLE';
      case 'mountain': return 'MOUNTAIN';
      case 'duel': return '1V1 DUEL · 5 HP';
      default: return 'SPACE';
    }
  }

  function renderWaitingRoom(state) {
    clearProgressTimer();
    onDurationLock(true, state.duration_secs);
    showSubView('waiting');

    const isDuel = state.race_style === 'duel';
    const durLabel = isDuel ? '10s ROUNDS' : (state.duration_secs === 60 ? '1m' : '30s');
    const stLabel = styleLabel(state.race_style);
    const me = getLocalRacer(state);
    if (spectateBannerEl) spectateBannerEl.hidden = true;
    if (waitWeaponRowEl) waitWeaponRowEl.hidden = !isDuel;
    if (isDuel && me?.weapon) {
      profile.weapon = sanitizeWeapon(me.weapon);
      syncWeaponSelectionUI();
    }

    const isHost = !state.is_public && state.host_id === youId;
    if (state.is_public) {
      roomBadgeEl.textContent = isDuel
        ? `PUBLIC · ${stLabel}`
        : `PUBLIC · ${stLabel} · ${durLabel}`;
      shareCardEl.hidden = true;
      hostControlsEl.hidden = true;
      hostStyleRowEl.hidden = true;
      if (guestReadyControlsEl) guestReadyControlsEl.hidden = true;
      hidePingBanner();
      setUrlPath('/');

      waitEndsAtMs = performance.now() + state.wait_remaining_ms;
      const cap = isDuel ? 2 : 4;
      const updatePublicStatus = () => {
        const secs = Math.max(0, Math.ceil((waitEndsAtMs - performance.now()) / 1000));
        const count = roomState ? roomState.racers.length : 1;
        roomStatusEl.textContent = isDuel
          ? `Waiting for challenger (${count}/${cap}) · bot joins in ${secs}s`
          : `Waiting for cats (${count}/${cap}) · bots join in ${secs}s`;
      };
      updatePublicStatus();
      clearWaitTimer();
      waitTimerId = setInterval(updatePublicStatus, 250);
    } else {
      clearWaitTimer();
      roomBadgeEl.textContent = isDuel
        ? `PRIVATE · ${state.code} · ${stLabel}`
        : `PRIVATE · ${state.code} · ${stLabel} · ${durLabel}`;
      if (!state.is_practice) setUrlPath(`/room/${state.code}`);

      if (shareInviteLabelEl) {
        shareInviteLabelEl.textContent = isDuel
          ? 'invite 1 challenger (1v1 · max 2 fighters)'
          : 'invite friends (unlimited players)';
      }

      const inviteUrl = `${window.location.origin}/room/${state.code}`;
      shareUrlEl.textContent = inviteUrl;
      const qrSrc = `/api/rooms/${state.code}/qr.svg`;
      if (qrImgEl.getAttribute('src') !== qrSrc) {
        qrImgEl.src = qrSrc;
      }
      shareCardEl.hidden = false;

      hostControlsEl.hidden = !isHost;
      hostStyleRowEl.hidden = !isHost || isDuel;
      for (const btn of hostStyleButtons) {
        const selected = btn.dataset.hostStyle === state.race_style;
        btn.classList.toggle('active', selected);
        btn.setAttribute('aria-pressed', String(selected));
      }

      if (guestReadyControlsEl) guestReadyControlsEl.hidden = isHost || !me;
      if (toggleReadyBtn && me) {
        const isReady = Boolean(me.ready);
        toggleReadyBtn.textContent = isReady ? '✓ ready' : 'ready up';
        toggleReadyBtn.setAttribute('aria-pressed', String(isReady));
        toggleReadyBtn.classList.toggle('btn-primary', isReady);
        toggleReadyBtn.classList.toggle('btn-secondary', !isReady);
        if (isReady) hidePingBanner();
      }

      const botCount = state.racers.filter((r) => r.is_bot).length;
      const maxBots = isDuel ? 1 : 3;
      const readyCount = state.racers.filter((r) => r.ready && (r.is_bot || r.connected)).length;
      const unreadyCount = state.racers.filter((r) => !r.is_bot && r.connected && !r.ready).length;
      addBotBtn.disabled = botCount >= maxBots || (isDuel && state.racers.length >= 2);
      addBotBtn.textContent = `+ add bot (${botCount}/${maxBots})`;
      if (isDuel) {
        startRaceBtn.disabled = state.racers.length < 2;
        startRaceBtn.textContent = state.racers.length >= 2 && readyCount === 1
          ? 'start vs bot (1 spectating)'
          : 'start 1v1 duel';
      } else {
        startRaceBtn.disabled = readyCount < 2;
        startRaceBtn.textContent = unreadyCount > 0
          ? `start battle (${readyCount}/${state.racers.length} ready)`
          : 'start battle';
      }
      roomStatusEl.textContent = isHost
        ? isDuel
          ? `${readyCount}/2 ready (${state.racers.length}/2 in room) — share link/QR or add a bot to duel`
          : `${readyCount}/${state.racers.length} ready — share link/QR or add a bot to start`
        : me?.ready
          ? `${readyCount}/${state.racers.length} ready — waiting for host to start`
          : `${readyCount}/${state.racers.length} ready — click Ready up to join the next battle`;
    }

    const nowMs = Date.now();
    rosterEl.replaceChildren();
    for (const r of state.racers) {
      if (r.ready && pingCooldownUntil.has(r.id)) {
        pingCooldownUntil.delete(r.id);
        clearTimeout(pingCooldownTimers.get(r.id));
        pingCooldownTimers.delete(r.id);
      }
      const card = document.createElement('div');
      card.className = `roster-card${r.id === youId ? ' is-you' : ''}`;

      const cv = document.createElement('canvas');
      cv.className = 'roster-cat-canvas';
      renderCatPreview(cv, r.cat_id, { hat_id: r.hat_id, necklace_id: r.necklace_id }, { friendship: r.id === youId ? null : false });

      const meta = document.createElement('div');
      meta.className = 'roster-meta';

      const nameRow = document.createElement('span');
      nameRow.className = 'roster-name-row';
      const nm = document.createElement('span');
      nm.className = 'roster-name';
      nm.textContent = r.name;
      nameRow.appendChild(nm);
      const badgePill = createBadgePill(r.badge_id);
      if (badgePill) nameRow.appendChild(badgePill);

      const tags = document.createElement('span');
      tags.className = 'roster-tags';
      if (r.id === youId) tags.innerHTML += '<em class="tag tag-you">you</em>';
      if (r.id === state.host_id && !state.is_public) tags.innerHTML += '<em class="tag tag-host">host</em>';
      if (r.is_bot) tags.innerHTML += '<em class="tag tag-bot">bot</em>';
      if (isDuel && r.weapon) tags.innerHTML += `<em class="tag tag-weapon">${weaponLabel(r.weapon)}</em>`;
      if (!state.is_public && !r.is_bot && r.connected && r.id !== state.host_id) {
        tags.innerHTML += r.ready
          ? '<em class="tag tag-ready">ready</em>'
          : '<em class="tag tag-unready">not ready</em>';
      }

      meta.appendChild(nameRow);
      meta.appendChild(tags);
      card.appendChild(cv);
      card.appendChild(meta);

      if (isHost && !r.is_bot && r.connected && r.id !== state.host_id && !r.ready) {
        const pingBtn = document.createElement('button');
        pingBtn.type = 'button';
        pingBtn.className = 'btn-secondary btn-ping';
        const cooling = (pingCooldownUntil.get(r.id) || 0) > nowMs;
        pingBtn.disabled = cooling;
        pingBtn.textContent = cooling ? 'pinged!' : 'ping';
        pingBtn.addEventListener('click', () => {
          sendMsg({ type: 'ping_player', target_id: r.id });
          pingCooldownUntil.set(r.id, Date.now() + 5000);
          clearTimeout(pingCooldownTimers.get(r.id));
          pingCooldownTimers.set(r.id, setTimeout(() => {
            pingCooldownUntil.delete(r.id);
            pingCooldownTimers.delete(r.id);
            if (roomState && roomState.phase === 'waiting') renderWaitingRoom(roomState);
          }, 5000));
          pingBtn.disabled = true;
          pingBtn.textContent = 'pinged!';
        });
        card.appendChild(pingBtn);
      }

      rosterEl.appendChild(card);
    }
  }

  function wordsCharCount(words) {
    if (!words || words.length === 0) return 60;
    return words.reduce((acc, w) => acc + w.length + 1, 0);
  }

  function syncActiveRaceTrackState(state, isRacing) {
    const activeRacers = (state.racers || []).filter((r) => !r.spectating);
    if (state.race_style === 'duel') {
      duelArena.setState({
        racers: activeRacers,
        youId,
        racing: isRacing,
        round: state.round || 1,
        maxChars: wordsCharCount(state.words),
      });
    } else if (state.race_style === 'track') {
      ovalBattleTrack.setBattleState({ racers: activeRacers, youId, racing: isRacing });
    } else {
      nyanTrack.setState({ racers: activeRacers, youId, racing: isRacing });
    }
  }

  function wordsKeyFor(state) {
    const r = state.round || 0;
    const me = getLocalRacer(state);
    const wTag = me?.weapon || 'sword';
    const { words } = promptForLocal(state);
    if (words && words.length > 0) {
      return `${state.code}:r${r}:${wTag}:${words[0]}:${words[1] || ''}:${words.length}`;
    }
    return `${state.code}:r${r}:${wTag}`;
  }

  function ensureRoundLoaded(state) {
    const key = wordsKeyFor(state);
    const spectating = isLocalSpectating(state);
    const prompt = promptForLocal(state);
    if (spectating) {
      typingHost.clearBattleTyping();
      if (spectateBannerEl) spectateBannerEl.hidden = false;
      if (key !== lastLoadedWordsKey) {
        lastLoadedWordsKey = key;
        nyanTrack.reset();
        ovalBattleTrack.reset();
        if (state.race_style === 'duel') {
          if ((state.round || 1) === 1) duelArena.reset();
          else duelArena.clearBanner();
        }
      }
      return { key, spectating: true };
    }
    if (spectateBannerEl) spectateBannerEl.hidden = true;
    if (prompt.words && prompt.words.length > 0 && key !== lastLoadedWordsKey) {
      lastLoadedWordsKey = key;
      nyanTrack.reset();
      ovalBattleTrack.reset();
      if (state.race_style === 'duel') {
        if ((state.round || 1) === 1) duelArena.reset();
        else duelArena.clearBanner();
      }
      typingHost.prepareBattleWords(prompt.words, state.duration_secs, prompt.quoteSource);
    }
    return { key, spectating: false };
  }

  function renderCountdown(state) {
    clearWaitTimer();
    clearProgressTimer();
    submittedThisRace = false;
    lastProgress = { trackChars: 0, liveWpm: 0 };
    onDurationLock(true, state.duration_secs);
    showSubView('race', state.race_style);

    ensureRoundLoaded(state);
    syncActiveRaceTrackState(state, false);
    countdownEl.textContent = String(Math.max(1, state.countdown_secs));
    countdownEl.classList.remove('go');
    countdownEl.hidden = false;
  }

  function renderRacing(state) {
    clearWaitTimer();
    onDurationLock(true, state.duration_secs);
    showSubView('race', state.race_style);

    const { key, spectating } = ensureRoundLoaded(state);
    syncActiveRaceTrackState(state, true);
    if (key === lastStartedRaceKey) return;
    lastStartedRaceKey = key;
    submittedThisRace = false;

    countdownEl.textContent = state.race_style === 'duel' ? `ROUND ${state.round || 1}!` : 'GO!';
    countdownEl.classList.add('go');
    countdownEl.hidden = false;
    setTimeout(() => {
      if (roomState && roomState.phase === 'racing') countdownEl.hidden = true;
    }, 520);

    if (spectating) {
      clearProgressTimer();
      return;
    }

    typingHost.startBattleTyping({
      onProgress({ trackChars, liveWpm }) {
        lastProgress = { trackChars, liveWpm };
        if (activeRaceStyle === 'duel') {
          duelArena.setLocalProgress({ trackChars, liveWpm });
        } else if (activeRaceStyle === 'track') {
          ovalBattleTrack.setLocalProgress({ trackChars, liveWpm });
        } else {
          nyanTrack.setLocalProgress({ trackChars, liveWpm });
        }
      },
      onHit() {
        if (activeRaceStyle === 'duel') duelArena.hit();
      },
      onError() {
        if (activeRaceStyle === 'track') ovalBattleTrack.triggerError();
        else if (activeRaceStyle !== 'duel') nyanTrack.triggerLocalError();
      },
      onFinish() {
        submitFinalWords(false);
      },
    });

    clearProgressTimer();
    progressTimerId = setInterval(() => {
      if (roomState && roomState.phase === 'racing') {
        sendMsg({
          type: 'progress',
          chars: lastProgress.trackChars,
          wpm: lastProgress.liveWpm,
        });
      }
    }, 150);
  }

  function renderDuelIntermission(state) {
    clearWaitTimer();
    clearProgressTimer();
    onDurationLock(true, state.duration_secs);
    showSubView('race', 'duel');
    countdownEl.hidden = true;
    if (isLocalSpectating(state)) {
      typingHost.clearBattleTyping();
      if (spectateBannerEl) spectateBannerEl.hidden = false;
    } else {
      if (spectateBannerEl) spectateBannerEl.hidden = true;
      typingHost.lockBattleTyping();
    }
    syncActiveRaceTrackState(state, false);
  }

  function renderResults(standings) {
    clearWaitTimer();
    clearProgressTimer();
    lastLoadedWordsKey = '';
    lastStartedRaceKey = '';
    showSubView('results');

    const isDuel = roomState && roomState.race_style === 'duel';
    const isPractice = Boolean(practiceConfig || roomState?.is_practice);
    if (resultsSubEl) {
      resultsSubEl.textContent = isPractice
        ? '1v1 Training · Base typing points earned (no win bonus) · saved automatically'
        : isDuel
          ? '1v1 Cat Duel · Ranked by remaining HP & rounds won · Winner bonus +30 pts · saved automatically'
          : 'Ranked by canonical Net WPM · Neko Points & daily streaks saved automatically';
    }

    standingsEl.replaceChildren();
    for (const s of standings) {
      const row = document.createElement('div');
      row.className = `standing-row${s.id === youId ? ' is-you' : ''}${s.rank <= 3 ? ` rank-${s.rank}` : ''}`;

      const rankEl = document.createElement('span');
      rankEl.className = 'standing-rank';
      if (isDuel) {
        if (s.rank === 1) rankEl.replaceChildren(createIcon('trophy'), 'WIN');
        else if (s.hp === 0) rankEl.replaceChildren(createIcon('skull'), 'KO');
        else rankEl.textContent = '#2';
      } else if (s.rank >= 1 && s.rank <= 3) {
        rankEl.replaceChildren(createIcon(`medal_${s.rank}`), `#${s.rank}`);
      } else {
        rankEl.textContent = `#${s.rank}`;
      }

      const whoEl = document.createElement('div');
      whoEl.className = 'standing-who';
      const cv = document.createElement('canvas');
      cv.className = 'standing-cat-canvas';
      renderCatPreview(cv, s.cat_id, { hat_id: s.hat_id, necklace_id: s.necklace_id }, { friendship: s.id === youId ? null : false });

      const nm = document.createElement('span');
      nm.className = 'standing-name';
      nm.textContent = s.name;
      whoEl.appendChild(cv);
      whoEl.appendChild(nm);
      const badgePill = createBadgePill(s.badge_id);
      if (badgePill) whoEl.appendChild(badgePill);
      if (s.id === youId) whoEl.insertAdjacentHTML('beforeend', '<em class="tag tag-you">you</em>');
      if (s.is_bot) whoEl.insertAdjacentHTML('beforeend', '<em class="tag tag-bot">bot</em>');

      const wpmEl = document.createElement('span');
      wpmEl.className = 'standing-wpm';
      wpmEl.textContent = `${s.net_wpm} wpm`;

      const detailEl = document.createElement('span');
      detailEl.className = 'standing-acc';
      const maxHp = roomState?.racers?.[0]?.max_hp || 5;
      detailEl.textContent = isDuel
        ? `${s.hp}/${maxHp} HP · ${s.rounds_won}R · ${s.accuracy.toFixed(0)}%`
        : `${s.laps.toFixed(1)}L · ${s.accuracy.toFixed(0)}%`;

      const ptsEl = document.createElement('span');
      ptsEl.className = 'standing-pts';
      ptsEl.textContent = `+${s.points_preview} pts`;

      row.append(rankEl, whoEl, wpmEl, detailEl, ptsEl);
      standingsEl.appendChild(row);
    }

    syncResultsActionButtons();
  }

  function syncResultsActionButtons() {
    const isDuel = activeRaceStyle === 'duel' || roomState?.race_style === 'duel';
    const isPractice = Boolean(practiceConfig || roomState?.is_practice);
    if (isPractice) {
      rematchBtn.hidden = true;
      rematchWaitEl.hidden = true;
      playAgainBtn.hidden = false;
      playAgainBtn.textContent = 'practice again ↻';
      backLobbyBtn.textContent = '← training setup';
      return;
    }
    const isPublic = !roomState || roomState.is_public;
    const isHost = Boolean(roomState && roomState.host_id === youId);
    rematchBtn.hidden = isPublic || !isHost;
    rematchWaitEl.hidden = isPublic || isHost;
    playAgainBtn.hidden = !isPublic;
    playAgainBtn.textContent = isDuel ? 'play again (1v1 public) ↻' : 'play again (public) ↻';
    backLobbyBtn.textContent = 'exit room';
  }

  function handleServerMsg(msg) {
    switch (msg.type) {
      case 'welcome':
        youId = msg.you_id;
        break;
      case 'room_state':
        roomState = msg;
        showBattleError('');
        if (msg.phase === 'waiting') {
          clearParryQte();
          renderWaitingRoom(msg);
        } else if (msg.phase === 'countdown') {
          clearParryQte();
          renderCountdown(msg);
        } else if (msg.phase === 'racing') renderRacing(msg);
        else if (msg.phase === 'duel_intermission') renderDuelIntermission(msg);
        else if (msg.phase === 'finished') {
          clearParryQte();
          onDurationLock(true, msg.duration_secs);
          if (!msg.is_public && !msg.is_practice) setUrlPath(`/room/${msg.code}`);
          syncResultsActionButtons();
        }
        break;
      case 'race_tick':
        if (activeRaceStyle === 'duel') duelArena.applyTick(msg.racers);
        else if (activeRaceStyle === 'track') ovalBattleTrack.applyBattleTick(msg.racers);
        else nyanTrack.applyTick(msg.racers);
        break;
      case 'race_ending':
        submitFinalWords(true);
        break;
      case 'duel_parry_qte':
        if (!isLocalSpectating()) typingHost.lockBattleTyping();
        activeParryQte = {
          round: msg.round,
          receivedAt: performance.now(),
          isDefender: Boolean(youId && msg.defender_id === youId),
          sent: false,
        };
        duelArena.triggerParryQte(msg);
        break;
      case 'duel_round_result':
        activeParryQte = null;
        duelArena.triggerRoundResult(msg);
        break;
      case 'ready_ping': {
        const me = getLocalRacer(roomState);
        if (
          pingBannerEl
          && msg.target_id === youId
          && roomState?.phase === 'waiting'
          && !me?.ready
        ) {
          if (pingTextEl) {
            pingTextEl.replaceChildren(createIcon('bell', { inline: true }), `${msg.from_name || 'Host'} pinged you — click Ready to join!`);
          }
          pingBannerEl.hidden = false;
        }
        break;
      }
      case 'race_results':
        clearParryQte();
        if (roomState) roomState.phase = 'finished';
        renderResults(msg.standings);
        if (onProfileRefresh) onProfileRefresh();
        break;
      case 'error':
        if (!roomState) {
          if (practiceConfig) {
            practiceConfig = null;
            showSubView('none');
            onExitPractice?.();
          } else {
            showSubView('mode');
          }
          setUrlPath('/');
          onDurationLock(false, preferredDuration);
        }
        showBattleError(msg.message);
        break;
    }
  }

  function leaveCurrentRoom() {
    clearWaitTimer();
    clearProgressTimer();
    clearPingCooldowns();
    hidePingBanner();
    clearParryQte();
    if (spectateBannerEl) spectateBannerEl.hidden = true;
    lastLoadedWordsKey = '';
    lastStartedRaceKey = '';
    submittedThisRace = false;
    duelArena.reset();
    const wasPractice = Boolean(practiceConfig || roomState?.is_practice);
    practiceConfig = null;
    if (roomState) {
      sendMsg({ type: 'leave' });
      roomState = null;
    }
    onDurationLock(false, preferredDuration);
    setUrlPath('/');
    if (wasPractice) {
      stopRaceRenderers();
      typingHost.clearBattleTyping();
      rootEl.hidden = true;
      onExitPractice?.();
    } else {
      showSubView('mode');
    }
  }

  function enter({ durationSecs, roomCode = null }) {
    practiceConfig = null;
    clearParryQte();
    active = true;
    preferredDuration = durationSecs;
    rootEl.hidden = false;
    showBattleError('');
    syncStyleSelectionUI();
    if (catsDirty) flushCatPickers();
    else refreshStylePreviews();

    if (roomCode) {
      showSubView('entry');
      ensureSocket({
        type: 'join_private',
        code: roomCode,
        name: profile.name,
        cat_id: profile.catId,
        weapon: profile.weapon,
      });
    } else {
      showSubView('mode');
      onDurationLock(false, preferredDuration);
    }
  }

  function enterPractice({ weapon, dummyWpm } = {}) {
    const safeWeapon = weapon ? sanitizeWeapon(weapon) : profile.weapon;
    if (weapon) selectWeapon(safeWeapon);
    const safeWpm = Math.max(20, Math.min(160, Math.round(Number(dummyWpm) || 60)));
    practiceConfig = { weapon: safeWeapon, dummyWpm: safeWpm };
    active = true;
    rootEl.hidden = false;
    clearWaitTimer();
    clearProgressTimer();
    clearParryQte();
    showBattleError('');
    roomState = null;
    lastLoadedWordsKey = '';
    lastStartedRaceKey = '';
    submittedThisRace = false;
    duelArena.reset();
    showSubView('race', 'duel');
    ensureSocket({
      type: 'start_practice',
      name: profile.name,
      cat_id: profile.catId,
      weapon: safeWeapon,
      dummy_wpm: safeWpm,
    });
  }

  function renderWeaponPicker(container) {
    buildWeaponCards(container);
    syncWeaponSelectionUI();
  }

  function isPracticeActive() {
    return Boolean(practiceConfig || roomState?.is_practice);
  }

  function exit() {
    active = false;
    connectGen += 1;
    pendingSend = null;
    practiceConfig = null;
    clearNameSaveTimer();
    clearWaitTimer();
    clearProgressTimer();
    clearPingCooldowns();
    hidePingBanner();
    clearParryQte();
    closeWeaponInfos();
    if (spectateBannerEl) spectateBannerEl.hidden = true;
    lastLoadedWordsKey = '';
    lastStartedRaceKey = '';
    duelArena.reset();
    if (roomState) {
      sendMsg({ type: 'leave' });
      roomState = null;
    }
    if (ws) {
      const s = ws;
      ws = null;
      s.close();
    }
    stopRaceRenderers();
    typingHost.clearBattleTyping();
    rootEl.hidden = true;
    setUrlPath('/');
    onDurationLock(false, preferredDuration);
  }

  function syncQuickButtonText() {
    if (profile.style === 'duel') {
      quickBtn.textContent = 'quick 1v1 duel (5 HP)';
      createPrivBtn.textContent = 'create 1v1 private room (link + QR)';
      return;
    }
    const label = preferredDuration === 60 ? '1m' : '30s';
    const st = profile.multiStyle;
    quickBtn.textContent = `quick battle (${st} · ${label})`;
    createPrivBtn.textContent = 'create private room (link + QR)';
  }

  function setDuration(dur) {
    preferredDuration = dur;
    syncQuickButtonText();
  }

  function openEntryFormat(format) {
    profile.style = format === 'duel' ? 'duel' : profile.multiStyle;
    persistProfile();
    showBattleError('');
    syncStyleSelectionUI();
    refreshStylePreviews();
    showSubView('entry');
  }

  multi1v1Btn.addEventListener('click', () => openEntryFormat('duel'));
  multiManyBtn.addEventListener('click', () => openEntryFormat('multi'));
  modeBackBtn.addEventListener('click', () => {
    if (onBackToPlay) onBackToPlay();
  });
  entryBackBtn.addEventListener('click', () => {
    showBattleError('');
    showSubView('mode');
  });

  for (const btn of styleButtons) {
    btn.addEventListener('click', () => {
      profile.multiStyle = sanitizeMultiStyle(btn.dataset.battleStyle);
      profile.style = profile.multiStyle;
      persistProfile();
      syncStyleSelectionUI();
    });
  }

  for (const btn of hostStyleButtons) {
    btn.addEventListener('click', () => {
      const style = sanitizeMultiStyle(btn.dataset.hostStyle);
      sendMsg({ type: 'set_style', race_style: style });
    });
  }

  quickBtn.addEventListener('click', () => {
    ensureSocket({
      type: 'join_public',
      duration_secs: profile.style === 'duel' ? 10 : preferredDuration,
      name: profile.name,
      cat_id: profile.catId,
      race_style: profile.style,
      weapon: profile.weapon,
    });
  });

  createPrivBtn.addEventListener('click', () => {
    ensureSocket({
      type: 'create_private',
      duration_secs: profile.style === 'duel' ? 10 : preferredDuration,
      name: profile.name,
      cat_id: profile.catId,
      race_style: profile.style,
      weapon: profile.weapon,
    });
  });

  function joinByCode() {
    const code = joinCodeInput.value.trim().toUpperCase();
    if (!code) {
      showBattleError('Enter a room code to join.');
      return;
    }
    ensureSocket({
      type: 'join_private',
      code,
      name: profile.name,
      cat_id: profile.catId,
      weapon: profile.weapon,
    });
  }

  joinCodeBtn.addEventListener('click', joinByCode);
  joinCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinByCode();
  });

  copyLinkBtn.addEventListener('click', async () => {
    const url = shareUrlEl.textContent;
    try {
      await navigator.clipboard.writeText(url);
      copyLinkBtn.textContent = 'copied!';
      setTimeout(() => { copyLinkBtn.textContent = 'copy link'; }, 1400);
    } catch {
      copyLinkBtn.textContent = 'select & copy';
    }
  });

  if (toggleReadyBtn) {
    toggleReadyBtn.addEventListener('click', () => {
      const me = getLocalRacer();
      if (!me || !roomState || roomState.is_public || roomState.phase !== 'waiting') return;
      sendMsg({ type: 'set_ready', ready: !me.ready });
    });
  }
  if (pingReadyBtn) {
    pingReadyBtn.addEventListener('click', () => {
      hidePingBanner();
      sendMsg({ type: 'set_ready', ready: true });
    });
  }
  if (pingDismissBtn) {
    pingDismissBtn.addEventListener('click', hidePingBanner);
  }
  if (spectateLeaveBtn) {
    spectateLeaveBtn.addEventListener('click', leaveCurrentRoom);
  }
  addBotBtn.addEventListener('click', () => sendMsg({ type: 'add_bot' }));
  startRaceBtn.addEventListener('click', () => sendMsg({ type: 'start_race' }));
  leaveRoomBtn.addEventListener('click', leaveCurrentRoom);
  backLobbyBtn.addEventListener('click', leaveCurrentRoom);
  rematchBtn.addEventListener('click', () => sendMsg({ type: 'rematch' }));
  playAgainBtn.addEventListener('click', () => {
    if (practiceConfig || roomState?.is_practice) {
      enterPractice(practiceConfig || { weapon: profile.weapon, dummyWpm: 60 });
      return;
    }
    const dur = roomState ? roomState.duration_secs : preferredDuration;
    const style = roomState ? roomState.race_style : profile.style;
    roomState = null;
    ensureSocket({
      type: 'join_public',
      duration_secs: style === 'duel' ? 10 : dur,
      name: profile.name,
      cat_id: profile.catId,
      race_style: style,
      weapon: profile.weapon,
    });
  });

  buildCatCards(catGridEl, false);
  buildCatCards(waitCatStripEl, true);
  buildWeaponCards(entryWeaponGridEl);
  buildWeaponCards(waitWeaponGridEl);
  refreshStylePreviews();
  syncCatSelectionUI();
  syncWeaponSelectionUI();
  syncStyleSelectionUI();

  document.addEventListener('keydown', onParryKeydown);
  document.addEventListener('click', (e) => {
    if (!e.target?.closest?.('.weapon-card-info')) closeWeaponInfos();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    closeWeaponInfos();
    if (document.activeElement?.classList?.contains?.('weapon-info-btn')) document.activeElement.blur();
  });
  if (duelStageEl) {
    duelStageEl.addEventListener('pointerdown', () => {
      if (activeParryQte?.isDefender) trySendParryPress();
    });
  }

  return { enter, enterPractice, exit, setDuration, syncFromProfile, renderWeaponPicker, isPracticeActive };
}
