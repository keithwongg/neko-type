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
    title: '',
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
    hasAttribute(k) { return attrs.has(k); },
    removeAttribute(k) { attrs.delete(k); },
    remove() {},
    insertAdjacentHTML(_pos, html) { this.innerHTML += html; },
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    async click() {
      if (this.disabled) return;
      for (const fn of listeners.get('click') || []) await fn({ target: this, stopPropagation() {} });
    },
    replaceChildren(...xs) { this.children = [...xs]; this.childElementCount = this.children.length; },
    append(...xs) { this.children.push(...xs); this.childElementCount = this.children.length; },
    appendChild(x) { this.children.push(x); this.childElementCount = this.children.length; return x; },
    querySelectorAll() { return []; },
    querySelector() { return null; },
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

function installMockEnv(fetchImpl) {
  const els = new Map();
  const getEl = (id) => {
    if (!els.has(id)) els.set(id, makeMockEl(id));
    return els.get(id);
  };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.fetch = fetchImpl || (async () => ({ ok: true, json: async () => ({}) }));
  const location = { protocol: 'http:', host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000', pathname: '/' };
  globalThis.window = {
    location,
    history: { replaceState() {} },
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
  };
  globalThis.document = {
    hidden: false,
    activeElement: null,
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

test('badges.js matches src/catalog.rs BADGES and builds safe DOM pills', async () => {
  installMockEnv();
  const catalogRs = fs.readFileSync(new URL('../src/catalog.rs', import.meta.url), 'utf8');
  const badgesBlock = catalogRs.match(/pub const BADGES: &\[BadgeDef\] = &\[([\s\S]*?)\];/)?.[1] || '';
  const rustIds = [...badgesBlock.matchAll(/id:\s*"([^"]+)"/g)].map((m) => m[1]);
  const rustIcons = [...badgesBlock.matchAll(/icon:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(rustIds, ['cat_master', 'architect', 'completionist', 'big_spender']);
  assert.deepEqual(rustIcons, ['paw', 'house', 'crown', 'gem']);

  const { BADGES, getBadge, createBadgePill } = await import('../static/js/badges.js');
  assert.deepEqual(BADGES.map((b) => b.id), rustIds);
  assert.deepEqual(BADGES.map((b) => b.icon), rustIcons);
  assert.equal(getBadge('nope'), null);
  assert.equal(createBadgePill(null), null);
  assert.equal(createBadgePill('nope'), null);

  for (const rel of ['../src/catalog.rs', '../static/js/badges.js', '../static/js/stats.js']) {
    const src = fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
    for (const emoji of ['🐾', '🏠', '👑', '💎']) {
      assert.equal(src.includes(emoji), false, `${rel} must not use ${emoji} emoji`);
    }
  }

  for (const def of BADGES) {
    const pill = createBadgePill(def.id);
    assert.ok(pill.classList.contains('badge-medallion'), `${def.id} compact pill must be a circular .badge-medallion`);
    const svg = walk(pill).find((c) => c?.tagName === 'SVG');
    assert.ok(svg, `${def.id} pill must contain an SVG icon`);
    assert.equal(svg.getAttribute('viewBox'), '0 0 16 16');
    assert.equal(svg.getAttribute('shape-rendering'), 'crispEdges');
    assert.equal(svg.getAttribute('aria-hidden'), 'true');
    assert.ok(svg.getAttribute('class').includes(`ui-icon-${def.icon}`));
    assert.ok(svg.children.length >= 12, `${def.icon} pixel-art badge should have crisp pixel rects`);
    assert.ok(svg.children.every((c) => c.tagName === 'RECT' && c.getAttribute('fill')), `${def.icon} must use crisp pixel rects`);
  }

  const compact = createBadgePill('completionist');
  assert.ok(compact.classList.contains('badge-pill'));
  assert.ok(compact.classList.contains('badge-completionist'));
  assert.equal(compact.getAttribute('role'), 'img');
  assert.equal(compact.getAttribute('aria-label'), 'Completionist badge');
  assert.match(compact.title, /Completionist/);
  assert.equal(compact.innerHTML, '');

  const labeled = createBadgePill('completionist', { showLabel: true });
  assert.equal(labeled.hasAttribute('aria-label'), false);
  assert.ok(walk(labeled).some((c) => c.classList?.contains('badge-medallion') && c.classList.contains('badge-completionist')));
  assert.ok(walk(labeled).some((c) => c?.tagName === 'SVG' && c.getAttribute('class').includes('ui-icon-crown')));
  assert.equal(labeled.children.filter((c) => typeof c === 'string').join(''), 'Completionist');
  assert.equal(labeled.innerHTML, '');
});

test('index.html places Profile active badge and badges strip below cat header and above streak', () => {
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  const metaIdx = html.indexOf('class="profile-head-meta"');
  const activeIdx = html.indexOf('id="profile-active-badge"');
  const msgIdx = html.indexOf('id="profile-name-msg"');
  const gridIdx = html.indexOf('id="profile-badges-grid"');
  const countIdx = html.indexOf('id="profile-badges-count"');
  const streakIdx = html.indexOf('class="profile-streak-strip"');
  assert.ok(metaIdx > 0 && activeIdx > metaIdx && activeIdx < msgIdx);
  assert.ok(countIdx > msgIdx && gridIdx > countIdx && gridIdx < streakIdx);
});

test('stats.js renders 4 badges, equips on click, and unequips when clicked again', async () => {
  const posted = [];
  const env = installMockEnv(async (url, opts) => {
    posted.push({ url, body: opts?.body ? JSON.parse(opts.body) : null });
    return { ok: true, json: async () => ({}) };
  });
  const { createStatsController } = await import('../static/js/stats.js');
  let refreshes = 0;
  const stats = createStatsController({ onProfileRefresh: async () => { refreshes++; }, onLogout() {} });
  const baseProfile = {
    player_id: 'p1',
    nickname: 'Neko',
    active_cat_id: 'mochi',
    active_badge_id: null,
    points: 500,
    streak_days: 1,
    best_streak: 2,
    daily_claimed_today: false,
    is_synced: false,
    sync_code: null,
    cats: [{ cat_id: 'mochi' }],
    badges: [
      { id: 'cat_master', unlocked: true, current: 29, target: 29 },
      { id: 'architect', unlocked: false, current: 4, target: 21 },
      { id: 'completionist', unlocked: false, current: 33, target: 64 },
      { id: 'big_spender', unlocked: false, current: 1200, target: 100000 },
    ],
  };
  stats.setProfile(baseProfile);
  stats.show();
  // Drain initial fetchStats
  await Promise.resolve();
  posted.length = 0;

  assert.equal(env.getEl('profile-badges-count').textContent, '1 / 4 unlocked');
  assert.equal(env.getEl('profile-active-badge').hidden, true);
  const cards = env.getEl('profile-badges-grid').children;
  assert.equal(cards.length, 4);
  for (const [idx, [icon, name]] of [['paw', 'Cat Master'], ['house', 'Architect'], ['crown', 'Completionist'], ['gem', 'Big Spender']].entries()) {
    const medal = walk(cards[idx]).find((n) => n.classList?.contains('badge-card-medallion'));
    assert.ok(medal && walk(medal).some((c) => c?.tagName === 'SVG' && c.getAttribute('class').includes(`ui-icon-${icon}`)), `${name} card missing medallion ui-icon-${icon}`);
    const title = walk(cards[idx]).find((n) => n.classList?.contains('badge-card-title'));
    assert.equal(title?.textContent, name);
  }
  assert.equal(cards[0].disabled, false);
  assert.equal(cards[0].getAttribute('aria-pressed'), 'false');
  assert.equal(cards[1].disabled, true);

  await cards[1].click();
  assert.equal(posted.length, 0);

  await cards[0].click();
  assert.deepEqual(posted[0], { url: '/api/profile/update', body: { active_badge_id: 'cat_master' } });
  assert.equal(refreshes, 1);

  stats.setProfile({ ...baseProfile, active_badge_id: 'cat_master' });
  const activeSlot = env.getEl('profile-active-badge');
  assert.equal(activeSlot.hidden, false);
  assert.ok(walk(activeSlot).some((n) => n.classList.contains('badge-cat_master')));
  const equippedCard = env.getEl('profile-badges-grid').children[0];
  assert.equal(equippedCard.classList.contains('is-equipped'), true);
  assert.equal(equippedCard.getAttribute('aria-pressed'), 'true');

  await equippedCard.click();
  assert.deepEqual(posted[1], { url: '/api/profile/update', body: { active_badge_id: null } });
  assert.equal(refreshes, 2);
});

test('leaderboard.js renders badge pill beside top row, pinned standing, and event winner', async () => {
  const env = installMockEnv(async () => ({
    ok: true,
    json: async () => ({
      metric: 'wpm',
      period: 'all',
      me: { rank: 2, nickname: 'MeCat', active_cat_id: 'mochi', active_badge_id: 'architect', value: 88, secondary: '99% acc', is_you: true },
      entries: [
        { rank: 1, nickname: 'TopCat', active_cat_id: 'mochi', active_badge_id: 'big_spender', value: 120, secondary: '99% acc', is_you: false },
        { rank: 2, nickname: 'MeCat', active_cat_id: 'mochi', active_badge_id: 'architect', value: 88, secondary: '99% acc', is_you: true },
        { rank: 3, nickname: 'Plain', active_cat_id: 'mochi', active_badge_id: null, value: 70, secondary: '95% acc', is_you: false },
      ],
      active_event: {
        id: 'xmas-2026',
        season_label: 'Christmas 2026',
        title: 'Christmas Event',
        theme: 'christmas',
        cat_id: 'santa',
        claimed_by: { nickname: 'WinnerCat', claimed_at: 1700000000, active_badge_id: 'cat_master', is_you: false },
      },
    }),
  }));
  const { createLeaderboardController } = await import('../static/js/leaderboard.js');
  const lb = createLeaderboardController();
  lb.show();
  await new Promise((r) => setTimeout(r, 0));

  const rows = env.getEl('leaderboard-list').children;
  assert.ok(walk(rows[0]).some((n) => n.classList.contains('badge-big_spender')));
  assert.ok(walk(rows[1]).some((n) => n.classList.contains('badge-architect')));
  assert.equal(walk(rows[2]).some((n) => n.classList.contains('badge-pill')), false);
  assert.ok(walk(env.getEl('leaderboard-me')).some((n) => n.classList.contains('badge-architect')));
  assert.ok(walk(env.getEl('leaderboard-event-winner')).some((n) => n.classList.contains('badge-cat_master')));
});

test('leaderboard.invalidate bypasses HTTP cache on next fetch and refreshes when visible; toggleBadge updates optimistically', async () => {
  const fetchOpts = [];
  let resolveSlow;
  let callIdx = 0;
  const boardWith = (badgeId) => ({
    metric: 'wpm',
    period: 'all',
    me: { rank: 1, nickname: 'Neko', active_cat_id: 'mochi', active_badge_id: badgeId, value: 90, secondary: '99% acc', is_you: true },
    entries: [{ rank: 1, nickname: 'Neko', active_cat_id: 'mochi', active_badge_id: badgeId, value: 90, secondary: '99% acc', is_you: true }],
    active_event: null,
  });
  const env = installMockEnv(async (url, opts) => {
    fetchOpts.push({ url, opts });
    callIdx += 1;
    if (callIdx === 2) {
      await new Promise((r) => { resolveSlow = r; });
      return { ok: true, json: async () => boardWith('stale_old') };
    }
    return { ok: true, json: async () => boardWith(callIdx === 1 ? 'cat_master' : 'big_spender') };
  });
  const { createLeaderboardController } = await import('../static/js/leaderboard.js');
  const lb = createLeaderboardController();
  lb.show();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(fetchOpts[0].opts, undefined);

  // Hide, invalidate, re-show (simulating quick switch after changing badge) -> must pass cache: 'reload'
  lb.hide();
  lb.invalidate();
  lb.show();
  // While call #2 is still in flight, invalidate again while visible -> call #3 supersedes call #2
  lb.invalidate();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(fetchOpts[1].opts?.cache, 'reload');
  assert.equal(fetchOpts[2].opts?.cache, 'reload');
  assert.ok(walk(env.getEl('leaderboard-list')).some((n) => n.classList.contains('badge-big_spender')));

  // Resolve slow stale call #2 afterward -> must be ignored
  resolveSlow();
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(walk(env.getEl('leaderboard-list')).some((n) => n.classList.contains('badge-big_spender')));
  lb.hide();

  // Optimistic badge update + payload forwarding + rollback on error
  let resolvePost;
  let failPost = false;
  const refreshedPayloads = [];
  const env2 = installMockEnv(async (url, opts) => {
    if (url === '/api/profile/update' && opts?.method === 'POST') {
      await new Promise((r) => { resolvePost = r; });
      if (failPost) return { ok: false, json: async () => ({ error: 'nope' }) };
      return { ok: true, json: async () => ({ player_id: 'p1', active_badge_id: 'big_spender', nickname: 'Neko', active_cat_id: 'mochi', cats: [{ cat_id: 'mochi' }], badges: [] }) };
    }
    return { ok: true, json: async () => ({}) };
  });
  const { createStatsController } = await import('../static/js/stats.js');
  const stats = createStatsController({ onProfileRefresh: async (p) => { refreshedPayloads.push(p); }, onLogout() {} });
  stats.setProfile({
    player_id: 'p1', nickname: 'Neko', active_cat_id: 'mochi', active_badge_id: 'cat_master',
    points: 0, streak_days: 0, best_streak: 0, daily_claimed_today: false, is_synced: false, sync_code: null,
    cats: [{ cat_id: 'mochi' }],
    badges: [
      { id: 'cat_master', unlocked: true, current: 29, target: 29 },
      { id: 'architect', unlocked: false, current: 0, target: 33 },
      { id: 'completionist', unlocked: false, current: 0, target: 76 },
      { id: 'big_spender', unlocked: true, current: 100000, target: 100000 },
    ],
  });
  stats.show();
  const clickPromise = env2.getEl('profile-badges-grid').children[3].click();
  // Immediately reflected optimistically before POST settles
  assert.ok(walk(env2.getEl('profile-active-badge')).some((n) => n.classList.contains('badge-big_spender')));
  resolvePost();
  await clickPromise;
  assert.equal(refreshedPayloads[0]?.active_badge_id, 'big_spender');

  // Rollback on failure
  failPost = true;
  const failPromise = env2.getEl('profile-badges-grid').children[0].click();
  assert.ok(walk(env2.getEl('profile-active-badge')).some((n) => n.classList.contains('badge-cat_master')));
  resolvePost();
  await failPromise;
  assert.ok(walk(env2.getEl('profile-active-badge')).some((n) => n.classList.contains('badge-big_spender')));
  assert.equal(env2.getEl('stats-error').textContent, 'nope');
});

test('index.html has updated wardrobe copy and jungle/mountain battle & host style cards', () => {
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('Dress a cat and equip it to grow with you! Every 100 tests +1% to house.'));
  assert.ok(html.includes('data-battle-style="jungle"'));
  assert.ok(html.includes('data-battle-style="mountain"'));
  assert.ok(html.includes('data-host-style="jungle"'));
  assert.ok(html.includes('data-host-style="mountain"'));
});

test('race-track and training-track support jungle and mountain themes and draw frames', async () => {
  installMockEnv();
  const { normalizeRaceTheme, drawRaceBackdrop } = await import('../static/js/race-track.js');
  const { renderStylePreview } = await import('../static/js/training-track.js');
  assert.equal(normalizeRaceTheme('jungle'), 'jungle');
  assert.equal(normalizeRaceTheme('mountain'), 'mountain');
  assert.equal(normalizeRaceTheme('unknown'), 'space');

  for (const theme of ['jungle', 'mountain']) {
    let fills = 0;
    const ctx = {
      imageSmoothingEnabled: false,
      fillStyle: '',
      globalAlpha: 1,
      fillRect() { fills += 1; },
      clearRect() {},
      save() {}, restore() {},
    };
    drawRaceBackdrop(ctx, theme, 42, 1.5);
    assert.ok(fills > 15, `${theme} backdrop should draw multiple layers (got ${fills})`);

    let prevFills = 0;
    const canvas = makeMockEl('', 'CANVAS');
    canvas.getContext = () => ({
      imageSmoothingEnabled: false,
      fillStyle: '',
      globalAlpha: 1,
      fillRect() { prevFills += 1; },
      clearRect() {},
      save() {}, restore() {}, translate() {}, scale() {},
      drawImage() {},
    });
    renderStylePreview(canvas, theme, 'mochi');
    assert.ok(prevFills > 10, `${theme} preview should draw pixels (got ${prevFills})`);
  }
});

test('battle.js sorts by rarity without pinning active cat, applies rarity classes, supports jungle/mountain, and renders roster/standings badges', async () => {
  const sockets = [];
  class MockWebSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    constructor() {
      this.readyState = MockWebSocket.OPEN;
      this.listeners = new Map();
      this.sent = [];
      sockets.push(this);
    }
    addEventListener(ev, fn) {
      if (!this.listeners.has(ev)) this.listeners.set(ev, []);
      this.listeners.get(ev).push(fn);
    }
    send(data) { this.sent.push(JSON.parse(data)); }
    close() { this.readyState = MockWebSocket.CLOSED; }
    emit(ev, payload) {
      for (const fn of this.listeners.get(ev) || []) fn(payload);
    }
  }
  const env = installMockEnv();
  globalThis.WebSocket = MockWebSocket;
  const { hydrateCatalogCats } = await import('../static/js/cat-sprites.js');
  hydrateCatalogCats([
    { id: 'mochi', name: 'Mochi', rarity: 'common', house_bonus_pct: 1, palette: { f: '#e89c52' }, trail: ['#fff'] },
    { id: 'tux', name: 'Tux', rarity: 'common', house_bonus_pct: 1, palette: { f: '#111' }, trail: ['#fff'] },
    { id: 'sora', name: 'Sora', rarity: 'legendary', house_bonus_pct: 6, palette: { f: '#4cf' }, trail: ['#4cf'] },
    { id: 'prismatic', name: 'Prismatic', rarity: 'god', house_bonus_pct: 10, palette: { f: '#f5f' }, trail: ['#f5f'] },
  ]);
  const { createBattleController } = await import('../static/js/battle.js');
  const battle = createBattleController({
    typingHost: { clearBattleTyping() {}, lockBattleTyping() {}, prepareBattleWords() {}, startBattleTyping() {} },
    onDurationLock() {},
    onCatChange() {},
    onProfileRefresh() {},
    onBackToPlay() {},
  });
  battle.syncFromProfile({
    player_id: 'p1',
    nickname: 'Neko',
    active_cat_id: 'tux',
    cats: [{ cat_id: 'mochi' }, { cat_id: 'tux' }, { cat_id: 'sora' }, { cat_id: 'prismatic' }],
  });

  for (const id of ['cat-picker-grid', 'wait-cat-strip']) {
    const btns = env.getEl(id).children;
    assert.deepEqual(btns.map((b) => b.dataset.catId), ['prismatic', 'sora', 'mochi', 'tux']);
    assert.ok(btns[0].classList.contains('rarity-god'));
    assert.ok(btns[1].classList.contains('rarity-legendary'));
    assert.ok(btns[2].classList.contains('rarity-common'));
    assert.ok(btns[3].classList.contains('rarity-common'));
  }

  // Trigger socket via btn-quick-battle and test jungle waiting room + badge pills in roster & standings
  await env.getEl('btn-quick-battle').click();
  assert.equal(sockets.length, 1);
  const ws = sockets[0];
  ws.emit('message', { data: JSON.stringify({ type: 'welcome', you_id: 'p1' }) });
  ws.emit('message', {
    data: JSON.stringify({
      type: 'room_state',
      code: 'ABCD',
      phase: 'waiting',
      is_public: false,
      host_id: 'p1',
      duration_secs: 30,
      race_style: 'jungle',
      racers: [
        { id: 'p1', name: 'Neko', cat_id: 'tux', hat_id: null, necklace_id: null, badge_id: 'completionist', is_bot: false, ready: true, connected: true, weapon: 'sword', chars: 0, wpm: 0, hp: 5, max_hp: 5 },
        { id: 'p2', name: 'Bot', cat_id: 'mochi', hat_id: null, necklace_id: null, badge_id: null, is_bot: true, ready: true, connected: true, weapon: 'sword', chars: 0, wpm: 0, hp: 5, max_hp: 5 },
      ],
    }),
  });
  assert.match(env.getEl('battle-room-badge').textContent, /JUNGLE/);
  const rosterCards = env.getEl('battle-roster').children;
  assert.ok(walk(rosterCards[0]).some((n) => n.classList.contains('badge-completionist')));
  assert.equal(walk(rosterCards[1]).some((n) => n.classList.contains('badge-pill')), false);

  ws.emit('message', {
    data: JSON.stringify({
      type: 'room_state',
      code: 'ABCD',
      phase: 'waiting',
      is_public: false,
      host_id: 'p1',
      duration_secs: 30,
      race_style: 'mountain',
      racers: [],
    }),
  });
  assert.match(env.getEl('battle-room-badge').textContent, /MOUNTAIN/);

  ws.emit('message', {
    data: JSON.stringify({
      type: 'race_results',
      standings: [
        { rank: 1, id: 'p1', name: 'Neko', cat_id: 'tux', hat_id: null, necklace_id: null, badge_id: 'cat_master', is_bot: false, net_wpm: 95, raw_wpm: 98, accuracy: 99, laps: 2.0, points_preview: 100, connected: true },
        { rank: 2, id: 'p2', name: 'Bot', cat_id: 'mochi', hat_id: null, necklace_id: null, badge_id: null, is_bot: true, net_wpm: 60, raw_wpm: 62, accuracy: 95, laps: 1.2, points_preview: 40, connected: true },
      ],
    }),
  });
  const standingRows = env.getEl('battle-standings').children;
  assert.ok(walk(standingRows[0]).some((n) => n.classList.contains('badge-cat_master')));
  assert.equal(walk(standingRows[1]).some((n) => n.classList.contains('badge-pill')), false);
  battle.exit();

  const battleSrc = fs.readFileSync(new URL('../static/js/battle.js', import.meta.url), 'utf8');
  assert.match(battleSrc, /MULTI_STYLES\s*=\s*new Set\(\[[^\]]*'jungle'[^\]]*'mountain'/);
  assert.ok(battleSrc.includes("'race-wrap-jungle'"));
  assert.ok(battleSrc.includes("'race-wrap-mountain'"));
});

test('styles.css fixes dark-mode cat names, adds rarity/badge/map styles, and passes WCAG AA contrast', () => {
  const css = fs.readFileSync(new URL('../static/styles.css', import.meta.url), 'utf8');

  const dexRule = css.match(/\.reveal-card,\s*\.dex-card,\s*\.shop-card\s*\{[^}]*\}/)?.[0] || '';
  assert.match(dexRule, /color:\s*var\(--text\)/);
  const ownedRule = css.match(/\.cat-owned-card\s*\{[^}]*\}/)?.[0] || '';
  assert.match(ownedRule, /font:\s*inherit/);

  const badgeCardRule = css.match(/^\.badge-card\s*\{[^}]*\}/m)?.[0] || '';
  assert.match(badgeCardRule, /color:\s*var\(--text\)/);
  assert.match(badgeCardRule, /font:\s*inherit/);

  for (const r of ['rare', 'epic', 'legendary', 'god', 'event']) {
    assert.ok(css.includes(`.cat-card.rarity-${r}`), `missing .cat-card.rarity-${r}`);
    assert.ok(css.includes(`.cat-chip.rarity-${r}`), `missing .cat-chip.rarity-${r}`);
  }
  assert.ok(css.includes('.race-wrap-jungle'));
  assert.ok(css.includes('.race-wrap-mountain'));
  assert.match(css, /\.race-wrap-mountain \.race-lane-label\.is-you\s*\{[^}]*color:\s*var\(--accent-ink\)/);
  assert.match(css, /\.race-wrap-mountain \.race-lane-label\.is-you \.race-lane-wpm\s*\{[^}]*color:\s*var\(--accent-ink\)/);
  assert.match(css, /\.badge-card-state\.is-equipped\s*\{[^}]*color:\s*var\(--accent-ink\)/);
  assert.match(css, /\.badge-medallion\s*\{[^}]*border-radius:\s*50%/);
  assert.match(css, /\.badge-pill\.has-label\s*\{[^}]*border-radius:\s*999px/);
  for (const m of css.matchAll(/\.badge-medallion[^{]*\{([^}]*)\}/g)) {
    assert.equal(/gradient/i.test(m[1]), false, 'badge medallions should be flat matte enamel without gradients');
  }
  assert.match(css, /\.cat-card\.selected::after\s*\{[^}]*color:\s*var\(--accent-ink\)/);
  assert.match(css, /\.cat-chip\.selected::after\s*\{[^}]*color:\s*var\(--accent-ink\)/);
  assert.ok(css.includes('.cat-card.selected:focus-visible'));

  // Parse hex colors from rules and verify WCAG AA >= 4.5:1
  const parseHex = (s) => {
    const m = s.match(/#([0-9a-f]{6})/i);
    if (m) return m[1];
    const rgba = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgba) return rgba.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, '0')).join('');
    return null;
  };
  const lum = (hex) => {
    const [r, g, b] = hex.match(/../g).map((x) => {
      const v = parseInt(x, 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
  };
  const checkRuleContrast = (selector) => {
    const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const body = css.match(new RegExp(`${esc}\\s*\\{([^}]*)\\}`))?.[1];
    assert.ok(body, `missing CSS rule for ${selector}`);
    const fg = parseHex(body.match(/(?:^|[;\s])color:\s*([^;]+)/)?.[1] || '');
    const bg = parseHex(body.match(/(?:^|[;\s])background(?:-color)?:\s*([^;]+)/)?.[1] || '');
    assert.ok(fg && bg, `missing hex/rgb fg/bg in ${selector}`);
    const ratio = contrast(fg, bg);
    assert.ok(ratio >= 4.5, `${selector} contrast ${ratio.toFixed(2)} < 4.5 (#${fg} on #${bg})`);
  };

  for (const sel of [
    '.badge-pill.badge-cat_master',
    '.badge-pill.badge-architect',
    '.badge-pill.badge-completionist',
    '.badge-pill.badge-big_spender',
    'html.dark-mode .badge-pill.badge-cat_master',
    'html.dark-mode .badge-pill.badge-architect',
    'html.dark-mode .badge-pill.badge-completionist',
    'html.dark-mode .badge-pill.badge-big_spender',
    'html.cb-mode .badge-pill.badge-architect',
    'html.dark-mode.cb-mode .badge-pill.badge-architect',
    '.race-wrap-jungle .track-badge',
    '.race-wrap-mountain .track-badge',
    '.race-wrap-mountain .race-lane-label',
  ]) {
    checkRuleContrast(sel);
  }

  // Leaderboard rows optically mid-align cat sprite canvas (compensating top hat headroom) with row text
  assert.match(
    css,
    /\.lb-who\s+\.standing-cat-canvas\s*\{[^}]*transform:\s*translateY\(-\d+px\)/,
    'leaderboard cat canvas must compensate top sprite headroom so row elements mid-align cleanly',
  );
});
