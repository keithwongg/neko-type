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
  return { getEl, location, getSocket: () => lastSocket };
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

test('typing-section starts hidden and pure-sword 5 HP battle hooks are present without weapon pickers', () => {
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /<section\s+id="typing-section"[^>]*\bhidden\b/);
  assert.ok(!html.includes('btn-landing-restore-toggle'), 'landing sync input should be directly visible');
  assert.match(html, /id="btn-landing-sync"[^>]*>log in<\/button>/);
  assert.ok(!/10 HP|10\/10 HP/.test(html), 'no leftover 10 HP copy in index.html');
  for (const id of ['btn-toggle-ready', 'battle-ping-banner', 'battle-spectate-banner']) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id} in index.html`);
  }
  for (const removed of ['entry-weapon-row', 'wait-weapon-row', 'train-weapon-grid']) {
    assert.equal(html.includes(`id="${removed}"`), false, `#${removed} should be removed`);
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
        { id: 'p1', name: 'Host', cat_id: 'mochi', is_bot: false, ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
        { id: 'p2', name: 'Guest', cat_id: 'mochi', is_bot: false, ready: false, spectating: false, hp: 5, max_hp: 5, connected: true },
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
        { id: 'p1', name: 'Host', cat_id: 'mochi', is_bot: false, ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
        { id: 'p2', name: 'Guest', cat_id: 'mochi', is_bot: false, ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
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
      { id: 'p1', name: 'Host', cat_id: 'mochi', is_bot: false, ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
      { id: 'p2', name: 'AFK', cat_id: 'mochi', is_bot: false, ready: false, spectating: true, hp: 5, max_hp: 5, connected: true },
      { id: 'b3', name: 'BotCat', cat_id: 'mochi', is_bot: true, ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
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

test('pure-sword 1v1 duel sends no weapon fields, omits practice methods, and routes slash CRIT cleanly', async () => {
  const env = setupBattleEnv('/');
  const { createBattleController } = await import('../static/js/battle.js');
  const battle = createBattleController({
    typingHost: {
      prepareBattleWords() {},
      startBattleTyping() {},
      lockBattleTyping() {},
      clearBattleTyping() {},
    },
    onDurationLock() {},
    onCatChange() {},
    onProfileRefresh() {},
    onBackToPlay() {},
  });
  assert.equal(battle.renderWeaponPicker, undefined);
  assert.equal(battle.enterPractice, undefined);
  assert.equal(battle.isPracticeActive, undefined);

  try {
    battle.enter({ durationSecs: 30 });
    env.getEl('btn-multi-1v1').click();
    env.getEl('btn-quick-battle').click();
    const sock = env.getSocket();
    sock.emit('open');
    const joinMsg = sock.sent.find((m) => m.type === 'join_public');
    assert.ok(joinMsg, 'should send join_public');
    assert.equal('weapon' in joinMsg, false, 'join_public must not include weapon');
    assert.equal(joinMsg.race_style, 'duel');

    sock.emit('message', { data: JSON.stringify({ type: 'welcome', you_id: 'p1' }) });
    sock.emit('message', {
      data: JSON.stringify({
        type: 'room_state',
        code: 'SWORD1',
        is_public: true,
        duration_secs: 10,
        race_style: 'duel',
        phase: 'racing',
        host_id: null,
        wait_remaining_ms: 0,
        countdown_secs: 0,
        round: 1,
        words: ['the', 'cat'],
        racers: [
          { id: 'p1', name: 'Mochi', cat_id: 'mochi', is_bot: false, ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
          { id: 'p2', name: 'Kuro', cat_id: 'midnight', is_bot: false, ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
        ],
      }),
    });
    sock.emit('message', {
      data: JSON.stringify({
        type: 'duel_round_result',
        round: 1,
        winner_id: 'p1',
        loser_id: 'p2',
        damage: 2,
        crit: true,
        ko: false,
        attack_kind: 'slash',
        fighters: [
          { id: 'p1', name: 'Mochi', cat_id: 'mochi', hp: 5, max_hp: 5, net_wpm: 92, accuracy: 100 },
          { id: 'p2', name: 'Kuro', cat_id: 'midnight', hp: 3, max_hp: 5, net_wpm: 75, accuracy: 96 },
        ],
      }),
    });
    assert.equal(env.getEl('duel-banner').textContent, 'CRIT! 100% ACC · Mochi deals 2 dmg');
    assert.equal(env.getEl('duel-right-hp').textContent, '3/5 HP');
  } finally {
    battle.exit();
  }
});

test('battle submit forwards pair_stats from typingHost submission', async () => {
  const env = setupBattleEnv('/room/PAIR01');
  const { createBattleController } = await import('../static/js/battle.js');
  const battle = createBattleController({
    typingHost: {
      prepareBattleWords() {},
      startBattleTyping() {},
      lockBattleTyping() {},
      clearBattleTyping() {},
      forceCollectSubmission() {
        return {
          completed_words: ['the', 'cat'],
          current_word: '',
          elapsed_ms: 4000,
          keystrokes: { correct: 7, incorrect: 0 },
          pair_stats: { th: [1, 0, 120], ca: [1, 0, 140] },
        };
      },
    },
    onDurationLock() {},
    onCatChange() {},
    onProfileRefresh() {},
    onBackToPlay() {},
  });
  try {
    battle.enter({ durationSecs: 10, roomCode: 'PAIR01' });
    const sock = env.getSocket();
    sock.emit('open');
    sock.emit('message', { data: JSON.stringify({ type: 'welcome', you_id: 'p1' }) });
    sock.emit('message', {
      data: JSON.stringify({
        type: 'room_state',
        code: 'PAIR01',
        is_public: false,
        duration_secs: 10,
        race_style: 'duel',
        phase: 'racing',
        host_id: 'p1',
        wait_remaining_ms: 0,
        countdown_secs: 0,
        round: 1,
        words: ['the', 'cat'],
        racers: [
          { id: 'p1', name: 'Mochi', cat_id: 'mochi', is_bot: false, ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
          { id: 'p2', name: 'Kuro', cat_id: 'midnight', is_bot: false, ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
        ],
      }),
    });
    sock.emit('message', { data: JSON.stringify({ type: 'race_ending' }) });
    const subMsg = sock.sent.find((m) => m.type === 'submit');
    assert.ok(subMsg, 'expected submit message');
    assert.deepEqual(subMsg.pair_stats, { th: [1, 0, 120], ca: [1, 0, 140] });
  } finally {
    battle.exit();
  }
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
        { id: 'p1', name: 'Host', cat_id: 'mochi', is_bot: false, ready: true, spectating: false, hp: 5, max_hp: 5, connected: true },
        { id: 'p2', name: 'Guest', cat_id: 'mochi', is_bot: false, ready: false, spectating: true, hp: 5, max_hp: 5, connected: true },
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
