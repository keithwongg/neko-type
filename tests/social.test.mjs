import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildVisitActors, createDecorPreview, createHouseStage, createThemeSwatch, drawFurniture, drawThemePattern } from '../static/js/house.js';
import { createSocialController, formatMailExpiry } from '../static/js/social.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('buildVisitActors keys duplicate host and visitor cats distinctly with explicit outfits', () => {
  const both = buildVisitActors(
    [{ cat_id: 'mochi', hat_id: 'beanie', necklace_id: null }],
    { cat_id: 'mochi', hat_id: null, necklace_id: 'bowtie' },
  );
  assert.equal(both.length, 2);
  assert.deepEqual(both[0], {
    key: 'host:mochi',
    catId: 'mochi',
    outfit: { hat_id: 'beanie', necklace_id: null },
    friendship: false,
    auraMode: null,
    isVisitor: false,
  });
  assert.deepEqual(both[1], {
    key: 'visitor:mochi',
    catId: 'mochi',
    outfit: { hat_id: null, necklace_id: 'bowtie' },
    friendship: null,
    auraMode: undefined,
    isVisitor: true,
  });

  const hostOnly = buildVisitActors([{ cat_id: 'sesame', runs: 105, aura_mode: 'friendship' }], null);
  assert.equal(hostOnly.length, 1);
  assert.deepEqual(hostOnly[0], {
    key: 'host:sesame',
    catId: 'sesame',
    outfit: { hat_id: null, necklace_id: null },
    friendship: true,
    auraMode: 'friendship',
    isVisitor: false,
  });
});

test('createHouseStage and drawFurniture are exported functions', () => {
  assert.equal(typeof createHouseStage, 'function');
  assert.equal(typeof drawFurniture, 'function');
});

test('formatMailExpiry formats remaining TTL across day, hour, and sub-hour boundaries', () => {
  const now = 1_700_000_000;
  assert.equal(formatMailExpiry(now + 72 * 3600, now), 'auto-delete: 3 days');
  assert.equal(formatMailExpiry(now + 25 * 3600, now), 'auto-delete: 2 days');
  assert.equal(formatMailExpiry(now + 24 * 3600, now), 'auto-delete: 1 day');
  assert.equal(formatMailExpiry(now + 24 * 3600 - 60, now), 'auto-delete: 23h');
  assert.equal(formatMailExpiry(now + 3600, now), 'auto-delete: 1h');
  assert.equal(formatMailExpiry(now + 59 * 60, now), 'auto-delete: <1h');
  assert.equal(formatMailExpiry(now, now), 'auto-delete: <1h');
  assert.equal(formatMailExpiry(now - 10, now), 'auto-delete: <1h');
});

test('index.html places social between cats and gacha with required anchors', () => {
  const html = fs.readFileSync(path.join(ROOT, 'static/index.html'), 'utf8');
  const iCats = html.indexOf('data-nav="cats"');
  const iSocial = html.indexOf('data-nav="social"');
  const iGacha = html.indexOf('data-nav="gacha"');
  assert.ok(iCats !== -1 && iSocial !== -1 && iGacha !== -1, 'missing nav pills');
  assert.ok(iCats < iSocial && iSocial < iGacha, 'expected cats -> social -> gacha order');
  for (const id of [
    'nav-social-badge',
    'social-root',
    'social-guest-gate',
    'social-hub-view',
    'social-visit-view',
    'visit-house-canvas',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  }
});

test('social.js avoids innerHTML and exports controller', () => {
  const src = fs.readFileSync(path.join(ROOT, 'static/js/social.js'), 'utf8');
  for (const sink of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function', 'javascript:']) {
    assert.equal(src.includes(sink), false, `social.js must not use ${sink}`);
  }
  assert.equal(typeof createSocialController, 'function');
  assert.equal(typeof formatMailExpiry, 'function');
});

test('styles.css has balanced braces and social dark/CB overrides', () => {
  const css = fs.readFileSync(path.join(ROOT, 'static/styles.css'), 'utf8');
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'unexpected closing brace in styles.css');
  }
  assert.equal(depth, 0, 'unbalanced braces in styles.css');
  for (const sel of [
    '.nav-badge',
    '.mail-expiry-pill',
    '.mail-card.is-unread',
    'html.dark-mode .nav-badge',
    'html.dark-mode.cb-mode .nav-badge',
  ]) {
    assert.ok(css.includes(sel), `missing CSS rule ${sel}`);
  }
  const idxSm = css.indexOf('\n.btn-sm {');
  const idxPrimary = css.indexOf('\n.btn-primary {');
  const idxSecondary = css.indexOf('\n.btn-secondary {');
  const idxGhost = css.indexOf('\n.btn-ghost {');
  assert.ok(idxSm > idxPrimary && idxSm > idxSecondary && idxSm > idxGhost,
    '.btn-sm must appear after .btn-primary, .btn-secondary, and .btn-ghost in styles.css');
  assert.ok(css.includes('.social-mail-toggle'), 'missing .social-mail-toggle rule');
  assert.match(css, /\.social-root \.waiting-header > \.field-label[\s\S]*?white-space:\s*nowrap/);
  assert.ok(css.includes('.mail-card-left'), 'missing .mail-card-left rule');
  assert.match(css, /\.social-mail-body[\s\S]*?transition:[^;]*height/);
});

test('custom SVG icons replace fire, gift, and point-star emojis across static/', async () => {
  const { createIcon } = await import('../static/js/icons.js');
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElementNS(_ns, tag) {
      const attrs = {};
      const children = [];
      return { tag, attrs, children, setAttribute(k, v) { attrs[k] = v; }, appendChild(c) { children.push(c); return c; } };
    },
  };
  try {
    for (const name of ['streak', 'gift', 'points']) {
      const svg = createIcon(name, { inline: true });
      assert.equal(svg.tag, 'svg');
      assert.equal(svg.attrs.viewBox, '0 0 16 16');
      assert.ok(svg.children.length >= 2, `${name} icon should have vector shapes`);
    }
  } finally {
    globalThis.document = prevDoc;
  }
  const iconsSrc = fs.readFileSync(path.join(ROOT, 'static/js/icons.js'), 'utf8');
  assert.equal(iconsSrc.includes('innerHTML'), false);

  for (const rel of ['static/index.html', 'static/js/app.js', 'static/js/stats.js', 'static/js/social.js', 'static/js/typing-view.js']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal(src.includes('🔥'), false, `${rel} still contains fire emoji`);
    assert.equal(src.includes('🎁'), false, `${rel} still contains gift emoji`);
    assert.equal(/(?<!\d)★\s*(\d|\$\{|pts)/.test(src), false, `${rel} still uses ★ for points`);
  }
  const retiredEmojis = ['🥇', '🥈', '🥉', '🏆', '💀', '🔔', '🔒', '👁', '⚔', '⚠', '♥', '✎', '☀', '☾'];
  for (const rel of [
    'static/index.html',
    'static/js/app.js',
    'static/js/battle.js',
    'static/js/cats.js',
    'static/js/duel-arena.js',
    'static/js/house.js',
    'static/js/leaderboard.js',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const em of retiredEmojis) {
      assert.equal(src.includes(em), false, `${rel} still contains ${em}`);
    }
  }
  globalThis.document = {
    createElementNS(_ns, tag) {
      const attrs = {};
      const children = [];
      return { tag, attrs, children, setAttribute(k, v) { attrs[k] = v; }, appendChild(c) { children.push(c); return c; } };
    },
  };
  try {
    for (const name of ['medal_1', 'medal_2', 'medal_3', 'trophy', 'skull', 'bell', 'lock', 'eye', 'swords', 'warn', 'heart', 'pencil', 'sun', 'moon']) {
      const svg = createIcon(name, { inline: true });
      const expectedVb = name.startsWith('medal_') ? '0 0 20 20' : '0 0 16 16';
      assert.equal(svg.attrs.viewBox, expectedVb, `${name} viewBox`);
      assert.equal(svg.attrs['shape-rendering'], 'crispEdges', `${name} crispEdges`);
      assert.ok(svg.children.length >= 8 && svg.children.every((c) => c.tag === 'rect'), `${name} must be crisp pixel rects`);
    }
  } finally {
    globalThis.document = prevDoc;
  }
  const html = fs.readFileSync(path.join(ROOT, 'static/index.html'), 'utf8');
  assert.ok(html.includes('social-mail-toggle'), 'mailbox folder toggle missing .social-mail-toggle');
  assert.ok(html.includes('0 / 24 ★'), 'Journey star count should remain ★');
  const appSrc = fs.readFileSync(path.join(ROOT, 'static/js/app.js'), 'utf8');
  assert.ok(appSrc.includes("topPointsEl.replaceChildren(createIcon('points'), Number(profileData.points || 0).toLocaleString('en-US'))"));
});

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function jsonResp(status, body) {
  return { ok: status >= 200 && status < 300, status, async json() { return body; } };
}

function createSocialHarness() {
  const byId = new Map();
  const docListeners = new Map();
  let activeElement = null;

  function makeCtx() {
    return {
      imageSmoothingEnabled: true,
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      shadowColor: '',
      shadowBlur: 0,
      fillRect() {},
      strokeRect() {},
      clearRect() {},
      drawImage() {},
      save() {},
      restore() {},
      translate() {},
      scale() {},
    };
  }

  function makeEl(id = '', tag = 'DIV') {
    const listeners = new Map();
    const classes = new Set();
    const attrs = new Map();
    const el = {
      id,
      tagName: tag.toUpperCase(),
      hidden: false,
      disabled: false,
      value: '',
      textContent: '',
      width: 0,
      height: 0,
      max: '',
      dataset: {},
      style: {},
      children: [],
      get className() { return [...classes].join(' '); },
      set className(v) {
        classes.clear();
        for (const c of String(v || '').split(/\s+/)) if (c) classes.add(c);
      },
      classList: {
        toggle(c, f) { (f === undefined ? !classes.has(c) : f) ? classes.add(c) : classes.delete(c); },
        add(...cs) { cs.forEach((c) => classes.add(c)); },
        remove(...cs) { cs.forEach((c) => classes.delete(c)); },
        contains(c) { return classes.has(c); },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? ''; },
      addEventListener(ev, fn) {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
      },
      click() {
        if (this.disabled) return;
        for (const fn of listeners.get('click') || []) fn({ target: this });
      },
      focus() { activeElement = this; },
      replaceChildren(...nodes) { this.children = nodes; },
      append(...nodes) { this.children.push(...nodes); },
      appendChild(node) { this.children.push(node); return node; },
      querySelectorAll(sel) {
        const m = sel.match(/^\[([a-z-]+)\]$/i);
        const out = [];
        const walk = (n) => {
          for (const ch of n.children || []) {
            if (m) {
              const key = m[1].replace(/^data-/, '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
              if (ch.dataset && key in ch.dataset) out.push(ch);
            }
            walk(ch);
          }
        };
        walk(this);
        return out;
      },
      getContext() { return makeCtx(); },
      getBoundingClientRect() { return { left: 0, top: 0, width: 360, height: 160 }; },
    };
    if (id) byId.set(id, el);
    return el;
  }

  const subTabBtns = ['friends', 'mail'].map((t) => {
    const b = makeEl(t === 'mail' ? 'btn-social-tab-mail' : '', 'BUTTON');
    b.dataset.socialTab = t;
    return b;
  });
  const mailBoxBtns = ['inbox', 'sent'].map((t) => {
    const b = makeEl('', 'BUTTON');
    b.dataset.mailBox = t;
    return b;
  });
  const giftTabBtns = ['decor', 'walls', 'floors', 'accessories', 'points'].map((t) => {
    const b = makeEl('', 'BUTTON');
    b.dataset.giftCat = t;
    return b;
  });
  const pointsChips = ['150', '300', 'max'].map((t) => {
    const b = makeEl(t === 'max' ? 'btn-gift-pts-max' : '', 'BUTTON');
    b.dataset.giftPts = t;
    return b;
  });

  const groups = {
    '[data-social-tab]': subTabBtns,
    '[data-mail-box]': mailBoxBtns,
    '[data-gift-cat]': giftTabBtns,
    '[data-gift-pts]': pointsChips,
  };

  const prevDoc = globalThis.document;
  const prevFetch = globalThis.fetch;
  globalThis.document = {
    hidden: false,
    get activeElement() { return activeElement; },
    getElementById(id) { return byId.get(id) ?? makeEl(id, id.includes('canvas') || id.includes('cat') ? 'CANVAS' : 'DIV'); },
    querySelectorAll(sel) { return groups[sel] || []; },
    createElement(tag) { return makeEl('', tag); },
    createElementNS(_ns, tag) { return makeEl('', tag); },
    addEventListener(ev, fn) {
      if (!docListeners.has(ev)) docListeners.set(ev, []);
      docListeners.get(ev).push(fn);
    },
  };

  const calls = [];
  let fetchHandler = async () => jsonResp(200, {});
  globalThis.fetch = (url, opts) => {
    calls.push({ url, opts });
    return fetchHandler(url, opts);
  };

  const unreadEvents = [];
  let profileRefreshes = 0;
  const ctrl = createSocialController({
    onProfileRefresh: async () => { profileRefreshes += 1; },
    onUnreadChange: (n) => { unreadEvents.push(n); },
    onOpenSync: () => {},
  });

  const catalog = {
    house_tiers: [{ tier: 0, name: 'Cozy Studio', capacity: 4, floor_cols: 6, floor_rows: 3, wall_slots: 4, cost: 0 }],
    wall_themes: [{ id: 'cream', name: 'Cream', cost: 0, primary: '#fff', secondary: '#eee' }],
    floor_themes: [{ id: 'oak', name: 'Oak', cost: 0, primary: '#d7a', secondary: '#c69' }],
    decor_items: [{ id: 'plant', name: 'Monstera Plant', zone: 'floor', cost: 80 }],
    accessories: [],
  };
  const profileA = { player_id: 'aaaa1111', is_synced: true, points: 120, active_cat_id: 'mochi', cats: [{ cat_id: 'mochi' }], social_unread: 0 };
  const profileB = { player_id: 'bbbb2222', is_synced: true, points: 500, active_cat_id: 'mochi', cats: [{ cat_id: 'mochi' }], social_unread: 0 };

  function allText(el) {
    if (typeof el === 'string') return el;
    return [el.textContent, ...(el.children || []).map(allText)].filter(Boolean).join(' ');
  }
  function findButtons(el, pred) {
    const out = [];
    const walk = (n) => {
      if (n.tagName === 'BUTTON' && pred(n)) out.push(n);
      for (const ch of n.children || []) walk(ch);
    };
    walk(el);
    return out;
  }

  return {
    ctrl,
    byId,
    subTabBtns,
    mailBoxBtns,
    giftTabBtns,
    pointsChips,
    calls,
    unreadEvents,
    get profileRefreshes() { return profileRefreshes; },
    get activeElement() { return activeElement; },
    catalog,
    profileA,
    profileB,
    allText,
    findButtons,
    setFetch(fn) { fetchHandler = fn; },
    cleanup() {
      ctrl.hide();
      globalThis.document = prevDoc;
      globalThis.fetch = prevFetch;
    },
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

const sampleVisit = (overrides = {}) => ({
  friend: { player_id: 'ffff9999', tag: 'ffff', nickname: 'Mittens', active_cat_id: 'mochi', best_wpm: 60, relation: 'friend' },
  house_tier: 0,
  wall_theme: 'cream',
  floor_theme: 'oak',
  placements: [],
  cats: [{ cat_id: 'mochi', hat_id: null, necklace_id: null }],
  unowned_decor: ['plant'],
  unowned_walls: [],
  unowned_floors: [],
  unowned_accessories: [],
  points_gifted_today: 0,
  points_daily_limit: 675,
  points_remaining_today: 675,
  can_gift: true,
  sender_runs: 10,
  gift_min_runs: 5,
  ...overrides,
});

test('sendVisitPayload survives leaving visit mid-flight and preserves 409 error on reload', async () => {
  const h = createSocialHarness();
  try {
    const sendDef = deferred();
    const visitReloads = [];
    let sendCount = 0;
    h.setFetch((url, opts) => {
      if (url === '/api/social/overview') return Promise.resolve(jsonResp(200, { friends: [sampleVisit().friend], incoming: [], outgoing: [], unread_mail: 0, social_unread: 0 }));
      if (url.startsWith('/api/social/players')) return Promise.resolve(jsonResp(200, { players: [] }));
      if (url === '/api/social/visit/ffff9999') { visitReloads.push(url); return Promise.resolve(jsonResp(200, sampleVisit())); }
      if (url === '/api/social/visit/ffff9999/send' && opts?.method === 'POST') {
        sendCount += 1;
        return sendCount === 1 ? sendDef.promise : Promise.resolve(jsonResp(409, { error: 'friend already owns this item' }));
      }
      return Promise.resolve(jsonResp(200, {}));
    });

    h.ctrl.setData(h.catalog, h.profileA);
    h.ctrl.show();
    await flush();

    // Open visit, start sending note, leave before POST resolves
    h.findButtons(h.byId.get('social-friends-list'), (b) => b.textContent === 'visit')[0].click();
    await flush();
    const reloadsBefore = visitReloads.length;
    h.byId.get('visit-note-input').value = 'hello!';
    h.byId.get('btn-visit-send-note').click();
    h.byId.get('btn-visit-back').click();
    sendDef.resolve(jsonResp(200, { mail_id: 1, sender_points: 120, points_gifted_today: 0, points_remaining_today: 675, expires_at: 999 }));
    await flush();
    await flush();

    assert.equal(h.byId.get('social-error').hidden, true, `unexpected error: ${h.byId.get('social-error').textContent}`);
    assert.equal(h.byId.get('social-hub-view').hidden, false, 'should stay on hub after leaving mid-flight');
    assert.equal(visitReloads.length, reloadsBefore, 'should not reload exited visit');

    // Re-open visit, check points max chip reflects min(rem, balance) = 120 max (#6)
    h.findButtons(h.byId.get('social-friends-list'), (b) => b.textContent === 'visit')[0].click();
    await flush();
    h.giftTabBtns.find((b) => b.dataset.giftCat === 'points').click();
    assert.equal(h.byId.get('btn-gift-pts-max').textContent, '120 max');

    // Switch to decor, select plant (retaining focus #8), send and receive 409 (error kept #2)
    h.giftTabBtns.find((b) => b.dataset.giftCat === 'decor').click();
    const card = h.findButtons(h.byId.get('visit-gift-grid'), () => true)[0];
    card.focus();
    card.click();
    assert.equal(h.activeElement, card, 'selecting gift card must retain keyboard focus');
    h.byId.get('btn-visit-gift-send').click();
    await flush();
    await flush();
    assert.equal(h.byId.get('social-error').hidden, false, '409 error must stay visible after reload');
    assert.equal(h.byId.get('social-error').textContent, 'friend already owns this item');
  } finally {
    h.cleanup();
  }
});

test('mail switch clears stale folder, unread race stays cleared, and account switch invalidates inflight mail/read', async () => {
  const h = createSocialHarness();
  try {
    const sentDef = deferred();
    const readDef = deferred();
    const ovDef = deferred();
    const inboxItem = {
      id: 1, other_player_id: 'ffff9999', other_tag: 'ffff', other_nickname: 'Mittens',
      other_cat_id: 'mochi', gift_kind: 'points', gift_id: null, gift_points: 50,
      message: 'hi', read_at: null, created_at: 100, expires_at: 100 + 259_200, is_friend: true,
    };
    let ovCalls = 0;
    h.setFetch((url, opts) => {
      if (url === '/api/social/overview') {
        ovCalls += 1;
        return ovCalls === 1 ? ovDef.promise : Promise.resolve(jsonResp(200, { friends: [], incoming: [], outgoing: [], unread_mail: 3, social_unread: 3 }));
      }
      if (url.startsWith('/api/social/players')) return Promise.resolve(jsonResp(200, { players: [] }));
      if (url === '/api/social/mail?box=inbox') return Promise.resolve(jsonResp(200, { now: 120, box: 'inbox', items: [inboxItem], unread_mail: 1 }));
      if (url === '/api/social/mail?box=sent') return sentDef.promise;
      if (url === '/api/social/mail/read' && opts?.method === 'POST') return readDef.promise;
      return Promise.resolve(jsonResp(200, {}));
    });

    h.ctrl.setData(h.catalog, h.profileA);
    h.ctrl.show();
    // Open Paw Mail inbox while initial overview is still in flight
    h.subTabBtns.find((b) => b.dataset.socialTab === 'mail').click();
    await flush();
    assert.ok(h.allText(h.byId.get('social-mail-list')).includes('From'));
    const mailHead = h.byId.get('social-mail-list').children[0].children[0];
    assert.equal(mailHead.children[0].className, 'mail-card-left');
    assert.ok(mailHead.children[0].children.some((c) => c.tagName === 'BUTTON' && c.textContent === 'visit'),
      'visit button should sit inside .mail-card-left beside friend details');
    assert.equal(mailHead.children[1].children.some((c) => c.tagName === 'BUTTON' && c.textContent === 'visit'), false,
      'visit button should not sit inside right-hand .mail-card-meta');
    assert.equal(mailHead.children[1].children[0].className, 'mail-expiry-pill');
    assert.equal(mailHead.children[1].children[1]?.textContent, 'delete now');

    // Switching to sent immediately must NOT relabel inbox item as "To" (#3), and locks body height to avoid collapse glitch
    const mailBody = h.byId.get('social-mail-body');
    let mockMailH = 240;
    mailBody.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: mailBody.style.height && mailBody.style.height !== 'auto' ? parseFloat(mailBody.style.height) : mockMailH });
    Object.defineProperty(mailBody, 'offsetHeight', { get: () => mockMailH, configurable: true });
    h.mailBoxBtns.find((b) => b.dataset.mailBox === 'sent').click();
    assert.equal(h.byId.get('social-mail-list').children.length, 0);
    assert.equal(mailBody.style.height, '240px', 'mail body height must stay locked while loading');
    assert.equal(mailBody.classList.contains('is-switching'), true);

    // Finish mail/read first, THEN resolve the older overview with stale unread_mail: 1 (#5)
    readDef.resolve(jsonResp(200, { unread_mail: 0, social_unread: 0 }));
    await flush();
    ovDef.resolve(jsonResp(200, { friends: [], incoming: [], outgoing: [], unread_mail: 1, social_unread: 1 }));
    await flush();
    assert.equal(h.unreadEvents.at(-1), 0, 'stale overview must not overwrite read unread count');
    assert.equal(h.byId.get('btn-social-tab-mail').textContent, 'paw mail');

    // Switch to account B while sentDef is still pending; stale sentDef must not render (#4)
    h.byId.get('visit-note-input').value = 'secret draft';
    h.ctrl.setData(h.catalog, h.profileB);
    assert.equal(mailBody.style.height, '', 'mail body height lock must reset on account switch');
    assert.equal(h.byId.get('visit-note-input').value, '', 'draft note must clear on account switch');
    sentDef.resolve(jsonResp(200, { now: 120, box: 'sent', items: [inboxItem], unread_mail: 0 }));
    await flush();
    assert.equal(h.unreadEvents.at(-1), 3, 'account B overview should set badge to 3');

    // Open mail on account B, test delete button 2-click confirm, and switch to sent 240px -> 100px
    mockMailH = 240;
    const sentB = deferred();
    const deletedIds = [];
    h.setFetch((url, opts) => {
      if (url === '/api/social/mail?box=inbox') return Promise.resolve(jsonResp(200, { now: 120, box: 'inbox', items: [inboxItem], unread_mail: 0 }));
      if (url === '/api/social/mail/delete' && opts?.method === 'POST') {
        deletedIds.push(JSON.parse(opts.body).id);
        return Promise.resolve(jsonResp(200, { ok: true, social_unread: 0 }));
      }
      if (url === '/api/social/mail?box=sent') return sentB.promise;
      return Promise.resolve(jsonResp(200, {}));
    });
    h.subTabBtns.find((b) => b.dataset.socialTab === 'mail').click();
    await flush();
    const delBtn = h.findButtons(h.byId.get('social-mail-list'), (b) => b.textContent === 'delete now')[0];
    delBtn.focus();
    delBtn.click();
    assert.equal(delBtn.textContent, 'confirm?');
    assert.equal(h.activeElement, delBtn);
    delBtn.click();
    await flush();
    assert.deepEqual(deletedIds, [1]);
    assert.equal(h.byId.get('social-mail-list').children.length, 0);

    mockMailH = 240;
    h.mailBoxBtns.find((b) => b.dataset.mailBox === 'sent').click();
    assert.equal(mailBody.style.height, '240px');
    mockMailH = 100;
    sentB.resolve(jsonResp(200, { now: 120, box: 'sent', items: [], unread_mail: 0 }));
    await flush();
    assert.equal(mailBody.style.height, '100px');
    assert.equal(mailBody.classList.contains('is-switching'), false);
  } finally {
    h.cleanup();
  }
});

test('actFriend deduplicates double-click and remove confirm keeps keyboard focus', async () => {
  const h = createSocialHarness();
  try {
    const acceptDef = deferred();
    const acceptCalls = [];
    const friend = sampleVisit().friend;
    const incoming = { ...friend, player_id: 'cccc3333', tag: 'cccc', nickname: 'Nori', relation: 'incoming' };
    h.setFetch((url, opts) => {
      if (url === '/api/social/overview') return Promise.resolve(jsonResp(200, { friends: [friend], incoming: [incoming], outgoing: [], unread_mail: 0, social_unread: 1 }));
      if (url.startsWith('/api/social/players')) return Promise.resolve(jsonResp(200, { players: [] }));
      if (url === '/api/social/friends/accept' && opts?.method === 'POST') {
        acceptCalls.push(url);
        return acceptDef.promise;
      }
      return Promise.resolve(jsonResp(200, { ok: true }));
    });

    h.ctrl.setData(h.catalog, h.profileA);
    h.ctrl.show();
    await flush();

    // Double-click accept (#7)
    const acceptBtn = h.findButtons(h.byId.get('social-incoming-list'), (b) => b.textContent === 'accept')[0];
    acceptBtn.click();
    acceptBtn.click();
    assert.equal(acceptCalls.length, 1, 'double-clicking accept must send only one request');
    acceptDef.resolve(jsonResp(200, { status: 'accepted' }));
    await flush();

    // Remove button first click flips to confirm? in place keeping focus (#8)
    const removeBtn = h.findButtons(h.byId.get('social-friends-list'), (b) => b.textContent === 'remove')[0];
    removeBtn.focus();
    removeBtn.click();
    assert.equal(removeBtn.textContent, 'confirm?');
    assert.equal(h.activeElement, removeBtn, 'remove -> confirm? must retain focus');
  } finally {
    h.cleanup();
  }
});

test('drawThemePattern, createThemeSwatch, and createDecorPreview render all 12 walls and 12 floors cleanly', () => {
  const prevDoc = globalThis.document;
  let fillCount = 0;
  let colors = new Set();
  globalThis.document = {
    createElement(tag) {
      const attrs = new Map();
      return {
        tagName: tag.toUpperCase(),
        width: 0,
        height: 0,
        className: '',
        setAttribute(k, v) { attrs.set(k, String(v)); },
        getAttribute(k) { return attrs.get(k) ?? ''; },
        getContext() {
          const ctx = {
            imageSmoothingEnabled: true,
            fillStyle: '',
            save() {},
            restore() {},
            translate() {},
            fillRect() {
              fillCount += 1;
              if (ctx.fillStyle) colors.add(ctx.fillStyle);
            },
          };
          return ctx;
        },
      };
    },
  };
  try {
    const walls = [
      'cream', 'matcha', 'brick', 'sakura', 'sky', 'lavender', 'bamboo', 'midnight', 'sunset', 'library',
      'snowfall', 'gingerbread',
    ];
    const floors = [
      'oak', 'pine', 'tatami', 'walnut', 'checkered', 'herringbone', 'terracotta', 'stone', 'plush', 'marble',
      'snowdrift', 'peppermint',
    ];
    for (const [kind, ids] of [['wall', walls], ['floor', floors]]) {
      for (const id of ids) {
        const theme = { id, primary: '#aaa', secondary: '#555' };
        fillCount = 0;
        colors = new Set();
        const sw = createThemeSwatch(kind, theme, 'theme-swatch', 24, 18);
        assert.equal(sw.tagName, 'CANVAS');
        assert.equal(sw.width, 24);
        assert.equal(sw.height, 18);
        assert.equal(sw.getAttribute('aria-hidden'), 'true');
        assert.ok(fillCount > 1, `${kind}:${id} swatch must draw a pattern`);

        fillCount = 0;
        colors = new Set();
        drawThemePattern(sw.getContext('2d'), kind, theme, 0, 0, 360, 78, 0.5);
        assert.ok(fillCount > 1, `${kind}:${id} room backdrop must draw a pattern`);
        if (['snowfall', 'gingerbread', 'snowdrift', 'peppermint'].includes(id)) {
          assert.ok(colors.size >= 3, `Christmas theme ${kind}:${id} must draw a rich multi-color pixel pattern, not fallback stripes`);
        }
      }
    }
    const fallback = createThemeSwatch('wall', null);
    assert.equal(fallback.tagName, 'CANVAS');

    fillCount = 0;
    const dec = createDecorPreview('plant', 'decor-preview-canvas');
    assert.equal(dec.tagName, 'CANVAS');
    assert.equal(dec.width, 36);
    assert.equal(dec.height, 30);
    assert.equal(dec.className, 'decor-preview-canvas');
    assert.equal(dec.getAttribute('aria-hidden'), 'true');
    assert.ok(fillCount > 1, 'decor preview must draw furniture');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('Paw Mail renders visual previews for all gift kinds and visit shop uses canvas theme swatches', async () => {
  const h = createSocialHarness();
  try {
    const catalog = {
      ...h.catalog,
      wall_themes: [...h.catalog.wall_themes, { id: 'brick', name: 'Warm Brick', cost: 150, primary: '#b86b52', secondary: '#d9c5b2' }],
      floor_themes: [...h.catalog.floor_themes, { id: 'marble', name: 'Cream Marble', cost: 280, primary: '#f2efe9', secondary: '#d4cfc5' }],
      accessories: [{ id: 'beanie', name: 'Cozy Beanie', slot: 'hat', cost: 100 }],
    };
    const base = {
      other_player_id: 'ffff9999', other_tag: 'ffff', other_nickname: 'Mittens',
      other_cat_id: 'mochi', message: '', read_at: 110, created_at: 100, expires_at: 100 + 259_200, is_friend: true,
    };
    const items = [
      { ...base, id: 1, gift_kind: 'item', gift_id: 'plant', gift_points: null },
      { ...base, id: 2, gift_kind: 'wall', gift_id: 'brick', gift_points: null },
      { ...base, id: 3, gift_kind: 'floor', gift_id: 'marble', gift_points: null },
      { ...base, id: 4, gift_kind: 'accessory', gift_id: 'beanie', gift_points: null },
      { ...base, id: 5, gift_kind: 'points', gift_id: null, gift_points: 200 },
      { ...base, id: 6, gift_kind: null, gift_id: null, gift_points: null, message: 'plain note' },
    ];
    h.setFetch((url) => {
      if (url === '/api/social/overview') return Promise.resolve(jsonResp(200, { friends: [sampleVisit().friend], incoming: [], outgoing: [], unread_mail: 0, social_unread: 0 }));
      if (url.startsWith('/api/social/players')) return Promise.resolve(jsonResp(200, { players: [] }));
      if (url === '/api/social/mail?box=inbox') return Promise.resolve(jsonResp(200, { now: 120, box: 'inbox', items, unread_mail: 0 }));
      if (url === '/api/social/visit/ffff9999') return Promise.resolve(jsonResp(200, sampleVisit({ unowned_walls: ['brick'] })));
      return Promise.resolve(jsonResp(200, {}));
    });

    h.ctrl.setData(catalog, h.profileA);
    h.ctrl.show();
    h.subTabBtns.find((b) => b.dataset.socialTab === 'mail').click();
    await flush();

    const walk = (n, out = []) => {
      if (!n || typeof n !== 'object') return out;
      out.push(n);
      for (const c of n.children || []) walk(c, out);
      return out;
    };
    const cards = h.byId.get('social-mail-list').children;
    assert.equal(cards.length, 6);
    const badgeOf = (i) => walk(cards[i]).find((n) => n.classList?.contains('mail-gift-badge'));

    assert.equal(walk(badgeOf(0)).some((n) => n.tagName === 'CANVAS' && n.classList.contains('mail-gift-preview')), true);
    assert.equal(walk(badgeOf(1)).some((n) => n.tagName === 'CANVAS' && n.classList.contains('mail-gift-swatch')), true);
    assert.equal(walk(badgeOf(2)).some((n) => n.tagName === 'CANVAS' && n.classList.contains('mail-gift-swatch')), true);
    assert.equal(walk(badgeOf(3)).some((n) => n.tagName === 'CANVAS' && n.classList.contains('mail-gift-acc')), true);
    const coin = walk(badgeOf(4)).find((n) => n.classList?.contains('mail-gift-coin'));
    assert.ok(coin && walk(coin).some((n) => n.tagName === 'SVG'), 'points gift must render coin icon frame');
    assert.equal(badgeOf(5), undefined, 'plain note must not render gift badge');

    h.subTabBtns.find((b) => b.dataset.socialTab === 'friends').click();
    await flush();
    h.findButtons(h.byId.get('social-friends-list'), (b) => b.textContent === 'visit')[0].click();
    await flush();
    h.giftTabBtns.find((b) => b.dataset.giftCat === 'walls').click();
    const wallCard = h.findButtons(h.byId.get('visit-gift-grid'), () => true)[0];
    assert.equal(walk(wallCard).some((n) => n.tagName === 'CANVAS' && n.classList.contains('social-theme-swatch')), true);
  } finally {
    h.cleanup();
  }
});

test('visit gift panel segregates not-yet owned (top) and owned (bottom) and lets owned decor be gifted again', async () => {
  const h = createSocialHarness();
  try {
    const catalog = {
      house_tiers: [{ tier: 0, name: 'Cozy Studio', capacity: 4, floor_cols: 6, floor_rows: 3, wall_slots: 4, cost: 0 }],
      wall_themes: [
        { id: 'cream', name: 'Cream', cost: 0, primary: '#fff', secondary: '#eee' },
        { id: 'brick', name: 'Warm Brick', cost: 150, primary: '#b86', secondary: '#d9c' },
        { id: 'sakura', name: 'Sakura Stripes', cost: 160, primary: '#f9e', secondary: '#f0c' },
      ],
      floor_themes: [{ id: 'oak', name: 'Oak', cost: 0, primary: '#d7a', secondary: '#c69' }],
      decor_items: [
        { id: 'plant', name: 'Monstera Plant', zone: 'floor', cost: 80 },
        { id: 'cushion', name: 'Cozy Cushion', zone: 'floor', cost: 60 },
      ],
      accessories: [
        { id: 'beanie', name: 'Cozy Beanie', slot: 'hat', cost: 80, exclusive: false },
        { id: 'beret', name: 'Cafe Beret', slot: 'hat', cost: 100, exclusive: false },
      ],
    };
    const sentPayloads = [];
    h.setFetch((url, opts) => {
      if (url === '/api/social/overview') return Promise.resolve(jsonResp(200, { friends: [sampleVisit().friend], incoming: [], outgoing: [], unread_mail: 0, social_unread: 0 }));
      if (url.startsWith('/api/social/players')) return Promise.resolve(jsonResp(200, { players: [] }));
      if (url === '/api/social/visit/ffff9999') {
        return Promise.resolve(jsonResp(200, sampleVisit({
          unowned_decor: ['plant'],
          owned_decor: { cushion: 2 },
          unowned_walls: ['brick'],
          unowned_accessories: ['beanie'],
        })));
      }
      if (url === '/api/social/visit/ffff9999/send' && opts?.method === 'POST') {
        sentPayloads.push(JSON.parse(opts.body));
        return Promise.resolve(jsonResp(200, { mail_id: 9, sender_points: 440, points_gifted_today: 0, points_remaining_today: 675, expires_at: 999 }));
      }
      return Promise.resolve(jsonResp(200, {}));
    });

    h.ctrl.setData(catalog, h.profileB);
    h.ctrl.show();
    await flush();
    h.findButtons(h.byId.get('social-friends-list'), (b) => b.textContent === 'visit')[0].click();
    await flush();

    // Decor tab: top section 'not-yet owned (1)' has Monstera Plant, bottom section 'owned (1)' has Cozy Cushion (owns ×2) and IS selectable
    const grid = h.byId.get('visit-gift-grid');
    const heads = grid.children.filter((el) => el.classList.contains('visit-gift-section-head'));
    assert.equal(heads.length, 2);
    assert.match(h.allText(heads[0]), /not-yet owned \(1\)/i);
    assert.match(h.allText(heads[1]), /owned \(1\)/i);

    const decorBtns = h.findButtons(grid, () => true);
    assert.equal(decorBtns.length, 2);
    assert.equal(decorBtns[0].dataset.giftKey, 'item:plant');
    assert.equal(decorBtns[0].disabled, false);
    assert.equal(decorBtns[1].dataset.giftKey, 'item:cushion');
    assert.equal(decorBtns[1].disabled, false);
    assert.ok(h.allText(decorBtns[1]).includes('owns ×2'));

    // Clicking owned decor item selects and sends it cleanly
    decorBtns[1].click();
    assert.equal(h.byId.get('visit-gift-bar').hidden, false);
    assert.ok(h.byId.get('visit-gift-bar-name').textContent.includes('Cozy Cushion'));
    h.byId.get('btn-visit-gift-send').click();
    await flush();
    await flush();
    assert.deepEqual(sentPayloads[0], { gift_kind: 'item', gift_id: 'cushion' });

    // Walls tab: shows Warm Brick in not-yet owned (clickable) and Sakura Stripes in owned (disabled, marked owned)
    h.giftTabBtns.find((b) => b.dataset.giftCat === 'walls').click();
    const wallBtns = h.findButtons(grid, () => true);
    assert.equal(wallBtns.length, 2);
    assert.equal(wallBtns[0].dataset.giftKey, 'wall:brick');
    assert.equal(wallBtns[0].disabled, false);
    assert.equal(wallBtns[1].dataset.giftKey, 'wall:sakura');
    assert.equal(wallBtns[1].disabled, true);
    assert.ok(h.allText(wallBtns[1]).includes('owned'));
  } finally {
    h.cleanup();
  }
});

test('visit gift panel segregates event accessories and decor into their own event section and hides retired events', async () => {
  const h = createSocialHarness();
  try {
    const baseCatalog = {
      events: [{ id: 'xmas-2026', active: true, season_label: 'Christmas 2026' }],
      house_tiers: [{ tier: 0, name: 'Cozy Studio', capacity: 4, floor_cols: 6, floor_rows: 3, wall_slots: 4, cost: 0 }],
      wall_themes: [{ id: 'cream', name: 'Cream', cost: 0, primary: '#fff', secondary: '#eee' }],
      floor_themes: [{ id: 'oak', name: 'Oak', cost: 0, primary: '#d7a', secondary: '#c69' }],
      decor_items: [
        { id: 'plant', name: 'Monstera Plant', zone: 'floor', cost: 80 },
        { id: 'reindeer', name: 'Reindeer', zone: 'floor', cost: 350, span_x: 2, event_id: 'xmas-2026' },
      ],
      accessories: [
        { id: 'beanie', name: 'Cozy Beanie', slot: 'hat', cost: 80, exclusive: false },
        { id: 'beret', name: 'Cafe Beret', slot: 'hat', cost: 100, exclusive: false },
        { id: 'santa_hat', name: 'Santa Hat', slot: 'hat', cost: 180, exclusive: false, event_id: 'xmas-2026' },
        { id: 'santa_beard', name: 'Santa Beard', slot: 'necklace', cost: 150, exclusive: false, event_id: 'xmas-2026' },
      ],
    };
    const sentPayloads = [];
    h.setFetch((url, opts) => {
      if (url === '/api/social/overview') return Promise.resolve(jsonResp(200, { friends: [sampleVisit().friend], incoming: [], outgoing: [], unread_mail: 0, social_unread: 0 }));
      if (url.startsWith('/api/social/players')) return Promise.resolve(jsonResp(200, { players: [] }));
      if (url === '/api/social/visit/ffff9999') {
        return Promise.resolve(jsonResp(200, sampleVisit({
          unowned_decor: ['plant', 'reindeer'],
          owned_decor: {},
          unowned_accessories: ['beanie', 'santa_hat'],
        })));
      }
      if (url === '/api/social/visit/ffff9999/send' && opts?.method === 'POST') {
        sentPayloads.push(JSON.parse(opts.body));
        return Promise.resolve(jsonResp(200, { mail_id: 10, sender_points: 320, points_gifted_today: 0, points_remaining_today: 675, expires_at: 999 }));
      }
      return Promise.resolve(jsonResp(200, {}));
    });

    h.ctrl.setData(baseCatalog, h.profileB);
    h.ctrl.show();
    await flush();
    h.findButtons(h.byId.get('social-friends-list'), (b) => b.textContent === 'visit')[0].click();
    await flush();

    // Decor tab: plant in not-yet owned, reindeer separated into event decor section
    const grid = h.byId.get('visit-gift-grid');
    let heads = grid.children.filter((el) => el.classList.contains('visit-gift-section-head'));
    assert.equal(heads.length, 2);
    assert.match(h.allText(heads[0]), /not-yet owned \(1\)/i);
    assert.match(h.allText(heads[1]), /event decor \(1\)/i);
    assert.ok(h.allText(heads[1]).includes('Christmas 2026'));

    // Accessories tab: beanie in not-yet owned, beret in owned, santa_hat (giftable) + santa_beard (owned) in event accessories
    h.giftTabBtns.find((b) => b.dataset.giftCat === 'accessories').click();
    heads = grid.children.filter((el) => el.classList.contains('visit-gift-section-head'));
    assert.equal(heads.length, 3);
    assert.match(h.allText(heads[0]), /not-yet owned \(1\)/i);
    assert.match(h.allText(heads[1]), /owned \(1\)/i);
    assert.match(h.allText(heads[2]), /event accessories \(2\)/i);
    assert.ok(h.allText(heads[2]).includes('Christmas 2026'));

    const accBtns = h.findButtons(grid, () => true);
    assert.deepEqual(accBtns.map((b) => b.dataset.giftKey), [
      'accessory:beanie',
      'accessory:beret',
      'accessory:santa_hat',
      'accessory:santa_beard',
    ]);
    assert.equal(accBtns[2].classList.contains('shop-card-event'), true);
    assert.equal(accBtns[2].disabled, false);
    assert.equal(accBtns[3].classList.contains('shop-card-event'), true);
    assert.equal(accBtns[3].disabled, true);

    // Selecting and sending Santa Hat works cleanly
    accBtns[2].click();
    h.byId.get('btn-visit-gift-send').click();
    await flush();
    await flush();
    assert.deepEqual(sentPayloads[0], { gift_kind: 'accessory', gift_id: 'santa_hat' });

    // Inactive event hides the entire event section and its items
    h.ctrl.setData({ ...baseCatalog, events: [{ id: 'xmas-2026', active: false, season_label: 'Christmas 2026' }] }, h.profileB);
    heads = grid.children.filter((el) => el.classList.contains('visit-gift-section-head'));
    assert.equal(heads.length, 2);
    assert.ok(!heads.some((el) => /event/i.test(h.allText(el))));
    const retiredKeys = h.findButtons(grid, () => true).map((b) => b.dataset.giftKey);
    assert.deepEqual(retiredKeys, ['accessory:beanie', 'accessory:beret']);
  } finally {
    h.cleanup();
  }
});
