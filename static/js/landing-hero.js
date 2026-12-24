import { drawCat, getCat, getCatGlowColor } from './cat-sprites.js';
import { createFrameLoop } from './frame-loop.js';
import { renderStylePreview } from './training-track.js';
import { drawWeapon } from './weapons.js';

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

const HERO_PRESETS = {
  desktop: {
    w: 480,
    h: 270,
    cyFrac: 0.47,
    catScale: 3,
    hopAmp: 10,
    halo: [[104, 48, 0.22], [84, 58, 0.22], [78, 36, 0.36], [62, 44, 0.36]],
    cats: [
      { id: 'sakura', dx: -110, dy: -66, phase: 0.0 },
      { id: 'sora', dx: 110, dy: -66, phase: 1.05 },
      { id: 'mochi', dx: -166, dy: 18, phase: 2.1 },
      { id: 'matcha', dx: 166, dy: 18, phase: 3.15 },
      { id: 'midnight', dx: -80, dy: 63, phase: 4.2 },
      { id: 'latte', dx: 80, dy: 63, phase: 5.25 },
    ],
  },
  tablet: {
    w: 360,
    h: 420,
    cyFrac: 0.47,
    catScale: 3,
    hopAmp: 9,
    halo: [[96, 44, 0.22], [78, 54, 0.22], [72, 34, 0.36], [56, 42, 0.36]],
    cats: [
      { id: 'sakura', dx: -102, dy: -104, phase: 0.0 },
      { id: 'sora', dx: 0, dy: -124, phase: 1.05 },
      { id: 'matcha', dx: 102, dy: -104, phase: 2.1 },
      { id: 'mochi', dx: -102, dy: 88, phase: 3.15 },
      { id: 'midnight', dx: 0, dy: 114, phase: 4.2 },
      { id: 'latte', dx: 102, dy: 88, phase: 5.25 },
    ],
  },
  mobile: {
    w: 220,
    h: 420,
    cyFrac: 0.47,
    catScale: 2,
    hopAmp: 7,
    halo: [[72, 36, 0.24], [58, 44, 0.24], [54, 28, 0.38], [44, 34, 0.38]],
    cats: [
      { id: 'sakura', dx: -62, dy: -98, phase: 0.0 },
      { id: 'sora', dx: 0, dy: -118, phase: 1.05 },
      { id: 'matcha', dx: 62, dy: -98, phase: 2.1 },
      { id: 'mochi', dx: -62, dy: 84, phase: 3.15 },
      { id: 'midnight', dx: 0, dy: 110, phase: 4.2 },
      { id: 'latte', dx: 62, dy: 84, phase: 5.25 },
    ],
  },
};

export function pickHeroPreset(viewW, viewH) {
  if (!viewW || !viewH) return HERO_PRESETS.desktop;
  const aspect = viewW / viewH;
  if (aspect < 0.72) return HERO_PRESETS.mobile;
  if (aspect < 1.3) return HERO_PRESETS.tablet;
  return HERO_PRESETS.desktop;
}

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
  const glowColor = getCatGlowColor(cat);
  if (glowColor) {
    ctx.save();
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 7;
    ctx.fillStyle = glowColor;
    for (let r = 0; r < FRONT_CAT_GRID.length; r++) {
      const row = FRONT_CAT_GRID[r];
      for (let c = 0; c < row.length; c++) {
        if (row[c] !== '.') ctx.fillRect(ox + c * scale, oy + r * scale, scale, scale);
      }
    }
    ctx.restore();
  }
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

function drawLandingHeroFrame(ctx, animTime = 0, reducedMotion = false, preset = HERO_PRESETS.desktop) {
  const { w, h, cyFrac, catScale, hopAmp, halo, cats } = preset;
  const t = reducedMotion ? 1.4 : animTime;
  const cx = Math.round(w / 2);
  const cy = Math.round(h * cyFrac);
  const maxRay = Math.ceil(Math.hypot(w, h) * 0.56);

  // Warm sunrise milk-tea pixel sky bands
  const sky = ['#f9dec1', '#fce7cf', '#fef0de', '#fff6ea', '#fde9d2', '#f7d8b5'];
  const bandH = Math.ceil(h / sky.length);
  for (let i = 0; i < sky.length; i++) {
    ctx.fillStyle = sky[i];
    ctx.fillRect(0, i * bandH, w, bandH);
  }

  // Soft pixel radial sunburst behind the center emblem
  const rays = 12;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2 + t * 0.08;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(240, 148, 60, 0.14)' : 'rgba(255, 255, 255, 0.24)';
    for (let r = 24; r < maxRay; r += 12) {
      const sz = Math.round(3 + r * 0.07);
      const rx = Math.round(cx + Math.cos(a) * r - sz / 2);
      const ry = Math.round(cy + Math.sin(a) * r - sz / 2);
      ctx.fillRect(rx, ry, sz, sz);
    }
  }

  // Soft rounded pixel glow halo behind the center emblem (no harsh rectangle edge)
  for (const [rw, rh, alpha] of halo) {
    ctx.fillStyle = `rgba(255, 250, 240, ${alpha})`;
    ctx.fillRect(cx - rw, cy - rh, rw * 2, rh * 2);
  }

  // Drifting fluffy pixel clouds scaled to viewport width
  const span = w + 80;
  const shift = (t * 7) % span;
  const cloudDefs = w <= 240
    ? [[28, 48, 34], [156, 56, 38], [18, 166, 30], [182, 232, 34], [92, 326, 32]]
    : w <= 380
      ? [[34, 48, 44], [248, 42, 48], [148, 142, 38], [22, 246, 40], [296, 254, 44]]
      : [[42, 34, 48], [190, 22, 42], [358, 30, 54], [460, 58, 40], [16, 176, 38], [418, 182, 42]];
  for (const [bx, by, bw] of cloudDefs) {
    const x = ((bx - shift) % span + span) % span - 44;
    drawCloud(ctx, x, by, bw);
  }

  // Gentle distant pixel hills & cozy tiny cat-house silhouettes anchored to bottom
  const hillTop = h - 42;
  const sideW = Math.round(w * 0.31);
  ctx.fillStyle = '#d8e3c5';
  ctx.fillRect(0, hillTop, w, 42);
  ctx.fillRect(0, hillTop - 8, sideW, 14);
  ctx.fillRect(w - sideW, hillTop - 10, sideW, 16);
  ctx.fillStyle = '#c5d6ac';
  ctx.fillRect(0, hillTop + 16, w, 26);
  const innerSideW = Math.round(w * 0.23);
  ctx.fillRect(0, hillTop + 8, innerSideW, 12);
  ctx.fillRect(w - innerSideW, hillTop + 6, innerSideW, 14);
  const housePad = Math.max(16, Math.round(w * 0.06));
  drawMiniHouse(ctx, housePad, hillTop - 28, '#d96b43', '#fff5e6');
  drawMiniHouse(ctx, w - housePad - 28, hillTop - 30, '#5a8fd6', '#fff5e6');

  // Twinkling sparkles placed proportionally across the canvas
  const sparkFracs = [
    [0.19, 0.17, '#f59e0b', true], [0.81, 0.16, '#ff709d', true],
    [0.36, 0.27, '#ffffff', false], [0.64, 0.26, '#ffffff', false],
    [0.22, 0.66, '#56ccf2', false], [0.78, 0.66, '#f59e0b', false],
    [0.12, 0.74, '#ff709d', false], [0.88, 0.72, '#56ccf2', true],
    [0.42, 0.78, '#ffffff', true], [0.58, 0.78, '#ff709d', false],
  ];
  for (let i = 0; i < sparkFracs.length; i++) {
    const [fx, fy, col, big] = sparkFracs[i];
    const pulse = Math.sin(t * 3.8 + i * 1.1) > -0.2;
    if (pulse || reducedMotion) drawSparkle(ctx, w * fx, h * fy, col, big);
  }

  // 6 front-facing pixel cats bursting / jumping outward from behind the center
  for (const item of cats) {
    const cat = getCat(item.id);
    const wave = reducedMotion ? 0.5 : (Math.sin(t * 2.2 + item.phase) + 1) / 2;
    const eased = 0.84 + wave * 0.18;
    const hopY = reducedMotion ? 0 : -Math.abs(Math.sin(t * 2.2 + item.phase)) * hopAmp;
    const tx = cx + item.dx * eased;
    const ty = cy + item.dy * eased + hopY;

    drawBurstRibbon(ctx, cx, cy, tx, ty, cat.trail || ['#f59e0b', '#ff709d', '#56ccf2'], eased);
    drawFrontCat(ctx, cat, tx, ty, catScale);
  }
}

export function createLandingHero(canvas) {
  let preset = HERO_PRESETS.desktop;
  const ctx = canvas.getContext('2d');

  function syncCanvasSize() {
    const vw = canvas.clientWidth || window.innerWidth || 0;
    const vh = canvas.clientHeight || window.innerHeight || 0;
    preset = pickHeroPreset(vw, vh);
    if (canvas.width !== preset.w || canvas.height !== preset.h) {
      canvas.width = preset.w;
      canvas.height = preset.h;
    }
    ctx.imageSmoothingEnabled = false;
  }

  syncCanvasSize();

  const isReduced = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

  let animTime = 0;

  function paint() {
    drawLandingHeroFrame(ctx, animTime, isReduced(), preset);
  }

  const frameLoop = createFrameLoop(
    (dt) => {
      animTime += dt;
      paint();
    },
    () => !isReduced(),
  );

  function start() {
    syncCanvasSize();
    paint();
    frameLoop.start();
  }

  function refresh() {
    syncCanvasSize();
    paint();
  }

  let resizeTimer = null;
  window.addEventListener?.('resize', () => {
    if (!frameLoop.isRunning()) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      syncCanvasSize();
      paint();
    }, 100);
  });

  return { start, stop: frameLoop.stop, refresh };
}

function stampPreviewScaled(ctx, style, catId, dx, dy, dw, dh) {
  const off = document.createElement('canvas');
  renderStylePreview(off, style, catId);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(off, dx, dy, dw, dh);
}

function stampCardScaled(ctx, kind, catId, dx, dy, dw, dh) {
  const off = document.createElement('canvas');
  renderCardArt(off, kind, catId);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(off, dx, dy, dw, dh);
}

export function renderCardArt(canvas, kind, catId = 'mochi') {
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const cat = getCat(catId);

  if (kind === 'solo-speed') {
    stampPreviewScaled(ctx, 'track', cat.id, 0, 0, CARD_W, CARD_H);
    drawSparkle(ctx, 18, 14, '#fff8d6', true);
    drawSparkle(ctx, 142, 16, '#ffd166', false);
    return;
  }

  if (kind === 'solo-chat') {
    // Cozy cafe wall, sunlit window, wooden counter, steaming mugs & 2 chatting cats
    ctx.fillStyle = '#f5dfc4'; ctx.fillRect(0, 0, CARD_W, 38);
    ctx.fillStyle = '#e5c199'; ctx.fillRect(0, 36, CARD_W, 2);
    ctx.fillStyle = '#9c6644'; ctx.fillRect(0, 38, CARD_W, 26);
    ctx.fillStyle = '#7f4f24'; ctx.fillRect(0, 48, CARD_W, 2);
    // Window
    ctx.fillStyle = '#4a3728'; ctx.fillRect(58, 6, 44, 22);
    ctx.fillStyle = '#bfe8f7'; ctx.fillRect(61, 9, 38, 16);
    ctx.fillStyle = '#fff5c2'; ctx.fillRect(88, 11, 6, 6);
    ctx.fillStyle = '#fffaf2'; ctx.fillRect(79, 9, 2, 16); ctx.fillRect(61, 16, 38, 2);
    // Pixel speech bubble
    ctx.fillStyle = '#3b2b20'; ctx.fillRect(68, 24, 24, 11); ctx.fillRect(76, 35, 4, 3);
    ctx.fillStyle = '#fffaf2'; ctx.fillRect(70, 26, 20, 7);
    ctx.fillStyle = '#d97742';
    ctx.fillRect(73, 29, 3, 2); ctx.fillRect(79, 29, 3, 2); ctx.fillRect(85, 29, 3, 2);
    // Two coffee mugs + steam on counter
    ctx.fillStyle = '#fffaf2'; ctx.fillRect(62, 42, 7, 6); ctx.fillRect(91, 42, 7, 6);
    ctx.fillStyle = '#6f4e37'; ctx.fillRect(63, 43, 5, 2); ctx.fillRect(92, 43, 5, 2);
    ctx.fillStyle = 'rgba(255,250,242,0.8)';
    ctx.fillRect(64, 39, 1, 2); ctx.fillRect(67, 38, 1, 2);
    ctx.fillRect(93, 39, 1, 2); ctx.fillRect(96, 38, 1, 2);
    // Cats facing across the mugs
    ctx.save(); ctx.translate(22, 24); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'idle', frame: 0, cat, x: 0, y: 0, flipX: false });
    ctx.restore();
    ctx.save(); ctx.translate(106, 24); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'idle', frame: 1, cat: getCat(cat.id === 'matcha' ? 'mochi' : 'matcha'), x: 0, y: 0, flipX: true, friendship: false });
    ctx.restore();
    drawSparkle(ctx, 18, 12, '#ffd166', false);
    drawSparkle(ctx, 140, 12, '#ff9ebb', false);
    return;
  }

  if (kind === 'solo-train') {
    // Cozy pixel typing dojo desk with glowing mastery heatmap keyboard & cat practicing
    ctx.fillStyle = '#241c2c'; ctx.fillRect(0, 0, CARD_W, 38);
    ctx.fillStyle = '#33263e'; ctx.fillRect(10, 6, CARD_W - 20, 28);
    // Warm desk lamp & cone of golden glow
    ctx.fillStyle = '#d98c3f'; ctx.fillRect(126, 6, 14, 6);
    ctx.fillStyle = '#8b5a2b'; ctx.fillRect(132, 12, 3, 26);
    ctx.fillStyle = 'rgba(255, 222, 130, 0.16)'; ctx.fillRect(108, 12, 40, 28);
    // Warm wood desk surface
    ctx.fillStyle = '#7c4f33'; ctx.fillRect(0, 38, CARD_W, 26);
    ctx.fillStyle = '#996544'; ctx.fillRect(0, 38, CARD_W, 3);
    ctx.fillStyle = '#623d26'; ctx.fillRect(0, 56, CARD_W, 8);
    // Glowing mastery heatmap keyboard on desk (coral/amber/mint keys)
    ctx.fillStyle = '#1f1826'; ctx.fillRect(72, 43, 66, 16);
    ctx.fillStyle = '#34293d'; ctx.fillRect(74, 45, 62, 12);
    const keyColors = ['#66c792', '#f2b84b', '#e86a6a', '#66c792', '#66c792', '#f2b84b', '#e86a6a', '#66c792', '#66c792'];
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 9; col += 1) {
        ctx.fillStyle = keyColors[(col + row * 3) % keyColors.length];
        ctx.fillRect(76 + col * 6 + row * 2, 47 + row * 5, 4, 3);
      }
    }
    // Mini mastery bar badge on wall
    ctx.fillStyle = '#201828'; ctx.fillRect(76, 12, 42, 14);
    ctx.fillStyle = '#e86a6a'; ctx.fillRect(80, 16, 10, 6);
    ctx.fillStyle = '#f2b84b'; ctx.fillRect(92, 16, 10, 6);
    ctx.fillStyle = '#66c792'; ctx.fillRect(104, 16, 10, 6);
    // Player's cat perched eagerly at the desk
    ctx.save(); ctx.translate(22, 22); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'run', frame: 0, cat, x: 0, y: 0, flipX: false });
    ctx.restore();
    drawSparkle(ctx, 64, 32, '#ffd166', true);
    drawSparkle(ctx, 118, 30, '#66c792', false);
    return;
  }

  if (kind === 'solo-journey') {
    // Sunny sky, rolling hills, winding dirt trail, milestone flags & cat explorer
    ctx.fillStyle = '#89d4f5'; ctx.fillRect(0, 0, CARD_W, 28);
    ctx.fillStyle = '#fff1a8'; ctx.fillRect(130, 6, 12, 12);
    ctx.fillStyle = '#6ab04c'; ctx.fillRect(0, 24, 64, 10); ctx.fillRect(92, 22, 68, 12);
    ctx.fillStyle = '#7ec850'; ctx.fillRect(0, 30, CARD_W, 34);
    // Winding trail path
    ctx.fillStyle = '#e6be8a';
    ctx.fillRect(0, 48, 72, 10);
    ctx.fillRect(62, 36, 12, 22);
    ctx.fillRect(62, 36, 64, 8);
    ctx.fillRect(118, 32, 42, 8);
    ctx.fillStyle = '#c89b63';
    ctx.fillRect(0, 56, 72, 2); ctx.fillRect(62, 42, 64, 2);
    // Tiny pixel trees
    for (const [tx, ty] of [[14, 18], [52, 20], [104, 16]]) {
      ctx.fillStyle = '#7f4f24'; ctx.fillRect(tx + 3, ty + 8, 3, 5);
      ctx.fillStyle = '#2d6a4f'; ctx.fillRect(tx, ty, 9, 9);
      ctx.fillStyle = '#40916c'; ctx.fillRect(tx + 2, ty - 3, 5, 4);
    }
    // Milestone nodes & finish flag
    for (const [nx, ny] of [[68, 40], [100, 39]]) {
      ctx.fillStyle = '#3b2b20'; ctx.fillRect(nx - 3, ny - 3, 6, 6);
      ctx.fillStyle = '#ffd166'; ctx.fillRect(nx - 2, ny - 2, 4, 4);
    }
    ctx.fillStyle = '#3b2b20'; ctx.fillRect(136, 18, 2, 18);
    ctx.fillStyle = '#ff6b6b'; ctx.fillRect(138, 19, 10, 6);
    ctx.fillStyle = '#fffaf2'; ctx.fillRect(140, 21, 3, 2);
    // Walking cat on trail
    ctx.save(); ctx.translate(22, 30); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'run', frame: 0, cat, x: 0, y: 0, flipX: false });
    ctx.restore();
    drawSparkle(ctx, 84, 14, '#fff8d6', false);
    return;
  }

  if (kind === 'solo-souls') {
    // Cozy ember-lit ruins night sky, stone floor, bonfire, and two cats parrying swords
    ctx.fillStyle = '#181324'; ctx.fillRect(0, 0, CARD_W, 30);
    ctx.fillStyle = '#2a1b34'; ctx.fillRect(0, 26, CARD_W, 14);
    ctx.fillStyle = '#382a38'; ctx.fillRect(0, 40, CARD_W, 24);
    ctx.fillStyle = '#281d29';
    for (let y = 48; y < CARD_H; y += 8) ctx.fillRect(0, y, CARD_W, 2);
    // Crumbling pixel stone pillars
    ctx.fillStyle = '#47374b';
    ctx.fillRect(8, 10, 10, 30); ctx.fillRect(10, 6, 6, 6);
    ctx.fillRect(142, 12, 10, 28); ctx.fillRect(144, 8, 6, 6);
    // Warm bonfire in background center
    ctx.fillStyle = 'rgba(255, 138, 61, 0.22)'; ctx.fillRect(66, 16, 28, 28);
    ctx.fillStyle = '#e85d35'; ctx.fillRect(75, 31, 10, 10);
    ctx.fillStyle = '#ff9f1c'; ctx.fillRect(77, 33, 6, 7);
    ctx.fillStyle = '#fff1a8'; ctx.fillRect(79, 35, 3, 4);
    ctx.fillStyle = '#cbd5e1'; ctx.fillRect(79, 20, 2, 16);
    // Player cat (left) parrying with katana vs dark knight cat (right) with sword
    const knightCat = {
      id: '__knight_card__',
      palette: { o: '#0c0a12', f: '#262033', s: '#443857', b: '#69577d', e: '#ff5d6c', k: '#ff4252', w: '#ffe082' },
    };
    ctx.save(); ctx.translate(28, 24); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'sprint', frame: 0, cat, x: 0, y: 0, flipX: false });
    ctx.restore();
    ctx.save(); ctx.translate(100, 24); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'sprint', frame: 1, cat: knightCat, x: 0, y: 0, flipX: true, outfit: { hat_id: null, necklace_id: null }, glow: false });
    ctx.restore();
    drawWeapon(ctx, 'katana', { x: 58, y: 39, flipX: false, scale: 1.25, angle: -0.3, aura: 'iai', animTime: 0.4 });
    drawWeapon(ctx, 'sword', { x: 102, y: 39, flipX: true, scale: 1.35, angle: 0.35, animTime: 0.4 });
    // Bright cyan/gold parry spark clash at center
    drawSparkle(ctx, 80, 30, '#7cf7ff', true);
    drawSparkle(ctx, 74, 24, '#ffe156', false);
    drawSparkle(ctx, 88, 22, '#ffffff', false);
    return;
  }

  if (kind === 'solo') {
    // 2x2 mosaic of the 4 Solo modes (Speed, Chat, Train, Journey)
    const hw = CARD_W / 2;
    const hh = CARD_H / 2;
    stampCardScaled(ctx, 'solo-speed', cat.id, 0, 0, hw, hh);
    stampCardScaled(ctx, 'solo-chat', cat.id, hw, 0, hw, hh);
    stampCardScaled(ctx, 'solo-train', cat.id, 0, hh, hw, hh);
    stampCardScaled(ctx, 'solo-journey', cat.id, hw, hh, hw, hh);
    ctx.fillStyle = '#3b2b20';
    ctx.fillRect(hw - 1, 0, 2, CARD_H);
    ctx.fillRect(0, hh - 1, CARD_W, 2);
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
    drawCat(ctx, { pose: 'sprint', frame: 1, cat: getCat('sora'), x: 0, y: 0, flipX: true, friendship: false });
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
  drawCat(ctx, { pose: 'idle', frame: 1, cat: getCat('matcha'), x: 0, y: 0, flipX: true, friendship: false });
  ctx.restore();
  drawSparkle(ctx, 134, 16, '#f59e0b', true);
}
