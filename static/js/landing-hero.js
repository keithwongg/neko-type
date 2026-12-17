import { drawCat, getCat } from './cat-sprites.js';
import { renderStylePreview } from './training-track.js';

const HERO_W = 480;
const HERO_H = 270;
const CARD_W = 160;
const CARD_H = 64;

// Symmetrical 18x17 front-facing jumping pixel cat (rounded ears, sparkly eyes, blush,
// whiskers, tiny pink nose & joyful raised paws with toe beans).
const FRONT_CAT_GRID = [
  '..oo..........oo..',
  '.offo........offo.',
  '.ofefoooooooofefo.',
  '.offfsffssffsfffo.',
  '.offffffffffffffo.',
  '.offfwkffffkwfffo.',
  'oofffkkffffkkfffoo',
  '.offefffeefffeffo.',
  'o.offffbbbbffffo.o',
  'ooofffobbbbofffooo',
  'obeoffbbbbbbffoebo',
  'obboofbbbbbbfoobbo',
  '.oo.offbbbbffo.oo.',
  '....offbbbbffo....',
  '...oobboooobboo...',
  '...obbo....obbo...',
  '....oo......oo....',
];

const HERO_CATS = [
  { id: 'sakura', angle: -2.42, dist: 146, phase: 0.0, scale: 3 },
  { id: 'sora', angle: -0.72, dist: 146, phase: 1.05, scale: 3 },
  { id: 'mochi', angle: 2.98, dist: 168, phase: 2.1, scale: 3 },
  { id: 'matcha', angle: 0.16, dist: 168, phase: 3.15, scale: 3 },
  { id: 'midnight', angle: 2.28, dist: 122, phase: 4.2, scale: 3 },
  { id: 'latte', angle: 0.86, dist: 122, phase: 5.25, scale: 3 },
];

const KEY_GLYPHS = {
  N: ['1001', '1101', '1011', '1001'],
  E: ['111', '110', '100', '111'],
  K: ['101', '110', '110', '101'],
  O: ['010', '101', '101', '010'],
};

function drawCloud(ctx, x, y, w) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  ctx.fillStyle = '#fffdf9';
  ctx.fillRect(ix + 6, iy, w - 12, 8);
  ctx.fillRect(ix, iy + 5, w, 8);
  ctx.fillRect(ix + 12, iy - 4, w - 24, 6);
  ctx.fillStyle = '#f2e4d2';
  ctx.fillRect(ix + 2, iy + 11, w - 4, 2);
}

function drawMiniHouse(ctx, x, y, roofCol, wallCol) {
  // Tiny cat-ear silhouette cottage on distant meadow hill
  ctx.fillStyle = '#3b2b20';
  ctx.fillRect(x + 2, y - 3, 4, 4);
  ctx.fillRect(x + 20, y - 3, 4, 4);
  ctx.fillStyle = roofCol;
  ctx.fillRect(x + 3, y - 2, 2, 2);
  ctx.fillRect(x + 21, y - 2, 2, 2);
  ctx.fillRect(x - 2, y + 6, 30, 5);
  ctx.fillRect(x + 1, y + 2, 24, 5);
  ctx.fillRect(x + 5, y, 16, 3);
  ctx.fillStyle = wallCol;
  ctx.fillRect(x + 2, y + 11, 22, 16);
  ctx.fillStyle = '#ffe08a';
  ctx.fillRect(x + 5, y + 15, 5, 5);
  ctx.fillRect(x + 16, y + 15, 5, 5);
  ctx.fillStyle = '#6b4730';
  ctx.fillRect(x + 11, y + 19, 4, 8);
}

function drawKeycap(ctx, x, y, ch) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  ctx.fillStyle = '#3b2b20';
  ctx.fillRect(ix, iy, 12, 13);
  ctx.fillStyle = '#d9c5ae';
  ctx.fillRect(ix + 1, iy + 9, 10, 3);
  ctx.fillStyle = '#fff9f0';
  ctx.fillRect(ix + 1, iy + 1, 10, 8);
  const g = KEY_GLYPHS[ch];
  if (!g) return;
  const ox = ix + Math.floor((12 - g[0].length) / 2);
  const oy = iy + 3;
  ctx.fillStyle = '#4a3728';
  for (let r = 0; r < g.length; r++) {
    for (let c = 0; c < g[r].length; c++) {
      if (g[r][c] === '1') ctx.fillRect(ox + c, oy + r, 1, 1);
    }
  }
}

function drawSparkle(ctx, x, y, color, big = false) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  ctx.fillStyle = color;
  if (big) {
    ctx.fillRect(ix - 3, iy, 7, 1);
    ctx.fillRect(ix, iy - 3, 1, 7);
    ctx.fillRect(ix - 1, iy - 1, 3, 3);
  } else {
    ctx.fillRect(ix - 1, iy, 3, 1);
    ctx.fillRect(ix, iy - 1, 1, 3);
  }
}

function drawFrontCat(ctx, cat, cx, cy, scale = 3) {
  const pal = cat.palette;
  const w = FRONT_CAT_GRID[0].length * scale;
  const h = FRONT_CAT_GRID.length * scale;
  const ox = Math.round(cx - w / 2);
  const oy = Math.round(cy - h / 2);
  for (let r = 0; r < FRONT_CAT_GRID.length; r++) {
    const row = FRONT_CAT_GRID[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === '.') continue;
      ctx.fillStyle = pal[ch] || pal.f;
      ctx.fillRect(ox + c * scale, oy + r * scale, scale, scale);
    }
  }
}

function drawBurstRibbon(ctx, cx, cy, tx, ty, colors, progress) {
  const dx = tx - cx;
  const dy = ty - cy;
  const steps = 18;
  for (let i = 0; i < steps; i++) {
    const f = (i / steps) * progress;
    if (f < 0.24) continue;
    const px = Math.round(cx + dx * f);
    const py = Math.round(cy + dy * f);
    const band = Math.max(3, Math.round(2 + f * 6));
    ctx.fillStyle = colors[i % colors.length];
    ctx.globalAlpha = 0.35 + f * 0.5;
    ctx.fillRect(px - Math.floor(band / 2), py - Math.floor(band / 2), band, band);
  }
  ctx.globalAlpha = 1;
}

export function drawLandingHeroFrame(ctx, animTime = 0, reducedMotion = false) {
  const t = reducedMotion ? 1.4 : animTime;
  const cx = HERO_W / 2;
  const cy = 128;

  // Warm sunrise milk-tea pixel sky bands
  const sky = ['#f9dec1', '#fce7cf', '#fef0de', '#fff6ea', '#fde9d2', '#f7d8b5'];
  const bandH = Math.ceil(HERO_H / sky.length);
  for (let i = 0; i < sky.length; i++) {
    ctx.fillStyle = sky[i];
    ctx.fillRect(0, i * bandH, HERO_W, bandH);
  }

  // Soft pixel radial sunburst behind the center emblem
  const rays = 12;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2 + t * 0.08;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(240, 148, 60, 0.14)' : 'rgba(255, 255, 255, 0.24)';
    for (let r = 28; r < 230; r += 12) {
      const sz = Math.round(4 + r * 0.08);
      const rx = Math.round(cx + Math.cos(a) * r - sz / 2);
      const ry = Math.round(cy + Math.sin(a) * r - sz / 2);
      ctx.fillRect(rx, ry, sz, sz);
    }
  }

  // Soft rounded pixel glow halo behind the center emblem (no harsh rectangle edge)
  for (const [rw, rh, alpha] of [[104, 48, 0.22], [84, 58, 0.22], [78, 36, 0.36], [62, 44, 0.36]]) {
    ctx.fillStyle = `rgba(255, 250, 240, ${alpha})`;
    ctx.fillRect(cx - rw, cy - rh, rw * 2, rh * 2);
  }

  // Drifting fluffy pixel clouds
  const shift = (t * 8) % (HERO_W + 80);
  for (const [bx, by, bw] of [[42, 34, 48], [190, 22, 42], [358, 30, 54], [460, 58, 40], [16, 176, 38], [418, 182, 42]]) {
    const x = ((bx - shift) % (HERO_W + 80) + (HERO_W + 80)) % (HERO_W + 80) - 48;
    drawCloud(ctx, x, by, bw);
  }

  // Gentle distant pixel hills & cozy tiny cat-house silhouettes
  ctx.fillStyle = '#d8e3c5';
  ctx.fillRect(0, 228, HERO_W, 42);
  ctx.fillRect(0, 220, 150, 14);
  ctx.fillRect(330, 218, 150, 16);
  ctx.fillStyle = '#c5d6ac';
  ctx.fillRect(0, 244, HERO_W, 26);
  ctx.fillRect(0, 236, 110, 12);
  ctx.fillRect(370, 234, 110, 14);
  drawMiniHouse(ctx, 26, 200, '#d96b43', '#fff5e6');
  drawMiniHouse(ctx, 424, 198, '#5a8fd6', '#fff5e6');

  // Floating pixel keycaps & twinkling sparkles
  const keyItems = [
    ['N', 206, 26, 0.2],
    ['E', 262, 26, 1.4],
    ['K', 26, 98, 2.5],
    ['O', 442, 100, 3.6],
  ];
  for (const [ch, kx, ky, ph] of keyItems) {
    const bob = Math.sin(t * 2.4 + ph) * 4;
    drawKeycap(ctx, kx, ky + bob, ch);
  }
  const sparkCoords = [
    [92, 46, '#f59e0b', true], [386, 44, '#ff709d', true],
    [186, 70, '#ffffff', false], [292, 68, '#ffffff', false],
    [118, 184, '#56ccf2', false], [362, 184, '#f59e0b', false],
    [54, 194, '#ff709d', false], [420, 168, '#56ccf2', true],
    [206, 202, '#ffffff', true], [274, 200, '#ff709d', false],
  ];
  for (let i = 0; i < sparkCoords.length; i++) {
    const [sx, sy, col, big] = sparkCoords[i];
    const pulse = Math.sin(t * 3.8 + i * 1.1) > -0.2;
    if (pulse || reducedMotion) drawSparkle(ctx, sx, sy, col, big);
  }

  // 6 front-facing pixel cats bursting / jumping outward from behind the center
  for (const item of HERO_CATS) {
    const cat = getCat(item.id);
    // Smooth springy jump oscillation between 0.80 and 1.04 of target radial distance
    const wave = reducedMotion ? 0.5 : (Math.sin(t * 2.2 + item.phase) + 1) / 2;
    const eased = 0.82 + wave * 0.22;
    const hopY = reducedMotion ? 0 : -Math.abs(Math.sin(t * 2.2 + item.phase)) * 10;
    const tx = cx + Math.cos(item.angle) * item.dist * eased;
    const ty = cy + Math.sin(item.angle) * (item.dist * 0.68) * eased + hopY;

    drawBurstRibbon(ctx, cx, cy, tx, ty, cat.trail || ['#f59e0b', '#ff709d', '#56ccf2'], eased);
    drawFrontCat(ctx, cat, tx, ty, item.scale);
  }
}

export function createLandingHero(canvas) {
  canvas.width = HERO_W;
  canvas.height = HERO_H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const isReduced = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

  let active = false;
  let rafId = null;
  let lastMs = 0;
  let animTime = 0;

  function paint() {
    drawLandingHeroFrame(ctx, animTime, isReduced());
  }

  function loop(nowMs) {
    if (!active || document.hidden || isReduced()) {
      rafId = null;
      return;
    }
    const dt = lastMs ? Math.min(0.05, (nowMs - lastMs) / 1000) : 0.016;
    lastMs = nowMs;
    animTime += dt;
    paint();
    rafId = requestAnimationFrame(loop);
  }

  function start() {
    active = true;
    paint();
    if (!isReduced() && !document.hidden && rafId === null) {
      lastMs = 0;
      rafId = requestAnimationFrame(loop);
    }
  }

  function stop() {
    active = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function refresh() {
    paint();
  }

  document.addEventListener('visibilitychange', () => {
    if (active && !document.hidden && !isReduced() && rafId === null) {
      lastMs = 0;
      rafId = requestAnimationFrame(loop);
    }
  });

  return { start, stop, refresh };
}

function stampPreviewScaled(ctx, style, catId, dx, dy, dw, dh) {
  const off = document.createElement('canvas');
  renderStylePreview(off, style, catId);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(off, dx, dy, dw, dh);
}

export function renderCardArt(canvas, kind, catId = 'mochi') {
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const cat = getCat(catId);

  if (kind === 'solo') {
    stampPreviewScaled(ctx, 'track', cat.id, 0, 0, CARD_W, CARD_H);
    drawSparkle(ctx, 18, 14, '#fff8d6', true);
    drawSparkle(ctx, 142, 16, '#ffd166', false);
    return;
  }

  if (kind === '1v1') {
    stampPreviewScaled(ctx, 'duel', cat.id, 0, 0, CARD_W, CARD_H);
    return;
  }

  if (kind === 'many') {
    // 2x2 mosaic of the 4 multiplayer sprint maps (Space, Beach, City, Track)
    const hw = CARD_W / 2;
    const hh = CARD_H / 2;
    stampPreviewScaled(ctx, 'space', cat.id, 0, 0, hw, hh);
    stampPreviewScaled(ctx, 'beach', 'sora', hw, 0, hw, hh);
    stampPreviewScaled(ctx, 'city', 'midnight', 0, hh, hw, hh);
    stampPreviewScaled(ctx, 'track', 'matcha', hw, hh, hw, hh);
    ctx.fillStyle = '#3b2b20';
    ctx.fillRect(hw - 1, 0, 2, CARD_H);
    ctx.fillRect(0, hh - 1, CARD_W, 2);
    return;
  }

  if (kind === 'multi' || kind === 'battle') {
    // Crisp un-stretched split showcase using integer-scaled cat sprites
    const hw = CARD_W / 2;
    if (kind === 'battle') {
      // Left: starry Space sprint
      ctx.fillStyle = '#141526';
      ctx.fillRect(0, 0, hw, CARD_H);
      drawSparkle(ctx, 14, 12, '#fff4d6', false);
      drawSparkle(ctx, 64, 16, '#9aa3d9', false);
      drawSparkle(ctx, 22, 50, '#fff4d6', false);
      const cols = cat.trail || ['#ff4b5c', '#ffd166', '#56ccf2'];
      for (let b = 0; b < Math.min(4, cols.length); b++) {
        ctx.fillStyle = cols[b];
        ctx.fillRect(0, 26 + b * 3, 46, 3);
      }
      ctx.save(); ctx.translate(38, 20); ctx.scale(2, 2);
      drawCat(ctx, { pose: 'sprint', frame: 0, cat, x: 0, y: 0, flipX: false });
      ctx.restore();
    } else {
      // Left: sunny Beach sprint
      ctx.fillStyle = '#7ec8e3'; ctx.fillRect(0, 0, hw, 18);
      ctx.fillStyle = '#ffe58f'; ctx.fillRect(10, 5, 8, 8);
      ctx.fillStyle = '#2da4bf'; ctx.fillRect(0, 18, hw, 12);
      ctx.fillStyle = '#e5fbff'; ctx.fillRect(0, 29, hw, 2);
      ctx.fillStyle = '#f3d79e'; ctx.fillRect(0, 31, hw, 33);
      ctx.fillStyle = '#54d0e0'; ctx.fillRect(0, 42, 42, 3);
      ctx.fillStyle = '#fff7df'; ctx.fillRect(0, 45, 42, 2);
      ctx.save(); ctx.translate(36, 30); ctx.scale(2, 2);
      drawCat(ctx, { pose: 'run', frame: 0, cat, x: 0, y: 0, flipX: false });
      ctx.restore();
    }
    // Right: sunset 1v1 Dojo duel
    ctx.fillStyle = '#261a38'; ctx.fillRect(hw, 0, hw, 24);
    ctx.fillStyle = '#4a264d'; ctx.fillRect(hw, 24, hw, 16);
    ctx.fillStyle = '#6c4431'; ctx.fillRect(hw, 40, hw, 24);
    ctx.fillStyle = '#171124'; ctx.fillRect(hw + 6, 8, 26, 5); ctx.fillRect(hw + 48, 8, 26, 5);
    ctx.fillStyle = '#5ec76a'; ctx.fillRect(hw + 7, 9, 20, 3);
    ctx.fillStyle = '#e85d6c'; ctx.fillRect(hw + 49, 9, 18, 3);
    drawSparkle(ctx, hw + 40, 38, '#ffe05c', true);
    ctx.save(); ctx.translate(hw + 6, 26); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'sprint', frame: 0, cat, x: 0, y: 0, flipX: false });
    ctx.restore();
    ctx.save(); ctx.translate(hw + 42, 26); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'sprint', frame: 1, cat: getCat('sora'), x: 0, y: 0, flipX: true });
    ctx.restore();
    ctx.fillStyle = '#3b2b20';
    ctx.fillRect(hw - 1, 0, 2, CARD_H);
    return;
  }

  if (kind === 'gacha') {
    // Cozy starry pastel backdrop + pixel gacha capsule machine + colorful cats
    ctx.fillStyle = '#251a3d';
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    ctx.fillStyle = '#382559';
    ctx.fillRect(0, 38, CARD_W, 26);
    drawSparkle(ctx, 20, 14, '#ffe066', true);
    drawSparkle(ctx, 138, 12, '#ff8fab', true);
    drawSparkle(ctx, 44, 24, '#56ccf2', false);
    drawSparkle(ctx, 118, 28, '#ffe066', false);
    // Mini pixel gacha machine in center
    ctx.fillStyle = '#3b2b20';
    ctx.fillRect(62, 8, 36, 48);
    ctx.fillStyle = '#e85d5d';
    ctx.fillRect(64, 10, 32, 6);
    ctx.fillRect(64, 34, 32, 20);
    ctx.fillStyle = '#dff6ff';
    ctx.fillRect(66, 16, 28, 18);
    // Colorful capsules inside globe
    for (const [cx, cy, col] of [[70, 24, '#ff709d'], [78, 26, '#56ccf2'], [86, 24, '#ffd166'], [74, 20, '#77b28c'], [83, 19, '#c77dff']]) {
      ctx.fillStyle = col;
      ctx.fillRect(cx, cy, 5, 5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx, cy + 3, 5, 2);
    }
    // Coin dial & chute
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(77, 38, 6, 6);
    ctx.fillStyle = '#2b1e16';
    ctx.fillRect(75, 47, 10, 5);
    // Two excited cats beside the machine (crisp integer 2x scale)
    drawFrontCat(ctx, getCat('sora'), 30, 42, 2);
    drawFrontCat(ctx, getCat('sakura'), 130, 42, 2);
    return;
  }

  // 'house': cozy sunlit pixel cat house interior with window, plant, rug & happy cats
  ctx.fillStyle = '#fae8cf';
  ctx.fillRect(0, 0, CARD_W, 38);
  ctx.fillStyle = '#e8c499';
  ctx.fillRect(0, 36, CARD_W, 3);
  ctx.fillStyle = '#c48f5a';
  ctx.fillRect(0, 39, CARD_W, 25);
  ctx.fillStyle = '#ab7846';
  for (let y = 47; y < CARD_H; y += 8) ctx.fillRect(0, y, CARD_W, 1);
  // Sunny window
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(60, 8, 40, 24);
  ctx.fillStyle = '#8ad4f0';
  ctx.fillRect(63, 11, 34, 18);
  ctx.fillStyle = '#fff3b0';
  ctx.fillRect(85, 13, 6, 6);
  ctx.fillStyle = '#fffaf2';
  ctx.fillRect(79, 11, 2, 18);
  ctx.fillRect(63, 19, 34, 2);
  // Potted plant on left
  ctx.fillStyle = '#3f9154';
  ctx.fillRect(18, 22, 10, 8);
  ctx.fillRect(21, 18, 4, 5);
  ctx.fillStyle = '#c96a42';
  ctx.fillRect(19, 30, 8, 8);
  // Cozy pink oval rug
  ctx.fillStyle = '#f2a2b4';
  ctx.fillRect(46, 46, 68, 12);
  ctx.fillStyle = '#ffd1dc';
  ctx.fillRect(52, 49, 56, 6);
  // Two cozy cats relaxing inside (crisp integer 2x scale)
  ctx.save();
  ctx.translate(46, 30);
  ctx.scale(2, 2);
  drawCat(ctx, { pose: 'idle', frame: 0, cat, x: 0, y: 0, flipX: false });
  ctx.restore();
  ctx.save();
  ctx.translate(82, 30);
  ctx.scale(2, 2);
  drawCat(ctx, { pose: 'idle', frame: 1, cat: getCat('matcha'), x: 0, y: 0, flipX: true });
  ctx.restore();
  drawSparkle(ctx, 134, 16, '#f59e0b', true);
}
