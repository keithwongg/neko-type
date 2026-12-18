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

  const dark = extractVars(extractRuleBody(css, 'html.dark-mode'));
  for (const [fg, bg] of pairs) assertAA(`dark ${fg}/${bg}`, dark[fg], dark[bg]);
  assertAA('dark btn ink', '#19130f', dark['--accent']);

  const darkCb = extractVars(extractRuleBody(css, 'html.dark-mode.cb-mode'));
  for (const [fg, bg] of pairs) assertAA(`dark-cb ${fg}/${bg}`, darkCb[fg], darkCb[bg]);
  assertAA('dark-cb btn ink', '#10131a', darkCb['--accent']);
  assertAA('dark-cb cb-pill active ink', '#10131a', darkCb['--error']);

  const qrBody = extractRuleBody(css, 'html.dark-mode .qr-box');
  assert.match(qrBody, /background:\s*#ffffff/i);
  assert.match(qrBody, /#1a120b/i);

  const cbPillBody = extractRuleBody(css, 'html.dark-mode.cb-mode .cb-pill.active');
  assert.match(cbPillBody, /color:\s*(#10131a|var\(--error-extra\))/i);

  assert.match(css, /html\.dark-mode \.btn-primary[\s\S]*?color:\s*#19130f/i);
  assert.match(css, /html\.dark-mode\.cb-mode \.btn-primary[\s\S]*?color:\s*#10131a/i);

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

  for (const skin of ['vscode', 'excel', 'chatgpt', 'claude']) {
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
  for (const skin of ['vscode', 'excel', 'chatgpt', 'claude']) {
    assert.ok(html.includes(`data-stealth-skin="${skin}"`), `missing popover item for ${skin}`);
  }

  const mainClose = html.indexOf('</main>');
  const shellIdx = html.indexOf('id="stealth-shell"');
  const appIdx = html.indexOf('src="/js/app.js"');
  assert.ok(mainClose > 0 && shellIdx > mainClose && shellIdx < appIdx, '#stealth-shell must sit between </main> and app.js');
});
