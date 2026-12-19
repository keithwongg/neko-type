import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

function hexLuminance(hex) {
  const clean = hex.trim().replace(/^#/, '');
  assert.match(clean, /^[0-9a-f]{6}$/i, `expected 6-digit hex, got ${hex}`);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(clean.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg, bg) {
  const l1 = hexLuminance(fg);
  const l2 = hexLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function assertBalancedBraces(css, label) {
  const clean = stripCssComments(css);
  let depth = 0;
  for (const ch of clean) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, `${label}: unmatched closing brace`);
  }
  assert.equal(depth, 0, `${label}: unmatched opening brace (depth=${depth})`);
}

function extractRuleBody(css, selector) {
  const clean = stripCssComments(css);
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|[}\\r\\n])\\s*${escaped}\\s*\\{([^}]*)\\}`, 'm');
  const match = clean.match(re);
  assert.ok(match, `CSS selector not found: ${selector}`);
  return match[2];
}

function extractVars(body) {
  const vars = {};
  for (const m of body.matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-f]{6})\b/gi)) {
    vars[m[1]] = m[2].toLowerCase();
  }
  return vars;
}

function assertAA(label, fg, bg, min = 4.5) {
  assert.ok(fg && bg, `${label}: missing color (${fg} on ${bg})`);
  const ratio = contrastRatio(fg, bg);
  assert.ok(ratio >= min, `${label}: ${fg} on ${bg} contrast ${ratio.toFixed(2)} < ${min}`);
}

test('styles.css dark-mode and dark-mode.cb-mode meet WCAG AA and keep QR white', () => {
  const css = fs.readFileSync('static/styles.css', 'utf8');
  assertBalancedBraces(css, 'static/styles.css');

  const pairs = [
    ['--text', '--surface'],
    ['--text', '--bg'],
    ['--subtle', '--surface'],
    ['--muted', '--surface'],
    ['--accent', '--surface'],
    ['--error', '--surface'],
    ['--error-extra', '--error-extra-bg'],
    ['--points', '--surface'],
  ];

  const root = extractVars(extractRuleBody(css, ':root'));
  const cb = extractVars(extractRuleBody(css, 'html.cb-mode'));
  const dark = extractVars(extractRuleBody(css, 'html.dark-mode'));
  for (const [fg, bg] of pairs) assertAA(`dark ${fg}/${bg}`, dark[fg], dark[bg]);
  assertAA('light --accent-ink/--accent', root['--accent-ink'], root['--accent']);
  assertAA('cb --accent-ink/--accent', root['--accent-ink'], cb['--accent']);
  assertAA('dark --accent-ink/--accent', dark['--accent-ink'], dark['--accent']);

  const darkCb = extractVars(extractRuleBody(css, 'html.dark-mode.cb-mode'));
  for (const [fg, bg] of pairs) assertAA(`dark-cb ${fg}/${bg}`, darkCb[fg], darkCb[bg]);
  assertAA('dark-cb --accent-ink/--accent', darkCb['--accent-ink'], darkCb['--accent']);
  assertAA('dark-cb cb-pill active ink', '#10131a', darkCb['--error']);

  const qrBody = extractRuleBody(css, 'html.dark-mode .qr-box');
  assert.match(qrBody, /background:\s*#ffffff/i);
  assert.match(qrBody, /#1a120b/i);

  const cbPillBody = extractRuleBody(css, 'html.dark-mode.cb-mode .cb-pill.active');
  assert.match(cbPillBody, /color:\s*(#10131a|var\(--error-extra\))/i);

  assert.match(extractRuleBody(css, '.btn-primary'), /color:\s*var\(--accent-ink\)/);
  assert.equal(dark['--accent-ink'], '#19130f');
  assert.equal(darkCb['--accent-ink'], '#10131a');

  for (const [lvl, hex] of [
    ['hm-0', '#1f2937'],
    ['hm-1', '#1e3a5f'],
    ['hm-2', '#1d5fa7'],
    ['hm-3', '#3898ec'],
    ['hm-4', '#7dd3fc'],
  ]) {
    assert.match(css, new RegExp(`html\\.dark-mode\\.cb-mode \\.${lvl}[^\\n]*${hex}`, 'i'));
  }
});

test('index.html includes dark mode toggle buttons', () => {
  const html = fs.readFileSync('static/index.html', 'utf8');
  assert.match(html, /id="btn-toggle-dark"[^>]*aria-pressed="false"/);
  assert.match(html, /id="btn-landing-dark"[^>]*aria-pressed="false"/);
});

function makeMockEl(tag = 'div') {
  const listeners = new Map();
  const attrs = new Map();
  const classes = new Set();
  let _innerHTML = '';
  const el = {
    tagName: tag.toUpperCase(),
    parentElement: null,
    children: [],
    style: {},
    dataset: {},
    hidden: false,
    disabled: false,
    textContent: '',
    value: '',
    title: '',
    type: '',
    id: '',
    offsetTop: 0,
    offsetLeft: 0,
    offsetWidth: 0,
    focused: false,
    innerHTMLWrites: 0,
    _rect: { top: 0, left: 0, right: 0, width: 0, height: 0 },
    get className() { return [...classes].join(' '); },
    set className(v) {
      classes.clear();
      for (const tok of String(v || '').split(/\s+/)) if (tok) classes.add(tok);
    },
    get innerHTML() { return _innerHTML; },
    set innerHTML(v) { this.innerHTMLWrites += 1; _innerHTML = String(v); },
    get nextSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx >= 0 && idx + 1 < this.parentElement.children.length
        ? this.parentElement.children[idx + 1]
        : null;
    },
    get lastElementChild() { return this.children[this.children.length - 1] || null; },
    classList: {
      add(...ts) { ts.forEach((t) => classes.add(t)); },
      remove(...ts) { ts.forEach((t) => classes.delete(t)); },
      toggle(t, force) {
        const on = force === undefined ? !classes.has(t) : Boolean(force);
        on ? classes.add(t) : classes.delete(t);
        return on;
      },
      contains(t) { return classes.has(t); },
    },
    setAttribute(k, v) {
      attrs.set(k, String(v));
      if (k === 'id') this.id = String(v);
      if (k === 'class') this.className = String(v);
      if (k === 'title') this.title = String(v);
      if (k === 'type') this.type = String(v);
      if (k.startsWith('data-')) {
        const key = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        this.dataset[key] = String(v);
      }
    },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    remove() {
      if (!this.parentElement) return;
      const i = this.parentElement.children.indexOf(this);
      if (i >= 0) this.parentElement.children.splice(i, 1);
      this.parentElement = null;
    },
    appendChild(child) {
      if (child && child.isFragment) {
        for (const c of [...child.children]) this.appendChild(c);
        return child;
      }
      if (child.parentElement) child.remove();
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    append(...nodes) {
      for (const n of nodes) {
        if (typeof n === 'string') {
          this.textContent += n;
        } else if (n) {
          this.appendChild(n);
        }
      }
    },
    insertBefore(child, ref) {
      if (!ref) return this.appendChild(child);
      if (child.parentElement) child.remove();
      const idx = this.children.indexOf(ref);
      assert.ok(idx >= 0, 'insertBefore reference node not found');
      child.parentElement = this;
      this.children.splice(idx, 0, child);
      return child;
    },
    replaceChildren(...nodes) {
      for (const c of [...this.children]) c.parentElement = null;
      this.children.length = 0;
      for (const n of nodes) this.appendChild(n);
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, event = {}) {
      for (const fn of listeners.get(type) || []) fn(event);
    },
    click() {
      if (this.disabled) return;
      this.dispatch('click', { target: this, currentTarget: this, preventDefault() {} });
    },
    focus() { this.focused = true; },
    blur() { this.focused = false; },
    contains(other) {
      let cur = other;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentElement;
      }
      return false;
    },
    getBoundingClientRect() { return this._rect; },
    querySelectorAll(sel) {
      const out = [];
      const visit = (node) => {
        for (const c of node.children) {
          if (matchesSimpleSelector(c, sel)) out.push(c);
          visit(c);
        }
      };
      visit(this);
      return out;
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
  };
  return el;
}

function matchesSimpleSelector(el, sel) {
  if (sel.startsWith('#')) return el.id === sel.slice(1);
  if (sel.startsWith('.')) return el.classList.contains(sel.slice(1));
  const attrMatch = sel.match(/^\[([a-z0-9-]+)(?:="([^"]*)")?\]$/i);
  if (attrMatch) {
    const [, name, val] = attrMatch;
    const key = name.startsWith('data-')
      ? name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())
      : null;
    const actual = key && key in el.dataset ? el.dataset[key] : el.getAttribute(name);
    return val === undefined ? actual !== null && actual !== undefined : actual === val;
  }
  return el.tagName === sel.toUpperCase();
}

test('typing-view syncLayout realigns caret and resize runs when stageEl is reparented', async () => {
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    getComputedStyle: globalThis.getComputedStyle,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };
  const winListeners = new Map();
  let computedLineHeight = '40px';
  try {
    globalThis.window = {
      matchMedia: () => ({ matches: false }),
      addEventListener(type, fn) {
        if (!winListeners.has(type)) winListeners.set(type, []);
        winListeners.get(type).push(fn);
      },
    };
    globalThis.document = {
      createElement: (tag) => makeMockEl(tag),
      createDocumentFragment: () => ({ ...makeMockEl('fragment'), isFragment: true }),
      body: makeMockEl('body'),
      getElementById: () => null,
    };
    globalThis.getComputedStyle = () => ({ lineHeight: computedLineHeight });
    globalThis.requestAnimationFrame = () => 1;
    globalThis.cancelAnimationFrame = () => {};

    const { createTypingView } = await import(`../static/js/typing-view.js?t=${Date.now()}`);
    const typingSectionEl = makeMockEl('section');
    const stageEl = makeMockEl('div');
    const wordsInnerEl = makeMockEl('div');
    const caretEl = makeMockEl('div');
    const stealthSlot = makeMockEl('div');
    typingSectionEl.appendChild(stageEl);

    let rectWidth = 400;
    let firstChLeft = 10;
    let firstWordTop = 0;
    wordsInnerEl.getBoundingClientRect = () => ({ top: 0, left: 0, right: rectWidth, width: rectWidth, height: 120 });

    const view = createTypingView({
      stageEl,
      wordsInnerEl,
      caretEl,
      focusOverlayEl: makeMockEl('div'),
      timerEl: makeMockEl('span'),
      timerLabelEl: makeMockEl('span'),
      liveWpmEl: makeMockEl('span'),
      resultsEl: makeMockEl('section'),
      typingSectionEl,
      resWpmEl: makeMockEl('span'),
      resAccEl: makeMockEl('span'),
      resRawEl: makeMockEl('span'),
      resCharsEl: makeMockEl('span'),
      resLapsEl: makeMockEl('span'),
      resPointsEl: makeMockEl('span'),
      resNoteEl: makeMockEl('p'),
      resChartEl: makeMockEl('div'),
      errorBannerEl: makeMockEl('div'),
    });

    assert.equal(typeof view.syncLayout, 'function', 'createTypingView must expose syncLayout()');

    view.renderWords(['hello', 'world']);
    const w0 = wordsInnerEl.children[0];
    w0.getBoundingClientRect = () => ({ top: firstWordTop, left: 0, right: 80, width: 80, height: 24 });
    w0.children[0].getBoundingClientRect = () => ({ top: firstWordTop, left: firstChLeft, right: firstChLeft + 10, width: 10, height: 24 });

    view.syncLayout();
    assert.equal(caretEl.style.transform, 'translate3d(10.00px, 3.00px, 0)');

    // Hidden in home typingSection: resize must NOT update caret
    typingSectionEl.hidden = true;
    firstChLeft = 24;
    firstWordTop = 12;
    for (const fn of winListeners.get('resize') || []) fn();
    assert.equal(caretEl.style.transform, 'translate3d(10.00px, 3.00px, 0)');

    // Reparented into stealthSlot while typingSection stays hidden: resize MUST update caret
    stealthSlot.appendChild(stageEl);
    computedLineHeight = '25px';
    for (const fn of winListeners.get('resize') || []) fn();
    assert.equal(caretEl.style.transform, 'translate3d(24.00px, 15.00px, 0)');

    // syncLayout updates immediately without resize
    firstChLeft = 42;
    view.syncLayout();
    assert.equal(caretEl.style.transform, 'translate3d(42.00px, 15.00px, 0)');
  } finally {
    Object.assign(globalThis, saved);
  }
});

test('stealth.css meets WCAG AA across all 4 skins (standard and cb-mode) and has balanced braces', () => {
  const css = fs.readFileSync('static/stealth.css', 'utf8');
  assertBalancedBraces(css, 'static/stealth.css');

  for (const skin of ['vscode', 'excel', 'chatgpt', 'claude', 'obsidian']) {
    const base = extractVars(extractRuleBody(css, `html[data-stealth="${skin}"] #stealth-shell`));
    const typingBg = (skin === 'chatgpt' || skin === 'claude') ? base['--surface-2'] : base['--surface'];
    assertAA(`${skin} text`, base['--text'], typingBg);
    assertAA(`${skin} muted`, base['--muted'], typingBg);
    assertAA(`${skin} error`, base['--error'], typingBg);
    assertAA(`${skin} accent ink`, base['--stealth-accent-ink'], base['--stealth-accent']);
    if (skin === 'vscode') assertAA('vscode bar white', '#ffffff', base['--stealth-accent']);
    if (skin === 'excel') assertAA('excel bar white', '#ffffff', base['--stealth-accent']);

    const cb = {
      ...base,
      ...extractVars(extractRuleBody(css, `html.cb-mode[data-stealth="${skin}"] #stealth-shell`)),
    };
    const cbTypingBg = (skin === 'chatgpt' || skin === 'claude') ? cb['--surface-2'] : cb['--surface'];
    assertAA(`${skin} cb error`, cb['--error'], cbTypingBg);
    assertAA(`${skin} cb error-extra`, cb['--error-extra'], cb['--error-extra-bg']);
    assertAA(`${skin} cb accent ink`, cb['--stealth-accent-ink'], cb['--stealth-accent']);
    if (skin === 'excel') assert.equal(cb['--stealth-accent'], '#0b4ab8');
  }

  for (const needle of [
    'html[data-stealth] .shell',
    'display: none !important',
    '.ch.incorrect',
    '.ch.extra',
    'underline wavy',
    'underline dotted',
    'line-through',
    'html.cb-mode #stealth-shell .caret',
    'width: 4px',
    '@media (max-width: 720px)',
  ]) {
    assert.ok(css.includes(needle), `stealth.css missing: ${needle}`);
  }
  assert.ok(!css.includes('.letter.incorrect'), 'stealth.css must target .ch.incorrect, not .letter');
  assert.ok(!css.includes('.letter.extra'), 'stealth.css must target .ch.extra, not .letter');
});

test('index.html includes stealth.css, no-flash head bootstrap, menu popover, and sibling #stealth-shell', () => {
  const html = fs.readFileSync('static/index.html', 'utf8');
  const headMatch = html.match(/<head>([\s\S]*?)<\/head>/i);
  assert.ok(headMatch, 'missing <head>');
  const head = headMatch[1];

  const stylesIdx = head.indexOf('href="/styles.css"');
  const stealthIdx = head.indexOf('href="/stealth.css"');
  assert.ok(stylesIdx >= 0 && stealthIdx > stylesIdx, 'stealth.css must appear after styles.css in <head>');

  const scriptMatch = head.match(/<script>([\s\S]*?)<\/script>/i);
  assert.ok(scriptMatch, 'missing inline <head> bootstrap <script>');
  const boot = scriptMatch[1];
  for (const tok of [
    'try',
    'neko_dark_mode',
    'neko_cb_mode',
    'neko_stealth_active',
    'neko_stealth_skin',
    'dataset.stealth',
    'notes-30.ts',
    'Q4_Tracker.xlsx',
    'New chat',
    'data:image/svg+xml',
  ]) {
    assert.ok(boot.includes(tok), `head bootstrap missing: ${tok}`);
  }

  assert.ok(html.includes('id="btn-stealth-menu"'), 'missing #btn-stealth-menu');
  assert.ok(html.includes('id="stealth-menu-popover"'), 'missing #stealth-menu-popover');
  for (const skin of ['vscode', 'excel', 'chatgpt', 'claude', 'obsidian']) {
    assert.ok(html.includes(`data-stealth-skin="${skin}"`), `missing popover item for ${skin}`);
  }

  const mainClose = html.indexOf('</main>');
  const shellIdx = html.indexOf('id="stealth-shell"');
  const appIdx = html.indexOf('src="/js/app.js"');
  assert.ok(mainClose > 0 && shellIdx > mainClose && shellIdx < appIdx, '#stealth-shell must sit between </main> and app.js');
});

test('stealth pure helpers sanitize skins, block mid-run, cloak metadata, and emit zero game words', async () => {
  const {
    STEALTH_SKINS,
    sanitizeStealthSkin,
    isStealthBlockedState,
    getStealthFilename,
    getStealthMeta,
    formatStealthStatus,
  } = await import('../static/js/stealth.js');

  assert.deepEqual([...STEALTH_SKINS], ['vscode', 'excel', 'chatgpt', 'claude', 'obsidian']);
  assert.equal(sanitizeStealthSkin('excel'), 'excel');
  assert.equal(sanitizeStealthSkin('claude'), 'claude');
  for (const bad of ['notion', '', null, undefined, '__proto__', 'constructor']) {
    assert.equal(sanitizeStealthSkin(bad), 'vscode', `bad skin ${String(bad)} must coerce to vscode`);
  }

  assert.equal(isStealthBlockedState({ finishing: true, engineStatus: 'idle', isBattleTyping: false, battleTypingLocked: true }), true);
  assert.equal(isStealthBlockedState({ finishing: false, engineStatus: 'running', isBattleTyping: false, battleTypingLocked: true }), true);
  assert.equal(isStealthBlockedState({ finishing: false, engineStatus: 'idle', isBattleTyping: true, battleTypingLocked: false }), true);
  assert.equal(isStealthBlockedState({ finishing: false, engineStatus: 'idle', isBattleTyping: false, battleTypingLocked: true }), false);
  assert.equal(isStealthBlockedState({ finishing: false, engineStatus: 'finished', isBattleTyping: false, battleTypingLocked: true }), false);
  assert.equal(isStealthBlockedState({ finishing: false, engineStatus: 'idle', isBattleTyping: true, battleTypingLocked: true }), false);

  assert.equal(getStealthFilename('speed-30'), 'notes-30.ts');
  assert.equal(getStealthFilename('speed-60'), 'notes-60.ts');
  assert.equal(getStealthFilename('quotes'), 'brief.md');
  assert.equal(getStealthFilename('journey-4'), 'doc-4.md');

  assert.equal(getStealthMeta('vscode', 'speed-30', false).title, 'notes-30.ts — workspace');
  assert.equal(getStealthMeta('vscode', 'quotes', false).title, 'brief.md — workspace');
  assert.equal(getStealthMeta('excel', 'speed-30', false).title, 'Q4_Tracker.xlsx');
  assert.equal(getStealthMeta('chatgpt', 'speed-30', false).title, 'New chat');
  assert.equal(getStealthMeta('claude', 'speed-30', false).title, 'New chat');

  for (const skin of STEALTH_SKINS) {
    for (const cb of [false, true]) {
      const meta = getStealthMeta(skin, 'speed-30', cb);
      assert.ok(meta.favicon.startsWith('data:image/svg+xml,'), `${skin} favicon must be inline SVG data URI`);
      assert.ok(!/https?:\/\//i.test(meta.favicon), `${skin} favicon must not reference remote URL`);
      assert.ok(!/neko/i.test(meta.favicon) && !/neko/i.test(meta.title), `${skin} meta must not contain neko`);
    }
  }
  assert.ok(getStealthMeta('excel', 'speed-30', false).favicon.includes('%23217346'));
  assert.ok(getStealthMeta('excel', 'speed-30', true).favicon.includes('%230b4ab8'));
  assert.ok(getStealthMeta('claude', 'speed-30', false).favicon.includes('%23d97757'));
  assert.ok(getStealthMeta('claude', 'speed-30', true).favicon.includes('%23ff9f43'));
  assert.equal(getStealthMeta('obsidian', 'speed-30', false).title, 'Daily Note 30 — notes-vault');
  assert.equal(getStealthMeta('obsidian', 'quotes', false).title, 'Reading Notes — notes-vault');
  assert.ok(getStealthMeta('obsidian', 'speed-30', false).favicon.includes('%23a882ff'));
  assert.ok(getStealthMeta('obsidian', 'speed-30', true).favicon.includes('%23ff9f43'));

  const states = {
    idle: { phase: 'idle', seconds: 30, wpm: 0, acc: 0, totalPoints: 1250, lastDelta: null, story: null },
    running: { phase: 'running', seconds: 19, wpm: 72, acc: 98.4, totalPoints: 1250, lastDelta: null, story: null },
    finished: { phase: 'finished', seconds: 0, wpm: 76, acc: 97.5, totalPoints: 1250, lastDelta: 42, story: null },
    finishedWithZeroDelta: { phase: 'finished', seconds: 0, wpm: 12, acc: 40, totalPoints: 0, lastDelta: 0, story: null },
    finishedWithNullDelta: { phase: 'finished', seconds: 0, wpm: 50, acc: 95, totalPoints: 0, lastDelta: null, story: null },
    journeyClear: { phase: 'finished', seconds: 44, wpm: 80, acc: 99, totalPoints: 1250, lastDelta: 85, story: { chapter_id: 2, stars: 3 } },
    offline: { phase: 'idle', seconds: 30, wpm: 0, acc: 0, totalPoints: 0, lastDelta: null, story: null, offline: true },
  };
  for (const skin of STEALTH_SKINS) {
    for (const [name, st] of Object.entries(states)) {
      const out = formatStealthStatus(skin, st);
      assert.ok(!/neko|wpm|point|star/i.test(out), `game word leaked in ${skin}/${name}: ${out}`);
    }
    assert.equal(formatStealthStatus(skin, states.offline), 'offline');
  }

  assert.equal(formatStealthStatus('vscode', states.idle), '00:30 · 1,250');
  assert.ok(formatStealthStatus('vscode', states.finished).includes('· +42 (1,250)'));
  assert.equal(formatStealthStatus('vscode', states.journeyClear), 'doc-2 · 3/3 · +85 (1,250)');
  assert.equal(formatStealthStatus('excel', states.idle), '00:30  SUM: 1,250');
  assert.equal(formatStealthStatus('excel', states.journeyClear), 'doc-2  3/3  SUM: 1,250 (+85)');
  assert.equal(formatStealthStatus('chatgpt', states.journeyClear), 'doc-2 · 3/3 · 1,250 (+85)');
  assert.equal(formatStealthStatus('claude', states.journeyClear), 'doc-2 · 3/3 · 1,250 (+85)');
});

test('createStealthController reparents cleanly, locks mid-run controls, redirects Tab, guards locked chapters, and escapes activeLine', async () => {
  const saved = { document: globalThis.document };
  const docListeners = new Map();
  const rootEl = makeMockEl('html');
  const iconLink = makeMockEl('link');
  iconLink.setAttribute('href', '/favicon.svg');
  const typingSection = makeMockEl('section');
  const hud = makeMockEl('div');
  const stageEl = makeMockEl('div');
  const quoteSourceLine = makeMockEl('p');
  const shellEl = makeMockEl('section');
  shellEl.hidden = true;
  const inputEl = makeMockEl('input');
  typingSection.append(hud, stageEl, quoteSourceLine);

  const mockDoc = {
    documentElement: rootEl,
    title: 'Neko Type',
    activeElement: null,
    createElement: (tag) => makeMockEl(tag),
    createElementNS: (_ns, tag) => makeMockEl(tag),
    querySelector: (sel) => (sel === 'link[rel="icon"]' ? iconLink : null),
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
  };
  globalThis.document = mockDoc;

  try {
    const { createStealthController } = await import('../static/js/stealth.js');
    const selectedModes = [];
    let layoutSyncs = 0;
    const ctrl = createStealthController({
      shellEl,
      stageEl,
      inputEl,
      onSelectMode: (m) => selectedModes.push(m),
      onCycleQuoteLength: () => {},
      onSelectSkin: () => {},
      onToggleCb: () => {},
      onRestart: () => {},
      onExit: () => {},
      onLayoutSync: () => { layoutSyncs += 1; },
    });

    const baseOpts = {
      modeId: 'speed-30',
      unlockedChapters: new Set([1, 2]),
      quoteLength: 'short',
      cbMode: false,
      status: { phase: 'idle', seconds: 30, wpm: 0, acc: 0, totalPoints: 100, lastDelta: null, story: null },
    };

    ctrl.enter('vscode', baseOpts);
    assert.equal(ctrl.isActive(), true);
    assert.equal(shellEl.hidden, false);
    assert.ok(shellEl.contains(stageEl), 'stageEl must be reparented inside #stealth-shell');
    assert.equal(rootEl.dataset.stealth, 'vscode');
    assert.equal(mockDoc.title, 'notes-30.ts — workspace');
    assert.equal(layoutSyncs, 1);

    ctrl.setSkin('excel', baseOpts);
    assert.equal(ctrl.getSkin(), 'excel');
    assert.ok(shellEl.contains(stageEl));
    const payload = '<img onerror=1> alpha beta';
    ctrl.updateStatus(baseOpts.status, payload);
    const fxEl = shellEl.querySelector('.sx-fx-text');
    assert.ok(fxEl, 'excel must render .sx-fx-text');
    assert.equal(fxEl.textContent, payload);
    assert.equal(fxEl.innerHTMLWrites, 0);

    for (const skin of ['chatgpt', 'claude', 'obsidian']) {
      ctrl.setSkin(skin, baseOpts);
      assert.ok(shellEl.contains(stageEl));
    }

    const lockedBtn = shellEl.querySelector('[data-mode-id="journey-3"]');
    assert.ok(lockedBtn, 'journey-3 nav button missing');
    assert.equal(lockedBtn.disabled, true);
    assert.ok(/\[locked\]|·/.test(lockedBtn.textContent), 'locked chapter needs non-color indicator');
    lockedBtn.click();
    assert.deepEqual(selectedModes, []);

    const unlockedBtn = shellEl.querySelector('[data-mode-id="journey-2"]');
    assert.equal(unlockedBtn.disabled, false);

    ctrl.setLocked(true);
    const lockable = shellEl.querySelectorAll('[data-stealth-lock]');
    assert.ok(lockable.length >= 10, 'expected lockable nav/skin/exit/new-chat controls');
    for (const el of lockable) assert.equal(el.disabled, true, `expected locked: ${el.textContent}`);
    const restartBtn = shellEl.querySelector('.stealth-restart-btn');
    assert.ok(restartBtn, 'missing .stealth-restart-btn');
    assert.equal(restartBtn.disabled, false, 'restart button stays enabled for Tab+Enter');

    mockDoc.activeElement = inputEl;
    let prevented = false;
    for (const fn of docListeners.get('keydown') || []) {
      fn({ key: 'Tab', shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, preventDefault() { prevented = true; } });
    }
    assert.equal(prevented, true);
    assert.equal(restartBtn.focused, true);

    // Unlocking keeps journey-3 disabled because it is not unlocked
    ctrl.setLocked(false);
    assert.equal(lockedBtn.disabled, true);
    assert.equal(unlockedBtn.disabled, false);

    ctrl.exit();
    assert.equal(ctrl.isActive(), false);
    assert.equal(shellEl.hidden, true);
    assert.equal(stageEl.parentElement, typingSection);
    assert.equal(stageEl.nextSibling, quoteSourceLine);
    assert.equal(rootEl.dataset.stealth, undefined);
    assert.equal(mockDoc.title, 'Neko Type');
    assert.equal(iconLink.getAttribute('href'), '/favicon.svg');

    const src = fs.readFileSync('static/js/stealth.js', 'utf8');
    assert.ok(!/\.innerHTML\s*=/.test(src), 'stealth.js must never assign innerHTML');
    for (const label of ['code ▾', 'sheet ▾', 'gpt ▾', 'claude ▾', 'note ▾']) {
      assert.ok(src.includes(label), `missing corner trigger label ${label}`);
    }
  } finally {
    Object.assign(globalThis, saved);
  }
});

test('app.js wires stealth controller, Alt+Shift+S, scene guards, reload restoration, and accuracy fallback', () => {
  const src = fs.readFileSync('static/js/app.js', 'utf8');
  assert.ok(src.includes("from './stealth.js'"), 'app.js must import from ./stealth.js');
  assert.ok(src.includes("STORAGE_STEALTH_ACTIVE = 'neko_stealth_active'"), 'missing STORAGE_STEALTH_ACTIVE');
  assert.ok(src.includes("STORAGE_STEALTH_SKIN = 'neko_stealth_skin'"), 'missing STORAGE_STEALTH_SKIN');
  assert.ok(
    /e\.altKey\s*&&\s*e\.shiftKey[\s\S]{0,60}e\.code\s*===\s*'KeyS'/.test(src),
    'app.js must bind Alt+Shift+S via e.code === KeyS',
  );
  for (const fn of ['journeyScene.start()', 'coffeeScene.start()', 'landingHero.start()', 'track.start()']) {
    const escaped = fn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.ok(
      new RegExp(`if\\s*\\(!stealth\\.isActive\\(\\)\\)\\s*${escaped}`).test(src),
      `${fn} must be guarded by if (!stealth.isActive())`,
    );
  }
  assert.ok(src.includes('.liveAccuracy'), 'stealth status must read O(1) liveAccuracy from engine snapshot');
  assert.ok(/requestAnimationFrame\(\(\)\s*=>\s*view\.syncLayout\(\)\)/.test(src), 'must call view.syncLayout inside rAF');

  const bootIdx = src.indexOf('await bootstrapCatalogAndProfile();');
  assert.ok(bootIdx > 0, 'missing bootstrapCatalogAndProfile boot call');
  const bootTail = src.slice(bootIdx);
  assert.ok(bootTail.includes('document.documentElement.dataset.stealth'), 'boot must check dataset.stealth');
  assert.ok(bootTail.includes('roomCode'), 'boot stealth restoration must preserve roomCode');
  assert.ok(
    src.indexOf('createStealthController(') < src.indexOf("localStorage.getItem(STORAGE_CB_MODE)"),
    'stealth must be instantiated before applyCbMode boot call',
  );
});

test('styles.css overrides translucent light surfaces and all filled accent/points badges in dark modes', () => {
  const css = fs.readFileSync('static/styles.css', 'utf8');
  assertBalancedBraces(css, 'static/styles.css');

  // Critical 1: translucent light surfaces must switch to dark surface + var(--text)
  for (const sel of [
    'html.dark-mode .landing-topbar',
    'html.dark-mode .landing-centerpiece',
    'html.dark-mode .landing-scroll-cue',
    'html.dark-mode .track-badge',
    'html.dark-mode .track-lap-pill:not(.is-you)',
    'html.dark-mode.cb-mode .landing-topbar',
    'html.dark-mode.cb-mode .landing-centerpiece',
    'html.dark-mode.cb-mode .landing-scroll-cue',
    'html.dark-mode.cb-mode .track-badge',
    'html.dark-mode.cb-mode .track-lap-pill:not(.is-you)',
  ]) {
    assert.ok(css.includes(sel), `missing dark translucent override: ${sel}`);
  }
  assert.match(css, /html\.dark-mode \.landing-topbar[\s\S]*?rgba\(\s*37\s*,\s*29\s*,\s*23/i);
  assert.match(css, /html\.dark-mode\.cb-mode \.landing-topbar[\s\S]*?rgba\(\s*24\s*,\s*28\s*,\s*36/i);

  // Critical 2: .nav-play-btn uses --accent-ink without clobbering .active in dark mode, and all filled badges use --accent-ink
  assert.match(extractRuleBody(css, '.nav-play-btn'), /color:\s*var\(--accent-ink\)/);
  assert.match(extractRuleBody(css, '.nav-play-btn.active'), /color:\s*#ffe08a/i);
  assert.match(extractRuleBody(css, 'html.dark-mode.cb-mode .nav-play-btn.active'), /color:\s*var\(--accent-ink\)/);
  assert.ok(!/html\.dark-mode \.nav-play-btn[,\s\{]/.test(css), 'dark .nav-play-btn must not clobber .active');
  const dark = extractVars(extractRuleBody(css, 'html.dark-mode'));
  const darkCb = extractVars(extractRuleBody(css, 'html.dark-mode.cb-mode'));
  assertAA('dark .nav-play-btn.active ink on --border', '#ffe08a', dark['--border']);
  assertAA('dark-cb .nav-play-btn.active ink on --border', darkCb['--accent-ink'], darkCb['--border']);
  assertAA('dark #btn-house-edit.active ink on --points', dark['--accent-ink'], dark['--points']);
  assertAA('dark-cb #btn-house-edit.active ink on --points', darkCb['--accent-ink'], darkCb['--points']);

  for (const badge of [
    '.guide-pill.active',
    '.tag-you',
    '.trail-num-badge',
    '.track-lap-pill.is-you',
    '.race-wrap-beach .race-lane-label.is-you',
    '.race-wrap-beach .race-lane-label.is-you .race-lane-wpm',
    '.house-edit-hint',
    '.house-cat-card:hover:not(:disabled) .btn-dex-equip',
    '#btn-house-edit.active',
  ]) {
    assert.match(extractRuleBody(css, badge), /color:\s*var\(--accent-ink\)/, `missing var(--accent-ink) on ${badge}`);
  }
});

test('typing-view syncLayout realigns caret and scroll when activeIndex === words.length (post-finish)', async () => {
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    getComputedStyle: globalThis.getComputedStyle,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };
  try {
    globalThis.window = { matchMedia: () => ({ matches: true }), addEventListener() {} };
    globalThis.document = {
      createElement: (tag) => makeMockEl(tag),
      createDocumentFragment: () => ({ ...makeMockEl('fragment'), isFragment: true }),
      body: makeMockEl('body'),
      getElementById: () => null,
    };
    globalThis.getComputedStyle = () => ({ lineHeight: '30px' });
    globalThis.requestAnimationFrame = () => 1;
    globalThis.cancelAnimationFrame = () => {};

    const { createTypingView } = await import(`../static/js/typing-view.js?t=${Date.now() + 1}`);
    const wordsInnerEl = makeMockEl('div');
    const caretEl = makeMockEl('div');
    const stageEl = makeMockEl('div');
    const typingSectionEl = makeMockEl('section');
    typingSectionEl.appendChild(stageEl);
    wordsInnerEl.getBoundingClientRect = () => ({ top: 0, left: 0, right: 300, width: 300, height: 120 });

    const view = createTypingView({
      stageEl, wordsInnerEl, caretEl,
      focusOverlayEl: makeMockEl('div'), timerEl: makeMockEl('span'), timerLabelEl: makeMockEl('span'),
      liveWpmEl: makeMockEl('span'), resultsEl: makeMockEl('section'), typingSectionEl,
      resWpmEl: makeMockEl('span'), resAccEl: makeMockEl('span'), resRawEl: makeMockEl('span'),
      resCharsEl: makeMockEl('span'), resLapsEl: makeMockEl('span'), resPointsEl: makeMockEl('span'),
      resNoteEl: makeMockEl('p'), resChartEl: makeMockEl('div'), errorBannerEl: makeMockEl('div'),
    });

    view.renderWords(['hi', 'ok']);
    const lastWord = wordsInnerEl.children[1];
    let lastRight = 50;
    let lastTop = 0;
    lastWord.getBoundingClientRect = () => ({ top: lastTop, left: 30, right: lastRight, width: lastRight - 30, height: 30 });
    lastWord.children[1].getBoundingClientRect = () => ({ top: lastTop, left: 40, right: lastRight, width: lastRight - 40, height: 30 });

    // Simulate Quote/Journey completion where typing-engine sets activeIndex = words.length (2)
    view.syncSnapshot({ status: 'finished', activeIndex: 2, typed: ['hi', 'ok'], remainingSecs: 5, liveWpm: 60 }, [1]);
    lastRight = 112;
    lastTop = 28;
    view.syncLayout();
    assert.equal(caretEl.style.transform, 'translate3d(112.00px, 31.00px, 0)');
  } finally {
    Object.assign(globalThis, saved);
  }
});

test('createStealthController redirects Tab to restart button when focus is on body after finish blur', async () => {
  const saved = { document: globalThis.document };
  const docListeners = new Map();
  const rootEl = makeMockEl('html');
  const bodyEl = makeMockEl('body');
  const iconLink = makeMockEl('link');
  iconLink.setAttribute('href', '/favicon.svg');
  const typingSection = makeMockEl('section');
  const stageEl = makeMockEl('div');
  const shellEl = makeMockEl('section');
  shellEl.hidden = true;
  const inputEl = makeMockEl('input');
  typingSection.appendChild(stageEl);

  const mockDoc = {
    documentElement: rootEl,
    body: bodyEl,
    title: 'Neko Type',
    activeElement: bodyEl,
    createElement: (tag) => makeMockEl(tag),
    createElementNS: (_ns, tag) => makeMockEl(tag),
    querySelector: (sel) => (sel === 'link[rel="icon"]' ? iconLink : null),
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
  };
  globalThis.document = mockDoc;

  try {
    const { createStealthController } = await import(`../static/js/stealth.js?t=${Date.now() + 2}`);
    const ctrl = createStealthController({
      shellEl, stageEl, inputEl,
      onSelectMode: () => {}, onCycleQuoteLength: () => {}, onSelectSkin: () => {},
      onToggleCb: () => {}, onRestart: () => {}, onExit: () => {}, onLayoutSync: () => {},
    });
    ctrl.enter('vscode', {
      modeId: 'speed-30', unlockedChapters: new Set([1]), quoteLength: 'all', cbMode: false,
      status: { phase: 'finished', seconds: 0, wpm: 70, acc: 98, totalPoints: 200, lastDelta: 30, story: null },
    });

    const restartBtn = shellEl.querySelector('.stealth-restart-btn');
    let prevented = false;
    mockDoc.activeElement = bodyEl;
    for (const fn of docListeners.get('keydown') || []) {
      fn({ key: 'Tab', shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, preventDefault() { prevented = true; } });
    }
    assert.equal(prevented, true, 'Tab on body (after finish blur) must be intercepted');
    assert.equal(restartBtn.focused, true, 'Tab on body must focus .stealth-restart-btn');

    // Tabbing while already on restartBtn inside #stealth-shell must NOT trap focus
    prevented = false;
    mockDoc.activeElement = restartBtn;
    for (const fn of docListeners.get('keydown') || []) {
      fn({ key: 'Tab', shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, preventDefault() { prevented = true; } });
    }
    assert.equal(prevented, false, 'Tab while inside #stealth-shell on restartBtn must not trap focus');
    ctrl.exit();
  } finally {
    Object.assign(globalThis, saved);
  }
});

test('app.js guards finishSoloRun post-await race, onRestart during finishing, and offline journey selection', () => {
  const src = fs.readFileSync('static/js/app.js', 'utf8');
  assert.ok(/if\s*\(currentRun\?\.run_id\s*!==\s*runId\)\s*return;/.test(src), 'finishSoloRun must guard stale run_id after await');
  const onRestartIdx = src.indexOf('onRestart() {');
  assert.ok(onRestartIdx > 0, 'missing onRestart in app.js');
  assert.ok(src.slice(onRestartIdx, onRestartIdx + 120).includes('if (finishing) return;'), 'onRestart must return early while finishing');
  const onSelectIdx = src.indexOf('onSelectMode(modeId) {');
  assert.ok(onSelectIdx > 0, 'missing onSelectMode in app.js');
  const onSelectBody = src.slice(onSelectIdx, onRestartIdx);
  assert.ok(
    onSelectBody.includes('catalogData?.story_chapters') && onSelectBody.includes('markStealthOffline()'),
    'onSelectMode must check catalogData.story_chapters before switching to journey',
  );
});

test('stealth polish: Claude Sonnet 5.5, multi-turn chat filler, dynamic Excel rows, VS Code syntax tokens, and hint modal', async () => {
  const {
    calcExcelRowCount,
    shouldShowStealthHint,
    createStealthController,
  } = await import(`../static/js/stealth.js?t=${Date.now() + 3}`);

  assert.equal(shouldShowStealthHint({ fromReload: false, dismissed: false }), true);
  assert.equal(shouldShowStealthHint({ fromReload: true, dismissed: false }), false);
  assert.equal(shouldShowStealthHint({ fromReload: false, dismissed: true }), false);

  assert.equal(calcExcelRowCount(0), 18);
  assert.equal(calcExcelRowCount(400), 18);
  assert.ok(calcExcelRowCount(1200) >= 44, `expected >= 44 rows for 1200px viewport, got ${calcExcelRowCount(1200)}`);
  assert.equal(calcExcelRowCount(99999), 120);

  const saved = { document: globalThis.document, window: globalThis.window, requestAnimationFrame: globalThis.requestAnimationFrame };
  const docListeners = new Map();
  const winListeners = new Map();
  const rootEl = makeMockEl('html');
  const iconLink = makeMockEl('link');
  iconLink.setAttribute('href', '/favicon.svg');
  const typingSection = makeMockEl('section');
  const stageEl = makeMockEl('div');
  const shellEl = makeMockEl('section');
  shellEl.hidden = true;
  const inputEl = makeMockEl('input');
  let openDialog = null;
  typingSection.appendChild(stageEl);

  globalThis.window = {
    innerHeight: 1100,
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
  };
  globalThis.requestAnimationFrame = (fn) => { fn(0); return 1; };
  globalThis.document = {
    documentElement: rootEl,
    body: makeMockEl('body'),
    title: 'Neko Type',
    activeElement: null,
    createElement: (tag) => makeMockEl(tag),
    createElementNS: (_ns, tag) => makeMockEl(tag),
    querySelector: (sel) => (sel === 'link[rel="icon"]' ? iconLink : sel === 'dialog[open]' ? openDialog : null),
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
  };

  try {
    const ctrl = createStealthController({
      shellEl, stageEl, inputEl,
      onSelectMode: () => {}, onCycleQuoteLength: () => {}, onSelectSkin: () => {},
      onToggleCb: () => {}, onRestart: () => {}, onExit: () => {}, onLayoutSync: () => {},
    });
    const opts = {
      modeId: 'speed-30', unlockedChapters: new Set([1]), quoteLength: 'all', cbMode: false,
      status: { phase: 'idle', seconds: 30, wpm: 0, acc: 0, totalPoints: 100, lastDelta: null, story: null },
    };

    // VS Code filler code with syntax highlighting tokens & matching gutter
    ctrl.enter('vscode', opts);
    assert.ok(shellEl.querySelectorAll('.sv-kw').length >= 4, 'vscode needs .sv-kw syntax tokens');
    assert.ok(shellEl.querySelectorAll('.sv-fn').length >= 2, 'vscode needs .sv-fn syntax tokens');
    assert.ok(shellEl.querySelectorAll('.sv-str').length >= 2, 'vscode needs .sv-str syntax tokens');
    assert.ok(shellEl.querySelectorAll('.sv-type').length >= 2, 'vscode needs .sv-type syntax tokens');
    assert.ok(shellEl.querySelector('.sv-gutter').children.length >= 28, 'vscode gutter should span filler code');

    // Excel dynamically fills tall viewport and grows on resize
    ctrl.setSkin('excel', opts);
    const initialRows = shellEl.querySelectorAll('.sx-row-head').length;
    assert.ok(initialRows > 18, `excel should render > 18 rows for 1100px viewport, got ${initialRows}`);
    const gridWrap = shellEl.querySelector('.sx-grid-wrap');
    gridWrap.clientHeight = 1600;
    for (const fn of winListeners.get('resize') || []) fn();
    const grownRows = shellEl.querySelectorAll('.sx-row-head').length;
    assert.ok(grownRows > initialRows, `excel rows should grow on resize (${initialRows} -> ${grownRows})`);
    assert.equal(shellEl.querySelectorAll('.sx-merged-cell').length, 1, 'excel keeps single merged C6:G9 cell');

    // Claude label is Sonnet 5.5 and both chat skins include multi-turn filler messages at top
    for (const [skin, label] of [['chatgpt', 'Workspace 4o'], ['claude', 'Sonnet 5.5']]) {
      ctrl.setSkin(skin, opts);
      assert.equal(shellEl.querySelector('.sc-header').textContent, label);
      const userMsgs = shellEl.querySelectorAll('.sc-msg-user');
      const botMsgs = shellEl.querySelectorAll('.sc-msg-assistant');
      assert.ok(userMsgs.length >= 3, `${skin} should show >= 3 user filler messages`);
      assert.ok(botMsgs.length >= 3, `${skin} should show >= 3 assistant filler messages`);
      for (const m of [...userMsgs, ...botMsgs]) {
        assert.ok(!/neko|wpm|point|star/i.test(m.textContent), `game word leaked in ${skin} filler: ${m.textContent}`);
      }
    }

    // Tab is NOT hijacked while a modal dialog is open
    openDialog = makeMockEl('dialog');
    globalThis.document.activeElement = makeMockEl('button');
    let prevented = false;
    for (const fn of docListeners.get('keydown') || []) {
      fn({ key: 'Tab', shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, preventDefault() { prevented = true; } });
    }
    assert.equal(prevented, false, 'Tab must not be hijacked while #stealth-hint-modal is open');
    ctrl.exit();
  } finally {
    Object.assign(globalThis, saved);
  }

  // HTML, CSS, and app.js hint modal anchors & syntax highlight contrast
  const html = fs.readFileSync('static/index.html', 'utf8');
  const mainClose = html.indexOf('</main>');
  const hintIdx = html.indexOf('id="stealth-hint-modal"');
  assert.ok(hintIdx > mainClose, '#stealth-hint-modal must sit outside .shell (after </main>)');
  assert.ok(html.includes('id="btn-stealth-hint-ok"'), 'missing #btn-stealth-hint-ok');
  assert.ok(html.includes('id="btn-stealth-hint-dismiss"'), 'missing #btn-stealth-hint-dismiss');
  const dialogMatch = html.match(/<dialog id="stealth-hint-modal"[\s\S]*?<\/dialog>/);
  assert.ok(dialogMatch, 'missing #stealth-hint-modal block');
  assert.ok(!/neko|wpm|point|star/i.test(dialogMatch[0]), 'hint modal must not contain game words');
  assert.ok(dialogMatch[0].includes('bottom-right') && dialogMatch[0].includes('bottom-left'), 'hint modal must mention corner buttons');

  const stealthCss = fs.readFileSync('static/stealth.css', 'utf8');
  assertBalancedBraces(stealthCss, 'static/stealth.css');
  assert.ok(stealthCss.includes('.stealth-hint-modal'), 'missing .stealth-hint-modal CSS');
  for (const tok of ['.sv-kw', '.sv-kw2', '.sv-type', '.sv-fn', '.sv-var', '.sv-str', '.sv-num', '.sv-cm']) {
    const body = extractRuleBody(stealthCss, tok);
    const m = body.match(/color:\s*(#[0-9a-f]{6})/i);
    assert.ok(m, `missing hex color for ${tok}`);
    assertAA(`vscode ${tok} on #1e1e1e`, m[1], '#1e1e1e');
  }

  const appSrc = fs.readFileSync('static/js/app.js', 'utf8');
  assert.ok(appSrc.includes("STORAGE_STEALTH_HINT_DISMISSED = 'neko_stealth_hint_dismissed'"), 'missing hint dismiss storage key');
  assert.ok(appSrc.includes('shouldShowStealthHint'), 'app.js must call shouldShowStealthHint');
});

test('stealth.css keeps button reset at zero specificity and styles VS Code typing slot as comment green', () => {
  const css = fs.readFileSync('static/stealth.css', 'utf8');
  assertBalancedBraces(css, 'static/stealth.css');

  // ID-level `#stealth-shell button { color: inherit }` would override `.sc-composer .stealth-restart-btn`
  assert.ok(!/(^|[}\r\n])\s*#stealth-shell\s+button\s*\{/m.test(css), 'use :where(#stealth-shell button) so button color overrides win');
  assert.ok(css.includes(':where(#stealth-shell button)'), 'missing zero-specificity :where(#stealth-shell button) reset');

  const slotBody = extractRuleBody(css, '.sv-code-col .stealth-typing-slot');
  const slotVars = extractVars(slotBody);
  assert.equal(slotVars['--muted'], '#6a9955');
  assert.equal(slotVars['--text'], '#98c379');
  assertAA('vscode comment untyped', slotVars['--muted'], '#1e1e1e');
  assertAA('vscode comment typed', slotVars['--text'], '#1e1e1e');
});

test('chat + button switches filler topics across business, programming, data, finance and persists across skins', async () => {
  const { CHAT_TOPICS, sanitizeChatTopic, createStealthController } = await import(`../static/js/stealth.js?t=${Date.now() + 4}`);

  assert.deepEqual([...CHAT_TOPICS], ['business', 'programming', 'data', 'finance']);
  assert.equal(sanitizeChatTopic('finance'), 'finance');
  assert.equal(sanitizeChatTopic('unknown'), 'business');
  assert.equal(sanitizeChatTopic('__proto__'), 'business');

  const saved = { document: globalThis.document, localStorage: globalThis.localStorage };
  const store = new Map();
  const docListeners = new Map();
  const rootEl = makeMockEl('html');
  const iconLink = makeMockEl('link');
  iconLink.setAttribute('href', '/favicon.svg');
  const typingSection = makeMockEl('section');
  const stageEl = makeMockEl('div');
  const shellEl = makeMockEl('section');
  shellEl.hidden = true;
  const inputEl = makeMockEl('input');
  typingSection.appendChild(stageEl);

  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
  };
  globalThis.document = {
    documentElement: rootEl,
    body: makeMockEl('body'),
    title: 'Neko Type',
    activeElement: null,
    createElement: (tag) => makeMockEl(tag),
    createElementNS: (_ns, tag) => makeMockEl(tag),
    querySelector: (sel) => (sel === 'link[rel="icon"]' ? iconLink : null),
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
  };

  try {
    const ctrl = createStealthController({
      shellEl, stageEl, inputEl,
      onSelectMode: () => {}, onCycleQuoteLength: () => {}, onSelectSkin: () => {},
      onToggleCb: () => {}, onRestart: () => {}, onExit: () => {}, onLayoutSync: () => {},
    });
    const opts = {
      modeId: 'speed-30', unlockedChapters: new Set([1]), quoteLength: 'all', cbMode: false,
      status: { phase: 'idle', seconds: 30, wpm: 0, acc: 0, totalPoints: 100, lastDelta: null, story: null },
    };

    ctrl.enter('chatgpt', opts);
    const plusBtn = shellEl.querySelector('.sc-plus-btn');
    assert.ok(plusBtn, 'chatgpt missing .sc-plus-btn');
    assert.equal(plusBtn.tagName, 'BUTTON');
    const topicMenu = shellEl.querySelector('.sc-topic-menu');
    assert.ok(topicMenu && topicMenu.hidden === true, 'topic menu should start hidden');

    plusBtn.click();
    assert.equal(topicMenu.hidden, false, 'clicking + opens topic menu');

    const seenFirstMsgs = new Set();
    for (const id of CHAT_TOPICS) {
      const item = shellEl.querySelector(`[data-chat-topic="${id}"]`);
      assert.ok(item, `missing topic option ${id}`);
      item.click();
      assert.equal(topicMenu.hidden, true, `selecting ${id} closes menu`);
      assert.equal(store.get('neko_stealth_chat_topic'), id);
      const msgs = shellEl.querySelector('.sc-messages').children;
      assert.equal(msgs.length, 6, `${id} should render 3 exchanges (6 messages)`);
      const botMsgs = msgs.filter((m) => m.classList.contains('sc-msg-assistant'));
      assert.ok(botMsgs[0].textContent.length >= 320 && botMsgs[0].textContent.includes('\n'), `${id} reply 1 should be a longer multi-line response`);
      assert.ok(botMsgs[1].textContent.length >= 300 && botMsgs[1].textContent.includes('\n'), `${id} reply 2 should be a longer multi-line response`);
      const text = msgs.map((m) => m.textContent).join(' ');
      assert.ok(!/neko|wpm|point|star/i.test(text), `game word leaked in ${id}: ${text}`);
      seenFirstMsgs.add(msgs[0].textContent);
      plusBtn.click();
    }
    assert.equal(seenFirstMsgs.size, 4, 'each topic must have distinct filler conversation');

    // Escape closes topic menu
    for (const fn of docListeners.get('keydown') || []) fn({ key: 'Escape' });
    assert.equal(topicMenu.hidden, true);

    // Selected topic ('finance') persists when switching to Claude
    const financeFirst = shellEl.querySelector('.sc-messages').children[0].textContent;
    ctrl.setSkin('claude', opts);
    assert.equal(shellEl.querySelector('.sc-messages').children[0].textContent, financeFirst);
    assert.ok(shellEl.querySelector('[data-chat-topic="finance"]').classList.contains('is-active'));
    ctrl.exit();
  } finally {
    Object.assign(globalThis, saved);
  }

  const css = fs.readFileSync('static/stealth.css', 'utf8');
  assert.ok(extractRuleBody(css, '.sc-main').includes('min-height: 0'), '.sc-main needs min-height: 0 for vertical scrolling on mobile');
  const msgCss = extractRuleBody(css, '.sc-messages');
  assert.ok(msgCss.includes('overflow-y: auto'), '.sc-messages must be vertically scrollable');
  assert.ok(extractRuleBody(css, '.sc-msg-assistant').includes('white-space: pre-line'), '.sc-msg-assistant should preserve newlines');
});

test('obsidian skin renders vault notes, syncs note title and tab cloak, and uses no game words', async () => {
  const { createStealthController } = await import(`../static/js/stealth.js?t=${Date.now() + 5}`);
  const saved = { document: globalThis.document };
  const rootEl = makeMockEl('html');
  const iconLink = makeMockEl('link');
  iconLink.setAttribute('href', '/favicon.svg');
  const typingSection = makeMockEl('section');
  const stageEl = makeMockEl('div');
  const shellEl = makeMockEl('section');
  shellEl.hidden = true;
  typingSection.appendChild(stageEl);

  globalThis.document = {
    documentElement: rootEl,
    body: makeMockEl('body'),
    title: 'Neko Type',
    activeElement: null,
    createElement: (tag) => makeMockEl(tag),
    createElementNS: (_ns, tag) => makeMockEl(tag),
    querySelector: (sel) => (sel === 'link[rel="icon"]' ? iconLink : null),
    addEventListener() {},
  };

  try {
    const ctrl = createStealthController({
      shellEl, stageEl, inputEl: makeMockEl('input'),
      onSelectMode: () => {}, onCycleQuoteLength: () => {}, onSelectSkin: () => {},
      onToggleCb: () => {}, onRestart: () => {}, onExit: () => {}, onLayoutSync: () => {},
    });
    ctrl.enter('obsidian', {
      modeId: 'speed-30', unlockedChapters: new Set([1]), quoteLength: 'all', cbMode: false,
      status: { phase: 'idle', seconds: 30, wpm: 0, acc: 0, totalPoints: 250, lastDelta: null, story: null },
    });
    assert.equal(rootEl.dataset.stealth, 'obsidian');
    assert.equal(globalThis.document.title, 'Daily Note 30 — notes-vault');
    assert.equal(shellEl.querySelector('.so-note-title').textContent, 'Daily Note 30');
    assert.equal(shellEl.querySelector('.so-tab-label').textContent, 'Daily Note 30');
    assert.ok(shellEl.querySelectorAll('.so-tag').length >= 2, 'obsidian should display tag pills');
    assert.ok(shellEl.querySelectorAll('.so-link').length >= 1, 'obsidian should display wiki-links');

    ctrl.syncNav({ modeId: 'journey-1', unlockedChapters: new Set([1]), quoteLength: 'all', cbMode: true });
    assert.equal(shellEl.querySelector('.so-note-title').textContent, 'Note 1');
    assert.equal(globalThis.document.title, 'Note 1 — notes-vault');
    assert.ok(iconLink.getAttribute('href').includes('%23ff9f43'));
    ctrl.exit();
  } finally {
    Object.assign(globalThis, saved);
  }
});

test('stealth viewports show 2 lines (including Excel C6:G7) and typing-view scrolls active line to top in 2-line mode', async () => {
  const css = fs.readFileSync('static/stealth.css', 'utf8');
  for (const [sel, expected] of [
    ['.sv-code-col .words-viewport', 'calc(2 * 14px * 1.8)'],
    ['.sx-merged-cell .words-viewport', 'calc(2 * 13.5px * 1.65)'],
    ['.sc-composer .words-viewport', 'calc(2 * 15px * 1.65)'],
    ['.so-doc .words-viewport', 'calc(2 * 15.5px * 1.75)'],
  ]) {
    assert.ok(extractRuleBody(css, sel).includes(expected), `${sel} should be ${expected}`);
  }
  assert.ok(extractRuleBody(css, '.sx-merged-cell').includes('grid-row: 7 / 9'), '.sx-merged-cell should span 2 rows (C6:G7)');

  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    getComputedStyle: globalThis.getComputedStyle,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };
  try {
    globalThis.window = { matchMedia: () => ({ matches: true }), addEventListener() {} };
    globalThis.document = {
      createElement: (tag) => makeMockEl(tag),
      createDocumentFragment: () => ({ ...makeMockEl('fragment'), isFragment: true }),
      body: makeMockEl('body'),
      getElementById: () => null,
    };
    globalThis.getComputedStyle = () => ({ lineHeight: '30px' });
    globalThis.requestAnimationFrame = () => 1;
    globalThis.cancelAnimationFrame = () => {};

    const { createTypingView } = await import(`../static/js/typing-view.js?t=${Date.now() + 6}`);
    const viewportEl = makeMockEl('div');
    const wordsInnerEl = makeMockEl('div');
    const caretEl = makeMockEl('div');
    const stageEl = makeMockEl('div');
    const typingSectionEl = makeMockEl('section');
    viewportEl.appendChild(wordsInnerEl);
    stageEl.appendChild(viewportEl);
    typingSectionEl.appendChild(stageEl);
    wordsInnerEl.getBoundingClientRect = () => ({ top: 0, left: 0, right: 200, width: 200, height: 90 });

    const view = createTypingView({
      stageEl, wordsInnerEl, caretEl,
      focusOverlayEl: makeMockEl('div'), timerEl: makeMockEl('span'), timerLabelEl: makeMockEl('span'),
      liveWpmEl: makeMockEl('span'), resultsEl: makeMockEl('section'), typingSectionEl,
      resWpmEl: makeMockEl('span'), resAccEl: makeMockEl('span'), resRawEl: makeMockEl('span'),
      resCharsEl: makeMockEl('span'), resLapsEl: makeMockEl('span'), resPointsEl: makeMockEl('span'),
      resNoteEl: makeMockEl('p'), resChartEl: makeMockEl('div'), errorBannerEl: makeMockEl('div'),
    });

    view.renderWords(['line0', 'line1', 'line2']);
    wordsInnerEl.children.forEach((wEl, i) => {
      wEl.offsetTop = i * 30;
      wEl.getBoundingClientRect = () => ({ top: i * 30, left: 0, right: 50, width: 50, height: 30 });
      wEl.children[0].getBoundingClientRect = () => ({ top: i * 30, left: 0, right: 10, width: 10, height: 30 });
    });

    // Normal 3-line viewport: line 1 stays unshifted (keeps line 0 above & line 2 below)
    viewportEl.clientHeight = 90;
    view.syncSnapshot({ status: 'running', activeIndex: 1, typed: ['line0', ''], remainingSecs: 20, liveWpm: 50 }, [0]);
    view.syncLayout();
    assert.equal(wordsInnerEl.style.transform, 'translate3d(0, -0.00px, 0)');

    // Stealth 2-line viewport: line 1 shifts to top so upcoming line 2 stays visible
    viewportEl.clientHeight = 60;
    view.syncLayout();
    assert.equal(wordsInnerEl.style.transform, 'translate3d(0, -30.00px, 0)');
  } finally {
    Object.assign(globalThis, saved);
  }
});

test('stealth exit hint modal includes live corner previews, shortcut pill, and 3s corner switcher pulse', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const html = fs.readFileSync('static/index.html', 'utf8');
  const dialogMatch = html.match(/<dialog id="stealth-hint-modal"[\s\S]*?<\/dialog>/);
  assert.ok(dialogMatch, 'missing #stealth-hint-modal');
  assert.ok(dialogMatch[0].includes('stealth-hint-previews'), 'hint modal must include live corner previews');
  assert.ok(dialogMatch[0].includes('data-hint-side="right"') && dialogMatch[0].includes('data-hint-side="left"'), 'must show both bottom-right and bottom-left previews');
  assert.ok(dialogMatch[0].includes('is-exit') && dialogMatch[0].includes('Exit'), 'must highlight Exit in menu preview');
  assert.ok(dialogMatch[0].includes('<kbd>Alt</kbd>') && dialogMatch[0].includes('<kbd>Shift</kbd>'), 'must show prominent keyboard shortcut pills');
  assert.ok(!/neko|wpm|point|star/i.test(dialogMatch[0]), 'hint modal must not contain game words');

  const css = fs.readFileSync('static/stealth.css', 'utf8');
  assertBalancedBraces(css, 'static/stealth.css');
  assert.ok(css.includes('.stealth-switcher-trigger.is-hint-pulse'), 'missing corner pulse style');
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'), 'missing reduced-motion guard for corner pulse');

  const { createStealthController } = await import('../static/js/stealth.js');
  const saved = { document: globalThis.document, window: globalThis.window };
  const rootEl = makeMockEl('html');
  const iconLink = makeMockEl('link');
  const home = makeMockEl('section');
  const stageEl = makeMockEl('div');
  const inputEl = makeMockEl('input');
  const shellEl = makeMockEl('section');
  home.appendChild(stageEl);
  globalThis.document = {
    documentElement: rootEl,
    body: makeMockEl('body'),
    title: 'Neko Type',
    activeElement: null,
    createElement: (tag) => makeMockEl(tag),
    createElementNS: (_ns, tag) => makeMockEl(tag),
    querySelector: (sel) => (sel === 'link[rel="icon"]' ? iconLink : null),
    addEventListener() {},
  };
  globalThis.window = { addEventListener() {} };
  try {
    const ctrl = createStealthController({ shellEl, stageEl, inputEl });
    ctrl.enter('vscode', { modeId: 'speed-30', unlockedChapters: new Set([1]) });
    const trigger = shellEl.querySelectorAll('.stealth-switcher-trigger')[0];
    assert.ok(trigger, 'missing corner switcher trigger');

    ctrl.pulseSwitcher(3200);
    assert.equal(trigger.classList.contains('is-hint-pulse'), true, 'pulseSwitcher adds is-hint-pulse');
    t.mock.timers.tick(3200);
    assert.equal(trigger.classList.contains('is-hint-pulse'), false, 'is-hint-pulse clears automatically after duration');

    // Clicking trigger clears pulse immediately
    ctrl.pulseSwitcher(3200);
    assert.equal(trigger.classList.contains('is-hint-pulse'), true);
    trigger.click();
    assert.equal(trigger.classList.contains('is-hint-pulse'), false, 'clicking corner trigger clears pulse immediately');
    ctrl.exit();
  } finally {
    Object.assign(globalThis, saved);
  }
});
