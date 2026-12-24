import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as gachaMod from '../static/js/gacha.js';

function makeMockEl(id = '') {
  const listeners = new Map();
  const classes = new Set();
  const attrs = new Map();
  const el = {
    id,
    hidden: false,
    disabled: false,
    open: false,
    textContent: '',
    innerHTML: '',
    title: '',
    className: '',
    width: 0,
    height: 0,
    offsetWidth: 100,
    children: [],
    classList: {
      add(...cs) { for (const c of cs) classes.add(c); },
      remove(...cs) { for (const c of cs) classes.delete(c); },
      toggle(c, force) {
        if (force === undefined) classes.has(c) ? classes.delete(c) : classes.add(c);
        else if (force) classes.add(c);
        else classes.delete(c);
      },
      contains(c) { return classes.has(c); },
    },
    setAttribute(k, v) {
      attrs.set(k, String(v));
      if (k === 'open') el.open = true;
    },
    removeAttribute(k) {
      attrs.delete(k);
      if (k === 'open') el.open = false;
    },
    getAttribute(k) { return attrs.get(k) ?? null; },
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    dispatch(ev, payload = {}) {
      for (const fn of [...(listeners.get(ev) || [])]) fn(payload);
    },
    click(event = { target: el }) {
      el.dispatch('click', event);
    },
    showModal() { el.open = true; },
    close() {
      if (!el.open) return;
      el.open = false;
      el.dispatch('close');
    },
    remove() {},
    replaceChildren(...xs) { el.children = [...xs]; },
    append(...xs) { el.children.push(...xs); },
    appendChild(x) { el.children.push(x); return x; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    getContext: () => ({
      imageSmoothingEnabled: false,
      fillStyle: '',
      globalAlpha: 1,
      shadowColor: '',
      shadowBlur: 0,
      save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
      clearRect() {}, fillRect() {}, drawImage() {},
      createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() {},
    }),
  };
  return el;
}

const CATALOG = {
  gacha: {
    cost_single: 150,
    cost_five: 675,
    cost_hundred: 13500,
    rates: { common: 65, rare: 25, epic: 8.5, legendary: 1.5, god: 0 },
  },
  cats: [
    {
      id: 'mochi',
      name: 'Mochi',
      rarity: 'common',
      house_bonus_pct: 1,
      palette: { o: '#000', f: '#fff', s: '#ccc', b: '#eee', e: '#f99', k: '#111', w: '#fff' },
      trail: [],
    },
  ],
  events: [],
};

const COMMON_PULL = {
  pulls: [{ cat_id: 'mochi', name: 'Mochi', rarity: 'common', is_new: false, refund_points: 35 }],
  total_points: 13850,
  total_refund: 35,
};

async function flushMicrotasks() {
  for (let i = 0; i < 6; i++) await Promise.resolve();
}

function setupGacha(t, { isSynced = false, initialStorage = {}, throwOnSet = false, fetchImpl } = {}) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

  const prev = {
    document: globalThis.document,
    window: globalThis.window,
    localStorage: globalThis.localStorage,
    fetch: globalThis.fetch,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    performance: globalThis.performance,
  };
  t.after(() => {
    Object.assign(globalThis, prev);
  });

  const els = new Map();
  const getEl = (id) => {
    if (!els.has(id)) els.set(id, makeMockEl(id));
    return els.get(id);
  };
  const store = new Map(Object.entries(initialStorage));
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      if (throwOnSet) throw new Error('quota');
      store.set(k, String(v));
    },
    removeItem: (k) => store.delete(k),
  };
  globalThis.window = { innerWidth: 800, innerHeight: 600, matchMedia: () => ({ matches: false }) };
  globalThis.document = {
    getElementById: getEl,
    createElement: () => makeMockEl(),
    createElementNS: () => makeMockEl(),
    body: makeMockEl('body'),
  };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.fetch = fetchImpl || (async () => ({ ok: true, json: async () => COMMON_PULL }));

  let profile = {
    active_cat_id: 'mochi',
    points: 20000,
    is_synced: isSynced,
    cats: [{ cat_id: 'mochi', count: 1, in_house: true, friendship_bonus_pct: 0 }],
  };
  let openSyncCalls = 0;
  let ctrl;
  ctrl = gachaMod.createGachaController({
    onProfileRefresh: async () => { ctrl.setData(CATALOG, profile); },
    onCatalogRefresh: async () => { ctrl.setData(CATALOG, profile); },
    onEquipCat: () => {},
    onOpenSync: () => { openSyncCalls++; },
  });
  ctrl.setData(CATALOG, profile);
  ctrl.show();

  return {
    ctrl,
    els,
    getEl,
    store,
    setProfile: (next) => { profile = next; ctrl.setData(CATALOG, profile); },
    getOpenSyncCalls: () => openSyncCalls,
    async finishPull(btnId = 'btn-pull-1') {
      getEl(btnId).click();
      await flushMicrotasks();
      t.mock.timers.tick(540);
      await flushMicrotasks();
    },
  };
}

test('shouldPromptGachaSync only prompts unsynced guests who have not dismissed', () => {
  assert.equal(typeof gachaMod.shouldPromptGachaSync, 'function');
  assert.equal(gachaMod.STORAGE_SYNC_PROMPT_DISMISSED, 'neko_gacha_sync_prompt_dismissed');
  assert.equal(gachaMod.shouldPromptGachaSync(null, false), false);
  assert.equal(gachaMod.shouldPromptGachaSync(undefined, false), false);
  assert.equal(gachaMod.shouldPromptGachaSync({ is_synced: true }, false), false);
  assert.equal(gachaMod.shouldPromptGachaSync({ is_synced: false }, true), false);
  assert.equal(gachaMod.shouldPromptGachaSync({ is_synced: false }, false), true);
});

test('prompts unsynced guest after 600ms reveal beat on 1x, 5x, and 100x rolls', async (t) => {
  const env = setupGacha(t, { isSynced: false });
  const modal = env.getEl('gacha-sync-modal');

  for (const btnId of ['btn-pull-1', 'btn-pull-5', 'btn-pull-100']) {
    await env.finishPull(btnId);
    t.mock.timers.tick(599);
    assert.equal(modal.open, false, `should wait 600ms after reveal for ${btnId}`);
    t.mock.timers.tick(1);
    assert.equal(modal.open, true, `should open sync modal after ${btnId}`);
    env.getEl('btn-gacha-sync-later').click();
    assert.equal(modal.open, false);
    assert.equal(env.store.has(gachaMod.STORAGE_SYNC_PROMPT_DISMISSED), false);
  }
});

test('does not prompt synced users or after failed pulls', async (t) => {
  const syncedEnv = setupGacha(t, { isSynced: true });
  await syncedEnv.finishPull();
  t.mock.timers.tick(1000);
  assert.equal(syncedEnv.getEl('gacha-sync-modal').open, false);

  const failEnv = setupGacha(t, {
    isSynced: false,
    fetchImpl: async () => ({ ok: false, json: async () => ({ error: 'not enough points' }) }),
  });
  await failEnv.finishPull();
  t.mock.timers.tick(1000);
  assert.equal(failEnv.getEl('gacha-sync-modal').open, false);
});

test('backdrop and inner clicks keep modal open; only buttons close it', async (t) => {
  const env = setupGacha(t, { isSynced: false });
  const modal = env.getEl('gacha-sync-modal');
  await env.finishPull();
  t.mock.timers.tick(600);
  assert.equal(modal.open, true);

  modal.click({ target: makeMockEl('inner') });
  assert.equal(modal.open, true);

  modal.click({ target: modal });
  assert.equal(modal.open, true, 'clicking outside modal box must not close it');

  env.getEl('btn-gacha-sync-later').click();
  assert.equal(modal.open, false);
  assert.equal(env.store.has(gachaMod.STORAGE_SYNC_PROMPT_DISMISSED), false);
});

test('dismiss forever persists flag and suppresses future prompts (and falls back in memory)', async (t) => {
  const env = setupGacha(t, { isSynced: false });
  const modal = env.getEl('gacha-sync-modal');
  await env.finishPull();
  t.mock.timers.tick(600);
  assert.equal(modal.open, true);

  env.getEl('btn-gacha-sync-dismiss').click();
  assert.equal(modal.open, false);
  assert.equal(env.store.get(gachaMod.STORAGE_SYNC_PROMPT_DISMISSED), '1');

  await env.finishPull();
  t.mock.timers.tick(1000);
  assert.equal(modal.open, false);

  const persisted = setupGacha(t, {
    isSynced: false,
    initialStorage: { [gachaMod.STORAGE_SYNC_PROMPT_DISMISSED]: '1' },
  });
  await persisted.finishPull();
  t.mock.timers.tick(1000);
  assert.equal(persisted.getEl('gacha-sync-modal').open, false);

  const memOnly = setupGacha(t, { isSynced: false, throwOnSet: true });
  await memOnly.finishPull();
  t.mock.timers.tick(600);
  assert.equal(memOnly.getEl('gacha-sync-modal').open, true);
  memOnly.getEl('btn-gacha-sync-dismiss').click();
  assert.equal(memOnly.getEl('gacha-sync-modal').open, false);
  await memOnly.finishPull();
  t.mock.timers.tick(1000);
  assert.equal(memOnly.getEl('gacha-sync-modal').open, false);
});

test('generate sync code closes modal, keeps dismiss flag unset, and calls onOpenSync', async (t) => {
  const env = setupGacha(t, { isSynced: false });
  const modal = env.getEl('gacha-sync-modal');
  await env.finishPull();
  t.mock.timers.tick(600);
  assert.equal(modal.open, true);

  env.getEl('btn-gacha-sync-go').click();
  assert.equal(modal.open, false);
  assert.equal(env.getOpenSyncCalls(), 1);
  assert.equal(env.store.has(gachaMod.STORAGE_SYNC_PROMPT_DISMISSED), false);
});

test('waits for event-race-modal close instead of stacking, and hide cancels pending prompt', async (t) => {
  const env = setupGacha(t, {
    isSynced: false,
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        pulls: [{ cat_id: 'mochi', name: 'Mochi', rarity: 'event', is_new: false, refund_points: 2000, event_race_lost: true }],
        total_points: 20000,
        total_refund: 2000,
        event_race_loss: { cat_id: 'mochi', cat_name: 'Mochi', winner_nickname: 'Kai', compensation_points: 2000 },
      }),
    }),
  });
  const raceModal = env.getEl('event-race-modal');
  const syncModal = env.getEl('gacha-sync-modal');

  await env.finishPull();
  assert.equal(raceModal.open, true);
  t.mock.timers.tick(1000);
  assert.equal(syncModal.open, false);

  raceModal.close();
  assert.equal(syncModal.open, true);
  syncModal.close();

  // Hiding during the 600ms reveal beat cancels the prompt
  const env2 = setupGacha(t, { isSynced: false });
  await env2.finishPull();
  env2.ctrl.hide();
  t.mock.timers.tick(1000);
  assert.equal(env2.getEl('gacha-sync-modal').open, false);
});

test('index.html, styles.css, and app.js expose and wire the sync prompt modal', () => {
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  for (const needle of [
    'id="gacha-sync-modal"',
    'id="gacha-sync-title"',
    'id="gacha-sync-body"',
    'id="btn-gacha-sync-go"',
    'id="btn-gacha-sync-later"',
    'id="btn-gacha-sync-dismiss"',
  ]) {
    assert.ok(html.includes(needle), `expected HTML to contain ${needle}`);
  }

  const css = fs.readFileSync(new URL('../static/styles.css', import.meta.url), 'utf8');
  for (const needle of ['.gacha-sync-modal', '.gacha-sync-modal-inner', '.gacha-sync-modal-actions']) {
    assert.ok(css.includes(needle), `expected CSS to contain ${needle}`);
  }

  const appJs = fs.readFileSync(new URL('../static/js/app.js', import.meta.url), 'utf8');
  assert.ok(appJs.includes('onOpenSync'), 'expected app.js to pass onOpenSync to createGachaController');
  assert.ok(appJs.includes("getElementById('stats-gen-sync')"), 'expected app.js to target stats-gen-sync');
});
