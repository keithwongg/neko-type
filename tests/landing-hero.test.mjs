import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

function setupMockDom(reducedMotion = false) {
  const rafQueue = new Map();
  let nextRafId = 1;
  const listeners = new Map();
  let fillCalls = 0;
  let fillSig = [];

  function makeCanvas(w = 16, h = 16) {
    const ctx = {
      imageSmoothingEnabled: false,
      fillStyle: '',
      globalAlpha: 1,
      save() {},
      restore() {},
      translate() {},
      scale() {},
      rotate() {},
      clearRect() {},
      fillRect(x, y, rw, rh) { fillCalls += 1; if (fillSig.length < 40) fillSig.push(`${this.fillStyle}@${x},${y},${rw},${rh}`); },
      drawImage() { fillCalls += 1; if (fillSig.length < 40) fillSig.push('img'); },
      createImageData(iw, ih) { return { width: iw, height: ih, data: new Uint8ClampedArray(iw * ih * 4) }; },
      putImageData() { fillCalls += 1; },
    };
    return { width: w, height: h, getContext: () => ctx };
  }

  globalThis.requestAnimationFrame = (cb) => {
    const id = nextRafId++;
    rafQueue.set(id, cb);
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => {
    rafQueue.delete(id);
  };
  globalThis.window = {
    matchMedia: (q) => ({ matches: reducedMotion && q.includes('reduced-motion') }),
  };
  globalThis.document = {
    hidden: false,
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    createElement: () => makeCanvas(),
  };

  return {
    makeCanvas,
    rafQueue,
    getFillCalls: () => fillCalls,
    resetSig() { fillSig = []; },
    getSig: () => fillSig.join('|'),
    stepFrame(ts) {
      const entries = [...rafQueue.entries()];
      rafQueue.clear();
      for (const [, fn] of entries) fn(ts);
    },
    setHidden(v) {
      globalThis.document.hidden = v;
      for (const fn of listeners.get('visibilitychange') || []) fn();
    },
  };
}

test('createLandingHero renders 480x270 frames, refreshes cleanly, and pauses when hidden or stopped', async () => {
  const dom = setupMockDom(false);
  const { hydrateCatalogCats } = await import('../static/js/cat-sprites.js');
  const { createLandingHero } = await import('../static/js/landing-hero.js');

  hydrateCatalogCats([
    { id: 'mochi', name: 'Mochi', palette: { o: '#111', f: '#e89c52', s: '#b86', b: '#fff', e: '#f99', k: '#111', w: '#fff' }, trail: ['#f44', '#fa0', '#ff0'] },
    { id: 'sora', name: 'Sora', palette: { o: '#111', f: '#56ccf2', s: '#29c', b: '#fff', e: '#f68', k: '#111', w: '#fff' }, trail: ['#5cf', '#fff', '#f8a'] },
  ]);

  const canvas = dom.makeCanvas(10, 10);
  const hero = createLandingHero(canvas);
  assert.equal(canvas.width, 480);
  assert.equal(canvas.height, 270);

  hero.start();
  assert.ok(dom.getFillCalls() > 20, 'initial frame should paint immediately on start');
  assert.equal(dom.rafQueue.size, 1, 'rAF scheduled when active');

  let t = 100;
  for (let i = 0; i < 6; i++) dom.stepFrame(t += 16);
  const callsAfterTicks = dom.getFillCalls();
  assert.ok(callsAfterTicks > 100);

  dom.setHidden(true);
  dom.stepFrame(t += 16);
  assert.equal(dom.rafQueue.size, 0, 'rAF stops while tab is hidden');

  dom.setHidden(false);
  assert.equal(dom.rafQueue.size, 1, 'rAF resumes when tab becomes visible');

  hero.refresh();
  assert.ok(dom.getFillCalls() > callsAfterTicks, 'refresh repaints immediately');

  hero.stop();
  assert.equal(dom.rafQueue.size, 0, 'stop cancels pending rAF');
});

test('createLandingHero honors prefers-reduced-motion by painting static frame without scheduling rAF', async () => {
  const dom = setupMockDom(true);
  const { createLandingHero } = await import('../static/js/landing-hero.js');
  const canvas = dom.makeCanvas();
  const hero = createLandingHero(canvas);
  hero.start();
  assert.ok(dom.getFillCalls() > 20);
  assert.equal(dom.rafQueue.size, 0, 'reduced motion must not loop rAF');
  hero.stop();
});

test('renderCardArt renders all 12 distinct card banners at 160x64 without error', async () => {
  const dom = setupMockDom(false);
  const { renderCardArt } = await import('../static/js/landing-hero.js');
  const kinds = [
    'battle', 'gacha', 'house', 'solo', 'multi', '1v1', 'many',
    'solo-speed', 'solo-chat', 'solo-train', 'solo-journey', 'solo-souls',
  ];
  const sigs = new Map();
  for (const kind of kinds) {
    dom.resetSig();
    const before = dom.getFillCalls();
    const cv = dom.makeCanvas();
    renderCardArt(cv, kind, 'sora');
    assert.equal(cv.width, 160, `${kind} width`);
    assert.equal(cv.height, 64, `${kind} height`);
    assert.ok(dom.getFillCalls() > before, `${kind} should paint pixels`);
    sigs.set(kind, dom.getSig());
  }
  const uniqueSolo = new Set(['house', 'solo', 'solo-speed', 'solo-chat', 'solo-train', 'solo-journey', 'solo-souls'].map((k) => sigs.get(k)));
  assert.equal(uniqueSolo.size, 7, 'house, solo mosaic, and 5 solo cards must each have distinct artwork');
});

test('pickHeroPreset and createLandingHero adapt canvas resolution for mobile, tablet, and desktop', async () => {
  const dom = setupMockDom(true);
  const { createLandingHero, pickHeroPreset } = await import('../static/js/landing-hero.js');

  assert.equal(pickHeroPreset(393, 852).w, 220);
  assert.equal(pickHeroPreset(393, 852).h, 420);
  assert.equal(pickHeroPreset(768, 1024).w, 360);
  assert.equal(pickHeroPreset(768, 1024).h, 420);
  assert.equal(pickHeroPreset(1440, 900).w, 480);
  assert.equal(pickHeroPreset(1440, 900).h, 270);

  const cv = dom.makeCanvas();
  cv.clientWidth = 393;
  cv.clientHeight = 852;
  const hero = createLandingHero(cv);
  hero.start();
  assert.equal(cv.width, 220);
  assert.equal(cv.height, 420);

  cv.clientWidth = 768;
  cv.clientHeight = 1024;
  hero.refresh();
  assert.equal(cv.width, 360);
  assert.equal(cv.height, 420);
  hero.stop();
});

test('brand logos standardize on =^._.^= and favicon.svg is symmetrical Mochi frontal pixel face', async () => {
  const fs = await import('node:fs');
  const { STARTER_CAT } = await import('../static/js/cat-sprites.js');

  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.equal(html.includes('brand-paw'), false, 'paw img logo should be removed from index.html');
  assert.equal(/<img[^>]+src="\/favicon\.svg"/.test(html), false, 'brand headers should not render favicon img');
  const markCount = html.split('<span class="brand-mark" aria-hidden="true">=^._.^=</span>').length - 1;
  assert.equal(markCount, 2, 'both app topbar and landing topbar should show =^._.^= brand-mark');
  assert.ok(html.includes('<link rel="icon" type="image/svg+xml" href="/favicon.svg" />'));

  const css = fs.readFileSync(new URL('../static/styles.css', import.meta.url), 'utf8');
  assert.equal(css.includes('.brand-paw'), false, 'unused .brand-paw CSS should be removed');
  const markRule = css.match(/\.brand-mark\s*\{[^}]*\}/)?.[0] || '';
  assert.match(markRule, /color:\s*var\(--accent\)/);
  assert.match(markRule, /white-space:\s*nowrap/);
  assert.match(markRule, /flex-shrink:\s*0/);

  const svg = fs.readFileSync(new URL('../static/favicon.svg', import.meta.url), 'utf8');
  assert.match(svg, /viewBox="0 0 18 18"/);
  assert.match(svg, /shape-rendering="crispEdges"/);
  assert.equal(svg.includes('#ff709d'), false, 'old pink paw color must not remain in favicon.svg');
  assert.equal(svg.includes('<ellipse'), false, 'old paw ellipses must not remain in favicon.svg');
  for (const hex of Object.values(STARTER_CAT.palette)) {
    assert.ok(svg.includes(`fill="${hex}"`), `favicon.svg missing Mochi palette color ${hex}`);
  }

  // Reconstruct 18x18 pixel grid from <rect> runs and verify exact horizontal symmetry
  const grid = Array.from({ length: 18 }, () => Array(18).fill(null));
  const rects = [...svg.matchAll(/<rect\s+x="(\d+)"\s+y="(\d+)"\s+width="(\d+)"\s+height="(\d+)"\s+fill="([^"]+)"\s*\/>/g)];
  assert.ok(rects.length >= 20, 'expected crisp pixel <rect> runs');
  for (const [, xs, ys, ws, hs, fill] of rects) {
    const [x, y, w, h] = [xs, ys, ws, hs].map(Number);
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        assert.ok(x + dx < 18 && y + dy < 18, `pixel out of bounds at ${x + dx},${y + dy}`);
        grid[y + dy][x + dx] = fill;
      }
    }
  }
  for (let y = 0; y < 18; y++) {
    for (let x = 0; x < 9; x++) {
      assert.equal(grid[y][x], grid[y][17 - x], `asymmetry at row ${y}, col ${x}`);
    }
  }
});

test('landing topbar sits above landing-hero-stage (sticky) and hero stage fits remaining viewport without overlap', () => {
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../static/styles.css', import.meta.url), 'utf8');

  const topbarPos = html.indexOf('<header class="landing-topbar">');
  const stagePos = html.indexOf('<div class="landing-hero-stage">');
  assert.ok(topbarPos > 0 && stagePos > 0, 'landing-topbar and landing-hero-stage must exist');
  assert.ok(topbarPos < stagePos, 'landing-topbar must sit above landing-hero-stage so it never overlaps the background canvas');

  assert.match(css, /\.landing-topbar\s*\{[^}]*position:\s*sticky/, 'landing-topbar must use position: sticky');
  assert.match(css, /\.landing-hero-stage\s*\{[^}]*height:\s*calc\(100svh\s*-\s*var\(--landing-nav-h\)/, 'landing-hero-stage must subtract --landing-nav-h from 100svh');
});
