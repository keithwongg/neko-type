import test from 'node:test';
import assert from 'node:assert/strict';

function makeMockEl(id = '', tagName = 'DIV') {
  const classes = new Set();
  const attrs = new Map();
  const el = {
    id,
    tagName: tagName.toUpperCase(),
    hidden: false,
    textContent: '',
    innerHTML: '',
    dataset: {},
    style: {},
    children: [],
    get childElementCount() { return this.children.length; },
    get lastElementChild() { return this.children[this.children.length - 1] || null; },
    get className() { return [...classes].join(' '); },
    set className(v) {
      classes.clear();
      for (const c of String(v || '').split(/\s+/).filter(Boolean)) classes.add(c);
    },
    classList: {
      add(...cs) { for (const c of cs) classes.add(c); },
      remove(...cs) { for (const c of cs) classes.delete(c); },
      toggle(c, force) {
        if (force === undefined) {
          if (classes.has(c)) classes.delete(c);
          else classes.add(c);
        } else if (force) classes.add(c);
        else classes.delete(c);
      },
      contains(c) { return classes.has(c); },
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    replaceChildren(...xs) { this.children = []; this.append(...xs); },
    append(...xs) {
      for (const x of xs) {
        if (x && x._isFrag) this.children.push(...x.children);
        else if (x) this.children.push(x);
      }
    },
    appendChild(x) { this.append(x); return x; },
    remove() {},
    addEventListener() {},
    getBoundingClientRect() { return { left: 0, right: 8, top: 0, bottom: 16, width: 0, height: 16 }; },
    offsetTop: 0,
    offsetLeft: 0,
    offsetWidth: 8,
  };
  return el;
}

function makeMockCanvas() {
  let fillCalls = 0;
  const fills = [];
  const ctx = {
    imageSmoothingEnabled: false,
    fillStyle: '',
    globalAlpha: 1,
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
    clearRect() { fills.length = 0; },
    fillRect(x, y, w, h) { fillCalls += 1; fills.push(`${ctx.fillStyle}@${x},${y},${w},${h}`); },
    drawImage() { fillCalls += 1; },
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData() { fillCalls += 1; },
  };
  return {
    width: 0,
    height: 0,
    getContext: () => ctx,
    ctx,
    fills,
    getFillCalls: () => fillCalls,
  };
}

function installMockDom() {
  globalThis.window = {
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
  };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  globalThis.getComputedStyle = () => ({ lineHeight: '36px' });
  globalThis.document = {
    hidden: false,
    body: makeMockEl('body'),
    addEventListener() {},
    createElement: (tag) => (tag === 'canvas' ? makeMockCanvas() : makeMockEl('', tag)),
    createElementNS: (_ns, tag) => makeMockEl('', tag),
    createDocumentFragment: () => ({ _isFrag: true, children: [], appendChild(x) { this.children.push(x); return x; } }),
  };
}

test('weapons.js exports drawWeapon for sword and katana only (no WEAPONS picker)', async () => {
  const fs = await import('node:fs');
  const mod = await import('../static/js/weapons.js');
  const { drawWeapon } = mod;
  assert.equal(typeof drawWeapon, 'function');
  assert.equal('WEAPONS' in mod, false, 'WEAPONS picker list should be removed');
  assert.equal('renderWeaponPreview' in mod, false, 'renderWeaponPreview should be removed');
  assert.equal('weaponLabel' in mod, false, 'weaponLabel should be removed');

  const swordCv = makeMockCanvas();
  drawWeapon(swordCv.ctx, 'sword', { x: 10, y: 10 });
  assert.ok(swordCv.getFillCalls() > 8, 'sword sprite draws pixels');

  const katanaCv = makeMockCanvas();
  drawWeapon(katanaCv.ctx, 'katana', { x: 10, y: 10, flipX: true, angle: 0.4, aura: 'iai', animTime: 1.2 });
  assert.ok(katanaCv.getFillCalls() > 8, 'katana sprite draws pixels for Souls-like');
  assert.notDeepEqual(katanaCv.fills, swordCv.fills);

  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  for (const forbidden of ['entry-weapon-row', 'wait-weapon-row', 'train-weapon-grid', '4 weapons', 'Sword, Bow, Katana']) {
    assert.equal(html.includes(forbidden), false, `index.html should not contain "${forbidden}"`);
  }
});

test('PIXEL_FONT covers every glyph used in pure-sword duel floating combat text', async () => {
  installMockDom();
  const { PIXEL_FONT } = await import('../static/js/duel-arena.js');
  for (const ch of '-+012345!CRITKOLASH ') {
    assert.ok(PIXEL_FONT[ch], `PIXEL_FONT missing glyph for "${ch}"`);
  }
});

test('drawDuelFrame renders pure-sword clash, slash, and CRIT/KO without throwing', async () => {
  installMockDom();
  const { hydrateCatalogCats } = await import('../static/js/cat-sprites.js');
  const { drawDuelFrame } = await import('../static/js/duel-arena.js');
  hydrateCatalogCats([
    { id: 'mochi', name: 'Mochi', palette: { o: '#111', f: '#e89c52', s: '#b86', b: '#fff', e: '#f99', k: '#111', w: '#fff' }, trail: ['#f44', '#fa0', '#ff0'] },
    { id: 'midnight', name: 'Midnight', palette: { o: '#111', f: '#333', s: '#111', b: '#666', e: '#f99', k: '#ff0', w: '#fff' }, trail: ['#44f', '#88f', '#ccf'] },
  ]);

  const cases = [
    { type: 'clash', attackKind: 'clash', damage: 0 },
    { type: 'hit', attackKind: 'slash', damage: 1, crit: false },
    { type: 'hit', attackKind: 'slash', damage: 2, crit: true, ko: true },
  ];

  const cv = makeMockCanvas();
  for (const c of cases) {
    for (const side of ['left', 'right']) {
      for (const t of [0.05, 0.36, 0.65, 1.2]) {
        const before = cv.getFillCalls();
        drawDuelFrame(cv.ctx, {
          animTime: 2.0 + t,
          left: { id: 'p1', cat_id: 'mochi', hp: 4, max_hp: 5 },
          right: { id: 'p2', cat_id: 'midnight', hp: c.ko && side === 'left' ? 0 : 4, max_hp: 5 },
          racing: false,
          action: { ...c, attackerSide: c.attackKind === 'clash' ? null : side, t },
          sparks: [],
        });
        assert.ok(cv.getFillCalls() > before, `${c.attackKind}/${side}/t=${t} should paint`);
      }
    }
  }
});

test('createDuelArena renders 5/5 HP and handles slash, CRIT, clash, and KO banners cleanly', async () => {
  installMockDom();
  const { createDuelArena } = await import('../static/js/duel-arena.js');
  const cv = makeMockCanvas();
  const hud = {
    leftNameEl: makeMockEl('ln'),
    leftHpEl: makeMockEl('lh'),
    leftHpBarEl: makeMockEl('lhb'),
    leftProgEl: makeMockEl('lp'),
    leftStatusEl: makeMockEl('ls'),
    rightNameEl: makeMockEl('rn'),
    rightHpEl: makeMockEl('rh'),
    rightHpBarEl: makeMockEl('rhb'),
    rightProgEl: makeMockEl('rp'),
    rightStatusEl: makeMockEl('rs'),
    roundBadgeEl: makeMockEl('rb'),
    bannerEl: makeMockEl('bn'),
  };
  const arena = createDuelArena(cv, hud);
  assert.equal(arena.triggerParryQte, undefined, 'triggerParryQte should be removed');

  arena.setState({
    racers: [
      { id: 'p1', name: 'Host', cat_id: 'mochi', hp: 5, max_hp: 5, chars: 40 },
      { id: 'p2', name: 'Bot', cat_id: 'midnight', hp: 5, max_hp: 5, chars: 40 },
    ],
    youId: 'p3',
    racing: true,
    round: 1,
    maxChars: 80,
  });
  assert.equal(hud.leftNameEl.textContent, 'Host');
  assert.equal(hud.leftHpEl.textContent, '5/5 HP');
  assert.equal(hud.leftHpBarEl.childElementCount, 5);
  assert.equal(hud.leftProgEl.style.width, '50%');
  assert.equal(hud.rightProgEl.style.width, '50%');
  assert.equal(hud.leftStatusEl.innerHTML, '');

  arena.triggerRoundResult({
    round: 1,
    winner_id: 'p1',
    loser_id: 'p2',
    damage: 2,
    crit: true,
    ko: false,
    attack_kind: 'slash',
    fighters: [
      { id: 'p1', name: 'Host', cat_id: 'mochi', hp: 5, max_hp: 5 },
      { id: 'p2', name: 'Bot', cat_id: 'midnight', hp: 3, max_hp: 5 },
    ],
  });
  assert.equal(hud.bannerEl.textContent, 'CRIT! 100% ACC · Host deals 2 dmg');
  assert.equal(hud.bannerEl.classList.contains('is-crit'), true);
  assert.equal(hud.rightHpEl.textContent, '3/5 HP');

  arena.triggerRoundResult({
    round: 2,
    winner_id: null,
    loser_id: null,
    damage: 0,
    crit: false,
    ko: false,
    attack_kind: 'clash',
    fighters: [
      { id: 'p1', name: 'Host', cat_id: 'mochi', hp: 5, max_hp: 5 },
      { id: 'p2', name: 'Bot', cat_id: 'midnight', hp: 3, max_hp: 5 },
    ],
  });
  assert.equal(hud.bannerEl.textContent, 'ROUND 2: CLASH! 0 DMG');

  arena.triggerRoundResult({
    round: 3,
    winner_id: 'p1',
    loser_id: 'p2',
    damage: 1,
    crit: false,
    ko: true,
    attack_kind: 'slash',
    fighters: [
      { id: 'p1', name: 'Host', cat_id: 'mochi', hp: 5, max_hp: 5 },
      { id: 'p2', name: 'Bot', cat_id: 'midnight', hp: 0, max_hp: 5 },
    ],
  });
  assert.equal(hud.bannerEl.textContent, 'Host deals 1 dmg · KO!');
  assert.equal(hud.bannerEl.classList.contains('is-ko'), true);
  arena.stop();
});

test('createTypingView renders plain words without spell orb methods', async () => {
  installMockDom();
  const { createTypingView } = await import('../static/js/typing-view.js');
  const wordsInnerEl = makeMockEl('words-inner');
  const view = createTypingView({
    stageEl: makeMockEl('stage'),
    wordsInnerEl,
    caretEl: makeMockEl('caret'),
    focusOverlayEl: makeMockEl('focus'),
    timerEl: makeMockEl('timer'),
    timerLabelEl: makeMockEl('timer-label'),
    liveWpmEl: makeMockEl('wpm'),
    resultsEl: makeMockEl('res'),
    typingSectionEl: makeMockEl('typing'),
    resWpmEl: makeMockEl('rw'),
    resAccEl: makeMockEl('ra'),
    resRawEl: makeMockEl('rr'),
    resCharsEl: makeMockEl('rc'),
    resLapsEl: makeMockEl('rl'),
    resPointsEl: makeMockEl('rp'),
    resNoteEl: makeMockEl('rn'),
    resChartEl: makeMockEl('rch'),
    errorBannerEl: makeMockEl('err'),
  });

  assert.equal(view.clearSpellOrbs, undefined);
  assert.equal(view.getLitSpellElements, undefined);

  view.renderWords(['hello', 'world']);
  assert.equal(wordsInnerEl.children.length, 2);
  assert.deepEqual(wordsInnerEl.children[0].children.map((c) => c.textContent), ['h', 'e', 'l', 'l', 'o']);
  assert.deepEqual(wordsInnerEl.children[1].children.map((c) => c.textContent), ['w', 'o', 'r', 'l', 'd']);

  view.syncSnapshot({
    typed: ['hello', 'wo'],
    activeIndex: 1,
    status: 'running',
    durationSecs: 10,
    remainingSecs: 7,
    elapsedSecs: 3,
    liveWpm: 60,
  }, [0, 1]);
  assert.equal(wordsInnerEl.children[0].children.every((c) => c.classList.contains('correct')), true);
});
