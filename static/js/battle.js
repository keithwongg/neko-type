import { CAT_ROSTER, getCat, renderCatPreview } from './cat-sprites.js';
import { createDuelArena } from './duel-arena.js';
import { renderCardArt } from './landing-hero.js';
import { createRaceTrack, normalizeRaceTheme } from './race-track.js';
import { createTrainingTrack, renderStylePreview } from './training-track.js';

const STORAGE_NAME = 'neko_type_name';
const STORAGE_CAT = 'neko_type_cat';
const STORAGE_STYLE = 'neko_type_battle_style';
const STORAGE_MULTI_STYLE = 'neko_type_multi_style';

const MULTI_STYLES = new Set(['space', 'track', 'beach', 'city']);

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
  try {
    name = localStorage.getItem(STORAGE_NAME) || '';
    catId = localStorage.getItem(STORAGE_CAT) || 'mochi';
    style = sanitizeBattleStyle(localStorage.getItem(STORAGE_STYLE) || 'space');
    multiStyle = sanitizeMultiStyle(localStorage.getItem(STORAGE_MULTI_STYLE) || (style === 'duel' ? 'space' : style));
  } catch { /* ignore private browsing storage blocks */ }
  if (!name) {
    name = `Guest-Neko-${Math.floor(1000 + Math.random() * 9000)}`;
    try { localStorage.setItem(STORAGE_NAME, name); } catch { /* ignore */ }
  }
  return { name, catId: getCat(catId).id, style, multiStyle };
}

function saveProfile(name, catId, style, multiStyle) {
  try {
    localStorage.setItem(STORAGE_NAME, name);
    localStorage.setItem(STORAGE_CAT, catId);
    localStorage.setItem(STORAGE_STYLE, style);
    localStorage.setItem(STORAGE_MULTI_STYLE, multiStyle);
  } catch { /* ignore */ }
}

export function createBattleController({ typingHost, onDurationLock, onCatChange, onProfileRefresh, onBackToPlay }) {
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
  const hostStyleRowEl = document.getElementById('host-style-row');
  const hostStyleButtons = Array.from(document.querySelectorAll('[data-host-style]'));
  const hostControlsEl = document.getElementById('host-controls');
  const addBotBtn = document.getElementById('btn-add-bot');
  const startRaceBtn = document.getElementById('btn-start-race');
  const leaveRoomBtn = document.getElementById('btn-leave-room');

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
  ovalBattleTrack.stop();

  const duelArena = createDuelArena(document.getElementById('duel-canvas'), {
    leftNameEl: document.getElementById('duel-left-name'),
    leftHpEl: document.getElementById('duel-left-hp'),
    leftHpBarEl: document.getElementById('duel-left-hp-bar'),
    leftProgEl: document.getElementById('duel-left-prog'),
    rightNameEl: document.getElementById('duel-right-name'),
    rightHpEl: document.getElementById('duel-right-hp'),
    rightHpBarEl: document.getElementById('duel-right-hp-bar'),
    rightProgEl: document.getElementById('duel-right-prog'),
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

  nameInput.value = profile.name;

  function showBattleError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  }

  function buildCatCards(container, compact = false) {
    container.replaceChildren();
    const ownedSet = new Set(ownedCatIds);
    const list = CAT_ROSTER.filter((c) => ownedSet.has(c.id));
    const catsToShow = list.length > 0 ? list : [getCat('mochi')];
    for (const cat of catsToShow) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = compact ? 'cat-chip' : 'cat-card';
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

  function syncFromProfile(serverProfile) {
    if (!serverProfile) return;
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
    saveProfile(profile.name, profile.catId, profile.style, profile.multiStyle);
    buildCatCards(catGridEl, false);
    buildCatCards(waitCatStripEl, true);
    syncCatSelectionUI();
    refreshStylePreviews();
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
    saveProfile(profile.name, profile.catId, profile.style, profile.multiStyle);
    syncCatSelectionUI();
    refreshStylePreviews();
    if (onCatChange) onCatChange(profile.catId);
    if (roomState && roomState.phase === 'waiting') {
      sendMsg({ type: 'update_profile', name: profile.name, cat_id: profile.catId });
    }
  }

  let nameSaveTimer = null;
  nameInput.addEventListener('input', () => {
    profile.name = nameInput.value.trim().slice(0, 16) || 'Neko';
    saveProfile(profile.name, profile.catId, profile.style, profile.multiStyle);
    clearTimeout(nameSaveTimer);
    nameSaveTimer = setTimeout(() => {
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

    raceWrapEl.classList.remove('race-wrap-space', 'race-wrap-beach', 'race-wrap-city', 'race-wrap-oval', 'race-wrap-duel');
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
    modeHubEl.hidden = view !== 'mode';
    entryEl.hidden = view !== 'entry';
    waitingEl.hidden = view !== 'waiting';
    raceWrapEl.hidden = view !== 'race';
    resultsEl.hidden = view !== 'results';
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
      if (active && (roomState || hadPendingJoin)) {
        const wasInRoom = Boolean(roomState);
        roomState = null;
        onDurationLock(false, preferredDuration);
        showSubView('mode');
        setUrlPath('/');
        showBattleError(wasInRoom
          ? 'Disconnected from battle server. Try rejoining.'
          : 'Could not connect to battle server. Try rejoining.');
      }
    });
  }

  function sendMsg(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function submitFinalWords(forced = false) {
    if (submittedThisRace || !roomState) return;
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
      case 'duel': return '1V1 DUEL · 10 HP';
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

    if (state.is_public) {
      roomBadgeEl.textContent = isDuel
        ? `PUBLIC · ${stLabel}`
        : `PUBLIC · ${stLabel} · ${durLabel}`;
      shareCardEl.hidden = true;
      hostControlsEl.hidden = true;
      hostStyleRowEl.hidden = true;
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
      setUrlPath(`/room/${state.code}`);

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

      const isHost = state.host_id === youId;
      hostControlsEl.hidden = !isHost;
      hostStyleRowEl.hidden = !isHost || isDuel;
      for (const btn of hostStyleButtons) {
        const selected = btn.dataset.hostStyle === state.race_style;
        btn.classList.toggle('active', selected);
        btn.setAttribute('aria-pressed', String(selected));
      }

      const botCount = state.racers.filter((r) => r.is_bot).length;
      const maxBots = isDuel ? 1 : 3;
      addBotBtn.disabled = botCount >= maxBots || (isDuel && state.racers.length >= 2);
      addBotBtn.textContent = `+ add bot (${botCount}/${maxBots})`;
      startRaceBtn.disabled = state.racers.length < 2;
      startRaceBtn.textContent = isDuel ? 'start 1v1 duel' : 'start battle';
      roomStatusEl.textContent = isHost
        ? isDuel
          ? `${state.racers.length}/2 fighters ready — share link/QR or add a bot to duel`
          : `${state.racers.length} racer${state.racers.length === 1 ? '' : 's'} ready — share link/QR or add a bot to start`
        : `${state.racers.length} ${isDuel ? 'fighters' : 'racers'} in room — waiting for host to start`;
    }

    rosterEl.replaceChildren();
    for (const r of state.racers) {
      const card = document.createElement('div');
      card.className = `roster-card${r.id === youId ? ' is-you' : ''}`;

      const cv = document.createElement('canvas');
      cv.className = 'roster-cat-canvas';
      renderCatPreview(cv, r.cat_id, { hat_id: r.hat_id, necklace_id: r.necklace_id });

      const meta = document.createElement('div');
      meta.className = 'roster-meta';

      const nm = document.createElement('span');
      nm.className = 'roster-name';
      nm.textContent = r.name;

      const tags = document.createElement('span');
      tags.className = 'roster-tags';
      if (r.id === youId) tags.innerHTML += '<em class="tag tag-you">you</em>';
      if (r.id === state.host_id && !state.is_public) tags.innerHTML += '<em class="tag tag-host">host</em>';
      if (r.is_bot) tags.innerHTML += '<em class="tag tag-bot">bot</em>';

      meta.appendChild(nm);
      meta.appendChild(tags);
      card.appendChild(cv);
      card.appendChild(meta);
      rosterEl.appendChild(card);
    }
  }

  function wordsCharCount(words) {
    if (!words || words.length === 0) return 60;
    return words.reduce((acc, w) => acc + w.length + 1, 0);
  }

  function syncActiveRaceTrackState(state, isRacing) {
    if (state.race_style === 'duel') {
      duelArena.setState({
        racers: state.racers,
        youId,
        racing: isRacing,
        round: state.round || 1,
        maxChars: wordsCharCount(state.words),
      });
    } else if (state.race_style === 'track') {
      ovalBattleTrack.setBattleState({ racers: state.racers, youId, racing: isRacing });
    } else {
      nyanTrack.setState({ racers: state.racers, youId, racing: isRacing });
    }
  }

  function wordsKeyFor(state) {
    const r = state.round || 0;
    if (state.words && state.words.length > 0) {
      return `${state.code}:r${r}:${state.words[0]}:${state.words[1] || ''}:${state.words.length}`;
    }
    return `${state.code}:r${r}`;
  }

  function renderCountdown(state) {
    clearWaitTimer();
    clearProgressTimer();
    submittedThisRace = false;
    lastProgress = { trackChars: 0, liveWpm: 0 };
    onDurationLock(true, state.duration_secs);
    showSubView('race', state.race_style);

    if (state.words && state.words.length > 0) {
      const key = wordsKeyFor(state);
      if (key !== lastLoadedWordsKey) {
        lastLoadedWordsKey = key;
        nyanTrack.reset();
        ovalBattleTrack.reset();
        if (state.race_style === 'duel') {
          if ((state.round || 1) === 1) duelArena.reset();
          else duelArena.clearBanner();
        }
        typingHost.prepareBattleWords(state.words, state.duration_secs, state.quote_source || '');
      }
    }

    syncActiveRaceTrackState(state, false);
    countdownEl.textContent = String(Math.max(1, state.countdown_secs));
    countdownEl.classList.remove('go');
    countdownEl.hidden = false;
  }

  function renderRacing(state) {
    clearWaitTimer();
    onDurationLock(true, state.duration_secs);
    showSubView('race', state.race_style);

    const key = wordsKeyFor(state);
    if (state.words && state.words.length > 0 && key !== lastLoadedWordsKey) {
      lastLoadedWordsKey = key;
      nyanTrack.reset();
      ovalBattleTrack.reset();
      if (state.race_style === 'duel') {
        if ((state.round || 1) === 1) duelArena.reset();
        else duelArena.clearBanner();
      }
      typingHost.prepareBattleWords(state.words, state.duration_secs, state.quote_source || '');
    }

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
    typingHost.lockBattleTyping();
    syncActiveRaceTrackState(state, false);
  }

  function renderResults(standings) {
    clearWaitTimer();
    clearProgressTimer();
    lastLoadedWordsKey = '';
    lastStartedRaceKey = '';
    showSubView('results');

    const isDuel = roomState && roomState.race_style === 'duel';
    if (resultsSubEl) {
      resultsSubEl.textContent = isDuel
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
        rankEl.textContent = s.rank === 1 ? '🏆 WIN' : (s.hp === 0 ? '💀 KO' : '#2');
      } else {
        rankEl.textContent = s.rank === 1 ? '🥇 #1' : s.rank === 2 ? '🥈 #2' : s.rank === 3 ? '🥉 #3' : `#${s.rank}`;
      }

      const whoEl = document.createElement('div');
      whoEl.className = 'standing-who';
      const cv = document.createElement('canvas');
      cv.className = 'standing-cat-canvas';
      renderCatPreview(cv, s.cat_id, { hat_id: s.hat_id, necklace_id: s.necklace_id });

      const nm = document.createElement('span');
      nm.className = 'standing-name';
      nm.textContent = s.name;
      whoEl.appendChild(cv);
      whoEl.appendChild(nm);
      if (s.id === youId) whoEl.insertAdjacentHTML('beforeend', '<em class="tag tag-you">you</em>');
      if (s.is_bot) whoEl.insertAdjacentHTML('beforeend', '<em class="tag tag-bot">bot</em>');

      const wpmEl = document.createElement('span');
      wpmEl.className = 'standing-wpm';
      wpmEl.textContent = `${s.net_wpm} wpm`;

      const detailEl = document.createElement('span');
      detailEl.className = 'standing-acc';
      detailEl.textContent = isDuel
        ? `${s.hp}/10 HP · ${s.rounds_won}R · ${s.accuracy.toFixed(0)}%`
        : `${s.laps.toFixed(1)}L · ${s.accuracy.toFixed(0)}%`;

      const ptsEl = document.createElement('span');
      ptsEl.className = 'standing-pts';
      ptsEl.textContent = `+${s.points_preview} pts`;

      row.append(rankEl, whoEl, wpmEl, detailEl, ptsEl);
      standingsEl.appendChild(row);
    }

    const isPublic = !roomState || roomState.is_public;
    const isHost = roomState && roomState.host_id === youId;
    rematchBtn.hidden = isPublic || !isHost;
    rematchWaitEl.hidden = isPublic || isHost;
    playAgainBtn.hidden = !isPublic;
    playAgainBtn.textContent = isDuel ? 'play again (1v1 public) ↻' : 'play again (public) ↻';
  }

  function handleServerMsg(msg) {
    switch (msg.type) {
      case 'welcome':
        youId = msg.you_id;
        break;
      case 'room_state':
        roomState = msg;
        showBattleError('');
        if (msg.phase === 'waiting') renderWaitingRoom(msg);
        else if (msg.phase === 'countdown') renderCountdown(msg);
        else if (msg.phase === 'racing') renderRacing(msg);
        else if (msg.phase === 'duel_intermission') renderDuelIntermission(msg);
        else if (msg.phase === 'finished') {
          onDurationLock(true, msg.duration_secs);
          if (!msg.is_public) setUrlPath(`/room/${msg.code}`);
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
      case 'duel_round_result':
        duelArena.triggerRoundResult(msg);
        break;
      case 'race_results':
        if (roomState) roomState.phase = 'finished';
        renderResults(msg.standings);
        if (onProfileRefresh) onProfileRefresh();
        break;
      case 'error':
        if (!roomState) {
          showSubView('mode');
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
    lastLoadedWordsKey = '';
    lastStartedRaceKey = '';
    submittedThisRace = false;
    duelArena.reset();
    if (roomState) {
      sendMsg({ type: 'leave' });
      roomState = null;
    }
    onDurationLock(false, preferredDuration);
    setUrlPath('/');
    showSubView('mode');
  }

  function enter({ durationSecs, roomCode = null }) {
    active = true;
    preferredDuration = durationSecs;
    rootEl.hidden = false;
    showBattleError('');
    syncStyleSelectionUI();
    refreshStylePreviews();

    if (roomCode) {
      showSubView('entry');
      ensureSocket({
        type: 'join_private',
        code: roomCode,
        name: profile.name,
        cat_id: profile.catId,
      });
    } else {
      showSubView('mode');
      onDurationLock(false, preferredDuration);
    }
  }

  function exit() {
    active = false;
    clearWaitTimer();
    clearProgressTimer();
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
      quickBtn.textContent = 'quick 1v1 duel (10 HP)';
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
    saveProfile(profile.name, profile.catId, profile.style, profile.multiStyle);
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
      saveProfile(profile.name, profile.catId, profile.style, profile.multiStyle);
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
    });
  });

  createPrivBtn.addEventListener('click', () => {
    ensureSocket({
      type: 'create_private',
      duration_secs: profile.style === 'duel' ? 10 : preferredDuration,
      name: profile.name,
      cat_id: profile.catId,
      race_style: profile.style,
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

  addBotBtn.addEventListener('click', () => sendMsg({ type: 'add_bot' }));
  startRaceBtn.addEventListener('click', () => sendMsg({ type: 'start_race' }));
  leaveRoomBtn.addEventListener('click', leaveCurrentRoom);
  backLobbyBtn.addEventListener('click', leaveCurrentRoom);
  rematchBtn.addEventListener('click', () => sendMsg({ type: 'rematch' }));
  playAgainBtn.addEventListener('click', () => {
    const dur = roomState ? roomState.duration_secs : preferredDuration;
    const style = roomState ? roomState.race_style : profile.style;
    roomState = null;
    ensureSocket({
      type: 'join_public',
      duration_secs: style === 'duel' ? 10 : dur,
      name: profile.name,
      cat_id: profile.catId,
      race_style: style,
    });
  });

  buildCatCards(catGridEl, false);
  buildCatCards(waitCatStripEl, true);
  refreshStylePreviews();
  syncCatSelectionUI();
  syncStyleSelectionUI();

  return { enter, exit, setDuration, syncFromProfile };
}
