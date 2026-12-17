import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

function makeMockEl(id = '') {
  const listeners = new Map();
  return {
    id,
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
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    setAttribute() {},
    getAttribute() { return ''; },
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    replaceChildren() { this.children = []; this.childElementCount = 0; },
    append(...xs) { this.children.push(...xs); this.childElementCount = this.children.length; },
    appendChild(x) { this.children.push(x); this.childElementCount = this.children.length; return x; },
    querySelectorAll() { return []; },
    getContext() {
      return {
        imageSmoothingEnabled: false,
        fillStyle: '',
        globalAlpha: 1,
        save() {}, restore() {}, translate() {}, scale() {},
        clearRect() {}, fillRect() {}, drawImage() {},
        createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        putImageData() {},
      };
    },
  };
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
  globalThis.document = {
    hidden: false,
    activeElement: null,
    getElementById: getEl,
    querySelectorAll: () => [],
    addEventListener() {},
    createElement: () => makeMockEl(),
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

test('typing-section starts hidden in index.html to prevent flash on landing/house boot', () => {
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /<section\s+id="typing-section"[^>]*\bhidden\b/);
  assert.ok(!html.includes('btn-landing-restore-toggle'), 'landing sync input should be directly visible');
  assert.match(html, /id="btn-landing-sync"[^>]*>log in<\/button>/);
});
