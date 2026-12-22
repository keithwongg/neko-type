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
    hidden: false,
    disabled: false,
    open: false,
    textContent: '',
    width: 0,
    height: 0,
    children: [],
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
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    async click() {
      for (const fn of listeners.get('click') || []) await fn({ target: el });
    },
    showModal() { el.open = true; attrs.set('open', ''); },
    close() {
      const was = el.open;
      el.open = false;
      attrs.delete('open');
      if (was) {
        // Real HTML <dialog>.close() queues 'close' asynchronously on a later task.
        setImmediate(() => {
          for (const fn of listeners.get('close') || []) fn({ target: el });
        });
      }
    },
    replaceChildren(...xs) { el.children = [...xs]; el.textContent = xs.map((x) => (typeof x === 'string' ? x : x.textContent || '')).join(''); },
    append(...xs) { el.children.push(...xs); },
    appendChild(x) { el.children.push(x); return x; },
    getContext() {
      return {
        imageSmoothingEnabled: false,
        fillStyle: '',
        globalAlpha: 1,
        clearRect() {},
        fillRect() {},
      };
    },
  };
  return el;
}

function installDom() {
  const els = new Map();
  const getEl = (id) => {
    if (!els.has(id)) els.set(id, makeMockEl(id, id === 'special-event-modal' ? 'DIALOG' : 'DIV'));
    return els.get(id);
  };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  globalThis.window = { addEventListener() {} };
  globalThis.document = {
    hidden: false,
    getElementById: getEl,
    querySelector: () => null,
    addEventListener() {},
    createElement: (tag = 'div') => makeMockEl('', tag),
    createElementNS: (_ns, tag = 'svg') => makeMockEl('', tag),
  };
  return { getEl };
}

const XMAS_EVENT = {
  id: 'xmas-day-2026',
  start_date: '2026-12-25',
  synced_only: true,
  presentation: 'gift',
  title: 'Merry Christmas!',
  message: "Thank you so much for playing neko type. Really appreciate all the positivity and feedback received - it means a lot to me. Here's a free gift, hope you like it :). There will be more seasonal updates soon, so keep a lookout for that. Wishing you a wonderful Christmas and a Happy Meow Year!",
  reward: { kind: 'decor', item_id: 'christmas_tree', count: 1 },
};

const BOXING_EVENT = {
  id: 'boxing-day-2026',
  start_date: '2026-12-26',
  synced_only: true,
  presentation: 'unbox',
  title: 'Happy Boxing Day!',
  message: "It's boxing day! Unbox your present! Thanks for playing neko type!",
  reward: { kind: 'points', amount: 10000 },
};

test('special-event modal markup, shake animation, and chained Dec 25 -> Dec 26 claim flow work', async () => {
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="special-event-modal"'));
  assert.ok(html.includes('id="special-event-stage-btn"'));
  const css = fs.readFileSync(new URL('../static/styles.css', import.meta.url), 'utf8');
  assert.ok(css.includes('@keyframes gift-box-shake'));
  assert.ok(css.includes('@keyframes gift-box-pop'));

  const env = installDom();
  const claimedUrls = [];
  const appliedProfiles = [];
  let blocked = true;

  globalThis.fetch = async (url, opts) => {
    claimedUrls.push({ url, method: opts?.method });
    if (url.includes('xmas-day-2026')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            event: XMAS_EVENT,
            profile: { points: 500, owned_decor: { christmas_tree: 1 }, pending_special_events: [BOXING_EVENT] },
          };
        },
      };
    }
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          event: BOXING_EVENT,
          profile: { points: 10500, owned_decor: { christmas_tree: 1 }, pending_special_events: [] },
        };
      },
    };
  };

  const { createSpecialEventsController, drawPresentBox, drawSpecialEventArt } = await import('../static/js/special-events.js');
  const ctx = env.getEl('special-event-canvas').getContext('2d');
  drawPresentBox(ctx, false, 0.4);
  drawPresentBox(ctx, true, 1.2);
  drawSpecialEventArt(ctx, XMAS_EVENT, true, 0.8);
  drawSpecialEventArt(ctx, BOXING_EVENT, false, 0.8);

  const ctrl = createSpecialEventsController({
    isBlocked: () => blocked,
    onClaimed: (prof) => {
      appliedProfiles.push(prof);
      ctrl.syncPending(prof.pending_special_events || []);
    },
  });
  ctrl.setCatalog({ decor_items: [{ id: 'christmas_tree', name: 'Christmas Tree' }] });

  // While blocked (e.g. mid-typing run or stealth mode), popup waits politely
  ctrl.syncPending([XMAS_EVENT, BOXING_EVENT]);
  assert.equal(ctrl.isOpen(), false);
  assert.equal(claimedUrls.length, 0);

  // Unblock -> Christmas Day popup opens first; stays unclaimed until user clicks Accept
  blocked = false;
  ctrl.maybeOpenNext();
  assert.equal(ctrl.isOpen(), true);
  assert.equal(env.getEl('special-event-title').textContent, 'Merry Christmas!');
  assert.equal(env.getEl('special-event-body').textContent, XMAS_EVENT.message);
  assert.equal(env.getEl('special-event-reward').hidden, false);
  assert.equal(env.getEl('special-event-reward').textContent, '+1 Christmas Tree');
  assert.equal(env.getEl('btn-special-event-action').textContent, 'accept gift!');
  assert.equal(claimedUrls.length, 0, 'Christmas gift must wait for user acceptance before claiming');

  // Click Accept -> claims Christmas Tree and automatically opens Boxing Day shaking box
  await env.getEl('btn-special-event-action').click();
  // Flush queued async <dialog> 'close' task from Christmas Day before interacting with Boxing Day
  await new Promise((r) => setImmediate(r));
  assert.equal(claimedUrls.length, 1);
  assert.equal(claimedUrls[0].url, '/api/special-events/xmas-day-2026/claim');
  assert.equal(appliedProfiles.length, 1);

  assert.equal(ctrl.isOpen(), true, 'Boxing Day popup should open immediately after accepting Christmas gift');
  assert.equal(env.getEl('special-event-title').textContent, 'Happy Boxing Day!');
  assert.equal(env.getEl('special-event-body').textContent, BOXING_EVENT.message);
  assert.equal(env.getEl('special-event-stage-btn').classList.contains('is-shaking'), true);
  assert.equal(env.getEl('special-event-stage-btn').disabled, false);
  assert.equal(env.getEl('special-event-tap-hint').hidden, false);
  assert.equal(env.getEl('special-event-reward').hidden, true);
  assert.equal(claimedUrls.length, 1, 'Boxing Day must not claim until user clicks to unbox');

  // Click the shaking present box -> claims 10,000 points, bursts open, reveals reward pill
  await env.getEl('special-event-stage-btn').click();
  assert.equal(claimedUrls.length, 2);
  assert.equal(claimedUrls[1].url, '/api/special-events/boxing-day-2026/claim');
  assert.equal(appliedProfiles[1].points, 10500);
  assert.equal(env.getEl('special-event-stage-btn').classList.contains('is-shaking'), false);
  assert.equal(env.getEl('special-event-stage-btn').classList.contains('is-opened'), true);
  assert.equal(env.getEl('special-event-tap-hint').hidden, true);
  assert.equal(env.getEl('special-event-reward').hidden, false);
  assert.match(env.getEl('special-event-reward').textContent, /\+10,000/);
  assert.equal(env.getEl('btn-special-event-action').textContent, 'woohoo, thanks!');

  // Close modal -> queue empty
  await env.getEl('btn-special-event-action').click();
  assert.equal(ctrl.isOpen(), false);
});
