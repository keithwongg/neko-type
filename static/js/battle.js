import { CAT_ROSTER, getCat, renderCatPreview } from './cat-sprites.js';
import { createRaceTrack } from './race-track.js';
import { createTrainingTrack, renderStylePreview } from './training-track.js';

const STORAGE_NAME = 'neko_type_name';
const STORAGE_CAT = 'neko_type_cat';
const STORAGE_STYLE = 'neko_type_battle_style';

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
  let style = 'nyan';
  try {
    name = localStorage.getItem(STORAGE_NAME) || '';
    catId = localStorage.getItem(STORAGE_CAT) || 'mochi';
    style = localStorage.getItem(STORAGE_STYLE) === 'track' ? 'track' : 'nyan';
  } catch { /* ignore private browsing storage blocks */ }
  if (!name) {
    name = `Neko-${Math.floor(10 + Math.random() * 90)}`;
    try { localStorage.setItem(STORAGE_NAME, name); } catch { /* ignore */ }
  }
  return { name, catId: getCat(catId).id, style };
}

function saveProfile(name, catId, style) {
  try {
    localStorage.setItem(STORAGE_NAME, name);
    localStorage.setItem(STORAGE_CAT, catId);
    localStorage.setItem(STORAGE_STYLE, style);
  } catch { /* ignore */ }
}

export function createBattleController({ typingHost, onDurationLock, onCatChange, onProfileRefresh }) {
  const rootEl = document.getElementById('battle-root');
  const errorEl = document.getElementById('battle-error');

  // Entry lobby
  const entryEl = document.getElementById('battle-entry');
  const nameInput = document.getElementById('battle-name-input');
  const catGridEl = document.getElementById('cat-picker-grid');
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

  // Racing stage (supports both Nyan Cat rainbow canvas & multi-cat Oval Track canvas)
  const raceWrapEl = document.getElementById('battle-race-wrap');
  const nyanStageEl = document.getElementById('nyan-race-stage');
  const ovalStageEl = document.getElementById('oval-race-stage');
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

  // Results
  const resultsEl = document.getElementById('battle-results');
  const standingsEl = document.getElementById('battle-standings');
  const rematchBtn = document.getElementById('btn-rematch');
  const rematchWaitEl = document.getElementById('rematch-wait-note');
  const playAgainBtn = document.getElementById('btn-play-again-public');
  const backLobbyBtn = document.getElementById('btn-back-lobby');

  const profile = loadProfile();
  let preferredDuration = 30;
  let active = false;
  let activeRaceStyle = profile.style; // 'nyan' | 'track'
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
    saveProfile(profile.name, profile.catId, profile.style);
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
    for (const btn of styleButtons) {
      const selected = btn.dataset.battleStyle === profile.style;
      btn.classList.toggle('active', selected);
      btn.setAttribute('aria-pressed', String(selected));
    }
    syncQuickButtonText();
  }

  function refreshStylePreviews() {
    for (const cv of document.querySelectorAll('[data-style-preview]')) {
      renderStylePreview(cv, cv.dataset.stylePreview, profile.catId);
    }
  }

  function selectCat(catId) {
    profile.catId = getCat(catId).id;
    saveProfile(profile.name, profile.catId, profile.style);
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
    saveProfile(profile.name, profile.catId, profile.style);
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
  }

  function activateRaceRenderer(style) {
    activeRaceStyle = style === 'track' ? 'track' : 'nyan';
    const isTrack = activeRaceStyle === 'track';
    nyanStageEl.hidden = isTrack;
    ovalStageEl.hidden = !isTrack;
    raceWrapEl.classList.toggle('race-wrap-nyan', !isTrack);
    raceWrapEl.classList.toggle('race-wrap-oval', isTrack);
    if (isTrack) {
      nyanTrack.stop();
      ovalBattleTrack.start();
    } else {
      ovalBattleTrack.stop();
      nyanTrack.start();
    }
  }

  function showSubView(view, style = activeRaceStyle) {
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
      ws = null;
      pendingSend = null;
      clearWaitTimer();
      clearProgressTimer();
      if (active && roomState) {
        roomState = null;
        onDurationLock(false, preferredDuration);
        showSubView('entry');
        setUrlPath('/');
        showBattleError('Disconnected from battle server. Try rejoining.');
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
    return style === 'track' ? 'TRACK' : 'NYAN CAT';
  }

  function renderWaitingRoom(state) {
    clearProgressTimer();
    onDurationLock(true, state.duration_secs);
    showSubView('waiting');

    const durLabel = state.duration_secs === 60 ? '1m' : '30s';
    const stLabel = styleLabel(state.race_style);

    if (state.is_public) {
      roomBadgeEl.textContent = `PUBLIC · ${stLabel} · ${durLabel}`;
      shareCardEl.hidden = true;
      hostControlsEl.hidden = true;
      hostStyleRowEl.hidden = true;
      setUrlPath('/');

      waitEndsAtMs = performance.now() + state.wait_remaining_ms;
      const updatePublicStatus = () => {
        const secs = Math.max(0, Math.ceil((waitEndsAtMs - performance.now()) / 1000));
        const count = roomState ? roomState.racers.length : 1;
        roomStatusEl.textContent = `Waiting for cats (${count}/4) · bots join in ${secs}s`;
      };
      updatePublicStatus();
      clearWaitTimer();
      waitTimerId = setInterval(updatePublicStatus, 250);
    } else {
      clearWaitTimer();
      roomBadgeEl.textContent = `PRIVATE · ${state.code} · ${stLabel} · ${durLabel}`;
      setUrlPath(`/room/${state.code}`);

      const inviteUrl = `${window.location.origin}/room/${state.code}`;
      shareUrlEl.textContent = inviteUrl;
      const qrSrc = `/api/rooms/${state.code}/qr.svg`;
      if (qrImgEl.getAttribute('src') !== qrSrc) {
        qrImgEl.src = qrSrc;
      }
      shareCardEl.hidden = false;

      const isHost = state.host_id === youId;
      hostControlsEl.hidden = !isHost;
      hostStyleRowEl.hidden = !isHost;
      for (const btn of hostStyleButtons) {
        const selected = btn.dataset.hostStyle === state.race_style;
        btn.classList.toggle('active', selected);
        btn.setAttribute('aria-pressed', String(selected));
      }

      const botCount = state.racers.filter((r) => r.is_bot).length;
      addBotBtn.disabled = botCount >= 3;
      addBotBtn.textContent = `+ add bot (${botCount}/3)`;
      startRaceBtn.disabled = state.racers.length < 2;
      roomStatusEl.textContent = isHost
        ? `${state.racers.length} racer${state.racers.length === 1 ? '' : 's'} ready — share link/QR or add a bot to start`
        : `${state.racers.length} racers in room — waiting for host to start`;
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

  function syncActiveRaceTrackState(state, isRacing) {
    if (state.race_style === 'track') {
      ovalBattleTrack.setBattleState({ racers: state.racers, youId, racing: isRacing });
    } else {
      nyanTrack.setState({ racers: state.racers, youId, racing: isRacing });
    }
  }

  function renderCountdown(state) {
    clearWaitTimer();
    clearProgressTimer();
    submittedThisRace = false;
    lastProgress = { trackChars: 0, liveWpm: 0 };
    onDurationLock(true, state.duration_secs);
    showSubView('race', state.race_style);

    if (state.words && state.words.length > 0) {
      const key = `${state.code}:${state.words[0]}:${state.words[1]}:${state.words.length}`;
      if (key !== lastLoadedWordsKey) {
        lastLoadedWordsKey = key;
        nyanTrack.reset();
        ovalBattleTrack.reset();
        typingHost.prepareBattleWords(state.words, state.duration_secs);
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

    const key = state.words && state.words.length > 0
      ? `${state.code}:${state.words[0]}:${state.words[1]}:${state.words.length}`
      : state.code;

    if (state.words && state.words.length > 0 && key !== lastLoadedWordsKey) {
      lastLoadedWordsKey = key;
      nyanTrack.reset();
      ovalBattleTrack.reset();
      typingHost.prepareBattleWords(state.words, state.duration_secs);
    }

    syncActiveRaceTrackState(state, true);
    if (key === lastStartedRaceKey) return;
    lastStartedRaceKey = key;

    countdownEl.textContent = 'GO!';
    countdownEl.classList.add('go');
    countdownEl.hidden = false;
    setTimeout(() => {
      if (roomState && roomState.phase === 'racing') countdownEl.hidden = true;
    }, 550);

    typingHost.startBattleTyping({
      onProgress({ trackChars, liveWpm }) {
        lastProgress = { trackChars, liveWpm };
        if (activeRaceStyle === 'track') {
          ovalBattleTrack.setLocalProgress({ trackChars, liveWpm });
        } else {
          nyanTrack.setLocalProgress({ trackChars, liveWpm });
        }
      },
      onError() {
        if (activeRaceStyle === 'track') ovalBattleTrack.triggerError();
        else nyanTrack.triggerLocalError();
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

  function renderResults(standings) {
    clearWaitTimer();
    clearProgressTimer();
    lastLoadedWordsKey = '';
    lastStartedRaceKey = '';
    showSubView('results');

    standingsEl.replaceChildren();
    for (const s of standings) {
      const row = document.createElement('div');
      row.className = `standing-row${s.id === youId ? ' is-you' : ''}${s.rank <= 3 ? ` rank-${s.rank}` : ''}`;

      const rankEl = document.createElement('span');
      rankEl.className = 'standing-rank';
      rankEl.textContent = s.rank === 1 ? '🥇 #1' : s.rank === 2 ? '🥈 #2' : s.rank === 3 ? '🥉 #3' : `#${s.rank}`;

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

      const lapsEl = document.createElement('span');
      lapsEl.className = 'standing-acc';
      lapsEl.textContent = `${s.laps.toFixed(1)}L · ${s.accuracy.toFixed(0)}%`;

      const ptsEl = document.createElement('span');
      ptsEl.className = 'standing-pts';
      ptsEl.textContent = `+${s.points_preview} pts`;

      row.append(rankEl, whoEl, wpmEl, lapsEl, ptsEl);
      standingsEl.appendChild(row);
    }

    const isPublic = !roomState || roomState.is_public;
    const isHost = roomState && roomState.host_id === youId;
    rematchBtn.hidden = isPublic || !isHost;
    rematchWaitEl.hidden = isPublic || isHost;
    playAgainBtn.hidden = !isPublic;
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
        else if (msg.phase === 'finished') {
          onDurationLock(true, msg.duration_secs);
          if (!msg.is_public) setUrlPath(`/room/${msg.code}`);
        }
        break;
      case 'race_tick':
        if (activeRaceStyle === 'track') ovalBattleTrack.applyBattleTick(msg.racers);
        else nyanTrack.applyTick(msg.racers);
        break;
      case 'race_ending':
        submitFinalWords(true);
        break;
      case 'race_results':
        if (roomState) roomState.phase = 'finished';
        renderResults(msg.standings);
        if (onProfileRefresh) onProfileRefresh();
        break;
      case 'error':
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
    if (roomState) {
      sendMsg({ type: 'leave' });
      roomState = null;
    }
    onDurationLock(false, preferredDuration);
    setUrlPath('/');
    showSubView('entry');
  }

  function enter({ durationSecs, roomCode = null }) {
    active = true;
    preferredDuration = durationSecs;
    rootEl.hidden = false;
    showBattleError('');
    syncQuickButtonText();

    if (roomCode) {
      showSubView('entry');
      ensureSocket({
        type: 'join_private',
        code: roomCode,
        name: profile.name,
        cat_id: profile.catId,
      });
    } else {
      showSubView('entry');
      onDurationLock(false, preferredDuration);
    }
  }

  function exit() {
    active = false;
    clearWaitTimer();
    clearProgressTimer();
    lastLoadedWordsKey = '';
    lastStartedRaceKey = '';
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
    const label = preferredDuration === 60 ? '1m' : '30s';
    const st = profile.style === 'track' ? 'track' : 'nyan';
    quickBtn.textContent = `quick battle (${st} · ${label})`;
  }

  function setDuration(dur) {
    preferredDuration = dur;
    syncQuickButtonText();
  }

  for (const btn of styleButtons) {
    btn.addEventListener('click', () => {
      profile.style = btn.dataset.battleStyle === 'track' ? 'track' : 'nyan';
      saveProfile(profile.name, profile.catId, profile.style);
      syncStyleSelectionUI();
    });
  }

  for (const btn of hostStyleButtons) {
    btn.addEventListener('click', () => {
      const style = btn.dataset.hostStyle === 'track' ? 'track' : 'nyan';
      sendMsg({ type: 'set_style', race_style: style });
    });
  }

  quickBtn.addEventListener('click', () => {
    ensureSocket({
      type: 'join_public',
      duration_secs: preferredDuration,
      name: profile.name,
      cat_id: profile.catId,
      race_style: profile.style,
    });
  });

  createPrivBtn.addEventListener('click', () => {
    ensureSocket({
      type: 'create_private',
      duration_secs: preferredDuration,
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
      duration_secs: dur,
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
