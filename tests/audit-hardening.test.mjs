import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

function createFakeElement(tag = 'div', id = '') {
  const listeners = new Map();
  const classes = new Set();
  const attrs = new Map();
  const el = {
    tagName: tag.toUpperCase(),
    id,
    hidden: false,
    disabled: false,
    open: false,
    value: '',
    textContent: '',
    innerHTML: '',
    width: 120,
    height: 120,
    dataset: {},
    style: {},
    children: [],
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); },
      remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      toggle(c, f) {
        const next = f === undefined ? !classes.has(c) : Boolean(f);
        if (next) classes.add(c);
        else classes.delete(c);
        return next;
      },
      contains(c) { return classes.has(c); },
    },
    set className(v) {
      classes.clear();
      String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
    },
    get className() { return [...classes].join(' '); },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    removeAttribute(k) { attrs.delete(k); },
    appendChild(child) { this.children.push(child); return child; },
    append(...nodes) { for (const n of nodes) this.children.push(n); },
    replaceChildren(...nodes) { this.children = [...nodes]; },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    click() {
      for (const fn of listeners.get('click') || []) fn({ target: this, currentTarget: this, preventDefault() {} });
    },
    dispatchEvent(ev) {
      for (const fn of listeners.get(ev.type) || []) fn({ target: this, currentTarget: this, preventDefault() {}, ...ev });
    },
    focus() {},
    showModal() { this.open = true; },
    close() {
      if (!this.open) return;
      this.open = false;
      for (const fn of listeners.get('close') || []) fn({ target: this });
    },
    getContext() {
      return {
        imageSmoothingEnabled: false,
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        globalAlpha: 1,
        font: '',
        textAlign: '',
        textBaseline: '',
        save() {},
        restore() {},
        clearRect() {},
        fillRect() {},
        strokeRect() {},
        beginPath() {},
        closePath() {},
        moveTo() {},
        lineTo() {},
        arc() {},
        ellipse() {},
        roundRect() {},
        fill() {},
        stroke() {},
        drawImage() {},
        translate() {},
        scale() {},
        rotate() {},
        fillText() {},
        measureText() { return { width: 10 }; },
        createLinearGradient() { return { addColorStop() {} }; },
        createRadialGradient() { return { addColorStop() {} }; },
        createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
        putImageData() {},
      };
    },
    getBoundingClientRect() { return { left: 0, top: 0, width: 120, height: 120 }; },
    closest() { return null; },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    remove() {},
    offsetWidth: 100,
  };
  return el;
}

function installDomEnv() {
  const byId = new Map();
  const docListeners = new Map();
  let createdCanvases = 0;
  let rafCalls = 0;
  const origDoc = globalThis.document;
  const origWin = globalThis.window;
  const origFetch = globalThis.fetch;
  const origRaf = globalThis.requestAnimationFrame;
  const origCaf = globalThis.cancelAnimationFrame;
  const origLs = globalThis.localStorage;

  const getEl = (id, tag = 'div') => {
    if (!byId.has(id)) byId.set(id, createFakeElement(tag, id));
    return byId.get(id);
  };

  globalThis.document = {
    hidden: false,
    activeElement: null,
    body: createFakeElement('body'),
    documentElement: createFakeElement('html'),
    getElementById(id) { return getEl(id); },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    createElement(tag) {
      if (tag === 'canvas') createdCanvases += 1;
      return createFakeElement(tag);
    },
    createElementNS(_ns, tag) { return createFakeElement(tag); },
    addEventListener(t, fn) {
      if (!docListeners.has(t)) docListeners.set(t, []);
      docListeners.get(t).push(fn);
    },
  };
  globalThis.window = {
    devicePixelRatio: 1,
    addEventListener() {},
    removeEventListener() {},
    location: { protocol: 'http:', host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000', pathname: '/' },
    history: { replaceState() {} },
  };
  globalThis.requestAnimationFrame = () => {
    rafCalls += 1;
    return rafCalls;
  };
  globalThis.cancelAnimationFrame = () => {};
  const mem = new Map();
  globalThis.localStorage = {
    getItem(k) { return mem.has(k) ? mem.get(k) : null; },
    setItem(k, v) { mem.set(k, String(v)); },
    removeItem(k) { mem.delete(k); },
  };

  return {
    getEl,
    getCreatedCanvases: () => createdCanvases,
    resetCanvasCount: () => { createdCanvases = 0; },
    getRafCalls: () => rafCalls,
    restore() {
      globalThis.document = origDoc;
      globalThis.window = origWin;
      globalThis.fetch = origFetch;
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCaf;
      globalThis.localStorage = origLs;
    },
  };
}

test('B3: styles.css and index.html fix contrast, focus ring, error-row, a11y, and stale copy', () => {
  const css = fs.readFileSync(new URL('../static/styles.css', import.meta.url), 'utf8');
  assert.match(css, /html\.dark-mode\s*\{[^}]*color-scheme:\s*dark;/);
  assert.match(css, /input:not\(\.text-input\):focus-visible/);
  assert.match(css, /\.text-input:focus,\s*\.text-input:focus-visible\s*\{[^}]*outline:\s*none;[^}]*border-color:\s*var\(--accent\);/);
  assert.match(css, /\.error-row:not\(:has\(> :not\(\[hidden\]\)\)\)\s*\{\s*display:\s*none;\s*\}/);
  assert.match(css, /\.race-wrap-beach \.race-lane-label\.is-you \.race-lane-wpm\s*\{\s*color:\s*(#fffaf2|var\(--accent-ink\));/);
  assert.match(css, /\.badge-card-progress\s*\{[^}]*color:\s*var\(--subtle\);/);
  assert.match(css, /\.house-edit-hint\s*\{[^}]*background:\s*var\(--accent\);/);

  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="stats-link-input"[^>]*aria-label="Sync code to link another device"/);
  assert.ok(!html.includes('4-map'), 'stale 4-map copy should be updated');
  assert.ok(html.includes('6-map sprint (Space, Track, Beach, City, Jungle, Mountain)'));
  assert.ok(html.includes('29 pixel cats across 5 rarities (+ seasonal event)'));
  assert.match(html, /id="hud-top-points"[^>]*>.*<\/svg>150<\/button>/);
});

test('B4: app.js loadTrainDummyWpm guards null/empty storage and defaults to 60', () => {
  const src = fs.readFileSync(new URL('../static/js/app.js', import.meta.url), 'utf8');
  const m = src.match(/function loadTrainDummyWpm\(\)\s*\{[\s\S]*?\n\}/);
  assert.ok(m, 'loadTrainDummyWpm should exist');
  const fn = new Function('STORAGE_TRAIN_DUMMY_WPM', 'localStorage', `${m[0]}; return loadTrainDummyWpm();`);
  assert.equal(fn('k', { getItem: () => null }), 60);
  assert.equal(fn('k', { getItem: () => '' }), 60);
  assert.equal(fn('k', { getItem: () => '85' }), 85);
  assert.equal(fn('k', { getItem: () => '10' }), 20);
});

test('B5: stats.js skips /api/stats on logout when onLogout runs and guards concurrent logout clicks', async () => {
  const env = installDomEnv();
  try {
    const urls = [];
    let resolveLogout;
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      if (String(url) === '/api/profile/logout') {
        await new Promise((r) => { resolveLogout = r; });
        return { ok: true, json: async () => ({ ok: true }) };
      }
      return { ok: true, json: async () => ({ summary: {}, runs: [], daily_activity: [], today_utc: '2026-12-19' }) };
    };
    let loggedOut = 0;
    let refreshed = 0;
    const { createStatsController } = await import(`../static/js/stats.js?b5=${Date.now()}`);
    createStatsController({
      onProfileRefresh: async () => { refreshed += 1; },
      onLogout: () => { loggedOut += 1; },
    });

    const btn = env.getEl('stats-logout-btn', 'button');
    btn.click();
    btn.click(); // concurrent double-click ignored while in flight
    assert.equal(urls.filter((u) => u === '/api/profile/logout').length, 1);

    resolveLogout();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(refreshed, 1);
    assert.equal(loggedOut, 1);
    assert.equal(urls.some((u) => u.startsWith('/api/stats')), false, 'logout must not re-fetch /api/stats when onLogout navigates away');
  } finally {
    env.restore();
  }
});

test('B6: gacha.js hides cleanly mid-pull and blocks overlapping pulls during profile refresh', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const env = installDomEnv();
  try {
    let pullCalls = 0;
    let resolveRefresh;
    globalThis.fetch = async () => {
      pullCalls += 1;
      return {
        ok: true,
        json: async () => ({
          pulls: [{ cat_id: 'sora', name: 'Sora', rarity: 'legendary', is_new: true, refund_points: 0, event_race_lost: false }],
          total_points: 1000,
          total_refund: 0,
        }),
      };
    };
    const { createGachaController } = await import(`../static/js/gacha.js?b6=${Date.now()}`);
    const ctrl = createGachaController({
      onProfileRefresh: () => new Promise((r) => { resolveRefresh = r; }),
      onCatalogRefresh: async () => {},
      onEquipCat: async () => {},
    });
    const catalog = {
      gacha: { cost_single: 150, cost_five: 675, cost_hundred: 13500, rates: { common: 60, rare: 25, epic: 10, legendary: 4.99, god: 0.01 } },
      cats: [{ id: 'sora', name: 'Sora', rarity: 'legendary', house_bonus_pct: 5, palette: { f: '#6ec6ff' }, trail: ['#6ec6ff'] }],
      events: [],
    };
    const profile = { player_id: 'p1', is_synced: false, points: 2000, cats: [] };
    ctrl.setData(catalog, profile);
    ctrl.show();

    env.getEl('btn-pull-1', 'button').click();
    t.mock.timers.tick(600);
    for (let i = 0; i < 6; i++) await Promise.resolve();

    // Still awaiting onProfileRefresh -> overlapping pull must be blocked
    env.getEl('btn-pull-1', 'button').click();
    assert.equal(pullCalls, 1, 'second pull while profile refresh is in flight must be blocked');

    // Navigate away before refresh completes -> no burst/sync modal when hidden
    ctrl.hide();
    resolveRefresh();
    for (let i = 0; i < 6; i++) await Promise.resolve();
    t.mock.timers.tick(1000);
    assert.equal(env.getEl('gacha-sync-modal').open, false, 'hidden gacha view must not open sync modal');
    assert.equal(env.getEl('gacha-machine').classList.contains('fx-legendary'), false, 'hidden gacha view must not trigger rarity fx');
  } finally {
    env.restore();
  }
});

test('B6: house.js locks buyItem while in flight and cats.js clears catStats on account switch', async () => {
  const env = installDomEnv();
  try {
    let buyCalls = 0;
    let resolveBuy;
    globalThis.fetch = async (url) => {
      if (String(url) === '/api/house/buy-decor') {
        buyCalls += 1;
        await new Promise((r) => { resolveBuy = r; });
        return { ok: true, json: async () => ({ ok: true }) };
      }
      return { ok: true, json: async () => ({ mochi: { runs: 12, avg_wpm: 88, best_wpm: 99, avg_accuracy: 98 } }) };
    };

    const { createHouseController } = await import(`../static/js/house.js?b6=${Date.now()}`);
    const house = createHouseController({ onProfileRefresh: async () => {} });
    const catalog = {
      house_tiers: [{ tier: 0, name: 'Studio', capacity: 2, cost: 0, cols: 6, rows: 3 }],
      wall_themes: [{ id: 'cream', name: 'Cream', cost: 0, bg: '#fff', stripe: '#eee' }],
      floor_themes: [{ id: 'oak', name: 'Oak', cost: 0, bg: '#d9a', grain: '#b78' }],
      decor_items: [{ id: 'plant', name: 'Plant', zone: 'floor', cost: 100 }],
      cats: [{ id: 'mochi', name: 'Mochi', rarity: 'common', house_bonus_pct: 1, palette: { f: '#fff' }, trail: ['#fff'] }],
    };
    const profile = {
      player_id: 'p1',
      points: 500,
      house_tier: 0,
      house_bonus_pct: 1,
      wall_theme: 'cream',
      floor_theme: 'oak',
      owned_walls: ['cream'],
      owned_floors: ['oak'],
      owned_decor: {},
      placements: [],
      cats: [{ cat_id: 'mochi', count: 1, in_house: true, hat_id: null, necklace_id: null, runs: 0, friendship_bonus_pct: 0 }],
    };
    // Switch to Shop tab via data-house-tab
    const shopTabBtn = createFakeElement('button');
    shopTabBtn.dataset.houseTab = 'shop';
    const origQsa = globalThis.document.querySelectorAll;
    globalThis.document.querySelectorAll = (sel) => (sel === '[data-house-tab]' ? [shopTabBtn] : []);
    const house2 = createHouseController({ onProfileRefresh: async () => {} });
    globalThis.document.querySelectorAll = origQsa;
    house2.setData(catalog, profile);
    house2.show();
    shopTabBtn.click();

    const shopCard = env.getEl('house-shop-grid').children[0];
    const buyBtn = shopCard.children[3];
    buyBtn.click();
    buyBtn.click();
    assert.equal(buyCalls, 1, 'concurrent buyItem clicks must be ignored while in flight');
    resolveBuy();
    await new Promise((r) => setTimeout(r, 10));
    house.hide();
    house2.hide();

    // cats.js clears catStats when player_id changes
    const { createCatsController } = await import(`../static/js/cats.js?b6=${Date.now()}`);
    const cats = createCatsController({ onProfileRefresh: async () => {}, onEquipCat: async () => {} });
    cats.setData(catalog, profile);
    cats.show();
    await new Promise((r) => setTimeout(r, 15));
    const subBefore = env.getEl('cats-owned-grid').children[0].children[3].textContent;
    assert.match(subBefore, /12 tests/);

    cats.setData(catalog, { ...profile, player_id: 'p2' });
    const subAfter = env.getEl('cats-owned-grid').children[0].children[3].textContent;
    assert.match(subAfter, /0 tests/, 'switching accounts must clear previous account catStats');
    cats.hide();
  } finally {
    env.restore();
  }
});

test('E4: hydrateProfileOutfits preserves spriteCache, training-track starts paused, and battle defers hidden grid rebuilds', async () => {
  const env = installDomEnv();
  try {
    const sprites = await import(`../static/js/cat-sprites.js?e4=${Date.now()}`);
    const mochi = sprites.getCat('mochi');
    const cv = createFakeElement('canvas');
    sprites.renderCatPreview(cv, mochi);
    env.resetCanvasCount();

    // Re-hydrating with same outfits (or unchanged cat) must NOT clear spriteCache
    sprites.hydrateProfileOutfits([{ cat_id: 'mochi', hat_id: null, necklace_id: null }]);
    sprites.renderCatPreview(cv, mochi);
    assert.equal(env.getCreatedCanvases(), 0, 'spriteCache must survive hydrateProfileOutfits');

    // training-track starts paused (0 rAF calls until start())
    const { createTrainingTrack } = await import(`../static/js/training-track.js?e4=${Date.now()}`);
    const tt = createTrainingTrack(createFakeElement('canvas'), createFakeElement('span'), createFakeElement('span'));
    assert.equal(env.getRafCalls(), 0, 'training-track must start paused without scheduling rAF');
    tt.start();
    assert.ok(env.getRafCalls() >= 1, 'training-track schedules rAF once started');
    tt.stop();

    // battle.js defers cat picker rebuilds while battle-section is hidden, then flushes on enter()
    const baseSprites = await import('../static/js/cat-sprites.js');
    baseSprites.hydrateCatalogCats([
      { id: 'mochi', name: 'Mochi', rarity: 'common', house_bonus_pct: 1, palette: { f: '#fff' }, trail: ['#fff'] },
      { id: 'tux', name: 'Tux', rarity: 'common', house_bonus_pct: 1, palette: { f: '#222' }, trail: ['#222'] },
      { id: 'sora', name: 'Sora', rarity: 'legendary', house_bonus_pct: 5, palette: { f: '#6cf' }, trail: ['#6cf'] },
    ]);
    env.getEl('battle-root').hidden = true;
    const { createBattleController } = await import(`../static/js/battle.js?e4=${Date.now()}`);
    const battle = createBattleController({
      typingHost: { clearBattleTyping() {}, lockBattleTyping() {}, prepareBattleWords() {}, startBattleTyping() {} },
      onDurationLock() {},
      onCatChange() {},
      onProfileRefresh() {},
      onBackToPlay() {},
    });
    assert.equal(env.getEl('cat-picker-grid').children.length, 1);
    battle.syncFromProfile({
      player_id: 'p1',
      nickname: 'Neko',
      active_cat_id: 'mochi',
      cats: [{ cat_id: 'mochi' }, { cat_id: 'tux' }, { cat_id: 'sora' }],
    });
    assert.equal(env.getEl('cat-picker-grid').children.length, 1, 'hidden battle section must defer cat picker rebuild');
    battle.enter({ durationSecs: 30 });
    assert.equal(env.getEl('cat-picker-grid').children.length, 3, 'battle.enter() flushes deferred cat picker rebuild');
    battle.exit();
  } finally {
    env.restore();
  }
});

test('Pass 2 High: typing-engine caps untimed tab-idle wpmSamples and tracks O(1) liveAccuracy & wpmChars across step-back', async () => {
  const { createEngine } = await import(`../static/js/typing-engine.js?p2=${Date.now()}`);
  const eng = createEngine(['cat', 'dog', 'sun', 'moon'], 0);
  // Type 'cax ' (error), 'dog ' (exact), then step back across 'dog' to fix 'cax'
  for (const ch of 'cax') eng.handleChar(ch, 1000);
  eng.handleSpace(1200);
  for (const ch of 'dog') eng.handleChar(ch, 1400);
  eng.handleSpace(1600);
  assert.equal(eng.getSnapshot(1600).wpmChars, 4, 'dog exact = 4 chars');
  assert.equal(eng.getSnapshot(1600).liveAccuracy, eng.getLocalResult().accuracy);

  // Step back into 'dog', then clear it -> wpmChars drops back to 0 cleanly
  assert.equal(eng.handleBackspace().steppedBack, true);
  assert.equal(eng.getActiveIndex(), 1);
  assert.equal(eng.getSnapshot(1700).wpmChars, 3, 'dog is now active currentWord prefix = 3');
  assert.equal(eng.handleDeleteWord().changed, true);
  assert.equal(eng.getSnapshot(1800).wpmChars, 0);

  // Simulate 5-hour tab suspension on untimed run -> wpmSamples must stay bounded at 600
  eng.tick(1000 + 5 * 60 * 60 * 1000);
  assert.equal(eng.getSnapshot(1000 + 5 * 60 * 60 * 1000).wpmSamples.length, 600);
});

test('Pass 2 High: gacha clears reveal on account switch and battle recovers from guest WS re-entry race', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const env = installDomEnv();
  try {
    // 1) Gacha reveal persists on cookieless -> guest assignment, clears on account switch
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({
        pulls: [{ cat_id: 'mochi', name: 'Mochi', rarity: 'common', is_new: false, refund_points: 15, event_race_lost: false }],
        total_points: 1000,
        total_refund: 15,
      }),
    });
    const { createGachaController } = await import(`../static/js/gacha.js?p2=${Date.now()}`);
    const gacha = createGachaController({
      onProfileRefresh: async () => {},
      onCatalogRefresh: async () => {},
      onEquipCat: async () => {},
    });
    const catalog = {
      gacha: { cost_single: 150, cost_five: 675, cost_hundred: 13500, rates: { common: 60, rare: 25, epic: 10, legendary: 4.99, god: 0.01 } },
      cats: [{ id: 'mochi', name: 'Mochi', rarity: 'common', house_bonus_pct: 1, palette: { f: '#fff' }, trail: ['#fff'] }],
      events: [],
    };
    gacha.setData(catalog, { player_id: '', is_synced: false, points: 500, cats: [] });
    gacha.show();
    env.getEl('btn-pull-1', 'button').click();
    t.mock.timers.tick(600);
    for (let i = 0; i < 6; i++) await Promise.resolve();
    // Guest id assigned right after first pull -> reveal remains visible
    gacha.setData(catalog, { player_id: 'g1', is_synced: false, points: 365, cats: [] });
    assert.equal(env.getEl('gacha-reveal').hidden, false);
    // Switch to another account -> reveal clears immediately
    gacha.setData(catalog, { player_id: 'p2', is_synced: true, points: 999, cats: [] });
    assert.equal(env.getEl('gacha-reveal').hidden, true);
    assert.equal(env.getEl('gacha-reveal').children.length, 0);
    gacha.hide();

    // 2) Battle guest session re-entry race & nickname timer cancel on account switch
    let resolveSession;
    const sockets = [];
    const nicknameSaves = [];
    const origWS = globalThis.WebSocket;
    globalThis.WebSocket = class FakeWS {
      static OPEN = 1;
      static CONNECTING = 0;
      constructor(url) {
        this.url = url;
        this.readyState = 0;
        this.sent = [];
        sockets.push(this);
      }
      addEventListener() {}
      send(m) { this.sent.push(m); }
      close() { this.readyState = 3; }
    };
    globalThis.fetch = async (url, opts) => {
      if (String(url) === '/api/profile/update' && opts?.body === '{}') {
        await new Promise((r) => { resolveSession = r; });
        return { ok: true, json: async () => ({ player_id: 'guest1', nickname: 'Guest', active_cat_id: 'mochi', cats: [{ cat_id: 'mochi' }] }) };
      }
      nicknameSaves.push(opts?.body);
      return { ok: true, json: async () => ({}) };
    };
    try {
      const { createBattleController } = await import(`../static/js/battle.js?p2=${Date.now()}`);
      const battle = createBattleController({
        typingHost: { clearBattleTyping() {}, lockBattleTyping() {}, prepareBattleWords() {}, startBattleTyping() {} },
        onDurationLock() {},
        onCatChange() {},
        onProfileRefresh() {},
        onBackToPlay() {},
      });
      battle.syncFromProfile({ player_id: '', nickname: 'Guest', active_cat_id: 'mochi', cats: [{ cat_id: 'mochi' }] });
      battle.enter({ durationSecs: 30 });
      env.getEl('btn-quick-battle', 'button').click();
      // Exit and re-enter while guest session init is still in flight
      battle.exit();
      battle.enter({ durationSecs: 30 });
      env.getEl('btn-quick-battle', 'button').click();
      resolveSession();
      for (let i = 0; i < 16; i++) await Promise.resolve();
      assert.equal(sockets.length, 1, 're-entering battle during guest session init must still open WebSocket');

      // Debounced nickname save cancels on account switch
      const nameInput = env.getEl('battle-name-input', 'input');
      nameInput.value = 'OldGuestName';
      nameInput.dispatchEvent({ type: 'input', target: nameInput });
      battle.syncFromProfile({ player_id: 'acct2', nickname: 'RealAccount', active_cat_id: 'mochi', cats: [{ cat_id: 'mochi' }] });
      t.mock.timers.tick(600);
      assert.equal(nicknameSaves.length, 0, 'switching accounts must cancel stale debounced nickname save');
      battle.exit();
    } finally {
      globalThis.WebSocket = origWS;
    }
  } finally {
    env.restore();
  }
});

test('Mobile CSS: 2-column mobile cat/shop/wardrobe grid override appears after all base 4-column rules', () => {
  const css = fs.readFileSync('static/styles.css', 'utf8');
  const mobileRule = /\.cat-picker-grid,\s*\.cat-dex-grid,\s*\.shop-grid[\s\S]{0,120}grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/;
  const mobileMatch = mobileRule.exec(css);
  assert.ok(mobileMatch, 'styles.css must define 2-column minmax(0, 1fr) mobile override for cat and shop grids');
  const mobilePos = mobileMatch.index;

  for (const cls of ['.cat-picker-grid', '.cat-dex-grid', '.shop-grid', '.wardrobe-grid']) {
    const escaped = cls.replace('.', '\\.');
    const baseRe = new RegExp(`^${escaped}\\s*\\{`, 'gm');
    let m;
    while ((m = baseRe.exec(css)) !== null) {
      assert.ok(
        m.index < mobilePos,
        `base rule for ${cls} at offset ${m.index} must appear before mobile 2-col @media override at ${mobilePos}`,
      );
    }
  }
});
