import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

function makeMockEl(id = '', tagName = 'DIV') {
  const listeners = new Map();
  const classes = new Set();
  const attrs = new Map();
  const el = {
    id,
    tagName: tagName.toUpperCase(),
    parentElement: null,
    hidden: false,
    disabled: false,
    textContent: '',
    innerHTML: '',
    dataset: {},
    style: {},
    children: [],
    get childElementCount() { return this.children.length; },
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
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    click() {
      if (this.disabled) return;
      for (const fn of listeners.get('click') || []) fn({ target: this, preventDefault() {}, stopPropagation() {} });
    },
    replaceChildren(...xs) { this.children = []; this.append(...xs); },
    append(...xs) {
      for (const x of xs) {
        if (x && typeof x === 'object') x.parentElement = this;
        this.children.push(x);
      }
    },
    appendChild(x) {
      if (x && typeof x === 'object') x.parentElement = this;
      this.children.push(x);
      return x;
    },
    querySelectorAll(sel) {
      const out = [];
      const walk = (node) => {
        if (!node || typeof node !== 'object') return;
        for (const c of node.children || []) {
          if (typeof c === 'object') {
            if (sel.startsWith('.') && c.classList?.contains(sel.slice(1))) out.push(c);
            else if (sel.startsWith('[') && sel.endsWith(']')) {
              const inner = sel.slice(1, -1);
              const eq = inner.indexOf('=');
              if (eq === -1) {
                if (c.getAttribute(inner) !== null) out.push(c);
              } else {
                const k = inner.slice(0, eq);
                const v = inner.slice(eq + 1).replace(/^"|"$/g, '');
                if (c.getAttribute(k) === v) out.push(c);
              }
            }
            walk(c);
          }
        }
      };
      walk(this);
      return out;
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
  };
  return el;
}

function installDom() {
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: (tag = 'div') => makeMockEl('', tag),
  };
  return () => { globalThis.document = prevDoc; };
}

function textOf(node) {
  if (typeof node === 'string') return node;
  if (!node || typeof node !== 'object') return '';
  return node.textContent + (node.children || []).map(textOf).join('');
}

test('deriveKeyMastery derives key bands from landing pairs with start-pair fallback', async () => {
  const { deriveKeyMastery, QWERTY_ROWS } = await import('../static/js/train.js');
  assert.deepEqual(QWERTY_ROWS, ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']);

  const map = deriveKeyMastery([
    { pair: 'br', hits: 16, misses: 4, accuracy: 80.0, avg_ms: 260, weakness: 0.72, band: 'weak' },
    { pair: 'er', hits: 19, misses: 1, accuracy: 95.0, avg_ms: 170, weakness: 0.25, band: 'watch' },
    { pair: 'th', hits: 25, misses: 0, accuracy: 100.0, avg_ms: 120, weakness: 0.0, band: 'strong' },
    // 'q' only appears as starting letter in 'qu' (landing samples on 'q' < 5 -> fallback to start pairs)
    { pair: 'qu', hits: 15, misses: 5, accuracy: 75.0, avg_ms: 280, weakness: 0.85, band: 'weak' },
    { pair: 'zz', hits: 2, misses: 1, accuracy: 66.7, avg_ms: 300, weakness: 0.0, band: 'untested' },
  ]);

  assert.equal(map.get('r').band, 'weak', 'r lands on weak br (20 attempts) and watch er');
  assert.equal(map.get('h').band, 'strong', 'h lands on strong th');
  assert.equal(map.get('q').band, 'weak', 'q falls back to starting pair qu when no landing pairs qualify');
  assert.equal(map.get('z').band, 'untested', 'z with <5 attempts remains untested');
  assert.equal(map.get('x').band, 'untested', 'unseen key x is untested');
});

test('createTrainController handles calibration, QWERTY explorer, custom pairs, 2-click reset, and double-click guard', async () => {
  const cleanup = installDom();
  try {
    const { createTrainController, renderDrillResults } = await import('../static/js/train.js');
    const container = makeMockEl('solo-train-panel');

    const masteryFresh = {
      total_attempts: 8,
      tracked_pairs: 2,
      median_ms: 170,
      pairs: [
        { pair: 'th', hits: 5, misses: 0, accuracy: 100, avg_ms: 160, weakness: 0, band: 'strong' },
        { pair: 'er', hits: 3, misses: 0, accuracy: 100, avg_ms: 180, weakness: 0, band: 'untested' },
      ],
      top_weak: [
        { pair: 'th', hits: 5, misses: 0, accuracy: 100, avg_ms: 160, weakness: 0, band: 'strong' },
      ],
    };

    const masteryRich = {
      total_attempts: 240,
      tracked_pairs: 12,
      median_ms: 170,
      pairs: [
        { pair: 'ec', hits: 16, misses: 4, accuracy: 80.0, avg_ms: 260, weakness: 0.81, band: 'weak' },
        { pair: 'br', hits: 17, misses: 3, accuracy: 85.0, avg_ms: 230, weakness: 0.58, band: 'weak' },
        { pair: 'tr', hits: 18, misses: 2, accuracy: 90.0, avg_ms: 210, weakness: 0.39, band: 'watch' },
        { pair: 'er', hits: 20, misses: 0, accuracy: 100.0, avg_ms: 140, weakness: 0.0, band: 'strong' },
        { pair: 'qu', hits: 16, misses: 4, accuracy: 80.0, avg_ms: 240, weakness: 0.74, band: 'weak' },
        { pair: 'pl', hits: 18, misses: 2, accuracy: 90.0, avg_ms: 200, weakness: 0.35, band: 'watch' },
        { pair: 'st', hits: 20, misses: 0, accuracy: 100.0, avg_ms: 135, weakness: 0.0, band: 'strong' },
        { pair: 'in', hits: 20, misses: 0, accuracy: 100.0, avg_ms: 130, weakness: 0.0, band: 'strong' },
        { pair: 'th', hits: 20, misses: 0, accuracy: 100.0, avg_ms: 125, weakness: 0.0, band: 'strong' },
        { pair: 'cr', hits: 19, misses: 1, accuracy: 95.0, avg_ms: 190, weakness: 0.2, band: 'strong' },
      ],
      top_weak: [
        { pair: 'ec', hits: 16, misses: 4, accuracy: 80.0, avg_ms: 260, weakness: 0.81, band: 'weak' },
        { pair: 'qu', hits: 16, misses: 4, accuracy: 80.0, avg_ms: 240, weakness: 0.74, band: 'weak' },
        { pair: 'br', hits: 17, misses: 3, accuracy: 85.0, avg_ms: 230, weakness: 0.58, band: 'weak' },
        { pair: 'tr', hits: 18, misses: 2, accuracy: 90.0, avg_ms: 210, weakness: 0.39, band: 'watch' },
        { pair: 'pl', hits: 18, misses: 2, accuracy: 90.0, avg_ms: 200, weakness: 0.35, band: 'watch' },
        { pair: 'cr', hits: 19, misses: 1, accuracy: 95.0, avg_ms: 190, weakness: 0.2, band: 'strong' },
      ],
    };

    let currentPayload = masteryFresh;
    const calls = [];
    const fetchImpl = async (url, opts = {}) => {
      calls.push(`${opts.method || 'GET'}:${url}`);
      if (url === '/api/train/reset') {
        currentPayload = masteryFresh;
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      return { ok: true, status: 200, json: async () => currentPayload };
    };

    const started = [];
    let releaseStart = null;
    const onStartDrill = (cfg) => {
      started.push(cfg);
      return new Promise((res) => { releaseStart = res; });
    };

    const ctrl = createTrainController({ container, onStartDrill, fetchImpl });

    // 1. Calibration state (<5 tracked pairs)
    await ctrl.open();
    const startBtnFresh = container.querySelector('[data-train-action="start"]');
    assert.match(startBtnFresh.textContent, /Start Calibration/i);
    assert.match(textOf(container), /calibration/i);

    // 2. Rich mastery state -> 26 QWERTY keys, key-click tray, custom toggle, 25/50 words
    currentPayload = masteryRich;
    await ctrl.refresh();
    const startBtn = container.querySelector('[data-train-action="start"]');
    assert.match(startBtn.textContent, /Start Drill/i);
    const keys = container.querySelectorAll('[data-train-key]');
    assert.equal(keys.length, 26, 'QWERTY explorer must render all 26 a-z keys');

    // Click 'r' key -> reveals tray containing br, tr, er, cr
    const keyR = container.querySelector('[data-train-key="r"]');
    keyR.click();
    const trayPairs = container.querySelectorAll('[data-train-tray-pair]').map((b) => b.getAttribute('data-train-tray-pair'));
    assert.ok(trayPairs.includes('br') && trayPairs.includes('tr') && trayPairs.includes('er'), `expected r-pairs in tray, got ${trayPairs}`);

    // Click a pair in tray -> switches to Custom mode & selects it
    container.querySelector('[data-train-tray-pair="br"]').click();
    assert.equal(ctrl.getSelection().mode, 'custom');
    assert.deepEqual(ctrl.getSelection().pairs, ['br']);

    // Switch length to 50 words
    container.querySelector('[data-train-words="50"]').click();
    assert.equal(ctrl.getSelection().words, 50);

    // Review Focus #5: double-click Start Drill while promise in flight invokes onStartDrill only once
    const startBtnNow = container.querySelector('[data-train-action="start"]');
    startBtnNow.click();
    startBtnNow.click();
    assert.equal(started.length, 1);
    assert.deepEqual(started[0], { mode: 'custom', pairs: ['br'], words: 50 });
    releaseStart();
    await new Promise((r) => setTimeout(r, 0));

    // Review Focus #5: 2-click reset stats confirmation safety
    calls.length = 0;
    const resetBtn1 = container.querySelector('[data-train-action="reset"]');
    resetBtn1.click();
    assert.equal(calls.filter((c) => c.includes('/api/train/reset')).length, 0, 'first click must not reset');
    assert.match(container.querySelector('[data-train-action="reset"]').textContent, /confirm reset\?/i);

    // Disarming resets label without posting
    ctrl.resetConfirmState();
    assert.match(container.querySelector('[data-train-action="reset"]').textContent, /reset stats/i);

    // Arm and confirm -> posts /api/train/reset and refreshes mastery
    container.querySelector('[data-train-action="reset"]').click();
    container.querySelector('[data-train-action="reset"]').click();
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(calls.includes('POST:/api/train/reset'));
    assert.ok(calls.includes('GET:/api/train/mastery'));

    // renderDrillResults helper
    const resBox = makeMockEl('result-train-pairs');
    renderDrillResults(resBox, []);
    assert.equal(resBox.hidden, true);
    renderDrillResults(resBox, [
      { pair: 'ec', hits: 9, misses: 1, accuracy: 90.0, avg_ms: 195 },
      { pair: 'br', hits: 8, misses: 0, accuracy: 100.0, avg_ms: 160 },
    ]);
    assert.equal(resBox.hidden, false);
    assert.match(textOf(resBox), /ec/i);
    assert.match(textOf(resBox), /90%/);
    assert.match(textOf(resBox), /195ms/);
  } finally {
    cleanup();
  }
});

test('index.html has Skill Mastery train banner, results pair container, and clean copy', () => {
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  for (const id of ['solo-train-panel', 'train-drill-banner', 'result-train-pairs', 'btn-train-board']) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id} in index.html`);
  }
  assert.equal(/Katana parry QTE|custom dummy|dummy dojo/i.test(html), false, 'stale dummy dojo copy remains');
});
