import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

function makeMockEl(id = '', tagName = 'DIV') {
  const listeners = new Map();
  const classes = new Set();
  const attrs = new Map();
  return {
    id,
    tagName: tagName.toUpperCase(),
    hidden: false,
    disabled: false,
    type: '',
    value: '',
    textContent: '',
    innerHTML: '',
    width: 0,
    height: 0,
    dataset: {},
    style: {},
    children: [],
    childElementCount: 0,
    get className() { return [...classes].join(' '); },
    set className(v) {
      classes.clear();
      for (const c of String(v || '').split(/\s+/)) if (c) classes.add(c);
    },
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
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? ''; },
    removeAttribute(k) { attrs.delete(k); },
    remove() {},
    insertAdjacentHTML() {},
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    async click() {
      for (const fn of listeners.get('click') || []) await fn({ target: this, stopPropagation() {} });
    },
    replaceChildren(...xs) { this.children = [...xs]; this.childElementCount = this.children.length; },
    append(...xs) { this.children.push(...xs); this.childElementCount = this.children.length; },
    appendChild(x) { this.children.push(x); this.childElementCount = this.children.length; return x; },
    querySelectorAll() { return []; },
    closest() { return null; },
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
}

function installMockEnv() {
  const els = new Map();
  const getEl = (id) => {
    if (!els.has(id)) els.set(id, makeMockEl(id));
    return els.get(id);
  };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ stats: [] }) });
  const location = { protocol: 'http:', host: '127.0.0.1:3123', origin: 'http://127.0.0.1:3123', pathname: '/' };
  globalThis.window = {
    location,
    history: { replaceState() {} },
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
  };
  globalThis.document = {
    hidden: false,
    body: makeMockEl('body', 'BODY'),
    getElementById: getEl,
    querySelectorAll: () => [],
    addEventListener() {},
    createElement: (tag = 'div') => makeMockEl('', tag),
    createElementNS: (_ns, tag = 'svg') => makeMockEl('', tag),
  };
  return { getEl };
}

function walk(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  out.push(node);
  for (const c of node.children || []) walk(c, out);
  return out;
}

const SAMPLE_CATS = [
  { id: 'tux', name: 'Tux', rarity: 'common', house_bonus_pct: 1, palette: { f: '#111' }, trail: ['#fff'] },
  { id: 'mochi', name: 'Mochi', rarity: 'common', house_bonus_pct: 1, palette: { f: '#e89c52' }, trail: ['#fff'] },
  { id: 'matcha', name: 'Matcha', rarity: 'rare', house_bonus_pct: 2, palette: { f: '#6c6' }, trail: ['#fff'] },
  { id: 'boba', name: 'Boba', rarity: 'epic', house_bonus_pct: 4, palette: { f: '#95e' }, trail: ['#fff'] },
  { id: 'sora', name: 'Sora', rarity: 'legendary', house_bonus_pct: 7, palette: { f: '#fb3' }, trail: ['#fff'] },
  { id: 'prismatic', name: 'Prismatic', rarity: 'god', house_bonus_pct: 10, palette: { f: '#4cf' }, trail: ['#fff'] },
  { id: 'santa', name: 'Santa', rarity: 'event', house_bonus_pct: 12, palette: { f: '#f55' }, trail: ['#fff'] },
];

const EXPECTED_ALL = ['Santa', 'Prismatic', 'Sora', 'Boba', 'Matcha', 'Mochi', 'Tux'];
const EXPECTED_REGULAR = ['Prismatic', 'Sora', 'Boba', 'Matcha', 'Mochi', 'Tux'];

const BASE_CATALOG = {
  cats: SAMPLE_CATS,
  events: [{ cat_id: 'santa', active: true }],
  gacha: { cost_single: 100, cost_five: 450, cost_hundred: 8500, rates: { common: 50, rare: 25, epic: 15, legendary: 7, god: 2.9, event: 0.1 } },
  house_tiers: [{ tier: 1, name: 'Studio', capacity: 2, cost: 0 }],
  decor_items: [],
  wall_themes: [{ id: 'cream', name: 'Cream', cost: 0, primary: '#f6ebd8', secondary: '#ead9be' }],
  floor_themes: [{ id: 'oak', name: 'Oak', cost: 0, primary: '#d7a978', secondary: '#c69460' }],
  accessories: [],
};

function makeProfile(overrides = {}) {
  return {
    player_id: 'p1',
    nickname: 'Tester',
    is_synced: true,
    active_cat_id: 'tux', // common active cat to verify order is standardized
    points: 500,
    house_tier: 1,
    house_bonus_pct: 19,
    wall_theme: 'cream',
    floor_theme: 'oak',
    owned_walls: ['cream'],
    owned_floors: ['oak'],
    owned_decor: {},
    placements: [],
    accessories: [],
    cats: SAMPLE_CATS.map((c) => ({
      cat_id: c.id,
      count: 1,
      in_house: c.id === 'santa' || c.id === 'sora',
      runs: 0,
      friendship_bonus_pct: c.id === 'sora' ? 2 : 0,
      hat_id: null,
      necklace_id: null,
    })),
    ...overrides,
  };
}

test('RARITY_RANK and compareCatsByRarity sort event > god > legendary > epic > rare > common then name', async () => {
  const { RARITY_RANK, compareCatsByRarity } = await import('../static/js/cat-sprites.js');
  assert.deepEqual(RARITY_RANK, { event: 5, god: 4, legendary: 3, epic: 2, rare: 1, common: 0 });
  const sorted = [...SAMPLE_CATS].sort(compareCatsByRarity).map((c) => c.name);
  assert.deepEqual(sorted, EXPECTED_ALL);
  assert.equal(compareCatsByRarity({ name: 'Alpha', rarity: 'unknown' }, { name: 'Beta' }) < 0, true);
});

test('gacha dex, cats wardrobe, house cats, and multiplayer pickers all share standardized rarity-desc order', async () => {
  const env = installMockEnv();
  const { hydrateCatalogCats } = await import('../static/js/cat-sprites.js');
  const { createGachaController } = await import('../static/js/gacha.js');
  const { createCatsController } = await import('../static/js/cats.js');
  const { createHouseController } = await import('../static/js/house.js');
  const { createBattleController } = await import('../static/js/battle.js');

  hydrateCatalogCats([...SAMPLE_CATS]);
  const profile = makeProfile();
  const catalogSnapshot = BASE_CATALOG.cats.map((c) => c.id);

  // 1. Gacha Cat Discovery Dex (regular & event)
  const gacha = createGachaController({ onProfileRefresh() {}, onCatalogRefresh() {}, onEquipCat() {} });
  gacha.setData(BASE_CATALOG, profile);
  gacha.show();
  const dexNames = env.getEl('cat-dex-grid').children.map((card) => walk(card).find((n) => n.classList.contains('dex-name'))?.textContent);
  assert.deepEqual(dexNames, EXPECTED_REGULAR);
  const evDexNames = env.getEl('event-dex-grid').children.map((card) => walk(card).find((n) => n.classList.contains('dex-name'))?.textContent);
  assert.deepEqual(evDexNames, ['Santa']);
  assert.deepEqual(BASE_CATALOG.cats.map((c) => c.id), catalogSnapshot, 'catalog.cats must not be mutated');
  for (const [id, expected] of [
    ['btn-pull-1', 'roll 1× (100)'],
    ['btn-pull-5', 'roll 5× (450 · rare+ guaranteed)'],
    ['btn-pull-100', 'roll 100× (8,500 · 2 rare+ & 1 epic+)'],
  ]) {
    const btn = env.getEl(id);
    const hasIcon = btn.children.some((c) => c?.tagName === 'SVG' && c.getAttribute('class').includes('ui-icon-points'));
    assert.equal(hasIcon, true, `${id} must render the points SVG icon`);
    const label = btn.children.filter((c) => typeof c === 'string').join('');
    assert.equal(label, expected);
    assert.equal(label.includes('pts'), false);
    assert.equal(btn.textContent, '');
  }

  // 2. Cats & Wardrobe (active cat pinned first, rest sorted by rarity desc then name)
  const cats = createCatsController({ onProfileRefresh() {}, onEquipCat() {} });
  cats.setData(BASE_CATALOG, profile);
  cats.show();
  const ownedCards = env.getEl('cats-owned-grid').children;
  const ownedNames = ownedCards.map((card) => walk(card).find((n) => n.classList.contains('dex-name'))?.textContent);
  assert.deepEqual(ownedNames, ['Tux', 'Santa', 'Prismatic', 'Sora', 'Boba', 'Matcha', 'Mochi']);
  assert.equal(ownedCards[0].classList.contains('is-equipped'), true);

  // 3. House > cats in house: dex-card layout, rarity classes, inside/full/place states, standardized order
  const posted = [];
  globalThis.fetch = async (url, opts) => {
    posted.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true }) };
  };
  let refreshed = 0;
  const house = createHouseController({ onProfileRefresh: async () => { refreshed += 1; } });
  house.setData(BASE_CATALOG, profile);
  house.show();
  const houseCards = env.getEl('house-cats-grid').children;
  assert.equal(houseCards.length, SAMPLE_CATS.length);
  const houseNames = houseCards.map((card) => walk(card).find((n) => n.classList.contains('dex-name'))?.textContent);
  assert.deepEqual(houseNames, EXPECTED_ALL);
  for (let i = 0; i < houseCards.length; i += 1) {
    const card = houseCards[i];
    const cat = SAMPLE_CATS.find((c) => c.name === EXPECTED_ALL[i]);
    assert.equal(card.tagName, 'BUTTON', `${cat.name} card itself must be clickable`);
    assert.equal(walk(card).filter((n) => n !== card && n.tagName === 'BUTTON').length, 0, 'no nested button inside house card');
    assert.ok(card.classList.contains('dex-card'), `${cat.name} must use .dex-card`);
    assert.ok(card.classList.contains('house-cat-card'));
    assert.ok(card.classList.contains(`rarity-${cat.rarity}`), `${cat.name} missing .rarity-${cat.rarity}`);
    const pill = walk(card).find((n) => n.classList.contains('rarity-pill'));
    assert.ok(pill && pill.classList.contains(`rarity-${cat.rarity}`) && pill.textContent === cat.rarity);
    const cv = walk(card).find((n) => n.classList.contains('cat-preview-canvas'));
    assert.ok(cv, `${cat.name} missing .cat-preview-canvas`);
  }
  // Capacity 2/2: Santa & Sora are inside (enabled whole-card button, 'is-in-house', 'remove' pill); Prismatic is outside (disabled, 'full' pill)
  const santaCard = houseCards[0];
  const santaPill = walk(santaCard).find((n) => n.classList.contains('house-cat-action'));
  assert.equal(santaCard.classList.contains('is-in-house'), true);
  assert.equal(santaCard.getAttribute('aria-pressed'), 'true');
  assert.equal(santaCard.disabled, false);
  assert.equal(santaPill?.textContent, 'remove');
  const prismaticCard = houseCards[1];
  const prismaticPill = walk(prismaticCard).find((n) => n.classList.contains('house-cat-action'));
  assert.equal(prismaticCard.classList.contains('is-in-house'), false);
  assert.equal(prismaticCard.getAttribute('aria-pressed'), 'false');
  assert.equal(prismaticCard.disabled, true);
  assert.equal(prismaticPill?.textContent, 'full');
  // Clicking the whole Santa card posts remaining ['sora']
  await santaCard.click();
  assert.deepEqual(posted[0], { url: '/api/house/cats', body: { cat_ids: ['sora'] } });
  assert.equal(refreshed, 1);

  // Under capacity 1/2: Prismatic whole card is enabled with 'place' pill and clicking posts ['sora', 'prismatic']
  house.setData(BASE_CATALOG, makeProfile({
    cats: profile.cats.map((c) => ({ ...c, in_house: c.cat_id === 'sora' })),
  }));
  const prismaticCardOpen = env.getEl('house-cats-grid').children[1];
  const prismaticPillOpen = walk(prismaticCardOpen).find((n) => n.classList.contains('house-cat-action'));
  assert.equal(prismaticCardOpen.disabled, false);
  assert.equal(prismaticPillOpen?.textContent, 'place');
  await prismaticCardOpen.click();
  assert.deepEqual(posted[1].body.cat_ids.sort(), ['prismatic', 'sora']);
  house.hide();
  cats.hide();
  gacha.hide();

  // 4. Multiplayer cat grid and waiting strip
  const battle = createBattleController({
    typingHost: { clearBattleTyping() {}, lockBattleTyping() {}, prepareBattleWords() {}, startBattleTyping() {} },
    onDurationLock() {},
    onCatChange() {},
    onProfileRefresh() {},
    onBackToPlay() {},
  });
  battle.syncFromProfile(profile);
  const entryCatNames = env.getEl('cat-picker-grid').children.map((b) => walk(b).find((n) => n.classList.contains('cat-card-name'))?.textContent);
  const waitCatNames = env.getEl('wait-cat-strip').children.map((b) => walk(b).find((n) => n.classList.contains('cat-card-name'))?.textContent);
  assert.deepEqual(entryCatNames, EXPECTED_ALL);
  assert.deepEqual(waitCatNames, EXPECTED_ALL);
  battle.exit();
});

test('house-cats-grid uses cat-dex-grid and solo hub back button stays single-line', () => {
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="house-cats-grid" class="cat-dex-grid"'));
  assert.ok(html.includes('id="btn-solo-hub-back" type="button" class="btn-ghost">←&nbsp;back</button>'));
  for (const id of ['btn-pull-1', 'btn-pull-5', 'btn-pull-100']) {
    const line = html.split('\n').find((l) => l.includes(`id="${id}"`)) || '';
    assert.ok(line.includes('ui-icon-points'), `${id} static markup must include points SVG icon`);
    assert.equal(line.includes('pts'), false, `${id} static markup must not say pts`);
  }

  const css = fs.readFileSync(new URL('../static/styles.css', import.meta.url), 'utf8');
  const ghostRule = css.match(/\.btn-restart,\s*\.btn-ghost\s*\{[^}]*\}/)?.[0]
    || css.match(/^\.btn-ghost\s*\{[^}]*\}/m)?.[0]
    || '';
  assert.match(ghostRule, /white-space:\s*nowrap/);
  assert.match(ghostRule, /flex-shrink:\s*0/);
  assert.match(css, /\.house-cat-card\s*\{[^}]*cursor:\s*pointer/);
  assert.match(css, /\.house-cat-card\.is-in-house\s*\{[^}]*filter:\s*grayscale\(1\)/);
  assert.equal(css.includes('.house-cat-chip'), false);
  assert.equal(css.includes('.house-cat-meta'), false);
});

test('house decor panel renders furniture preview canvases and patterned canvas theme swatches', async () => {
  const env = installMockEnv();
  const houseTabBtns = ['cats', 'decor', 'shop'].map((tab) => {
    const b = makeMockEl(`tab-d-${tab}`, 'BUTTON');
    b.dataset.houseTab = tab;
    return b;
  });
  const origQsa = globalThis.document.querySelectorAll;
  globalThis.document.querySelectorAll = (sel) => (sel === '[data-house-tab]' ? houseTabBtns : origQsa(sel));

  const { createHouseController } = await import('../static/js/house.js');
  const catalog = {
    ...BASE_CATALOG,
    decor_items: [{ id: 'plant', name: 'Monstera Plant', zone: 'floor', cost: 80 }],
    wall_themes: [...BASE_CATALOG.wall_themes, { id: 'brick', name: 'Warm Brick', cost: 150, primary: '#b86b52', secondary: '#d9c5b2' }],
    floor_themes: [...BASE_CATALOG.floor_themes, { id: 'marble', name: 'Cream Marble', cost: 280, primary: '#f2efe9', secondary: '#d4cfc5' }],
  };
  const profile = makeProfile({
    points: 500,
    owned_decor: { plant: 2 },
    owned_walls: ['cream'],
    owned_floors: ['oak'],
    placements: [{ item_id: 'plant', zone: 'floor', gx: 0, gy: 0 }],
  });
  const house = createHouseController({ onProfileRefresh: async () => {} });
  house.setData(catalog, profile);
  house.show();
  env.getEl('btn-house-edit').click();

  const chips = env.getEl('house-decor-tray').children;
  assert.equal(chips.length, 1);
  const nodes = walk(chips[0]);
  const preview = nodes.find((n) => n.tagName === 'CANVAS' && n.classList.contains('decor-preview-canvas'));
  assert.ok(preview, 'owned furniture chip must include a .decor-preview-canvas');
  assert.equal(preview.width, 36);
  assert.equal(preview.height, 30);
  assert.equal(preview.getAttribute('aria-hidden'), 'true');
  assert.equal(nodes.find((n) => n.tagName === 'STRONG')?.textContent, 'Monstera Plant');
  assert.equal(nodes.find((n) => n.tagName === 'SMALL')?.textContent, 'floor · 1/2 free');

  // Place Decor & Themes shows ONLY owned wallpapers and floors (unowned brick/marble stay in Decor Shop)
  for (const rowId of ['house-wall-themes', 'house-floor-themes']) {
    const row = env.getEl(rowId).children;
    assert.equal(row.length, 1, `${rowId} must show only owned themes`);
    for (const btn of row) {
      assert.ok(walk(btn).some((n) => n.tagName === 'CANVAS' && n.classList.contains('theme-swatch')), `${rowId} chip must use canvas .theme-swatch`);
    }
  }
  // Decor Shop lists purchasable permanent wallpapers and floors
  await houseTabBtns[2].click();
  for (const shopRowId of ['house-shop-walls', 'house-shop-floors']) {
    const row = env.getEl(shopRowId).children;
    assert.equal(row.length, 1, `${shopRowId} must list purchasable permanent themes`);
    assert.ok(walk(row[0]).some((n) => n.tagName === 'CANVAS' && n.classList.contains('shop-preview-canvas')), `${shopRowId} card must show canvas swatch`);
  }
  house.hide();
});

test('Christmas event decor renders in Event Decor sections, enforces 2-square reindeer placement, and lets cats climb and sit on reindeer', async () => {
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="house-event-decor-block"') && html.includes('id="house-event-decor-tray"'));
  assert.ok(html.includes('id="house-shop-walls"') && html.includes('id="house-shop-floors"'));
  assert.ok(html.includes('id="house-event-shop-block"') && html.includes('id="house-event-shop-grid"'));
  assert.ok(html.indexOf('id="house-decor-tray"') < html.indexOf('id="house-event-decor-block"'));
  assert.ok(html.indexOf('id="house-event-decor-block"') < html.indexOf('id="house-wall-themes"'));
  assert.ok(html.indexOf('id="house-shop-grid"') < html.indexOf('id="house-shop-walls"'));
  assert.ok(html.indexOf('id="house-shop-floors"') < html.indexOf('id="house-event-shop-block"'));

  const env = installMockEnv();
  const houseTabBtns = ['cats', 'decor', 'shop'].map((tab) => {
    const b = makeMockEl(`tab-${tab}`, 'BUTTON');
    b.dataset.houseTab = tab;
    return b;
  });
  const origQsa = globalThis.document.querySelectorAll;
  globalThis.document.querySelectorAll = (sel) => (sel === '[data-house-tab]' ? houseTabBtns : origQsa(sel));
  const canvas = env.getEl('house-canvas');
  const canvasClickHandlers = [];
  const origAdd = canvas.addEventListener.bind(canvas);
  canvas.addEventListener = (ev, fn) => {
    if (ev === 'click') canvasClickHandlers.push(fn);
    origAdd(ev, fn);
  };
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 160 });

  const savedLayouts = [];
  globalThis.fetch = async (url, opts) => {
    if (url === '/api/house/layout' && opts?.method === 'PUT') {
      savedLayouts.push(JSON.parse(opts.body));
    }
    return { ok: true, status: 200, async json() { return { ok: true }; } };
  };

  const { createDecorPreview, createHouseController, createHouseStage, drawFurniture } = await import('../static/js/house.js');
  const xmasCatalog = {
    ...BASE_CATALOG,
    house_tiers: [{ tier: 0, name: 'Cozy Studio', capacity: 4, floor_cols: 6, floor_rows: 3, wall_slots: 4, cost: 0 }],
    events: [{ id: 'xmas-2026', season_label: 'Christmas 2026', title: 'Christmas Event', active: true }],
    wall_themes: [
      { id: 'cream', name: 'Milk-Tea Plaster', cost: 0, primary: '#f6ebd8', secondary: '#ead9be' },
      { id: 'snowfall', name: 'Snowfall Night', cost: 220, primary: '#1e3a5f', secondary: '#d9f0ff', event_id: 'xmas-2026' },
      { id: 'gingerbread', name: 'Gingerbread Cabin', cost: 240, primary: '#b86f3c', secondary: '#fff6e8', event_id: 'xmas-2026' },
    ],
    floor_themes: [
      { id: 'oak', name: 'Warm Oak', cost: 0, primary: '#d7a978', secondary: '#c69460' },
      { id: 'snowdrift', name: 'Fresh Snow', cost: 220, primary: '#e8f4fc', secondary: '#c3dff2', event_id: 'xmas-2026' },
      { id: 'peppermint', name: 'Candy Tile', cost: 240, primary: '#f7ebe0', secondary: '#d64545', event_id: 'xmas-2026' },
    ],
    decor_items: [
      { id: 'plant', name: 'Monstera Plant', zone: 'floor', cost: 80, span_x: 1 },
      { id: 'snowman', name: 'Snowman', zone: 'floor', cost: 150, span_x: 1, event_id: 'xmas-2026' },
      { id: 'christmas_tree', name: 'Christmas Tree', zone: 'floor', cost: 250, span_x: 1, event_id: 'xmas-2026' },
      { id: 'reindeer', name: 'Reindeer', zone: 'floor', cost: 350, span_x: 2, event_id: 'xmas-2026' },
    ],
  };

  // All 3 Christmas items draw cleanly (including animated time steps) and build 36x30 previews
  for (const id of ['snowman', 'christmas_tree', 'reindeer']) {
    const pv = createDecorPreview(id, 'shop-preview-canvas');
    assert.equal(pv.width, 36);
    assert.equal(pv.height, 30);
    const ctx = pv.getContext('2d');
    drawFurniture(ctx, id, 18, 22, 0.5);
    drawFurniture(ctx, id, 18, 22, 1.7);
  }

  const profile = makeProfile({
    house_tier: 0,
    points: 1000,
    owned_walls: ['cream', 'snowfall'],
    owned_floors: ['oak'],
    owned_decor: { plant: 1, snowman: 1, christmas_tree: 1, reindeer: 1 },
    placements: [{ item_id: 'snowman', zone: 'floor', gx: 2, gy: 1 }],
  });
  const house = createHouseController({ onProfileRefresh: async () => {} });
  house.setData(xmasCatalog, profile);
  house.show();

  // Shop tab splits regular items vs Event Decor section (3 furniture + 2 walls + 2 floors = 7)
  await houseTabBtns[2].click();
  assert.equal(env.getEl('house-shop-grid').children.length, 1);
  assert.equal(env.getEl('house-event-shop-block').hidden, false);
  assert.equal(env.getEl('house-event-shop-badge').textContent, 'Christmas 2026');
  assert.equal(env.getEl('house-event-shop-grid').children.length, 7);

  // Place Decor & Themes splits Owned Furniture vs Event Decor section, and shows ONLY owned themes
  await env.getEl('btn-house-edit').click();
  assert.equal(env.getEl('house-decor-tray').children.length, 1);
  assert.equal(env.getEl('house-event-decor-block').hidden, false);
  assert.equal(env.getEl('house-event-decor-tray').children.length, 3);
  assert.equal(env.getEl('house-wall-themes').children.length, 2, 'Place shows only owned walls (cream + snowfall), not unowned gingerbread');
  assert.equal(env.getEl('house-floor-themes').children.length, 1, 'Place shows only owned floors (oak), not unowned snowdrift/peppermint');
  const reindeerChip = env.getEl('house-event-decor-tray').children.find((c) => c.dataset.decorId === 'reindeer');
  assert.ok(reindeerChip, 'reindeer chip must appear in Event Decor tray');
  assert.match(walk(reindeerChip).find((n) => n.tagName === 'SMALL')?.textContent || '', /2 sq/);

  // 2-square placement checks on Tier 0 (floor_cols = 6, cw = 54px, FLOOR_X_MIN = 18, FLOOR_Y_MIN = 84, ch = 22.67px)
  const clickFloorCell = (gx, gy) => {
    const evt = {
      clientX: 18 + (gx + 0.5) * (324 / 6),
      clientY: 84 + (gy + 0.5) * (68 / 3),
    };
    for (const fn of canvasClickHandlers) fn(evt);
  };

  await reindeerChip.click();
  // Right edge gx=5 cannot fit span_x=2
  clickFloorCell(5, 1);
  assert.equal(savedLayouts.length, 0);
  assert.match(env.getEl('house-error').textContent, /2 open squares/);
  // gx=1 overlaps snowman at gx=2 (right half of reindeer)
  clickFloorCell(1, 1);
  assert.equal(savedLayouts.length, 0);
  assert.match(env.getEl('house-error').textContent, /2 open squares/);
  // gx=3 has cells (3,1) and (4,1) free -> saves cleanly!
  clickFloorCell(3, 1);
  await new Promise((r) => setImmediate(r));
  assert.equal(savedLayouts.length, 1);
  assert.deepEqual(savedLayouts[0].placements[1], { item_id: 'reindeer', zone: 'floor', gx: 3, gy: 1 });

  // Clicking the RIGHT cell (gx=4, gy=1) of the placed reindeer picks up the whole reindeer
  house.setData(xmasCatalog, { ...profile, placements: savedLayouts[0].placements });
  clickFloorCell(4, 1);
  await new Promise((r) => setImmediate(r));
  assert.equal(savedLayouts.length, 2);
  assert.equal(savedLayouts[1].placements.some((p) => p.item_id === 'reindeer'), false);

  // Inactive event hides Event Decor shop section while keeping owned Event Decor & owned Event Themes usable
  const endedCatalog = { ...xmasCatalog, events: [{ id: 'xmas-2026', season_label: 'Christmas 2026', active: false }] };
  house.setData(endedCatalog, profile);
  assert.equal(env.getEl('house-event-decor-block').hidden, false, 'owned event decor stays placeable after event ends');
  assert.equal(env.getEl('house-wall-themes').children.length, 2, 'only permanent + owned event walls shown when event ended');
  assert.equal(env.getEl('house-floor-themes').children.length, 1, 'unowned event floors hidden when event ended');
  await houseTabBtns[2].click();
  assert.equal(env.getEl('house-event-shop-block').hidden, true, 'inactive event decor hidden from shop');
  house.hide();

  // Stage animation: cat walks to placed reindeer, climbs up, sits on saddle, and lands safely if removed
  const stageCanvas = env.getEl('reindeer-test-canvas');
  const stage = createHouseStage(stageCanvas);
  const baseScene = {
    catalog: xmasCatalog,
    house_tier: 0,
    wall_theme: 'cream',
    floor_theme: 'oak',
    placements: [{ item_id: 'reindeer', zone: 'floor', gx: 2, gy: 1 }],
    cats: [{ key: 'santa', catId: 'santa', outfit: null, isVisitor: false }],
  };
  stage.setScene(baseScene);
  let sawClimb = false;
  let sawRide = false;
  for (let i = 0; i < 80; i++) {
    stage.renderFrame(0.05);
    const a = stage.getActors()[0];
    if (a.state === 'climb_up') sawClimb = true;
    if (a.state === 'ride') { sawRide = true; break; }
  }
  assert.equal(sawClimb, true, 'cat should animate climbing up onto reindeer');
  assert.equal(sawRide, true, 'cat should reach sitting/riding state on reindeer back');
  const riding = stage.getActors()[0];
  assert.equal(riding.flipX, false);
  // Removing reindeer drops cat safely back to floor sit
  stage.setScene({ ...baseScene, placements: [] });
  stage.renderFrame(0.05);
  assert.equal(stage.getActors()[0].state, 'sit');
  assert.equal(stage.getActors()[0].rideKey, null);
});

test('cats with 100+ tests support customizable Default / Friendship / Mixed auras in wardrobe and respect friend visit settings', async () => {
  const posted = [];
  const env = installMockEnv();
  globalThis.fetch = async (url, opts) => {
    if (url === '/api/cats/stats') return { ok: true, json: async () => ({}) };
    if (url === '/api/cats/outfit') {
      posted.push(JSON.parse(opts.body));
      return { ok: true, json: async () => ({ ok: true }) };
    }
    return { ok: true, json: async () => ({}) };
  };
  const {
    FRIENDSHIP_AURA_MIN_RUNS,
    hydrateCatalogCats,
    hydrateProfileOutfits,
    isCatFriendshipBonded,
    applyCatGlow,
    drawCat,
    getCat,
  } = await import('../static/js/cat-sprites.js');
  const { buildVisitActors } = await import('../static/js/house.js');
  const { createCatsController } = await import('../static/js/cats.js');

  assert.equal(FRIENDSHIP_AURA_MIN_RUNS, 100);
  hydrateCatalogCats(SAMPLE_CATS);
  hydrateProfileOutfits([
    { cat_id: 'mochi', runs: 125, friendship_bonus_pct: 1, hat_id: null, necklace_id: null, aura_mode: null },
    { cat_id: 'sora', runs: 140, friendship_bonus_pct: 1, hat_id: null, necklace_id: null, aura_mode: null },
    { cat_id: 'prismatic', runs: 100, friendship_bonus_pct: 1, hat_id: null, necklace_id: null, aura_mode: 'friendship' },
    { cat_id: 'santa', runs: 105, friendship_bonus_pct: 1, hat_id: null, necklace_id: null, aura_mode: 'mixed' },
    { cat_id: 'tux', runs: 99, friendship_bonus_pct: 0, hat_id: null, necklace_id: null, aura_mode: null },
  ]);

  assert.equal(isCatFriendshipBonded('mochi'), true);
  assert.equal(isCatFriendshipBonded('sora'), true);
  assert.equal(isCatFriendshipBonded('prismatic'), true);
  assert.equal(isCatFriendshipBonded('santa'), true);
  assert.equal(isCatFriendshipBonded('tux'), false);

  // Common 100+ auto-enables pure pink; Legendary 100+ stays clean gold by default (not auto-merged!)
  const cvMochi = globalThis.document.createElement('canvas');
  applyCatGlow(cvMochi, getCat('mochi'));
  assert.equal(cvMochi.classList.contains('cat-glow-friendship'), true);
  assert.equal(cvMochi.classList.contains('cat-glow-legendary'), false);
  applyCatGlow(cvMochi, getCat('mochi'), { auraMode: 'default' });
  assert.equal(cvMochi.classList.contains('cat-glow-friendship'), false);

  const cvTux = globalThis.document.createElement('canvas');
  applyCatGlow(cvTux, getCat('tux'));
  assert.equal(cvTux.classList.contains('cat-glow-friendship'), false);

  const cvSora = globalThis.document.createElement('canvas');
  applyCatGlow(cvSora, getCat('sora'));
  assert.equal(cvSora.classList.contains('cat-glow-legendary'), true);
  assert.equal(cvSora.classList.contains('cat-glow-friendship'), false, 'Legendary 100+ must NOT auto-merge unless user picks mixed');

  // God cat set to 'friendship' shows pure pink; Event cat set to 'mixed' blends chrome + pink
  const cvGod = globalThis.document.createElement('canvas');
  applyCatGlow(cvGod, getCat('prismatic'));
  assert.equal(cvGod.classList.contains('cat-glow-god'), false);
  assert.equal(cvGod.classList.contains('cat-glow-friendship'), true);

  const cvSanta = globalThis.document.createElement('canvas');
  applyCatGlow(cvSanta, getCat('santa'));
  assert.equal(cvSanta.classList.contains('cat-glow-event'), true);
  assert.equal(cvSanta.classList.contains('cat-glow-friendship'), true);

  // Explicit override prevents local bond from leaking to NPC/other player cats
  applyCatGlow(cvMochi, getCat('mochi'), { friendship: false });
  assert.equal(cvMochi.classList.contains('cat-glow-friendship'), false);

  // Canvas drawCat respects default / friendship / mixed cleanly
  const captureShadows = (cat, opts = {}) => {
    const shadows = [];
    const ctx = {
      shadowColor: '',
      shadowBlur: 0,
      save() {},
      restore() {},
      translate() {},
      scale() {},
      drawImage() {
        if (this.shadowColor) shadows.push({ color: this.shadowColor, blur: this.shadowBlur });
      },
    };
    drawCat(ctx, { pose: 'idle', frame: 0, cat, x: 0, y: 0, ...opts });
    return shadows;
  };
  assert.ok(captureShadows(getCat('mochi')).some((s) => s.color.includes('255, 102, 172')));
  const soraDefault = captureShadows(getCat('sora'));
  assert.ok(soraDefault.some((s) => s.color.includes('245, 184, 46')) && !soraDefault.some((s) => s.color.includes('255, 102, 172')));
  const soraMixed = captureShadows(getCat('sora'), { auraMode: 'mixed' });
  assert.ok(soraMixed.some((s) => s.color.includes('255, 102, 172')) && soraMixed.some((s) => s.color.includes('245, 184, 46')));
  const soraPink = captureShadows(getCat('sora'), { auraMode: 'friendship' });
  assert.ok(soraPink.some((s) => s.color.includes('255, 102, 172')) && !soraPink.some((s) => s.color.includes('245, 184, 46')));
  assert.equal(captureShadows(getCat('mochi'), { friendship: false }).length, 0);

  // Wardrobe detail view: Aura section above Hats hides under 100 runs, shows 2 options on Common 100+, 3 options on Legendary 100+, and posts aura_mode
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('id="cat-aura-section"') > 0 && html.indexOf('id="cat-aura-section"') < html.indexOf('id="cat-hats-grid"'));
  const catsCtrl = createCatsController({ onProfileRefresh: async () => {}, onEquipCat() {} });
  const prof = makeProfile({
    active_cat_id: 'mochi',
    cats: [
      { cat_id: 'mochi', count: 1, in_house: true, hat_id: null, necklace_id: null, aura_mode: null, runs: 125, friendship_bonus_pct: 1 },
      { cat_id: 'sora', count: 1, in_house: true, hat_id: null, necklace_id: null, aura_mode: null, runs: 140, friendship_bonus_pct: 1 },
      { cat_id: 'tux', count: 1, in_house: true, hat_id: null, necklace_id: null, aura_mode: null, runs: 99, friendship_bonus_pct: 0 },
    ],
  });
  catsCtrl.setData(BASE_CATALOG, prof);
  catsCtrl.show();
  // Click Sora (index 1, Legendary 140 runs) -> Aura section visible with Default / Friendship / Mixed
  const ownedBtns = env.getEl('cats-owned-grid').children;
  ownedBtns[1].click();
  assert.equal(env.getEl('cat-aura-section').hidden, false);
  const soraOpts = env.getEl('cat-aura-grid').children;
  assert.deepEqual(soraOpts.map((c) => c.dataset.auraOption), ['default', 'friendship', 'mixed']);
  // Click 'use' on Mixed (index 2) -> posts aura_mode: 'mixed'
  const mixedBtn = walk(soraOpts[2]).find((n) => n.tagName === 'BUTTON');
  await mixedBtn.click();
  assert.equal(posted[0]?.cat_id, 'sora');
  assert.equal(posted[0]?.aura_mode, 'mixed');
  // Click back -> click Tux (99 runs) -> Aura section hidden
  env.getEl('btn-cats-back').click();
  env.getEl('cats-owned-grid').children[2].click();
  assert.equal(env.getEl('cat-aura-section').hidden, true);
  // Click back -> click Mochi (Common 125 runs) -> Aura section visible with Default & Friendship
  env.getEl('btn-cats-back').click();
  env.getEl('cats-owned-grid').children[0].click();
  assert.equal(env.getEl('cat-aura-section').hidden, false);
  assert.deepEqual(env.getEl('cat-aura-grid').children.map((c) => c.dataset.auraOption), ['default', 'friendship']);
  catsCtrl.hide();

  // Visit actors preserve friend's runs & aura_mode cleanly
  const visitActors = buildVisitActors(
    [
      { cat_id: 'sora', runs: 110, aura_mode: 'mixed', hat_id: null, necklace_id: null },
      { cat_id: 'mochi', runs: 15, aura_mode: null, hat_id: null, necklace_id: null },
    ],
    { cat_id: 'mochi', runs: 125, aura_mode: 'friendship', hat_id: null, necklace_id: null },
  );
  assert.equal(visitActors.find((a) => a.key === 'host:sora')?.auraMode, 'mixed');
  assert.equal(visitActors.find((a) => a.key === 'host:mochi')?.friendship, false);
  assert.equal(visitActors.find((a) => a.key === 'visitor:mochi')?.auraMode, 'friendship');

  hydrateProfileOutfits([]);
});

test('wardrobe separates event accessories into their own Event Accessories section and hides unowned retired items', async () => {
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('id="cat-event-acc-section"') > html.indexOf('id="cat-necklaces-grid"'),
    'event accessories section must appear below necklaces');

  const env = installMockEnv();
  globalThis.fetch = async () => ({ ok: true, json: async () => ({}) });
  const { createCatsController } = await import('../static/js/cats.js');
  const catsCtrl = createCatsController({ onProfileRefresh: async () => {}, onEquipCat() {} });

  const accs = [
    { id: 'beanie', name: 'Cozy Beanie', slot: 'hat', cost: 80, exclusive: false },
    { id: 'santa_hat', name: 'Santa Hat', slot: 'hat', cost: 180, exclusive: false, event_id: 'xmas-2026' },
    { id: 'red_collar', name: 'Classic Collar', slot: 'necklace', cost: 70, exclusive: false },
    { id: 'santa_beard', name: 'Santa Beard', slot: 'necklace', cost: 150, exclusive: false, event_id: 'xmas-2026' },
  ];

  // Active event: regular grids exclude event items; Event Accessories section shows both + season badge
  const activeCatalog = {
    ...BASE_CATALOG,
    events: [{ id: 'xmas-2026', active: true, season_label: 'Christmas 2026' }],
    accessories: accs,
  };
  const prof = makeProfile({
    points: 500,
    owned_accessories: ['santa_hat'],
    cats: [{ cat_id: 'mochi', count: 1, in_house: true, hat_id: null, necklace_id: null, runs: 0, friendship_bonus_pct: 0 }],
  });
  catsCtrl.setData(activeCatalog, prof);
  catsCtrl.show();
  env.getEl('cats-owned-grid').children[0].click();

  const hatCardsActive = env.getEl('cat-hats-grid').children;
  const neckCardsActive = env.getEl('cat-necklaces-grid').children;
  const eventSection = env.getEl('cat-event-acc-section');
  const eventBadge = env.getEl('cat-event-acc-badge');
  const eventCardsActive = env.getEl('cat-event-acc-grid').children;

  assert.ok(!hatCardsActive.some((c) => walk(c).some((n) => n.textContent === 'Santa Hat')), 'regular hats grid must not mix in event hats');
  assert.ok(!neckCardsActive.some((c) => walk(c).some((n) => n.textContent === 'Santa Beard')), 'regular necklaces grid must not mix in event accessories');
  assert.equal(eventSection.hidden, false);
  assert.equal(eventBadge.hidden, false);
  assert.equal(eventBadge.textContent, 'Christmas 2026');
  assert.ok(eventCardsActive.some((c) => c.className.includes('acc-card-event') && walk(c).some((n) => n.textContent === 'Santa Hat')));
  assert.ok(eventCardsActive.some((c) => c.className.includes('acc-card-event') && walk(c).some((n) => n.textContent === 'Santa Beard')));

  // Inactive event with owned Santa Hat: section stays visible with only owned Santa Hat (unowned Santa Beard hidden)
  const retiredCatalog = {
    ...BASE_CATALOG,
    events: [{ id: 'xmas-2026', active: false, season_label: 'Christmas 2026' }],
    accessories: accs,
  };
  catsCtrl.setData(retiredCatalog, prof);
  assert.equal(eventSection.hidden, false);
  assert.equal(eventBadge.hidden, true);
  const eventCardsRetired = env.getEl('cat-event-acc-grid').children;
  assert.ok(eventCardsRetired.some((c) => walk(c).some((n) => n.textContent === 'Santa Hat')), 'owned event hat stays visible after event ends');
  assert.ok(!eventCardsRetired.some((c) => walk(c).some((n) => n.textContent === 'Santa Beard')), 'unowned retired event beard is hidden');

  // Inactive event with zero owned event accessories: entire Event Accessories section hides
  const profNone = makeProfile({
    points: 500,
    owned_accessories: [],
    cats: [{ cat_id: 'mochi', count: 1, in_house: true, hat_id: null, necklace_id: null, runs: 0, friendship_bonus_pct: 0 }],
  });
  catsCtrl.setData(retiredCatalog, profNone);
  assert.equal(eventSection.hidden, true);
  catsCtrl.hide();
});
