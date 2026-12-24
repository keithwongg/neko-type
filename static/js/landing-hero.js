import { drawCat, getCat } from './cat-sprites.js';
import { createFrameLoop } from './frame-loop.js';
import { renderStylePreview } from './training-track.js';
import { drawWeapon } from './weapons.js';

const CARD_W = 160;
const CARD_H = 64;

const HERO_PRESETS = {
  desktop: { w: 480, h: 270, mode: 'desktop' },
  tablet: { w: 360, h: 420, mode: 'tablet' },
  mobile: { w: 220, h: 420, mode: 'mobile' },
};

export function pickHeroPreset(viewW, viewH) {
  if (!viewW || !viewH) return HERO_PRESETS.desktop;
  const aspect = viewW / viewH;
  if (aspect < 0.72) return HERO_PRESETS.mobile;
  if (aspect < 1.3) return HERO_PRESETS.tablet;
  return HERO_PRESETS.desktop;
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

function fillPixelCircle(ctx, cx, cy, r, color) {
  const icx = Math.round(cx);
  const icy = Math.round(cy);
  const ir = Math.round(r);
  ctx.fillStyle = color;
  for (let dy = -ir; dy <= ir; dy++) {
    const span = Math.floor(Math.sqrt(ir * ir - dy * dy));
    ctx.fillRect(icx - span, icy + dy, span * 2 + 1, 1);
  }
}

function drawFluffyCloud(ctx, cx, cy, puffs, shadeCol = '#a9d5f7', midCol = '#e6f5ff', topCol = '#ffffff') {
  for (const [dx, dy, r] of puffs) fillPixelCircle(ctx, cx + dx, cy + dy + 2, r, shadeCol);
  for (const [dx, dy, r] of puffs) fillPixelCircle(ctx, cx + dx, cy + dy, Math.max(2, r - 1), midCol);
  for (const [dx, dy, r] of puffs) fillPixelCircle(ctx, cx + dx - 1, cy + dy - 2, Math.max(2, r - 2), topCol);
}

function drawSkyAirship(ctx, x, y, t) {
  const ox = Math.round(x);
  const oy = Math.round(y + Math.sin(t * 1.8) * 3);
  const OUT = '#282036';

  // 1. Billowing curved upper canvas sail & mast (top-right)
  ctx.fillStyle = OUT;
  ctx.fillRect(ox + 98, oy - 38, 4, 46);
  for (let row = 0; row < 28; row++) {
    const curve = Math.round(Math.sin((row / 28) * Math.PI) * 8);
    const sx = ox + 102 - Math.floor(curve * 0.4);
    const sw = 64 + curve;
    ctx.fillStyle = OUT;
    ctx.fillRect(sx - 1, oy - 36 + row, sw + 2, 1);
    ctx.fillStyle = row > 22 ? '#bcdbf2' : row > 16 ? '#e8f5ff' : '#ffffff';
    ctx.fillRect(sx, oy - 36 + row, sw, 1);
  }
  for (let i = 0; i < 24; i++) {
    ctx.fillStyle = '#4c3e5e';
    ctx.fillRect(ox + 98 - i * 2, oy - 28 + Math.floor(i * 1.1), 1, 1);
  }

  // 2. Curved fan-ribbed lower wing sail
  for (let row = 0; row < 44; row++) {
    const p = row / 44;
    const wx = ox - 10 + Math.round(Math.pow(p, 1.15) * 44);
    const ww = Math.max(3, Math.round((1 - p * 0.86) * 52));
    ctx.fillStyle = OUT;
    ctx.fillRect(wx - 1, oy + 32 + row, ww + 2, 1);
    const isRib = (row % 8 === 0);
    ctx.fillStyle = isRib ? '#9cbcd6' : (row > 30 ? '#d2e7f7' : '#fffaf2');
    ctx.fillRect(wx, oy + 32 + row, ww, 1);
  }

  // 3. Curved sculpted wooden hull + sweeping golden cat-ear prow
  for (let row = 0; row < 34; row++) {
    const leftInset = row < 8 ? Math.round((8 - row) * 1.1) : (row > 22 ? Math.round((row - 22) * 1.8) : 0);
    const hx = ox + 2 + leftInset;
    const hw = 148 - leftInset;
    ctx.fillStyle = OUT;
    ctx.fillRect(hx - 1, oy + 10 + row, hw + 2, 1);
    let col = '#a66838';
    if (row < 4) col = '#f5b82e';
    else if (row < 11) col = '#cc8a50';
    else if (row > 24) col = '#6e3f1d';
    ctx.fillStyle = col;
    ctx.fillRect(hx, oy + 10 + row, hw, 1);
  }
  fillPixelCircle(ctx, ox + 16, oy + 6, 13, OUT);
  fillPixelCircle(ctx, ox + 16, oy + 6, 11, '#e8a825');
  fillPixelCircle(ctx, ox + 14, oy + 4, 8, '#ffd45c');
  fillPixelCircle(ctx, ox + 12, oy + 2, 4, '#fff2b2');
  ctx.fillStyle = OUT;
  ctx.fillRect(ox + 9, oy - 11, 6, 7);
  ctx.fillRect(ox + 21, oy - 11, 6, 7);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(ox + 10, oy - 10, 4, 6);
  ctx.fillRect(ox + 22, oy - 10, 4, 6);
  ctx.fillStyle = '#ff9ebb';
  ctx.fillRect(ox + 11, oy - 9, 2, 3);
  ctx.fillRect(ox + 23, oy - 9, 2, 3);

  // Upper wooden deck cabin & golden railing
  ctx.fillStyle = OUT;
  ctx.fillRect(ox + 44, oy - 1, 96, 13);
  ctx.fillStyle = '#754728';
  ctx.fillRect(ox + 46, oy + 2, 92, 9);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(ox + 46, oy, 92, 2);
  for (let rx = 50; rx < 136; rx += 8) {
    ctx.fillStyle = '#e6a817';
    ctx.fillRect(ox + rx, oy + 2, 2, 8);
  }
  for (const px of [58, 76, 94]) {
    fillPixelCircle(ctx, ox + px, oy + 24, 6, OUT);
    fillPixelCircle(ctx, ox + px, oy + 24, 5, '#e6a817');
    fillPixelCircle(ctx, ox + px, oy + 24, 3, '#3885c7');
    ctx.fillStyle = '#a8e6ff';
    ctx.fillRect(ox + px - 2, oy + 22, 3, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ox + px - 2, oy + 22, 1, 1);
  }

  // 4. Side engine turbine + luminous steam cloud puffs
  ctx.fillStyle = OUT;
  ctx.fillRect(ox + 106, oy + 20, 40, 24);
  ctx.fillStyle = '#6c7c91';
  ctx.fillRect(ox + 108, oy + 22, 36, 20);
  ctx.fillStyle = '#9fb0c7';
  ctx.fillRect(ox + 108, oy + 22, 36, 6);
  ctx.fillStyle = '#475366';
  ctx.fillRect(ox + 108, oy + 36, 36, 6);
  for (const rx of [116, 126, 136]) {
    ctx.fillStyle = OUT;
    ctx.fillRect(ox + rx, oy + 22, 1, 20);
  }
  fillPixelCircle(ctx, ox + 146, oy + 32, 9, '#d8f3ff');
  fillPixelCircle(ctx, ox + 148, oy + 32, 6, '#ffffff');
  const pOff = (t * 22) % 24;
  fillPixelCircle(ctx, ox + 156 + pOff, oy + 31, 6, 'rgba(255,255,255,0.75)');
  fillPixelCircle(ctx, ox + 168 + pOff, oy + 28, 8, 'rgba(255,255,255,0.55)');

  // 5. Spinning 6-blade crisp pixel pinwheel windmill
  const pcx = ox + 38;
  const pcy = oy + 23;
  const rot = t * 2.0;
  for (let k = 0; k < 6; k++) {
    const a = rot + (k * Math.PI) / 3;
    for (let r = 4; r <= 19; r += 2) {
      const bx = Math.round(pcx + Math.cos(a) * r);
      const by = Math.round(pcy + Math.sin(a) * r);
      const s = r > 12 ? 2 : 1;
      ctx.fillStyle = OUT;
      ctx.fillRect(bx - s, by - s, s * 2 + 1, s * 2 + 1);
      ctx.fillStyle = k % 2 === 0 ? '#fffaf2' : '#ffe699';
      ctx.fillRect(bx - s + 1, by - s + 1, Math.max(1, s * 2 - 1), Math.max(1, s * 2 - 1));
    }
  }
  fillPixelCircle(ctx, pcx, pcy, 5, OUT);
  fillPixelCircle(ctx, pcx, pcy, 4, '#f5b82e');
  fillPixelCircle(ctx, pcx - 1, pcy - 1, 2, '#fff5cc');
}

function drawHeroCat(ctx, id, { pose = 'idle', frame = 0, x = 0, y = 0, flipX = false, scale = 1, blink = false, withShadow = true }) {
  const cat = getCat(id);
  const outfit = { hat_id: null, necklace_id: null };
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  if (scale !== 1) ctx.scale(scale, scale);
  if (withShadow) {
    ctx.fillStyle = 'rgba(43, 30, 22, 0.18)';
    if (pose === 'sleep') ctx.fillRect(3, 19, 15, 1);
    else if (pose === 'run') ctx.fillRect(5, 19, 12, 1);
    else ctx.fillRect(7, 19, 10, 1);
  }
  drawCat(ctx, { pose, frame, cat, x: 0, y: 0, flipX, outfit, glow: false, friendship: false, blink });
  ctx.restore();
}

function drawLandingHeroFrame(ctx, animTime = 0, reducedMotion = false, preset = HERO_PRESETS.desktop) {
  const { w, h, mode } = preset;
  const t = reducedMotion ? 1.4 : animTime;
  const runF6 = reducedMotion ? 2 : Math.floor(t * 12) % 6;
  const idleF = reducedMotion ? 0 : Math.floor(t * 2) % 2;
  const sleepF = reducedMotion ? 0 : Math.floor(t * 1.4) % 2;
  const isBlink = !reducedMotion && (t % 4.0 > 3.85);
  const meadowY = mode === 'desktop' ? 222 : h - 68;

  // 1. Luminous 14-band MapleStory cerulean sky
  const sky = [
    '#1154b8', '#155fc7', '#1a6bd4', '#2178e0', '#2b87eb', '#3796f2',
    '#47a5f7', '#5bb4fb', '#72c4fd', '#8ad2ff', '#a3dfff', '#bce9ff',
    '#d2f2ff', '#e5f8ff',
  ];
  const bandH = Math.ceil((meadowY + 4) / sky.length);
  for (let i = 0; i < sky.length; i++) {
    ctx.fillStyle = sky[i];
    ctx.fillRect(0, i * bandH, w, bandH);
  }

  // Soft circular sunlit halo behind the upper-right Sky-Airship
  const sunX = mode === 'desktop' ? 372 : mode === 'tablet' ? 268 : 156;
  const sunY = mode === 'desktop' ? 46 : 64;
  fillPixelCircle(ctx, sunX, sunY, 76, 'rgba(255, 255, 255, 0.10)');
  fillPixelCircle(ctx, sunX, sunY, 52, 'rgba(255, 255, 245, 0.16)');
  fillPixelCircle(ctx, sunX, sunY, 30, 'rgba(255, 255, 240, 0.28)');

  // 2. High wispy drifting clouds
  const span = w + 140;
  const drift = (t * 4.5) % span;
  const highClouds = mode === 'mobile'
    ? [
      [34, 40, [[-10, 2, 7], [0, -2, 10], [10, 2, 7]]],
      [158, 32, [[-8, 1, 6], [2, -2, 9], [10, 1, 6]]],
      [88, 134, [[-8, 1, 5], [2, -1, 7], [10, 1, 5]]],
    ]
    : [
      [54, 42, [[-12, 2, 8], [0, -2, 11], [12, 2, 8]]],
      [196, 26, [[-8, 1, 6], [2, -2, 9], [11, 1, 6]]],
      [296, 48, [[-10, 2, 7], [0, -2, 10], [10, 2, 7]]],
      [112, 80, [[-7, 1, 5], [2, -1, 7], [10, 1, 5]]],
    ];
  for (const [bx, by, puffs] of highClouds) {
    const cx = (((bx - drift) % span) + span) % span - 60;
    drawFluffyCloud(ctx, cx, by, puffs, '#b6dcf8', '#eaf7ff', '#ffffff');
  }

  // 3. Billowing MapleStory cumulus cloud bank along lower horizon
  const bankY = meadowY - 22;
  const bankStep = mode === 'mobile' ? 74 : 84;
  for (let cx = 20; cx < w + 40; cx += bankStep) {
    const lift = ((Math.floor(cx / bankStep) % 2) === 0) ? -4 : 4;
    drawFluffyCloud(ctx, cx, bankY + lift, [[-24, 10, 22], [0, -5, 28], [24, 6, 24]], '#9ecdf2', '#e2f4ff', '#ffffff');
  }

  // 4. Distant hazy alpine blue mountains on left
  const mtWidth = Math.min(160, Math.round(w * 0.45));
  for (let x = 0; x < mtWidth; x++) {
    const h1 = Math.max(0, Math.round(34 * Math.exp(-Math.pow((x - 18) / 48, 2))));
    const h2 = Math.max(0, Math.round(22 * Math.exp(-Math.pow((x - 76) / 42, 2))));
    if (h1 > 0) { ctx.fillStyle = '#6ea8d9'; ctx.fillRect(x, meadowY + 2 - h1, 1, h1); }
    if (h2 > 0) { ctx.fillStyle = '#8bc0e8'; ctx.fillRect(x, meadowY + 2 - h2, 1, h2); }
  }

  // 5. Iconic Neko Sky-Airship soaring proudly on upper right
  const shipX = mode === 'desktop' ? 326 : mode === 'tablet' ? 208 : 68;
  const shipY = mode === 'desktop' ? 52 : mode === 'tablet' ? 62 : 70;
  drawSkyAirship(ctx, shipX, shipY, t);

  // Flying Astral (with bright gold halo + wings!) & Sora hovering joyfully near the airship
  const astralX = mode === 'desktop' ? 284 : mode === 'tablet' ? 168 : 26;
  const astralY = Math.round((mode === 'desktop' ? 48 : 62) + Math.sin(t * 2.5) * 4);
  drawHeroCat(ctx, 'celestial', { pose: 'run', frame: (runF6 + 3) % 6, x: astralX, y: astralY, withShadow: false });
  if (mode !== 'mobile') {
    const soraX = mode === 'desktop' ? 226 : 64;
    const soraY = Math.round((mode === 'desktop' ? 142 : 124) + Math.sin(t * 2.1 + 1.4) * 4);
    drawHeroCat(ctx, 'sora', { pose: 'run', frame: (runF6 + 1) % 6, x: soraX, y: soraY, withShadow: false });
  } else {
    const soraY = Math.round(138 + Math.sin(t * 2.1 + 1.4) * 4);
    drawHeroCat(ctx, 'sora', { pose: 'run', frame: (runF6 + 1) % 6, x: 180, y: soraY, flipX: true, withShadow: false });
  }

  // Twinkling sky sparkles
  const sparks = mode === 'mobile'
    ? [[28, 108, 0], [190, 52, 1.5], [148, 272, 3.0], [42, 290, 4.2]]
    : [[42, 114, 0], [262, 74, 1.5], [202, 174, 3.0], [312, 152, 4.2]];
  for (const [sx, sy, ph] of sparks) {
    if (reducedMotion || Math.sin(t * 3.5 + ph) > -0.1) {
      drawSparkle(ctx, sx, sy, '#ffffff', false);
    }
  }

  // 6. Gently rolling sunlit green meadow hills across the bottom
  for (let x = 0; x < w; x++) {
    const hillY = meadowY - Math.round(Math.sin(x * 0.014) * 4 + Math.cos(x * 0.008) * 3);
    ctx.fillStyle = '#a2e368';
    ctx.fillRect(x, hillY, 1, 8);
    ctx.fillStyle = '#7ec850';
    ctx.fillRect(x, hillY + 8, 1, 22);
    ctx.fillStyle = '#5ea63b';
    ctx.fillRect(x, hillY + 26, 1, h - (hillY + 26));
  }
  const flowerCols = ['#fffaf2', '#ffd166', '#ff8fab'];
  for (let i = 0; i < Math.floor(w / 54); i++) {
    const fx = 14 + i * 54 + (i % 2) * 8;
    const fy = meadowY + 12 + (i % 3) * 10;
    ctx.fillStyle = '#47852b';
    ctx.fillRect(fx - 1, fy + 1, 3, 2);
    ctx.fillStyle = flowerCols[i % flowerCols.length];
    ctx.fillRect(fx, fy, 2, 2);
  }

  // 7. Cleanly layered Meadow Cast (1x back row + 2x front row, ZERO overlap!)
  const run1X = (((t * 34) % (w + 60)) + (w + 60)) % (w + 60) - 30;
  const run2X = ((((t * 28) + Math.floor(w / 2)) % (w + 60)) + (w + 60)) % (w + 60) - 30;
  const backY = meadowY - 18;
  const frontY = meadowY + (mode === 'desktop' ? 1 : 12);

  const backRow = mode === 'desktop'
    ? [
      { id: 'tofu', pose: 'sleep', x: 48, y: backY, flip: false },
      { id: 'matcha', pose: 'idle', x: 152, y: backY - 2, flip: false },
      { id: 'mochi', pose: 'run', x: run1X, y: backY + 1, flip: false },
      { id: 'boba', pose: 'idle', x: 326, y: backY - 1, flip: true },
      { id: 'marmalade', pose: 'run', x: run2X, y: backY + 2, flip: false },
      { id: 'cream', pose: 'sleep', x: 432, y: backY, flip: true },
    ]
    : mode === 'tablet'
      ? [
        { id: 'tofu', pose: 'sleep', x: 34, y: backY, flip: false },
        { id: 'mochi', pose: 'run', x: run1X, y: backY + 1, flip: false },
        { id: 'boba', pose: 'idle', x: 224, y: backY - 1, flip: true },
        { id: 'cream', pose: 'sleep', x: 312, y: backY, flip: true },
      ]
      : [
        { id: 'tofu', pose: 'sleep', x: 18, y: backY, flip: false },
        { id: 'mochi', pose: 'run', x: run1X, y: backY + 1, flip: false },
        { id: 'cream', pose: 'sleep', x: 176, y: backY, flip: true },
      ];

  for (let i = 0; i < backRow.length; i++) {
    const m = backRow[i];
    const f = m.pose === 'run' ? ((runF6 + i) % 6) : m.pose === 'sleep' ? ((sleepF + i) % 2) : ((idleF + i) % 2);
    drawHeroCat(ctx, m.id, { pose: m.pose, frame: f, x: m.x, y: m.y, flipX: m.flip, scale: 1 });
  }

  const frontRow = mode === 'desktop'
    ? [
      { id: 'sakura', pose: 'idle', x: 10, y: frontY, flip: false },
      { id: 'latte', pose: 'idle', x: 68, y: frontY + 2, flip: false },
      { id: 'mochi', pose: 'idle', x: 128, y: frontY + 1, flip: false },
      { id: 'royal', pose: 'idle', x: 208, y: frontY - 1, flip: false },
      { id: 'tux', pose: 'idle', x: 268, y: frontY + 2, flip: true },
      { id: 'wizard', pose: 'idle', x: 324, y: frontY - 1, flip: true },
      { id: 'kitsune', pose: 'idle', x: 382, y: frontY + 2, flip: true },
      { id: 'snowball', pose: 'sleep', x: 432, y: frontY + 2, flip: true },
    ]
    : mode === 'tablet'
      ? [
        { id: 'sakura', pose: 'idle', x: 8, y: frontY, flip: false },
        { id: 'latte', pose: 'idle', x: 68, y: frontY + 2, flip: false },
        { id: 'mochi', pose: 'idle', x: 132, y: frontY + 1, flip: false },
        { id: 'royal', pose: 'idle', x: 194, y: frontY - 1, flip: true },
        { id: 'wizard', pose: 'idle', x: 254, y: frontY, flip: true },
        { id: 'snowball', pose: 'sleep', x: 310, y: frontY + 2, flip: true },
      ]
      : [
        { id: 'sakura', pose: 'idle', x: 4, y: frontY, flip: false },
        { id: 'mochi', pose: 'idle', x: 58, y: frontY + 2, flip: false },
        { id: 'royal', pose: 'idle', x: 116, y: frontY, flip: true },
        { id: 'snowball', pose: 'sleep', x: 170, y: frontY + 2, flip: true },
      ];

  for (let i = 0; i < frontRow.length; i++) {
    const m = frontRow[i];
    const f = m.pose === 'sleep' ? ((sleepF + i) % 2) : ((idleF + i) % 2);
    drawHeroCat(ctx, m.id, {
      pose: m.pose,
      frame: f,
      x: m.x,
      y: m.y,
      flipX: m.flip,
      scale: 2,
      blink: isBlink && (i % 3 === 0),
    });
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
    // Cats facing across the mugs (22x21 at 2x)
    ctx.save(); ctx.translate(16, 12); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'idle', frame: 0, cat, x: 0, y: 0, flipX: false });
    ctx.restore();
    ctx.save(); ctx.translate(100, 12); ctx.scale(2, 2);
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
    ctx.fillStyle = '#d98c3f'; ctx.fillRect(126, 6, 14, 6);
    ctx.fillStyle = '#8b5a2b'; ctx.fillRect(132, 12, 3, 26);
    ctx.fillStyle = 'rgba(255, 222, 130, 0.16)'; ctx.fillRect(108, 12, 40, 28);
    ctx.fillStyle = '#7c4f33'; ctx.fillRect(0, 38, CARD_W, 26);
    ctx.fillStyle = '#996544'; ctx.fillRect(0, 38, CARD_W, 3);
    ctx.fillStyle = '#623d26'; ctx.fillRect(0, 56, CARD_W, 8);
    ctx.fillStyle = '#1f1826'; ctx.fillRect(72, 43, 66, 16);
    ctx.fillStyle = '#34293d'; ctx.fillRect(74, 45, 62, 12);
    const keyColors = ['#66c792', '#f2b84b', '#e86a6a', '#66c792', '#66c792', '#f2b84b', '#e86a6a', '#66c792', '#66c792'];
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 9; col += 1) {
        ctx.fillStyle = keyColors[(col + row * 3) % keyColors.length];
        ctx.fillRect(76 + col * 6 + row * 2, 47 + row * 5, 4, 3);
      }
    }
    ctx.fillStyle = '#201828'; ctx.fillRect(76, 12, 42, 14);
    ctx.fillStyle = '#e86a6a'; ctx.fillRect(80, 16, 10, 6);
    ctx.fillStyle = '#f2b84b'; ctx.fillRect(92, 16, 10, 6);
    ctx.fillStyle = '#66c792'; ctx.fillRect(104, 16, 10, 6);
    ctx.save(); ctx.translate(16, 14); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'run', frame: 2, cat, x: 0, y: 0, flipX: false });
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
    ctx.fillStyle = '#e6be8a';
    ctx.fillRect(0, 48, 72, 10);
    ctx.fillRect(62, 36, 12, 22);
    ctx.fillRect(62, 36, 64, 8);
    ctx.fillRect(118, 32, 42, 8);
    ctx.fillStyle = '#c89b63';
    ctx.fillRect(0, 56, 72, 2); ctx.fillRect(62, 42, 64, 2);
    for (const [tx, ty] of [[14, 18], [52, 20], [104, 16]]) {
      ctx.fillStyle = '#7f4f24'; ctx.fillRect(tx + 3, ty + 8, 3, 5);
      ctx.fillStyle = '#2d6a4f'; ctx.fillRect(tx, ty, 9, 9);
      ctx.fillStyle = '#40916c'; ctx.fillRect(tx + 2, ty - 3, 5, 4);
    }
    for (const [nx, ny] of [[68, 40], [100, 39]]) {
      ctx.fillStyle = '#3b2b20'; ctx.fillRect(nx - 3, ny - 3, 6, 6);
      ctx.fillStyle = '#ffd166'; ctx.fillRect(nx - 2, ny - 2, 4, 4);
    }
    ctx.fillStyle = '#3b2b20'; ctx.fillRect(136, 18, 2, 18);
    ctx.fillStyle = '#ff6b6b'; ctx.fillRect(138, 19, 10, 6);
    ctx.fillStyle = '#fffaf2'; ctx.fillRect(140, 21, 3, 2);
    ctx.save(); ctx.translate(16, 17); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'run', frame: 3, cat, x: 0, y: 0, flipX: false });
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
    ctx.fillStyle = '#47374b';
    ctx.fillRect(8, 10, 10, 30); ctx.fillRect(10, 6, 6, 6);
    ctx.fillRect(142, 12, 10, 28); ctx.fillRect(144, 8, 6, 6);
    ctx.fillStyle = 'rgba(255, 138, 61, 0.22)'; ctx.fillRect(66, 16, 28, 28);
    ctx.fillStyle = '#e85d35'; ctx.fillRect(75, 31, 10, 10);
    ctx.fillStyle = '#ff9f1c'; ctx.fillRect(77, 33, 6, 7);
    ctx.fillStyle = '#fff1a8'; ctx.fillRect(79, 35, 3, 4);
    ctx.fillStyle = '#cbd5e1'; ctx.fillRect(79, 20, 2, 16);
    const knightCat = {
      id: '__knight_card__',
      palette: { o: '#0c0a12', f: '#262033', s: '#443857', b: '#69577d', e: '#ff5d6c', k: '#ff4252', w: '#ffe082' },
    };
    ctx.save(); ctx.translate(20, 14); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'sprint', frame: 2, cat, x: 0, y: 0, flipX: false });
    ctx.restore();
    ctx.save(); ctx.translate(96, 14); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'sprint', frame: 3, cat: knightCat, x: 0, y: 0, flipX: true, outfit: { hat_id: null, necklace_id: null }, glow: false });
    ctx.restore();
    drawWeapon(ctx, 'katana', { x: 58, y: 39, flipX: false, scale: 1.25, angle: -0.3, aura: 'iai', animTime: 0.4 });
    drawWeapon(ctx, 'sword', { x: 102, y: 39, flipX: true, scale: 1.35, angle: 0.35, animTime: 0.4 });
    drawSparkle(ctx, 80, 30, '#7cf7ff', true);
    drawSparkle(ctx, 74, 24, '#ffe156', false);
    drawSparkle(ctx, 88, 22, '#ffffff', false);
    return;
  }

  if (kind === 'solo') {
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
    const hw = CARD_W / 2;
    if (kind === 'battle') {
      ctx.fillStyle = '#141526';
      ctx.fillRect(0, 0, hw, CARD_H);
      drawSparkle(ctx, 14, 12, '#fff4d6', false);
      drawSparkle(ctx, 64, 16, '#9aa3d9', false);
      drawSparkle(ctx, 22, 50, '#fff4d6', false);
      const cols = cat.trail || ['#ff4b5c', '#ffd166', '#56ccf2'];
      for (let b = 0; b < Math.min(4, cols.length); b++) {
        ctx.fillStyle = cols[b];
        ctx.fillRect(0, 26 + b * 3, 44, 3);
      }
      ctx.save(); ctx.translate(30, 12); ctx.scale(2, 2);
      drawCat(ctx, { pose: 'sprint', frame: 3, cat, x: 0, y: 0, flipX: false });
      ctx.restore();
    } else {
      ctx.fillStyle = '#7ec8e3'; ctx.fillRect(0, 0, hw, 18);
      ctx.fillStyle = '#ffe58f'; ctx.fillRect(10, 5, 8, 8);
      ctx.fillStyle = '#2da4bf'; ctx.fillRect(0, 18, hw, 12);
      ctx.fillStyle = '#e5fbff'; ctx.fillRect(0, 29, hw, 2);
      ctx.fillStyle = '#f3d79e'; ctx.fillRect(0, 31, hw, 33);
      ctx.fillStyle = '#54d0e0'; ctx.fillRect(0, 42, 42, 3);
      ctx.fillStyle = '#fff7df'; ctx.fillRect(0, 45, 42, 2);
      ctx.save(); ctx.translate(30, 18); ctx.scale(2, 2);
      drawCat(ctx, { pose: 'run', frame: 2, cat, x: 0, y: 0, flipX: false });
      ctx.restore();
    }
    ctx.fillStyle = '#261a38'; ctx.fillRect(hw, 0, hw, 24);
    ctx.fillStyle = '#4a264d'; ctx.fillRect(hw, 24, hw, 16);
    ctx.fillStyle = '#6c4431'; ctx.fillRect(hw, 40, hw, 24);
    ctx.fillStyle = '#171124'; ctx.fillRect(hw + 6, 8, 26, 5); ctx.fillRect(hw + 48, 8, 26, 5);
    ctx.fillStyle = '#5ec76a'; ctx.fillRect(hw + 7, 9, 20, 3);
    ctx.fillStyle = '#e85d6c'; ctx.fillRect(hw + 49, 9, 18, 3);
    drawSparkle(ctx, hw + 40, 36, '#ffe05c', true);
    ctx.save(); ctx.translate(hw + 2, 14); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'sprint', frame: 2, cat, x: 0, y: 0, flipX: false });
    ctx.restore();
    ctx.save(); ctx.translate(hw + 36, 14); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'sprint', frame: 3, cat: getCat('sora'), x: 0, y: 0, flipX: true, friendship: false });
    ctx.restore();
    ctx.fillStyle = '#3b2b20';
    ctx.fillRect(hw - 1, 0, 2, CARD_H);
    return;
  }

  if (kind === 'gacha') {
    // Cozy starry pastel backdrop + pixel gacha capsule machine + sitting Sora & Sakura
    ctx.fillStyle = '#251a3d';
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    ctx.fillStyle = '#382559';
    ctx.fillRect(0, 38, CARD_W, 26);
    drawSparkle(ctx, 20, 14, '#ffe066', true);
    drawSparkle(ctx, 138, 12, '#ff8fab', true);
    drawSparkle(ctx, 44, 24, '#56ccf2', false);
    drawSparkle(ctx, 118, 28, '#ffe066', false);
    ctx.fillStyle = '#3b2b20';
    ctx.fillRect(62, 8, 36, 48);
    ctx.fillStyle = '#e85d5d';
    ctx.fillRect(64, 10, 32, 6);
    ctx.fillRect(64, 34, 32, 20);
    ctx.fillStyle = '#dff6ff';
    ctx.fillRect(66, 16, 28, 18);
    for (const [cx, cy, col] of [[70, 24, '#ff709d'], [78, 26, '#56ccf2'], [86, 24, '#ffd166'], [74, 20, '#77b28c'], [83, 19, '#c77dff']]) {
      ctx.fillStyle = col;
      ctx.fillRect(cx, cy, 5, 5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx, cy + 3, 5, 2);
    }
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(77, 38, 6, 6);
    ctx.fillStyle = '#2b1e16';
    ctx.fillRect(75, 47, 10, 5);
    // Approved sitting cats beside the gacha machine (crisp integer 2x scale)
    ctx.save(); ctx.translate(14, 16); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'idle', frame: 0, cat: getCat('sora'), x: 0, y: 0, flipX: false, outfit: { hat_id: null, necklace_id: null }, friendship: false });
    ctx.restore();
    ctx.save(); ctx.translate(102, 16); ctx.scale(2, 2);
    drawCat(ctx, { pose: 'idle', frame: 1, cat: getCat('sakura'), x: 0, y: 0, flipX: true, outfit: { hat_id: null, necklace_id: null }, friendship: false });
    ctx.restore();
    return;
  }

  // 'house': cozy sunlit pixel cat house interior with window, plant, rug, sitting cat & sleeping cat
  ctx.fillStyle = '#fae8cf';
  ctx.fillRect(0, 0, CARD_W, 38);
  ctx.fillStyle = '#e8c499';
  ctx.fillRect(0, 36, CARD_W, 3);
  ctx.fillStyle = '#c48f5a';
  ctx.fillRect(0, 39, CARD_W, 25);
  ctx.fillStyle = '#ab7846';
  for (let y = 47; y < CARD_H; y += 8) ctx.fillRect(0, y, CARD_W, 1);
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(60, 8, 40, 24);
  ctx.fillStyle = '#8ad4f0';
  ctx.fillRect(63, 11, 34, 18);
  ctx.fillStyle = '#fff3b0';
  ctx.fillRect(85, 13, 6, 6);
  ctx.fillStyle = '#fffaf2';
  ctx.fillRect(79, 11, 2, 18);
  ctx.fillRect(63, 19, 34, 2);
  ctx.fillStyle = '#3f9154';
  ctx.fillRect(18, 22, 10, 8);
  ctx.fillRect(21, 18, 4, 5);
  ctx.fillStyle = '#c96a42';
  ctx.fillRect(19, 30, 8, 8);
  ctx.fillStyle = '#f2a2b4';
  ctx.fillRect(36, 46, 88, 12);
  ctx.fillStyle = '#ffd1dc';
  ctx.fillRect(42, 49, 76, 6);
  ctx.save();
  ctx.translate(34, 15);
  ctx.scale(2, 2);
  drawCat(ctx, { pose: 'idle', frame: 0, cat, x: 0, y: 0, flipX: false });
  ctx.restore();
  ctx.save();
  ctx.translate(82, 16);
  ctx.scale(2, 2);
  drawCat(ctx, { pose: 'sleep', frame: 0, cat: getCat('matcha'), x: 0, y: 0, flipX: true, friendship: false });
  ctx.restore();
  drawSparkle(ctx, 134, 16, '#f59e0b', true);
}
