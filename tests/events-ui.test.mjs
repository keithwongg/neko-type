import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

function makeCanvas() {
  const classes = new Set();
  const ops = [];
  const ctx = {
    ops,
    imageSmoothingEnabled: false,
    fillStyle: '',
    shadowColor: '',
    shadowBlur: 0,
    save() { ops.push(['save']); },
    restore() { ops.push(['restore']); this.shadowColor = ''; this.shadowBlur = 0; },
    translate() {},
    scale() {},
    clearRect() {},
    fillRect(x, y, w, h) { ops.push(['rect', x, y, w, h, this.fillStyle]); },
    drawImage() { ops.push(['draw', this.shadowColor, this.shadowBlur]); },
  };
  return {
    width: 0,
    height: 0,
    classes,
    ctx,
    classList: { toggle(k, v) { v ? classes.add(k) : classes.delete(k); } },
    getContext: () => ctx,
  };
}

test('event rarity applies chromatic glow, santa_hat pixels, and valid CSS rules', async () => {
  let reduced = false;
  globalThis.document = { createElement: () => makeCanvas() };
  globalThis.window = { matchMedia: () => ({ matches: reduced }) };

  const sprites = await import('../static/js/cat-sprites.js');
  const pal = { o: '#3b1d24', f: '#d93848', s: '#a82432', b: '#fffaf5', e: '#ff9eb5', k: '#1f2937', w: '#ffffff' };
  const common = { id: 'mochi', name: 'Mochi', rarity: 'common', palette: pal, trail: [] };
  const santa = { id: 'santa', name: 'Santa Cat', rarity: 'event', accessory: 'santa_hat', palette: pal, trail: [] };

  const liveColor = sprites.getCatGlowColor(santa);
  assert.match(liveColor, /^hsl\(.+ 85% 78%\)$/);
  assert.notEqual(liveColor, sprites.getCatGlowColor(santa, 160));

  reduced = true;
  assert.equal(sprites.getCatGlowColor(santa), 'hsl(195.0 85% 78%)');
  reduced = false;

  const scene = makeCanvas();
  sprites.drawCat(scene.ctx, { cat: santa });
  const draws = scene.ctx.ops.filter((o) => o[0] === 'draw');
  assert.equal(draws.length, 2);
  assert.notEqual(draws[0][1], draws[1][1]);
  assert.equal(scene.ctx.shadowBlur, 0);

  const preview = makeCanvas();
  sprites.renderCatPreview(preview, santa);
  assert.ok(preview.classes.has('cat-glow-event'));
  assert.ok(!preview.classes.has('cat-glow-god'));
  assert.ok(!preview.classes.has('cat-glow-legendary'));
  assert.equal(preview.ctx.ops.filter((o) => o[0] === 'draw')[0][2], 0);
  sprites.renderCatSilhouette(preview);
  assert.equal(preview.classes.size, 0);

  const bongoCanvas = makeCanvas();
  const bongo = sprites.createBongoCat(bongoCanvas, santa);
  assert.ok(bongoCanvas.classes.has('cat-glow-event'));
  bongo.setCat(common);
  assert.equal(bongoCanvas.classes.size, 0);

  const css = fs.readFileSync(new URL('../static/styles.css', import.meta.url), 'utf8');
  assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length);
  for (const needle of [
    '.event-banner[hidden]',
    '.rarity-pill.rarity-event',
    '.cat-glow-event',
    '.event-race-modal',
    'body.is-landing #app-event-banner',
  ]) {
    assert.ok(css.includes(needle), `expected CSS to contain ${needle}`);
  }
});

test('bestRevealRarity skips lost event pulls and index.html exposes event anchors', async () => {
  const { bestRevealRarity } = await import('../static/js/gacha.js');
  assert.equal(bestRevealRarity([{ rarity: 'event', event_race_lost: true }]), 'common');
  assert.equal(
    bestRevealRarity([{ rarity: 'event', event_race_lost: true }, { rarity: 'rare' }]),
    'rare',
  );
  assert.equal(
    bestRevealRarity([{ rarity: 'god' }, { rarity: 'event', event_race_lost: false }]),
    'event',
  );

  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  for (const id of [
    'id="app-event-banner"',
    'id="landing-event-banner"',
    'id="event-dex-panel"',
    'EVENT CAT DISCOVERY DEX',
    'id="leaderboard-event-winner"',
    'id="event-race-modal"',
  ]) {
    assert.ok(html.includes(id), `expected HTML to contain ${id}`);
  }
  assert.ok(html.indexOf('id="app-event-banner"') < html.indexOf('<header class="topbar">'));
  assert.ok(html.indexOf('id="btn-landing-scroll"') < html.indexOf('id="landing-event-banner"'));
  assert.ok(html.indexOf('id="landing-event-banner"') < html.indexOf('WELCOME TO NEKO TYPE'));
  assert.ok(html.indexOf('id="leaderboard-event-winner"') < html.indexOf('NEKO LEADERBOARD'));
  assert.ok(html.indexOf('EVENT CAT DISCOVERY DEX') < html.indexOf('CAT DISCOVERY DEX'));
});
