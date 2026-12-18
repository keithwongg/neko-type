import test from 'node:test';
import assert from 'node:assert/strict';

function makeMockEl(id = '') {
  const classes = new Set();
  const attrs = new Map();
  const el = {
    id,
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
    createElement: (tag) => (tag === 'canvas' ? makeMockCanvas() : makeMockEl()),
    createDocumentFragment: () => ({ _isFrag: true, children: [], appendChild(x) { this.children.push(x); return x; } }),
  };
}

test('WEAPONS, sanitizeWeapon, and renderWeaponPreview cover all 4 weapons', async () => {
  const fs = await import('node:fs');
  const mod = await import('../static/js/weapons.js');
  const { WEAPONS, sanitizeWeapon, weaponLabel, drawWeapon, renderWeaponPreview } = mod;
  assert.deepEqual(WEAPONS.map((w) => w.id), ['sword', 'bow', 'katana', 'hammer']);
  assert.equal('ELEMENTS' in mod, false);
  assert.equal('ELEMENT_ORDER' in mod, false);

  const expectedSummaries = {
    sword: '1 dmg · 2 dmg @ 100%',
    bow: '1 dmg + Mark · 2–3 next',
    katana: 'Parry QTE → 5 dmg Iai',
    hammer: '1→2→3 dmg win streak',
  };
  for (const w of WEAPONS) {
    assert.equal(w.summary, expectedSummaries[w.id]);
    assert.equal(typeof w.description, 'string');
    assert.ok(w.description.length > w.summary.length, `${w.id} description should be verbose`);
  }

  const bow = WEAPONS.find((w) => w.id === 'bow');
  assert.equal(bow.label, 'Bow');
  assert.equal(sanitizeWeapon('bow'), 'bow');
  assert.equal(sanitizeWeapon('staff'), 'bow');
  assert.equal(sanitizeWeapon('Book'), 'bow');
  assert.equal(weaponLabel('bow'), 'Bow');
  assert.equal(weaponLabel('staff'), 'Bow');
  assert.equal(weaponLabel('book'), 'Bow');
  assert.equal(sanitizeWeapon('katana'), 'katana');
  assert.equal(sanitizeWeapon('bogus'), 'sword');
  assert.equal(sanitizeWeapon(undefined), 'sword');

  for (const w of WEAPONS) {
    const cv = makeMockCanvas();
    renderWeaponPreview(cv, w.id);
    assert.equal(cv.width, 24);
    assert.equal(cv.height, 24);
    assert.ok(cv.getFillCalls() > 3, `${w.id} preview should draw pixels`);
  }

  const cv = makeMockCanvas();
  drawWeapon(cv.ctx, 'katana', { x: 10, y: 10, flipX: true, angle: 0.4, aura: 'iai', animTime: 1.2 });
  drawWeapon(cv.ctx, 'hammer', { x: 10, y: 10, aura: 'heat2', animTime: 0.5 });
  const plainBow = makeMockCanvas();
  drawWeapon(plainBow.ctx, 'bow', { x: 10, y: 10, animTime: 0.4 });
  const aimBow = makeMockCanvas();
  drawWeapon(aimBow.ctx, 'bow', { x: 10, y: 10, aura: 'aim', animTime: 0.4 });
  assert.ok(plainBow.fills.some((f) => f.startsWith('#754624@')), 'bow sprite draws wooden limbs');
  assert.ok(plainBow.fills.some((f) => f.startsWith('#f1f5f9@')), 'bow sprite draws steel arrowhead');
  assert.equal(plainBow.fills.some((f) => f.startsWith('#4c2a85@')), false, 'old book cover removed');
  assert.notDeepEqual(aimBow.fills, plainBow.fills, 'aim aura alters bow draw output');
  assert.ok(cv.getFillCalls() + plainBow.getFillCalls() > 15);

  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('Sword, Bow, Katana &amp; Hammer'));
  assert.equal(html.includes('Sword, Book'), false);
  assert.equal(html.includes('Sword, Staff'), false);
  assert.equal(html.includes('spell-orb-strip'), false);
});

test('PIXEL_FONT covers every glyph used in duel floating combat text', async () => {
  installMockDom();
  const { PIXEL_FONT } = await import('../static/js/duel-arena.js');
  for (const ch of '-+012345!CRITKOLASHPYMBEGUDNWXF ') {
    assert.ok(PIXEL_FONT[ch], `PIXEL_FONT missing glyph for "${ch}"`);
  }
});

test('drawDuelFrame renders all 4 weapons and all 6 attack_kind animations without throwing', async () => {
  installMockDom();
  const { hydrateCatalogCats } = await import('../static/js/cat-sprites.js');
  const { drawDuelFrame } = await import('../static/js/duel-arena.js');
  hydrateCatalogCats([
    { id: 'mochi', name: 'Mochi', palette: { o: '#111', f: '#e89c52', s: '#b86', b: '#fff', e: '#f99', k: '#111', w: '#fff' }, trail: ['#f44', '#fa0', '#ff0'] },
    { id: 'midnight', name: 'Midnight', palette: { o: '#111', f: '#333', s: '#111', b: '#666', e: '#f99', k: '#ff0', w: '#fff' }, trail: ['#44f', '#88f', '#ccf'] },
  ]);

  const cases = [
    { type: 'clash', attackKind: 'clash', attackerWeapon: 'sword', defenderWeapon: 'katana', damage: 0 },
    { type: 'hit', attackKind: 'slash', attackerWeapon: 'sword', defenderWeapon: 'hammer', damage: 1, crit: false },
    { type: 'hit', attackKind: 'slash', attackerWeapon: 'sword', defenderWeapon: 'hammer', damage: 2, crit: true },
    { type: 'hit', attackKind: 'beam', attackerWeapon: 'staff', defenderWeapon: 'sword', damage: 1, litElements: [] },
    { type: 'hit', attackKind: 'beam', attackerWeapon: 'staff', defenderWeapon: 'sword', damage: 2, litElements: ['fire', 'ice'] },
    { type: 'hit', attackKind: 'beam', attackerWeapon: 'staff', defenderWeapon: 'sword', damage: 3, amplified: true, litElements: ['fire', 'ice', 'earth', 'air'] },
    { type: 'hit', attackKind: 'iai', attackerWeapon: 'katana', defenderWeapon: 'sword', damage: 5, ko: true },
    { type: 'hit', attackKind: 'smash', attackerWeapon: 'hammer', defenderWeapon: 'katana', damage: 1 },
    { type: 'hit', attackKind: 'smash', attackerWeapon: 'hammer', defenderWeapon: 'katana', damage: 3 },
    { type: 'hit', attackKind: 'parry', attackerWeapon: 'sword', defenderWeapon: 'katana', damage: 0, parried: true },
    { type: 'hit', attackKind: 'parry', attackerWeapon: 'staff', defenderWeapon: 'katana', damage: 0, parried: true, litElements: ['fire'] },
  ];

  const cv = makeMockCanvas();
  for (const c of cases) {
    for (const side of ['left', 'right']) {
      for (const t of [0.05, 0.25, 0.36, 0.55, 0.85, 1.2]) {
        const before = cv.getFillCalls();
        drawDuelFrame(cv.ctx, {
          animTime: 2.0 + t,
          left: { id: 'p1', cat_id: 'mochi', hp: 4, max_hp: 5, weapon: side === 'left' ? c.attackerWeapon : c.defenderWeapon, iai_armed: true, hammer_streak: 2 },
          right: { id: 'p2', cat_id: 'midnight', hp: c.ko && side === 'left' ? 0 : 4, max_hp: 5, weapon: side === 'left' ? c.defenderWeapon : c.attackerWeapon, iai_armed: true, hammer_streak: 2 },
          racing: false,
          action: { ...c, attackerSide: c.attackKind === 'clash' ? null : side, t },
          sparks: [],
        });
        assert.ok(cv.getFillCalls() > before, `${c.attackKind}/${side}/t=${t} should paint`);
      }
    }
  }
});

test('createDuelArena spectator HUD omits local arrow, uses spellMaxChars, and updates banners/status', async () => {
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
  arena.setState({
    racers: [
      { id: 'p1', name: 'Host', cat_id: 'mochi', hp: 5, max_hp: 5, chars: 50, weapon: 'staff', iai_armed: false, hammer_streak: 0 },
      { id: 'p2', name: 'Bot', cat_id: 'midnight', hp: 5, max_hp: 5, chars: 40, weapon: 'sword', iai_armed: false, hammer_streak: 0 },
    ],
    youId: 'p3',
    racing: true,
    round: 1,
    maxChars: 80,
    spellMaxChars: 100,
  });
  assert.equal(hud.leftNameEl.textContent, 'Host');
  assert.equal(hud.leftHpEl.textContent, '5/5 HP');
  assert.equal(hud.leftHpBarEl.childElementCount, 5);
  assert.equal(hud.leftProgEl.style.width, '50%');
  assert.equal(hud.rightProgEl.style.width, '50%');

  arena.triggerRoundResult({
    round: 1,
    winner_id: 'p1',
    loser_id: 'p2',
    damage: 0,
    crit: false,
    ko: false,
    parried: true,
    amplified: false,
    attack_kind: 'parry',
    attacker_weapon: 'staff',
    defender_weapon: 'katana',
    lit_elements: ['fire'],
    fighters: [
      { id: 'p1', name: 'Host', cat_id: 'mochi', hp: 5, max_hp: 5, weapon: 'staff', iai_armed: false, hammer_streak: 0 },
      { id: 'p2', name: 'Bot', cat_id: 'midnight', hp: 5, max_hp: 5, weapon: 'katana', iai_armed: true, hammer_streak: 0 },
    ],
  });
  assert.equal(hud.bannerEl.textContent, 'PARRY! Bot blocked · IAI ARMED!');
  assert.match(hud.rightStatusEl.innerHTML, /IAI READY/);

  arena.triggerRoundResult({
    round: 2,
    winner_id: 'p2',
    loser_id: 'p1',
    damage: 5,
    crit: false,
    ko: true,
    parried: false,
    amplified: false,
    attack_kind: 'iai',
    attacker_weapon: 'katana',
    defender_weapon: 'staff',
    lit_elements: [],
    fighters: [
      { id: 'p1', name: 'Host', cat_id: 'mochi', hp: 0, max_hp: 5, weapon: 'staff', iai_armed: false, hammer_streak: 0 },
      { id: 'p2', name: 'Bot', cat_id: 'midnight', hp: 5, max_hp: 5, weapon: 'katana', iai_armed: false, hammer_streak: 0 },
    ],
  });
  assert.equal(hud.bannerEl.textContent, 'IAI SLASH! Bot deals 5 dmg · KO!');

  arena.triggerRoundResult({
    round: 1,
    winner_id: 'p1',
    loser_id: 'p2',
    damage: 3,
    crit: false,
    ko: false,
    parried: false,
    amplified: true,
    attack_kind: 'beam',
    attacker_weapon: 'staff',
    defender_weapon: 'hammer',
    lit_elements: ['fire', 'ice', 'earth', 'air'],
    fighters: [
      { id: 'p1', name: 'Host', cat_id: 'mochi', hp: 5, max_hp: 5, weapon: 'staff', iai_armed: false, hammer_streak: 0 },
      { id: 'p2', name: 'Bot', cat_id: 'midnight', hp: 2, max_hp: 5, weapon: 'hammer', iai_armed: false, hammer_streak: 2 },
    ],
  });
  assert.equal(hud.bannerEl.textContent, 'ELEMENTAL SURGE (4/4)! Host deals 3 dmg');
  assert.match(hud.rightStatusEl.innerHTML, /×2/);

  arena.triggerRoundResult({
    round: 2,
    winner_id: 'p2',
    loser_id: 'p1',
    damage: 2,
    crit: false,
    ko: false,
    parried: false,
    amplified: false,
    attack_kind: 'smash',
    attacker_weapon: 'hammer',
    defender_weapon: 'staff',
    lit_elements: [],
    fighters: [
      { id: 'p1', name: 'Host', cat_id: 'mochi', hp: 3, max_hp: 5, weapon: 'staff', iai_armed: false, hammer_streak: 0 },
      { id: 'p2', name: 'Bot', cat_id: 'midnight', hp: 2, max_hp: 5, weapon: 'hammer', iai_armed: false, hammer_streak: 2 },
    ],
  });
  assert.equal(hud.bannerEl.textContent, 'SMASH ×2! Bot deals 2 dmg');
});

test('createTypingView tags elemental words without extra children and updates orb states on typing and backspace', async () => {
  installMockDom();
  const { createTypingView } = await import('../static/js/typing-view.js');
  const wordsInnerEl = makeMockEl('words-inner');
  const spellOrbStripEl = makeMockEl('spell-orb-strip');
  spellOrbStripEl.hidden = true;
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
    spellOrbStripEl,
  });

  view.renderWords(
    ['alchemy', 'ember', 'solstice', 'glacier'],
    [{ index: 3, element: 'ice' }, { index: 1, element: 'fire' }],
    ['air', 'unknown'],
  );
  const fireWord = wordsInnerEl.children[1];
  assert.equal(fireWord.children.length, 'ember'.length, 'no extra child span inside .word');
  assert.equal(fireWord.dataset.el, 'F');
  assert.ok(fireWord.classList.contains('word-el-fire'));
  assert.equal(spellOrbStripEl.hidden, false);

  const chipEls = () => spellOrbStripEl.children.filter((c) => c.classList.contains('spell-orb'));
  const chipLabels = () => chipEls().map((c) => c.textContent);
  const litLabels = () => chipEls().filter((c) => c.classList.contains('is-lit')).map((c) => c.textContent);
  const bankedLabels = () => chipEls().filter((c) => c.classList.contains('is-banked')).map((c) => c.textContent);
  const summaryText = () => spellOrbStripEl.children.find((c) => c.classList.contains('spell-orb-summary'))?.textContent || '';

  assert.deepEqual(chipLabels(), ['F +1 dmg', 'I shield', 'E +1 hp', 'A +12% wpm']);
  assert.deepEqual(bankedLabels(), ['A +12% wpm']);
  assert.deepEqual(litLabels(), ['A +12% wpm']);
  assert.deepEqual(view.getLitSpellElements(), []);
  assert.equal(summaryText(), '1/4 · 1 dmg');

  view.syncSnapshot({
    typed: ['alchemy', 'embx', ''],
    activeIndex: 2,
    status: 'running',
    durationSecs: 10,
    remainingSecs: 7,
    elapsedSecs: 3,
    liveWpm: 60,
  }, [1, 2]);
  assert.deepEqual(view.getLitSpellElements(), []);
  assert.deepEqual(litLabels(), ['A +12% wpm']);
  assert.equal(summaryText(), '1/4 · 1 dmg');

  // After backspace fix + frontier exact match on word 3 (3/4 with Fire -> 2 dmg)
  view.syncSnapshot({
    typed: ['alchemy', 'ember', 'solstice', 'glacier'],
    activeIndex: 3,
    status: 'running',
    durationSecs: 10,
    remainingSecs: 4,
    elapsedSecs: 6,
    liveWpm: 72,
  }, [1, 3]);
  assert.deepEqual(view.getLitSpellElements().sort(), ['fire', 'ice']);
  assert.deepEqual(litLabels(), ['F +1 dmg', 'I shield', 'A +12% wpm']);
  assert.equal(summaryText(), '3/4 · 2 dmg');

  // Backspacing newly typed ember drops Fire while keeping banked Air and typed Ice
  view.syncSnapshot({
    typed: ['alchemy', 'embe', 'solstice', 'glacier'],
    activeIndex: 3,
    status: 'running',
    durationSecs: 10,
    remainingSecs: 3,
    elapsedSecs: 7,
    liveWpm: 68,
  }, [1]);
  assert.deepEqual(view.getLitSpellElements(), ['ice']);
  assert.deepEqual(litLabels(), ['I shield', 'A +12% wpm']);
  assert.deepEqual(bankedLabels(), ['A +12% wpm']);
  assert.equal(summaryText(), '2/4 · 1 dmg');

  // Reaching 4/4 shows SURGE READY!
  view.renderWords(
    ['ember', 'glacier'],
    [{ index: 0, element: 'fire' }, { index: 1, element: 'ice' }],
    ['earth', 'air'],
  );
  view.syncSnapshot({
    typed: ['ember', 'glacier'],
    activeIndex: 1,
    status: 'running',
    durationSecs: 10,
    remainingSecs: 5,
    elapsedSecs: 5,
    liveWpm: 80,
  }, [0, 1]);
  assert.equal(summaryText(), '4/4 SURGE READY!');

  view.renderWords(['plain']);
  assert.equal(spellOrbStripEl.hidden, true);
  assert.deepEqual(view.getLitSpellElements(), []);
});

test('duelArena renders parry QTE wind-up, window, impact snap, MISSED PARRY banner, and trimmed 1v1 copy', async () => {
  installMockDom();
  let rafCb = null;
  globalThis.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
  const fs = await import('node:fs');
  const { WEAPONS } = await import('../static/js/weapons.js');
  const { createDuelArena } = await import('../static/js/duel-arena.js');

  assert.equal(WEAPONS.find((w) => w.id === 'staff').summary, 'F:+1 dmg · I:shield · E:+1 hp · A:+12% wpm · 4/4:3 dmg');
  assert.equal(WEAPONS.find((w) => w.id === 'katana').summary, '100% parry (Space QTE, ≥30 wpm) → 5 dmg Iai');

  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('Sword, Book, Katana &amp; Hammer'));
  assert.equal(html.includes('Sword, Staff, Katana'), false);
  const cardMatch = html.match(/id="duel-mode-card"[\s\S]*?<\/div>\s*<\/div>/);
  assert.ok(cardMatch, 'duel-mode-card should exist');
  assert.equal(cardMatch[0].includes('Sword (100% CRIT)'), false);
  assert.match(cardMatch[0], /Face off in ~10s rounds with <strong>4 weapons<\/strong>\. First cat to 0 HP is KO'd\./);

  const cv = makeMockCanvas();
  const bannerEl = makeMockEl('duel-banner');
  const arena = createDuelArena(cv, { bannerEl });
  arena.setState({
    racers: [
      { id: 'p1', name: 'Mochi', cat_id: 'mochi', weapon: 'katana', hp: 5, max_hp: 5 },
      { id: 'p2', name: 'Kuro', cat_id: 'tuxedo', weapon: 'sword', hp: 5, max_hp: 5 },
    ],
    youId: 'p1',
    racing: false,
    round: 1,
  });
  arena.triggerParryQte({
    round: 1, attacker_id: 'p2', defender_id: 'p1',
    attacker_weapon: 'sword', lit_elements: [], delay_ms: 800, window_ms: 500,
  });
  assert.match(bannerEl.textContent, /GET READY/i);
  assert.equal(bannerEl.hidden, false);

  arena.start();
  let now = 0;
  for (let i = 0; i < 20; i++) { now += 50; rafCb(now); } // 1000ms -> inside 800..1300ms window
  assert.match(bannerEl.textContent, /PRESS SPACE/i);
  assert.equal(bannerEl.classList.contains('is-parry-qte'), true);

  arena.triggerRoundResult({
    round: 1, winner_id: 'p2', loser_id: 'p1', damage: 1, attack_kind: 'slash',
    attacker_weapon: 'sword', defender_weapon: 'katana', parry_missed: true,
    fighters: [{ id: 'p1', name: 'Mochi', hp: 4 }, { id: 'p2', name: 'Kuro', hp: 5 }],
  });
  assert.match(bannerEl.textContent, /^MISSED PARRY! · /);
  assert.equal(bannerEl.classList.contains('is-parry-qte'), false);

  // Impact snap: a single 50ms frame should fire the burst sparks (no full 340ms approach replay)
  const fillsBefore = cv.getFillCalls();
  now += 50;
  rafCb(now);
  assert.ok(cv.getFillCalls() > fillsBefore);

  // Attacker / Staff view shows PARRYING (never PRESS SPACE) and clearBanner clears QTE state
  arena.setState({
    racers: [
      { id: 'p1', name: 'Mochi', cat_id: 'mochi', weapon: 'staff', hp: 5, max_hp: 5 },
      { id: 'p2', name: 'Kuro', cat_id: 'tuxedo', weapon: 'katana', hp: 5, max_hp: 5 },
    ],
    youId: 'p1',
    racing: false,
    round: 2,
  });
  arena.triggerParryQte({
    round: 2, attacker_id: 'p1', defender_id: 'p2',
    attacker_weapon: 'staff', lit_elements: ['fire'], delay_ms: 600, window_ms: 500,
  });
  for (let i = 0; i < 16; i++) { now += 50; rafCb(now); }
  assert.match(bannerEl.textContent, /PARRYING/i);
  assert.equal(/PRESS SPACE/i.test(bannerEl.textContent), false);
  arena.clearBanner();
  assert.equal(bannerEl.hidden, true);
  assert.equal(bannerEl.classList.contains('is-parry-qte'), false);
  arena.stop();
});

test('drawDuelFrame and createDuelArena render Book orb arc, live preview, ice shield, heal popup, and HUD pills', async () => {
  installMockDom();
  let rafCb = null;
  globalThis.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
  const fs = await import('node:fs');
  const { ELEMENTS } = await import('../static/js/weapons.js');
  const { drawDuelFrame, createDuelArena } = await import('../static/js/duel-arena.js');
  const { hydrateCatalogCats } = await import('../static/js/cat-sprites.js');
  hydrateCatalogCats([{ id: 'mochi', name: 'Mochi', rarity: 'common', palette: {}, trail: ['#ffe066'] }]);

  const hasColor = (cv, hex) => cv.fills.some((f) => f.startsWith(`${hex}@`));
  const baseLeft = { id: 'p1', name: 'Mage', cat_id: 'mochi', weapon: 'staff', hp: 5, max_hp: 5, orbs: [], shield: 0 };
  const baseRight = { id: 'p2', name: 'Bot', cat_id: 'mochi', weapon: 'sword', hp: 5, max_hp: 5 };

  // Unlit vs banked vs live preview (ignores unknown/duplicates, does not leak onto sword cat)
  const cvEmpty = makeMockCanvas();
  drawDuelFrame(cvEmpty.ctx, { left: baseLeft, right: baseRight, animTime: 0.2 });
  assert.equal(hasColor(cvEmpty, ELEMENTS.fire.color), false);
  const cvBanked = makeMockCanvas();
  drawDuelFrame(cvBanked.ctx, {
    left: { ...baseLeft, orbs: ['fire', 'ice', 'fire', 'bogus'] },
    right: baseRight,
    animTime: 0.2,
  });
  assert.ok(hasColor(cvBanked, ELEMENTS.fire.color), 'fire banked orb drawn');
  assert.ok(hasColor(cvBanked, ELEMENTS.ice.color), 'ice banked orb drawn');
  assert.equal(hasColor(cvBanked, ELEMENTS.earth.color), false);
  assert.notDeepEqual(cvBanked.fills, cvEmpty.fills);

  const cvLive = makeMockCanvas();
  drawDuelFrame(cvLive.ctx, {
    left: { ...baseLeft, orbs: ['ice'] },
    right: baseRight,
    leftLiveOrbs: ['earth', 'bogus'],
    animTime: 0.2,
  });
  assert.ok(hasColor(cvLive, ELEMENTS.ice.color), 'banked ice stays lit');
  assert.ok(hasColor(cvLive, ELEMENTS.earth.color), 'live earth orb drawn');

  // Ice shield barrier & BLOCKED! on 0-dmg slash/beam + heal popup
  const cvNoShield = makeMockCanvas();
  drawDuelFrame(cvNoShield.ctx, { left: baseLeft, right: baseRight, animTime: 0.2 });
  const cvShield = makeMockCanvas();
  drawDuelFrame(cvShield.ctx, { left: { ...baseLeft, shield: 1 }, right: baseRight, animTime: 0.2 });
  assert.equal(hasColor(cvNoShield, '#2cb8ff'), false);
  assert.ok(hasColor(cvShield, '#2cb8ff'), 'ice shield barrier drawn');

  for (const attackKind of ['slash', 'beam', 'smash', 'iai']) {
    const cvBlk = makeMockCanvas();
    const cvHit = makeMockCanvas();
    drawDuelFrame(cvBlk.ctx, {
      left: baseRight,
      right: baseLeft,
      action: { type: 'hit', attackKind, attackerSide: 'left', damage: 0, shieldBlocked: true, t: 0.55 },
      animTime: 0.55,
    });
    drawDuelFrame(cvHit.ctx, {
      left: baseRight,
      right: baseLeft,
      action: { type: 'hit', attackKind, attackerSide: 'left', damage: 1, shieldBlocked: false, t: 0.55 },
      animTime: 0.55,
    });
    assert.ok(hasColor(cvBlk, '#7cf7ff'), `${attackKind} blocked renders cyan BLOCKED! text`);
    assert.notDeepEqual(cvBlk.fills, cvHit.fills);
  }

  const cvHeal = makeMockCanvas();
  drawDuelFrame(cvHeal.ctx, {
    left: baseLeft,
    right: baseRight,
    healPopups: [{ side: 'left', t: 0.2, duration: 0.9 }],
    animTime: 0.2,
  });
  assert.ok(hasColor(cvHeal, '#6ad476'), 'heal popup draws green +1');

  // createDuelArena HUD pills, cache key, live orbs lifecycle, spectator isolation, and banners
  const cv = makeMockCanvas();
  const leftStatusEl = makeMockEl('ls');
  const rightStatusEl = makeMockEl('rs');
  const bannerEl = makeMockEl('bn');
  const arena = createDuelArena(cv, { leftStatusEl, rightStatusEl, bannerEl });
  arena.start();
  let now = 100;
  const renderOnce = () => { cv.fills.length = 0; now += 32; rafCb(now); };

  arena.setState({
    racers: [
      { ...baseLeft, orbs: ['ice'], shield: 0 },
      baseRight,
    ],
    youId: 'p1',
    racing: true,
    round: 2,
  });
  assert.ok(leftStatusEl.innerHTML.includes('Book'));
  assert.equal(leftStatusEl.innerHTML.includes('SHIELD'), false);
  arena.setLocalOrbs(['fire', 'fire', 'nope']);
  renderOnce();
  assert.ok(hasColor(cv, ELEMENTS.fire.color) && hasColor(cv, ELEMENTS.ice.color));

  // Dropping live orb keeps banked ice
  arena.setLocalOrbs([]);
  renderOnce();
  assert.equal(hasColor(cv, ELEMENTS.fire.color), false);
  assert.ok(hasColor(cv, ELEMENTS.ice.color));

  // Re-add live orb, then spectator view must not leak localOrbs
  arena.setLocalOrbs(['fire']);
  arena.setState({
    racers: [{ ...baseLeft, orbs: ['ice'], shield: 1 }, baseRight],
    youId: 'spec-1',
    racing: true,
    round: 2,
  });
  assert.ok(leftStatusEl.innerHTML.includes('SHIELD'), 'syncHud updates when only shield changes');
  renderOnce();
  assert.equal(hasColor(cv, ELEMENTS.fire.color), false, 'spectator does not see localOrbs');

  // Non-racing clears localOrbs; 4/4 orbs shows SURGE READY
  arena.setState({
    racers: [{ ...baseLeft, orbs: ['fire', 'ice', 'earth', 'air'], shield: 1 }, baseRight],
    youId: 'p1',
    racing: false,
    round: 2,
  });
  assert.ok(leftStatusEl.innerHTML.includes('SURGE READY'));
  arena.setState({
    racers: [{ ...baseLeft, orbs: [], shield: 0 }, baseRight],
    youId: 'p1',
    racing: true,
    round: 2,
  });
  renderOnce();
  assert.equal(hasColor(cv, ELEMENTS.fire.color), false, 'stale localOrbs cleared when !racing');

  // triggerRoundResult clears localOrbs & formats SHIELD / +1 HP / blocked SMASH / Clash heal banners
  arena.setLocalOrbs(['earth']);
  arena.triggerRoundResult({
    round: 2,
    winner_id: 'p2',
    loser_id: 'p1',
    damage: 0,
    attack_kind: 'slash',
    attacker_weapon: 'sword',
    defender_weapon: 'staff',
    shield_blocked: true,
    fighters: [
      { ...baseLeft, hp: 5, orbs: [], shield: 0, healed: true },
      { ...baseRight, hp: 5 },
    ],
  });
  assert.equal(bannerEl.textContent, 'Bot deals 0 dmg · SHIELD · Mage +1 HP');
  renderOnce();
  assert.equal(hasColor(cv, ELEMENTS.earth.color), false, 'triggerRoundResult clears localOrbs');

  arena.triggerRoundResult({
    round: 3,
    winner_id: 'p2',
    loser_id: 'p1',
    damage: 0,
    attack_kind: 'smash',
    attacker_weapon: 'hammer',
    defender_weapon: 'staff',
    shield_blocked: true,
    fighters: [baseLeft, { ...baseRight, weapon: 'hammer' }],
  });
  assert.equal(bannerEl.textContent, 'SMASH! Bot deals 0 dmg · SHIELD');

  arena.triggerRoundResult({
    round: 4,
    winner_id: null,
    loser_id: null,
    damage: 0,
    attack_kind: 'clash',
    fighters: [{ ...baseLeft, healed: true }, baseRight],
  });
  assert.equal(bannerEl.textContent, 'ROUND 4: CLASH! 0 DMG · Mage +1 HP');

  arena.setLocalOrbs(['fire']);
  arena.reset();
  renderOnce();
  assert.equal(hasColor(cv, ELEMENTS.fire.color), false, 'reset clears localOrbs');
  arena.stop();

  const css = fs.readFileSync(new URL('../static/styles.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.duel-status-pill.is-shield'));
  assert.ok(css.includes('.duel-status-pill.is-surge'));
});

