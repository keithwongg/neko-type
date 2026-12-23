import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

function makeMockEl(id = '', tagName = 'DIV') {
  const listeners = new Map();
  const classes = new Set();
  const attrs = new Map();
  const el = {
    id,
    tagName: tagName.toUpperCase(),
    parentElement: null,
    hidden: false,
    disabled: false,
    value: '',
    textContent: '',
    innerHTML: '',
    src: '',
    width: 0,
    height: 0,
    dataset: {},
    style: {},
    children: [],
    childElementCount: 0,
    blurred: false,
    get className() { return [...classes].join(' '); },
    set className(v) {
      classes.clear();
      for (const c of String(v || '').split(/\s+/)) {
        if (c) classes.add(c);
      }
    },
    classList: {
      toggle(c, force) {
        if (force === undefined) {
          if (classes.has(c)) classes.delete(c);
          else classes.add(c);
        } else if (force) classes.add(c);
        else classes.delete(c);
      },
      add(...cs) { for (const c of cs) classes.add(c); },
      remove(...cs) { for (const c of cs) classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? ''; },
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    click(extra = {}) {
      for (const fn of listeners.get('click') || []) fn({ target: this, stopPropagation() {}, ...extra });
    },
    dispatch(ev, payload = {}) {
      for (const fn of listeners.get(ev) || []) fn(payload);
    },
    closest(sel) {
      let cur = this;
      while (cur) {
        if (sel.startsWith('.') ? cur.classList?.contains(sel.slice(1)) : cur.tagName === sel.toUpperCase()) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    blur() {
      this.blurred = true;
      if (globalThis.document?.activeElement === this) globalThis.document.activeElement = null;
    },
    remove() {},
    insertAdjacentHTML() {},
    replaceChildren(...xs) { this.children = []; this.append(...xs); },
    append(...xs) {
      for (const x of xs) {
        if (x && typeof x === 'object') x.parentElement = this;
        this.children.push(x);
      }
      this.childElementCount = this.children.length;
    },
    appendChild(x) {
      if (x && typeof x === 'object') x.parentElement = this;
      this.children.push(x);
      this.childElementCount = this.children.length;
      return x;
    },
    querySelectorAll() { return []; },
    getContext() {
      return {
        imageSmoothingEnabled: false,
        fillStyle: '',
        globalAlpha: 1,
        save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
        clearRect() {}, fillRect() {}, drawImage() {},
        createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        putImageData() {},
      };
    },
  };
  return el;
}

function setupBattleEnv(initialPath) {
  const els = new Map();
  const getEl = (id) => {
    if (!els.has(id)) els.set(id, makeMockEl(id));
    return els.get(id);
  };
  let lastSocket = null;
  class MockWebSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    constructor() {
      this.readyState = MockWebSocket.CONNECTING;
      this.sent = [];
      this._listeners = new Map();
      lastSocket = this;
    }
    addEventListener(ev, fn) {
      if (!this._listeners.has(ev)) this._listeners.set(ev, []);
      this._listeners.get(ev).push(fn);
    }
    send(data) { this.sent.push(JSON.parse(data)); }
    close() {}
    emit(ev, payload = {}) {
      if (ev === 'open') this.readyState = MockWebSocket.OPEN;
      for (const fn of this._listeners.get(ev) || []) fn(payload);
    }
  }
  const location = { protocol: 'http:', host: '127.0.0.1:3123', origin: 'http://127.0.0.1:3123', pathname: initialPath };
  globalThis.WebSocket = MockWebSocket;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.window = {
    location,
    history: { replaceState: (_s, _t, url) => { location.pathname = url; } },
    matchMedia: () => ({ matches: false }),
  };
  const docListeners = new Map();
  globalThis.document = {
    hidden: false,
    activeElement: null,
    getElementById: getEl,
    querySelectorAll: () => [],
    addEventListener(ev, fn) {
      if (!docListeners.has(ev)) docListeners.set(ev, []);
      docListeners.get(ev).push(fn);
    },
    createElement: (tag = 'div') => makeMockEl('', tag),
    createElementNS: (_ns, tag = 'svg') => makeMockEl('', tag),
  };
  const dispatchDocKey = (event) => {
    for (const fn of docListeners.get('keydown') || []) fn(event);
  };
  const dispatchDocClick = (target) => {
    for (const fn of docListeners.get('click') || []) fn({ target });
  };
  return { getEl, location, getSocket: () => lastSocket, dispatchDocKey, dispatchDocClick };
}

test('failed /room/CODE invite returns user to 1v1/Many mode hub with room-code input and resets URL', async () => {
  const env = setupBattleEnv('/room/DEAD99');
  const { createBattleController } = await import('../static/js/battle.js');
  const locks = [];
  const battle = createBattleController({
    typingHost: { clearBattleTyping() {} },
    onDurationLock: (locked) => locks.push(locked),
    onCatChange() {},
    onProfileRefresh() {},
    onBackToPlay() {},
  });

  battle.enter({ durationSecs: 30, roomCode: 'DEAD99' });
  const sock = env.getSocket();
  sock.emit('open');
  sock.emit('message', { data: JSON.stringify({ type: 'error', message: 'Room not found.' }) });

  assert.equal(env.getEl('battle-mode-hub').hidden, false, 'mode hub (with room-code input) must be visible');
  assert.equal(env.getEl('battle-entry').hidden, true, 'entry view must be hidden');
  assert.equal(env.getEl('battle-error').textContent, 'Room not found.');
  assert.equal(env.location.pathname, '/', 'dead invite URL must reset to /');
  assert.equal(locks.at(-1), false, 'duration buttons must be unlocked');
  battle.exit();
});

test('WebSocket close during /room/CODE handshake returns to mode hub and shows connection error', async () => {
  const env = setupBattleEnv('/room/DROP11');
  const { createBattleController } = await import('../static/js/battle.js');
  const battle = createBattleController({
    typingHost: { clearBattleTyping() {} },
    onDurationLock() {},
    onCatChange() {},
    onProfileRefresh() {},
    onBackToPlay() {},
  });

  battle.enter({ durationSecs: 30, roomCode: 'DROP11' });
  env.getSocket().emit('close');

  assert.equal(env.getEl('battle-mode-hub').hidden, false);
  assert.equal(env.getEl('battle-error').hidden, false);
  assert.equal(env.location.pathname, '/');
  battle.exit();
});

test('typing-section starts hidden in index.html and Phase 9 battle hooks/5 HP copy are present', () => {
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /<section\s+id="typing-section"[^>]*\bhidden\b/);
  assert.ok(!html.includes('btn-landing-restore-toggle'), 'landing sync input should be directly visible');
  assert.match(html, /id="btn-landing-sync"[^>]*>log in<\/button>/);
  assert.ok(!/10 HP|10\/10 HP/.test(html), 'no leftover 10 HP copy in index.html');
  for (const id of ['btn-toggle-ready', 'battle-ping-banner', 'battle-spectate-banner', 'entry-weapon-row', 'wait-weapon-row']) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id} in index.html`);
  }
});

test('private room ready toggle and ready_ping banner show only for target and clear on ready', async () => {
  const env = setupBattleEnv('/room/ROOM01');
  const { createBattleController } = await import('../static/js/battle.js');
  const battle = createBattleController({
    typingHost: { clearBattleTyping() {} },
    onDurationLock() {},
    onCatChange() {},
    onProfileRefresh() {},
    onBackToPlay() {},
  });
  battle.enter({ durationSecs: 30, roomCode: 'ROOM01' });
  const sock = env.getSocket();
  sock.emit('open');
  sock.emit('message', { data: JSON.stringify({ type: 'welcome', you_id: 'p2' }) });
  sock.emit('message', {
    data: JSON.stringify({
      type: 'room_state',
      code: 'ROOM01',
      is_public: false,
      duration_secs: 30,
      race_style: 'space',
      phase: 'waiting',
      host_id: 'p1',
      wait_remaining_ms: 0,
      countdown_secs: 0,
      round: 0,
      racers: [
        { id: 'p1', name: 'Host', cat_id: 'mochi', is_bot: false, weapon: 'sword', ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
        { id: 'p2', name: 'Guest', cat_id: 'mochi', is_bot: false, weapon: 'sword', ready: false, spectating: false, hp: 5, max_hp: 5, connected: true },
      ],
    }),
  });
  assert.equal(env.getEl('guest-ready-controls').hidden, false);
  assert.equal(env.getEl('battle-ping-banner').hidden, true);

  sock.emit('message', { data: JSON.stringify({ type: 'ready_ping', target_id: 'p1', from_name: 'Host' }) });
  assert.equal(env.getEl('battle-ping-banner').hidden, true);

  sock.emit('message', { data: JSON.stringify({ type: 'ready_ping', target_id: 'p2', from_name: 'Host' }) });
  assert.equal(env.getEl('battle-ping-banner').hidden, false);
  const pingEl = env.getEl('battle-ping-text');
  assert.ok(pingEl.children.some((c) => c?.tagName === 'SVG' && c.getAttribute('class').includes('ui-icon-bell')));
  assert.match(pingEl.children.filter((c) => typeof c === 'string').join(''), /Host/);

  env.getEl('btn-ping-ready').click();
  assert.deepEqual(sock.sent.at(-1), { type: 'set_ready', ready: true });

  sock.emit('message', {
    data: JSON.stringify({
      type: 'room_state',
      code: 'ROOM01',
      is_public: false,
      duration_secs: 30,
      race_style: 'space',
      phase: 'waiting',
      host_id: 'p1',
      wait_remaining_ms: 0,
      countdown_secs: 0,
      round: 0,
      racers: [
        { id: 'p1', name: 'Host', cat_id: 'mochi', is_bot: false, weapon: 'sword', ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
        { id: 'p2', name: 'Guest', cat_id: 'mochi', is_bot: false, weapon: 'sword', ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
      ],
    }),
  });
  assert.equal(env.getEl('battle-ping-banner').hidden, true);
  battle.exit();
});

test('spectator hides typing section, shows spectate banner, and does not submit on race_ending', async () => {
  const env = setupBattleEnv('/room/DUEL01');
  const { createBattleController } = await import('../static/js/battle.js');
  let prepared = 0;
  let started = 0;
  const battle = createBattleController({
    typingHost: {
      prepareBattleWords() { prepared += 1; },
      startBattleTyping() { started += 1; },
      lockBattleTyping() {},
      clearBattleTyping() {},
      forceCollectSubmission() { return { completed_words: [], current_word: '', elapsed_ms: 10000, keystrokes: { correct: 0, incorrect: 0 } }; },
    },
    onDurationLock() {},
    onCatChange() {},
    onProfileRefresh() {},
    onBackToPlay() {},
  });
  battle.enter({ durationSecs: 10, roomCode: 'DUEL01' });
  try {
    const sock = env.getSocket();
    sock.emit('open');
    sock.emit('message', { data: JSON.stringify({ type: 'welcome', you_id: 'p2' }) });
    const racers = [
      { id: 'p1', name: 'Host', cat_id: 'mochi', is_bot: false, weapon: 'sword', ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
      { id: 'p2', name: 'AFK', cat_id: 'mochi', is_bot: false, weapon: 'sword', ready: false, spectating: true, hp: 5, max_hp: 5, connected: true },
      { id: 'b3', name: 'BotCat', cat_id: 'mochi', is_bot: true, weapon: 'katana', ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
    ];
    for (const phase of ['countdown', 'racing']) {
      sock.emit('message', {
        data: JSON.stringify({
          type: 'room_state',
          code: 'DUEL01',
          is_public: false,
          duration_secs: 10,
          race_style: 'duel',
          phase,
          host_id: 'p1',
          wait_remaining_ms: 0,
          countdown_secs: phase === 'countdown' ? 3 : 0,
          round: 1,
          words: ['hello', 'world'],
          racers,
        }),
      });
    }
    assert.equal(prepared, 0);
    assert.equal(started, 0);
    assert.equal(env.getEl('battle-spectate-banner').hidden, false);
    assert.ok(!env.getEl('duel-left-name').textContent.startsWith('▸ '));
    sock.emit('message', { data: JSON.stringify({ type: 'race_ending' }) });
    assert.ok(sock.sent.every((m) => m.type !== 'submit'));
  } finally {
    battle.exit();
  }
});

test('Bow fighter uses standard short words, displays Bow in roster, and weapon info buttons toggle without selecting', async () => {
  const env = setupBattleEnv('/room/ARCH01');
  const { createBattleController } = await import('../static/js/battle.js');
  const { WEAPONS } = await import('../static/js/weapons.js');
  const calls = [];
  let activeCallbacks = null;
  const battle = createBattleController({
    typingHost: {
      prepareBattleWords(...args) { calls.push(args); },
      startBattleTyping(cbs) { activeCallbacks = cbs; },
      lockBattleTyping() {},
      clearBattleTyping() {},
    },
    onDurationLock() {},
    onCatChange() {},
    onProfileRefresh() {},
    onBackToPlay() {},
  });
  const walk = (node, out = []) => {
    if (!node || typeof node !== 'object') return out;
    out.push(node);
    for (const c of node.children || []) walk(c, out);
    return out;
  };
  const textOf = (node) => (typeof node === 'string'
    ? node
    : (node.textContent || (node.children || []).map(textOf).join('')));

  try {
    battle.renderWeaponPicker(env.getEl('train-weapon-grid'));
    battle.renderWeaponPicker(env.getEl('train-weapon-grid'));
    battle.enter({ durationSecs: 10, roomCode: 'ARCH01' });
    const sock = env.getSocket();
    sock.emit('open');
    sock.emit('message', { data: JSON.stringify({ type: 'welcome', you_id: 'p1' }) });
    const baseState = {
      type: 'room_state',
      code: 'ARCH01',
      is_public: false,
      duration_secs: 10,
      race_style: 'duel',
      phase: 'countdown',
      host_id: 'p1',
      wait_remaining_ms: 0,
      countdown_secs: 3,
      round: 1,
      quote_source: 'Book',
      words: ['quote', 'one'],
      racers: [
        { id: 'p1', name: 'Archer', cat_id: 'mochi', is_bot: false, weapon: 'bow', ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
        { id: 'p2', name: 'Blade', cat_id: 'mochi', is_bot: false, weapon: 'sword', ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
      ],
    };
    const readRosterHtml = () => env.getEl('battle-roster').children
      .flatMap((card) => card.children)
      .flatMap((meta) => meta.children)
      .map((el) => el.innerHTML || '')
      .join(' ');

    sock.emit('message', { data: JSON.stringify({ ...baseState, phase: 'waiting', round: 0 }) });
    assert.ok(readRosterHtml().includes('<em class="tag tag-weapon">Bow</em>'));

    // Legacy 'staff' weapon id also displays Bow and never leaks raw 'staff'
    sock.emit('message', {
      data: JSON.stringify({
        ...baseState,
        phase: 'waiting',
        round: 0,
        racers: [{ ...baseState.racers[0], weapon: 'staff' }, baseState.racers[1]],
      }),
    });
    const legacyRosterHtml = readRosterHtml();
    assert.ok(legacyRosterHtml.includes('<em class="tag tag-weapon">Bow</em>'));
    assert.equal(legacyRosterHtml.includes('>staff<'), false);

    // Inspect all 3 weapon grids for 4 non-nested info buttons and unique tooltip IDs
    const seenTipIds = new Set();
    for (const gridId of ['entry-weapon-grid', 'wait-weapon-grid', 'train-weapon-grid']) {
      const nodes = walk(env.getEl(gridId));
      const infoBtns = nodes.filter((n) => n.classList.contains('weapon-info-btn'));
      assert.equal(infoBtns.length, 4, `expected 4 info buttons in #${gridId}`);
      for (let i = 0; i < WEAPONS.length; i += 1) {
        const w = WEAPONS[i];
        const btn = infoBtns[i];
        assert.equal(btn.closest('.weapon-card'), null, 'info button must not be nested inside .weapon-card');
        assert.equal(btn.getAttribute('aria-expanded'), 'false');
        const tipId = btn.getAttribute('aria-controls');
        assert.ok(tipId && !seenTipIds.has(tipId), `duplicate or empty tip id ${tipId}`);
        seenTipIds.add(tipId);
        assert.equal(btn.getAttribute('aria-describedby'), tipId);
        const tip = nodes.find((n) => n.id === tipId);
        assert.ok(tip, `missing tooltip #${tipId}`);
        assert.equal(tip.getAttribute('role'), 'tooltip');
        assert.ok(textOf(tip).includes(w.description), `tooltip #${tipId} missing description`);
      }
    }
    assert.equal(seenTipIds.size, 12);

    const waitNodes = walk(env.getEl('wait-weapon-grid'));
    const infoBtns = waitNodes.filter((n) => n.classList.contains('weapon-info-btn'));
    const cards = waitNodes.filter((n) => n.classList.contains('weapon-card'));
    const [swordBtn, bowBtn, katanaBtn] = infoBtns;
    const bowInfo = bowBtn.closest('.weapon-card-info');
    const katanaInfo = katanaBtn.closest('.weapon-card-info');
    const swordCard = cards[0];
    const bowCard = cards[1];
    const katanaCard = cards[2];
    assert.ok(swordBtn && bowInfo && katanaInfo);

    // Start from Sword selected (server waiting state above had Bow/'staff' equipped)
    swordCard.click();
    assert.equal(swordCard.classList.contains('selected'), true);
    assert.equal(bowCard.classList.contains('selected'), false);

    sock.sent.length = 0;
    let stopped = false;
    bowBtn.click({ stopPropagation() { stopped = true; } });
    assert.equal(stopped, true);
    assert.equal(bowInfo.classList.contains('is-open'), true);
    assert.equal(bowBtn.getAttribute('aria-expanded'), 'true');
    assert.equal(bowCard.classList.contains('selected'), false);
    assert.equal(swordCard.classList.contains('selected'), true);
    assert.equal(sock.sent.filter((m) => m.type === 'set_weapon').length, 0);

    // Opening Katana closes Bow
    katanaBtn.click();
    assert.equal(katanaInfo.classList.contains('is-open'), true);
    assert.equal(katanaBtn.getAttribute('aria-expanded'), 'true');
    assert.equal(bowInfo.classList.contains('is-open'), false);
    assert.equal(bowBtn.getAttribute('aria-expanded'), 'false');

    // Re-clicking the same button toggles it closed (touch-device close path)
    katanaBtn.click();
    assert.equal(katanaInfo.classList.contains('is-open'), false);
    assert.equal(katanaBtn.getAttribute('aria-expanded'), 'false');

    // Opening a tip in another picker closes the currently open tip
    const trainBtn = walk(env.getEl('train-weapon-grid')).find((n) => n.classList.contains('weapon-info-btn'));
    const entryBtn = walk(env.getEl('entry-weapon-grid')).find((n) => n.classList.contains('weapon-info-btn'));
    entryBtn.click();
    assert.equal(entryBtn.closest('.weapon-card-info').classList.contains('is-open'), true);
    trainBtn.click();
    assert.equal(entryBtn.closest('.weapon-card-info').classList.contains('is-open'), false);
    assert.equal(trainBtn.closest('.weapon-card-info').classList.contains('is-open'), true);

    // Escape closes and blurs focused info button
    katanaBtn.click();
    document.activeElement = katanaBtn;
    env.dispatchDocKey({ key: 'Escape' });
    assert.equal(katanaInfo.classList.contains('is-open'), false);
    assert.equal(katanaBtn.getAttribute('aria-expanded'), 'false');
    assert.equal(katanaBtn.blurred, true);

    // Inside click keeps open; outside click closes
    bowBtn.click();
    env.dispatchDocClick(bowBtn);
    assert.equal(bowInfo.classList.contains('is-open'), true);
    env.dispatchDocClick(env.getEl('battle-root'));
    assert.equal(bowInfo.classList.contains('is-open'), false);

    // Selecting a weapon closes open tip
    bowBtn.click();
    katanaCard.click();
    assert.equal(bowInfo.classList.contains('is-open'), false);
    assert.deepEqual(sock.sent.filter((m) => m.type === 'set_weapon'), [{ type: 'set_weapon', weapon: 'katana' }]);

    // Transitioning to countdown closes open tip and loads standard 3-arg short quote words
    bowBtn.click();
    sock.emit('message', { data: JSON.stringify(baseState) });
    assert.equal(bowInfo.classList.contains('is-open'), false);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], [['quote', 'one'], 10, 'Book']);

    sock.emit('message', { data: JSON.stringify({ ...baseState, phase: 'racing' }) });
    assert.ok(activeCallbacks && typeof activeCallbacks.onProgress === 'function');
    activeCallbacks.onProgress({ trackChars: 12, liveWpm: 60, remainingSecs: 8 });

    // Exiting battle closes open tip
    bowBtn.click();
    battle.exit();
    assert.equal(bowInfo.classList.contains('is-open'), false);
  } finally {
    battle.exit();
  }

  const cssSrc = fs.readFileSync(new URL('../static/styles.css', import.meta.url), 'utf8');
  assert.ok(cssSrc.includes('.weapon-card-tip'));
  assert.ok(cssSrc.includes('.weapon-card-wrap'));
  assert.equal(cssSrc.includes('.spell-orb'), false);
  assert.equal(cssSrc.includes('.word-el'), false);
  const infoRule = cssSrc.match(/\.weapon-card-info\s*\{[^}]*\}/)?.[0] || '';
  const infoBtnRule = cssSrc.match(/\.weapon-info-btn\s*\{[^}]*\}/)?.[0] || '';
  assert.equal(infoRule.includes('z-index'), false, '.weapon-card-info must not create a grid-item stacking context');
  assert.match(infoBtnRule, /z-index:\s*2\b/);
  assert.match(cssSrc, /\.weapon-info-btn:focus-visible \+ \.weapon-card-tip\s*\{[^}]*z-index:\s*26\b/);
  assert.match(cssSrc, /\.weapon-card-info:hover \.weapon-card-tip\s*\{[^}]*z-index:\s*26\b/);

  const appSrc = fs.readFileSync(new URL('../static/js/app.js', import.meta.url), 'utf8');
  assert.equal(appSrc.includes('spellOrbStripEl'), false);
  assert.equal(appSrc.includes('clearSpellOrbs'), false);
  assert.equal(appSrc.includes('getLitSpellElements'), false);
});

test('host promotion during finished phase reveals rematch button for new host', async () => {
  const env = setupBattleEnv('/room/FIN01');
  const { createBattleController } = await import('../static/js/battle.js');
  const battle = createBattleController({
    typingHost: { clearBattleTyping() {} },
    onDurationLock() {},
    onCatChange() {},
    onProfileRefresh() {},
    onBackToPlay() {},
  });
  try {
    battle.enter({ durationSecs: 10, roomCode: 'FIN01' });
    const sock = env.getSocket();
    sock.emit('open');
    sock.emit('message', { data: JSON.stringify({ type: 'welcome', you_id: 'p2' }) });
    const baseState = {
      type: 'room_state',
      code: 'FIN01',
      is_public: false,
      duration_secs: 10,
      race_style: 'duel',
      phase: 'finished',
      wait_remaining_ms: 0,
      countdown_secs: 0,
      round: 2,
      racers: [
        { id: 'p1', name: 'Host', cat_id: 'mochi', is_bot: false, weapon: 'sword', ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
        { id: 'p2', name: 'Guest', cat_id: 'mochi', is_bot: false, weapon: 'sword', ready: false, spectating: true, hp: 5, max_hp: 5, connected: true },
      ],
    };
    sock.emit('message', { data: JSON.stringify({ ...baseState, host_id: 'p1' }) });
    sock.emit('message', {
      data: JSON.stringify({
        type: 'race_results',
        standings: [{ rank: 1, id: 'p1', name: 'Host', cat_id: 'mochi', is_bot: false, net_wpm: 80, raw_wpm: 80, accuracy: 100, laps: 0, points_preview: 50, connected: true, hp: 5, rounds_won: 2 }],
      }),
    });
    assert.equal(env.getEl('btn-rematch').hidden, true);
    assert.equal(env.getEl('rematch-wait-note').hidden, false);

    // Host leaves on results screen -> p2 promoted to host
    sock.emit('message', { data: JSON.stringify({ ...baseState, host_id: 'p2' }) });
    assert.equal(env.getEl('btn-rematch').hidden, false);
    assert.equal(env.getEl('rematch-wait-note').hidden, true);
  } finally {
    battle.exit();
  }
});

test('duel HP bar uses 5 columns and roster tags wrap beside ping button', () => {
  const css = fs.readFileSync(new URL('../static/styles.css', import.meta.url), 'utf8');
  const hpBlock = css.match(/\.duel-hp-bar\s*\{[^}]*\}/)?.[0] || '';
  assert.ok(!hpBlock.includes('repeat(10'), '.duel-hp-bar must not keep 10 columns');
  assert.match(hpBlock, /repeat\(5,\s*1fr\)|grid-auto-flow:\s*column/);
  const tagsBlock = css.match(/\.roster-tags\s*\{[^}]*\}/)?.[0] || '';
  assert.match(tagsBlock, /flex-wrap:\s*wrap/);
  const metaBlock = css.match(/\.roster-meta\s*\{[^}]*\}/)?.[0] || '';
  assert.match(metaBlock, /flex:\s*1/);
});

test('duel_parry_qte ignores repeat and <250ms stray space, sends once, and clears on result', async () => {
  const env = setupBattleEnv('/');
  const origNow = performance.now.bind(performance);
  let fakeNow = 1000;
  performance.now = () => fakeNow;
  const { createBattleController } = await import('../static/js/battle.js');
  let lockCalls = 0;
  const battle = createBattleController({
    typingHost: {
      clearBattleTyping() {},
      lockBattleTyping() { lockCalls += 1; },
      prepareBattleWords() {},
      startBattleTyping() {},
    },
    onDurationLock() {},
    onCatChange() {},
    onProfileRefresh() {},
    onBackToPlay() {},
  });
  try {
    battle.enter({ durationSecs: 30, roomCode: 'QTE123' });
    const sock = env.getSocket();
    sock.emit('open');
    sock.sent.length = 0;
    sock.emit('message', { data: JSON.stringify({ type: 'welcome', you_id: 'p1' }) });
    sock.emit('message', {
      data: JSON.stringify({
        type: 'duel_parry_qte',
        round: 2,
        attacker_id: 'p2',
        defender_id: 'p1',
        attacker_weapon: 'sword',
        delay_ms: 800,
        window_ms: 500,
      }),
    });
    assert.equal(lockCalls, 1);

    const fireSpace = (extra = {}) => {
      let prevented = false;
      env.dispatchDocKey({ key: ' ', code: 'Space', repeat: false, preventDefault() { prevented = true; }, ...extra });
      return prevented;
    };
    const presses = () => sock.sent.filter((m) => m.type === 'parry_press');

    fakeNow = 1050;
    fireSpace({ repeat: true });
    assert.equal(presses().length, 0);

    fakeNow = 1100; // < 250ms stray grace
    assert.equal(fireSpace(), true);
    assert.equal(presses().length, 0);

    fakeNow = 1350; // follow-up press after grace
    assert.equal(fireSpace(), true);
    assert.deepEqual(presses(), [{ type: 'parry_press', round: 2 }]);

    fakeNow = 1900; // duplicate ignored
    fireSpace();
    assert.equal(presses().length, 1);

    // Attacker view does not send parry_press
    sock.emit('message', {
      data: JSON.stringify({
        type: 'duel_parry_qte', round: 3, attacker_id: 'p1', defender_id: 'p2',
        attacker_weapon: 'sword', delay_ms: 700, window_ms: 500,
      }),
    });
    fakeNow = 2500;
    fireSpace();
    assert.equal(presses().length, 1);

    // Cleared on duel_round_result
    fakeNow = 3000;
    sock.emit('message', {
      data: JSON.stringify({
        type: 'duel_parry_qte', round: 4, attacker_id: 'p2', defender_id: 'p1',
        attacker_weapon: 'sword', delay_ms: 700, window_ms: 500,
      }),
    });
    sock.emit('message', {
      data: JSON.stringify({ type: 'duel_round_result', round: 4, attack_kind: 'slash', damage: 1, fighters: [] }),
    });
    fakeNow = 3400;
    fireSpace();
    assert.equal(presses().length, 1);
  } finally {
    battle.exit();
    performance.now = origNow;
  }
});

test('enterPractice sends start_practice, preserves URL, shows practice results, and solo tabs/labels match', async () => {
  const env = setupBattleEnv('/');
  const { createBattleController } = await import('../static/js/battle.js');
  let exitPracticeCalls = 0;
  const battle = createBattleController({
    typingHost: { clearBattleTyping() {}, lockBattleTyping() {}, prepareBattleWords() {}, startBattleTyping() {} },
    onDurationLock() {},
    onCatChange() {},
    onProfileRefresh() {},
    onBackToPlay() {},
    onExitPractice() { exitPracticeCalls += 1; },
  });
  try {
    battle.enterPractice({ weapon: 'katana', dummyWpm: 95 });
    const sock = env.getSocket();
    sock.emit('open');
    const startMsg = sock.sent.find((m) => m.type === 'start_practice');
    assert.ok(startMsg, 'should send start_practice');
    assert.equal(startMsg.weapon, 'katana');
    assert.equal(startMsg.dummy_wpm, 95);
    assert.equal(battle.isPracticeActive(), true);

    sock.emit('message', { data: JSON.stringify({ type: 'welcome', you_id: 'p1' }) });
    sock.emit('message', {
      data: JSON.stringify({
        type: 'room_state', code: 'PRAC01', is_public: false, is_practice: true,
        duration_secs: 10, race_style: 'duel', phase: 'countdown', countdown_secs: 3, round: 1,
        words: ['the', 'cat'], racers: [
          { id: 'p1', name: 'You', cat_id: 'mochi', is_bot: false, weapon: 'katana', ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
          { id: 'b2', name: 'DummyBot', cat_id: 'tuxedo', is_bot: true, weapon: 'sword', ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
        ],
      }),
    });
    assert.equal(env.location.pathname, '/');

    sock.emit('message', {
      data: JSON.stringify({
        type: 'race_results',
        standings: [{ rank: 1, id: 'p1', name: 'You', cat_id: 'mochi', is_bot: false, net_wpm: 80, raw_wpm: 80, accuracy: 100, laps: 0, points_preview: 100, connected: true, hp: 5, rounds_won: 5 }],
      }),
    });
    assert.match(env.getEl('btn-play-again-public').textContent, /practice again/i);
    assert.match(env.getEl('btn-back-lobby').textContent, /training setup/i);
    assert.equal(env.getEl('btn-rematch').hidden, true);
    assert.match(env.getEl('battle-results-sub').textContent, /no win bonus/i);

    env.getEl('btn-back-lobby').click();
    assert.ok(sock.sent.some((m) => m.type === 'leave'));
    assert.equal(env.getEl('battle-root').hidden, true);
    assert.equal(exitPracticeCalls, 1);
    assert.equal(battle.isPracticeActive(), false);
  } finally {
    battle.exit();
  }

  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  const tabs = [...html.matchAll(/data-solo-submode="([^"]+)"[^>]*>([^<]+)</g)].map((m) => [m[1], m[2].trim()]);
  assert.deepEqual(tabs, [['free', 'speed'], ['quotes', 'chat'], ['train', 'train'], ['journey', 'journey'], ['souls', 'souls-like']]);
  const picks = [...html.matchAll(/data-solo-pick="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(picks, ['free', 'quotes', 'train', 'journey', 'souls']);
  for (const art of ['solo-speed', 'solo-chat', 'solo-train', 'solo-journey', 'solo-souls']) {
    assert.ok(html.includes(`data-card-art="${art}"`), `missing card art ${art}`);
  }
  for (const id of ['solo-mode-hub', 'btn-solo-hub-back', 'solo-train-panel', 'train-weapon-grid', 'train-dummy-wpm', 'btn-start-practice']) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  }
  const statsJs = fs.readFileSync(new URL('../static/js/stats.js', import.meta.url), 'utf8');
  assert.match(statsJs, /r\.mode === 'train' \? 'train'/);
  assert.match(statsJs, /r\.mode === 'quote' \? 'chat'/);
  const appJs = fs.readFileSync(new URL('../static/js/app.js', import.meta.url), 'utf8');
  assert.match(appJs, /function isBattleTypingMode/);
  assert.match(appJs, /soloTrainPanel\.hidden = true/);
  assert.match(appJs, /battle\.exit\(\)/);
});

test('duel_round_result after duel_parry_qte immediately renders parry impact instead of replaying approach', async () => {
  const env = setupBattleEnv('/');
  const duelCanvas = env.getEl('duel-canvas');
  const fills = [];
  const trackedCtx = {
    imageSmoothingEnabled: false,
    fillStyle: '',
    globalAlpha: 1,
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
    clearRect() {},
    fillRect(x, y, w, h) { fills.push({ style: this.fillStyle, x, y, w, h }); },
    drawImage() {},
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData() {},
  };
  duelCanvas.getContext = () => trackedCtx;
  let rafCb = null;
  globalThis.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };

  const { createBattleController } = await import('../static/js/battle.js');
  const battle = createBattleController({
    typingHost: { clearBattleTyping() {}, lockBattleTyping() {}, prepareBattleWords() {}, startBattleTyping() {} },
    onDurationLock() {},
    onCatChange() {},
    onProfileRefresh() {},
    onBackToPlay() {},
  });
  try {
    battle.enterPractice({ weapon: 'katana', dummyWpm: 100 });
    const sock = env.getSocket();
    sock.emit('open');
    sock.emit('message', { data: JSON.stringify({ type: 'welcome', you_id: 'p1' }) });
    sock.emit('message', {
      data: JSON.stringify({
        type: 'room_state', code: 'PRAC99', is_public: false, is_practice: true,
        duration_secs: 10, race_style: 'duel', phase: 'racing', countdown_secs: 0, round: 1,
        words: ['the', 'cat'], racers: [
          { id: 'p1', name: 'Mochi', cat_id: 'mochi', is_bot: false, weapon: 'katana', ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
          { id: 'b2', name: 'DummyBot', cat_id: 'tuxedo', is_bot: true, weapon: 'sword', ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
        ],
      }),
    });
    sock.emit('message', {
      data: JSON.stringify({
        type: 'duel_parry_qte', round: 1, attacker_id: 'b2', defender_id: 'p1',
        attacker_weapon: 'sword', delay_ms: 800, window_ms: 500,
      }),
    });
    let now = 0;
    for (let i = 0; i < 20; i++) { now += 50; rafCb(now); } // attacker finishes wind-up at contact

    sock.emit('message', {
      data: JSON.stringify({
        type: 'duel_round_result', round: 1, winner_id: 'b2', loser_id: 'p1',
        damage: 0, attack_kind: 'parry', attacker_weapon: 'sword', defender_weapon: 'katana',
        parried: true, fighters: [{ id: 'p1', name: 'Mochi', hp: 5, iai_armed: true }, { id: 'b2', name: 'DummyBot', hp: 5 }],
      }),
    });
    fills.length = 0;
    now += 16;
    rafCb(now); // very first frame after parry must already burst cyan parry sparks/FX (no 360ms approach replay)
    const cyanParryMarks = fills.filter((f) => f.style === '#7cf7ff');
    assert.ok(cyanParryMarks.length >= 9, `expected immediate parry sparks/FX on frame 1, got ${cyanParryMarks.length}`);
  } finally {
    battle.exit();
  }
});

test('lazy guest session ensures cookie via POST /api/profile/update before opening WebSocket', async () => {
  const env = setupBattleEnv('/room/LAZY01');
  const events = [];
  const origFetch = globalThis.fetch;
  const OrigWS = globalThis.WebSocket;
  globalThis.WebSocket = class TrackingWS extends OrigWS {
    constructor(...args) {
      events.push('ws');
      super(...args);
    }
  };
  let resolveFetch;
  globalThis.fetch = (url, opts) => {
    events.push(`fetch:${opts?.method || 'GET'}:${url}`);
    return new Promise((res) => { resolveFetch = res; });
  };
  try {
    const { createBattleController } = await import('../static/js/battle.js');
    const battle = createBattleController({
      typingHost: { clearBattleTyping() {} },
      onDurationLock() {},
      onCatChange() {},
      onProfileRefresh() {},
      onBackToPlay() {},
    });
    battle.syncFromProfile({
      player_id: '',
      nickname: 'Guest-Neko',
      active_cat_id: 'mochi',
      cats: [{ cat_id: 'mochi' }],
    });
    battle.enter({ durationSecs: 30, roomCode: 'LAZY01' });
    assert.deepEqual(events, ['fetch:POST:/api/profile/update']);
    assert.equal(env.getSocket(), null, 'WebSocket must wait for guest session POST');

    resolveFetch({
      ok: true,
      json: async () => ({
        player_id: 'real-pid',
        nickname: 'Guest-Neko-1234',
        active_cat_id: 'mochi',
        cats: [{ cat_id: 'mochi' }],
      }),
    });
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual(events, ['fetch:POST:/api/profile/update', 'ws']);
    assert.ok(env.getSocket());
    battle.exit();
  } finally {
    globalThis.fetch = origFetch;
  }
});
