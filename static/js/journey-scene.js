import { drawCat, getCat, poseFrameCount, SPRITE_H, SPRITE_W, STARTER_CAT } from './cat-sprites.js';

const W = 360;
const H = 96;
const GROUND_Y = 74;
const START_X = 24;
const END_X = 324;

export const THEME_COLORS = {
  cafe: { bg: '#f6e7cf', accent: '#d97736' },
  rooftop: { bg: '#ffd8a8', accent: '#c95f36' },
  bamboo: { bg: '#d8ecd0', accent: '#4b8a57' },
  rain: { bg: '#3b4a62', accent: '#7bc4e8' },
  sakura: { bg: '#fde2ea', accent: '#e06c8e' },
  lantern: { bg: '#1e1d36', accent: '#ff7b3a' },
  cloud: { bg: '#f2c6c2', accent: '#f5b82e' },
  castle: { bg: '#14152b', accent: '#ffd166' },
};

// 16x16 iconic pixel emblem for each of the 8 Journey stops
export function renderJourneyStopIcon(canvas, theme) {
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 16, 16);

  switch (theme) {
    case 'cafe': {
      // Steaming latte mug with heart foam
      ctx.fillStyle = '#c88d55';
      ctx.fillRect(5, 1, 1, 3);
      ctx.fillRect(9, 2, 1, 2);
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(3, 5, 9, 9);
      ctx.fillRect(12, 7, 2, 5);
      ctx.fillStyle = '#fffaf2';
      ctx.fillRect(4, 6, 7, 7);
      ctx.fillRect(12, 8, 1, 3);
      ctx.fillStyle = '#8c542c';
      ctx.fillRect(4, 6, 7, 1);
      ctx.fillStyle = '#d97736';
      ctx.fillRect(6, 9, 3, 2);
      ctx.fillRect(7, 11, 1, 1);
      break;
    }
    case 'rooftop': {
      // Sunlit terracotta roof & smoking chimney
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(1, 1, 4, 4);
      ctx.fillStyle = '#fffaf2';
      ctx.fillRect(11, 1, 2, 2);
      ctx.fillRect(12, 3, 2, 1);
      ctx.fillStyle = '#6e472b';
      ctx.fillRect(11, 4, 3, 5);
      ctx.fillStyle = '#c95f36';
      ctx.fillRect(7, 5, 2, 2);
      ctx.fillRect(5, 7, 6, 2);
      ctx.fillRect(3, 9, 10, 2);
      ctx.fillStyle = '#8c6d58';
      ctx.fillRect(4, 11, 8, 4);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(7, 12, 2, 2);
      break;
    }
    case 'bamboo': {
      // Sunlit green segmented bamboo stalks & leaves
      ctx.fillStyle = '#4b8a57';
      ctx.fillRect(4, 2, 3, 13);
      ctx.fillRect(9, 1, 3, 14);
      ctx.fillStyle = '#73b87a';
      ctx.fillRect(5, 2, 1, 13);
      ctx.fillRect(10, 1, 1, 14);
      ctx.fillStyle = '#2d5736';
      for (const y of [5, 9, 13]) {
        ctx.fillRect(4, y, 3, 1);
        ctx.fillRect(9, y - 1, 3, 1);
      }
      ctx.fillStyle = '#8ad18c';
      ctx.fillRect(1, 5, 3, 2);
      ctx.fillRect(12, 4, 3, 2);
      ctx.fillRect(12, 9, 2, 2);
      break;
    }
    case 'rain': {
      // Striped market umbrella + pixel raindrops
      ctx.fillStyle = '#7bc4e8';
      ctx.fillRect(2, 1, 1, 3);
      ctx.fillRect(13, 2, 1, 3);
      ctx.fillRect(1, 11, 1, 3);
      ctx.fillRect(14, 10, 1, 3);
      ctx.fillStyle = '#d94854';
      ctx.fillRect(6, 3, 4, 2);
      ctx.fillRect(3, 5, 10, 4);
      ctx.fillStyle = '#fffaf2';
      ctx.fillRect(6, 5, 4, 4);
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(7, 9, 2, 5);
      ctx.fillRect(6, 13, 2, 2);
      break;
    }
    case 'sakura': {
      // Pink cherry blossom tree + drifting petals
      ctx.fillStyle = '#6e473b';
      ctx.fillRect(7, 8, 2, 7);
      ctx.fillRect(6, 14, 4, 1);
      ctx.fillStyle = '#f29cb5';
      ctx.fillRect(3, 4, 10, 6);
      ctx.fillRect(5, 2, 6, 2);
      ctx.fillStyle = '#ffb8cc';
      ctx.fillRect(5, 3, 5, 4);
      ctx.fillStyle = '#ff6b9d';
      ctx.fillRect(1, 10, 2, 1);
      ctx.fillRect(13, 11, 2, 1);
      ctx.fillRect(12, 2, 2, 1);
      break;
    }
    case 'lantern': {
      // Glowing red & gold festival lantern
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(7, 1, 2, 2);
      ctx.fillRect(5, 3, 6, 2);
      ctx.fillRect(5, 11, 6, 2);
      ctx.fillStyle = '#d93838';
      ctx.fillRect(4, 5, 8, 6);
      ctx.fillRect(3, 6, 10, 4);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(6, 5, 4, 6);
      ctx.fillRect(7, 13, 2, 2);
      ctx.fillStyle = '#fffaf2';
      ctx.fillRect(7, 6, 2, 4);
      break;
    }
    case 'cloud': {
      // Golden sky-express train on sky-tinted fluffy clouds
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(3, 2, 10, 7);
      ctx.fillStyle = '#f5b82e';
      ctx.fillRect(4, 3, 8, 5);
      ctx.fillStyle = '#bde0fe';
      ctx.fillRect(5, 4, 6, 2);
      ctx.fillStyle = '#d94854';
      ctx.fillRect(6, 7, 4, 1);
      // Outlined cloud bank underneath
      ctx.fillStyle = '#7ea6cc';
      ctx.fillRect(1, 10, 14, 5);
      ctx.fillRect(3, 9, 10, 2);
      ctx.fillStyle = '#eef6ff';
      ctx.fillRect(2, 11, 12, 3);
      ctx.fillRect(4, 10, 8, 2);
      break;
    }
    default: {
      // Starlight sky castle spire
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(2, 2, 1, 1);
      ctx.fillRect(13, 3, 1, 1);
      ctx.fillRect(7, 1, 2, 2);
      ctx.fillStyle = '#5c60a6';
      ctx.fillRect(6, 3, 4, 3);
      ctx.fillStyle = '#2d305c';
      ctx.fillRect(4, 6, 8, 9);
      ctx.fillRect(2, 9, 3, 6);
      ctx.fillRect(11, 9, 3, 6);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(7, 8, 2, 3);
      ctx.fillRect(7, 12, 2, 3);
      break;
    }
  }
}

// 16x16 checkered finish-line flag shown at trail end once Explorer Cap is claimed
export function renderFinishFlag(canvas) {
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 16, 16);

  // Gold finial + pole
  ctx.fillStyle = '#f5b82e';
  ctx.fillRect(2, 1, 3, 2);
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(3, 3, 2, 12);
  ctx.fillRect(2, 14, 4, 1);

  // Checkered racing flag (crisp waving outline + 4x3 squares)
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(5, 2, 5, 8);
  ctx.fillRect(10, 3, 5, 8);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      const dark = (row + col) % 2 === 0;
      const wy = col >= 2 ? 1 : 0;
      ctx.fillStyle = dark ? '#2b1e16' : '#fffaf2';
      ctx.fillRect(6 + col * 2, 3 + row * 2 + wy, 2, 2);
    }
  }
}

export function drawJourneyBackdrop(ctx, theme, t) {
  switch (theme) {
    case 'cafe': {
      ctx.fillStyle = '#f6ebd8';
      ctx.fillRect(0, 0, W, GROUND_Y);
      // Warm cafe paneling + windows
      ctx.fillStyle = '#ead8bc';
      for (let x = 0; x < W; x += 48) ctx.fillRect(x, 0, 2, GROUND_Y);
      for (const wx of [40, 148, 256]) {
        ctx.fillStyle = '#4a3728';
        ctx.fillRect(wx, 12, 42, 30);
        ctx.fillStyle = '#bfe3f7';
        ctx.fillRect(wx + 2, 14, 38, 26);
        ctx.fillStyle = '#fffaf2';
        ctx.fillRect(wx + 20, 14, 2, 26);
        ctx.fillRect(wx + 2, 26, 38, 2);
      }
      // Coffee mugs + animated steam wisps
      for (const mx of [95, 212]) {
        ctx.fillStyle = '#4a3728';
        ctx.fillRect(mx, 64, 8, 7);
        ctx.fillStyle = '#fffaf2';
        ctx.fillRect(mx + 1, 65, 6, 5);
        const s = Math.floor(t * 3) % 4;
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(mx + 2, 59 - s, 1, 3);
        ctx.fillRect(mx + 5, 57 - ((s + 2) % 4), 1, 3);
      }
      // Oak counter floor
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(0, GROUND_Y - 2, W, 2);
      ctx.fillStyle = '#c88d55';
      ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
      ctx.fillStyle = '#b3763f';
      for (let x = 0; x < W; x += 28) ctx.fillRect(x, GROUND_Y + 4, 18, 2);
      break;
    }
    case 'rooftop': {
      ctx.fillStyle = '#8ecae6';
      ctx.fillRect(0, 0, W, 42);
      ctx.fillStyle = '#ffd6a5';
      ctx.fillRect(0, 42, W, GROUND_Y - 42);
      // Drifting clouds
      ctx.fillStyle = '#fffaf2';
      for (let i = 0; i < 4; i++) {
        const cx = ((i * 98 + Math.floor(t * 7)) % (W + 40)) - 20;
        const cy = 12 + (i % 2) * 10;
        ctx.fillRect(cx, cy, 22, 5);
        ctx.fillRect(cx + 4, cy - 3, 14, 3);
      }
      // Distant roofs & chimneys
      for (const bx of [22, 110, 200, 290]) {
        ctx.fillStyle = '#8c6d58';
        ctx.fillRect(bx, 48, 36, 26);
        ctx.fillStyle = '#c95f36';
        ctx.fillRect(bx - 3, 44, 42, 5);
        ctx.fillStyle = '#6e472b';
        ctx.fillRect(bx + 24, 36, 7, 9);
        const puff = Math.floor(t * 4 + bx) % 10;
        ctx.fillStyle = '#fffaf2';
        ctx.fillRect(bx + 26 + Math.floor(puff / 3), 31 - puff, 4, 3);
      }
      // Terracotta tile walkway
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(0, GROUND_Y - 2, W, 2);
      ctx.fillStyle = '#c95f36';
      ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
      ctx.fillStyle = '#a64522';
      for (let x = 0; x < W; x += 12) {
        ctx.fillRect(x, GROUND_Y + 3, 10, 2);
        ctx.fillRect(x + 6, GROUND_Y + 11, 10, 2);
      }
      break;
    }
    case 'bamboo': {
      ctx.fillStyle = '#e3f2da';
      ctx.fillRect(0, 0, W, GROUND_Y);
      ctx.fillStyle = '#c8e0bd';
      ctx.fillRect(0, 44, W, GROUND_Y - 44);
      // Segmented bamboo stalks
      for (let x = 14; x < W; x += 26) {
        const shade = (x / 26) % 2 === 0;
        ctx.fillStyle = shade ? '#5a9c63' : '#73b87a';
        ctx.fillRect(x, 0, 5, GROUND_Y);
        ctx.fillStyle = '#3f7347';
        for (let y = 10; y < GROUND_Y; y += 14) ctx.fillRect(x, y, 5, 1);
        ctx.fillStyle = '#8ad18c';
        ctx.fillRect(x + 5, 16 + (x % 18), 5, 2);
      }
      // Falling bamboo leaves
      ctx.fillStyle = '#4b8a57';
      for (let i = 0; i < 8; i++) {
        const lx = (i * 49 + Math.floor(t * 14)) % W;
        const ly = (i * 19 + Math.floor(t * 10)) % (GROUND_Y - 4);
        ctx.fillRect(lx, ly, 3, 1);
      }
      // Mossy garden path
      ctx.fillStyle = '#3f5c3a';
      ctx.fillRect(0, GROUND_Y - 2, W, 2);
      ctx.fillStyle = '#9db88a';
      ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
      ctx.fillStyle = '#d9cfb8';
      for (let x = 10; x < W; x += 22) ctx.fillRect(x, GROUND_Y + 4, 14, 6);
      break;
    }
    case 'rain': {
      ctx.fillStyle = '#2d3a4f';
      ctx.fillRect(0, 0, W, GROUND_Y);
      // Warm market stalls with striped awnings
      for (const sx of [24, 132, 240]) {
        ctx.fillStyle = '#3e4f6b';
        ctx.fillRect(sx, 32, 62, 42);
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(sx + 8, 42, 46, 22);
        ctx.fillStyle = '#d94854';
        ctx.fillRect(sx - 2, 28, 66, 7);
        ctx.fillStyle = '#fff5e4';
        for (let a = 0; a < 62; a += 12) ctx.fillRect(sx + a, 28, 6, 7);
      }
      // Wet slate street + puddle glints
      ctx.fillStyle = '#1b2433';
      ctx.fillRect(0, GROUND_Y - 2, W, 2);
      ctx.fillStyle = '#38465c';
      ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
      ctx.fillStyle = 'rgba(255, 209, 102, 0.35)';
      for (const px of [44, 152, 260]) ctx.fillRect(px, GROUND_Y + 6, 30, 3);
      // Falling diagonal pixel rain
      ctx.fillStyle = '#9ad4f5';
      for (let i = 0; i < 26; i++) {
        const rx = ((i * 29 - Math.floor(t * 48)) % W + W) % W;
        const ry = (i * 17 + Math.floor(t * 78)) % GROUND_Y;
        ctx.fillRect(rx, ry, 1, 4);
      }
      break;
    }
    case 'sakura': {
      ctx.fillStyle = '#ffdbe6';
      ctx.fillRect(0, 0, W, 42);
      ctx.fillStyle = '#ffeef2';
      ctx.fillRect(0, 42, W, GROUND_Y - 42);
      // River strip + blossom tree canopies
      ctx.fillStyle = '#99d3eb';
      ctx.fillRect(0, 56, W, 16);
      ctx.fillStyle = '#ffffff';
      for (let x = 14; x < W; x += 44) ctx.fillRect(x, 62, 16, 1);
      for (const tx of [28, 128, 228, 314]) {
        ctx.fillStyle = '#6e473b';
        ctx.fillRect(tx + 12, 34, 5, 24);
        ctx.fillStyle = '#f29cb5';
        ctx.fillRect(tx, 14, 30, 20);
        ctx.fillStyle = '#ffb8cc';
        ctx.fillRect(tx + 4, 10, 22, 12);
      }
      // Drifting sakura petals
      ctx.fillStyle = '#ff6b9d';
      for (let i = 0; i < 16; i++) {
        const px = ((i * 37 + Math.floor(t * 18)) % W);
        const py = (i * 13 + Math.floor(t * 14)) % (GROUND_Y - 2);
        ctx.fillRect(px, py, 2, 2);
      }
      // Stone riverbank promenade
      ctx.fillStyle = '#6e473b';
      ctx.fillRect(0, GROUND_Y - 2, W, 2);
      ctx.fillStyle = '#ede0d4';
      ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
      ctx.fillStyle = '#d9c5b4';
      for (let x = 0; x < W; x += 24) ctx.fillRect(x, GROUND_Y, 1, H - GROUND_Y);
      break;
    }
    case 'lantern': {
      ctx.fillStyle = '#191830';
      ctx.fillRect(0, 0, W, GROUND_Y);
      // Night stars + lantern string
      ctx.fillStyle = '#fff4d6';
      for (let i = 0; i < 16; i++) ctx.fillRect((i * 41 + 9) % W, 6 + (i * 11) % 24, 1, 1);
      ctx.fillStyle = '#4a3f5c';
      ctx.fillRect(0, 20, W, 1);
      // Glowing swinging red/gold festival lanterns
      for (let x = 24; x < W; x += 38) {
        const sway = Math.round(Math.sin(t * 2.5 + x) * 1);
        ctx.fillStyle = 'rgba(255, 160, 60, 0.22)';
        ctx.fillRect(x - 4 + sway, 20, 16, 18);
        ctx.fillStyle = '#d93838';
        ctx.fillRect(x + sway, 22, 8, 12);
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(x + 2 + sway, 24, 4, 8);
        ctx.fillStyle = '#2b1e16';
        ctx.fillRect(x + 1 + sway, 21, 6, 2);
        ctx.fillRect(x + 1 + sway, 34, 6, 2);
      }
      // Warm evening cobblestone road
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(0, GROUND_Y - 2, W, 2);
      ctx.fillStyle = '#3d3042';
      ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
      ctx.fillStyle = '#5c485e';
      for (let x = 6; x < W; x += 18) ctx.fillRect(x, GROUND_Y + 5, 12, 4);
      break;
    }
    case 'cloud': {
      ctx.fillStyle = '#5c6bc0';
      ctx.fillRect(0, 0, W, 24);
      ctx.fillStyle = '#b388eb';
      ctx.fillRect(0, 24, W, 24);
      ctx.fillStyle = '#ffbe98';
      ctx.fillRect(0, 48, W, GROUND_Y - 48);
      // Fluffy layered sunset clouds
      for (let i = 0; i < 6; i++) {
        const cx = ((i * 74 - Math.floor(t * 14)) % (W + 60) + (W + 60)) % (W + 60) - 30;
        const cy = 22 + (i % 3) * 14;
        ctx.fillStyle = '#fff5ee';
        ctx.fillRect(cx, cy, 36, 9);
        ctx.fillRect(cx + 6, cy - 5, 24, 5);
        ctx.fillStyle = '#f2c6c2';
        ctx.fillRect(cx, cy + 7, 36, 2);
      }
      // Golden floating sky-rail track
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(0, GROUND_Y - 2, W, 2);
      ctx.fillStyle = '#f5b82e';
      ctx.fillRect(0, GROUND_Y, W, 4);
      ctx.fillStyle = '#fff5e4';
      ctx.fillRect(0, GROUND_Y + 4, W, H - GROUND_Y - 4);
      ctx.fillStyle = '#d9b88c';
      for (let x = 0; x < W; x += 16) ctx.fillRect(x, GROUND_Y + 4, 4, H - GROUND_Y);
      break;
    }
    default: {
      // 'castle' — Starlight Sky Castle
      ctx.fillStyle = '#121329';
      ctx.fillRect(0, 0, W, GROUND_Y);
      for (let i = 0; i < 32; i++) {
        const sx = (i * 37 + 11) % W;
        const sy = 5 + (i * 19) % 58;
        const bright = Math.sin(t * 3.5 + i) > 0;
        ctx.fillStyle = bright ? '#ffe97d' : '#7b82b8';
        ctx.fillRect(sx, sy, 1, 1);
      }
      // Pixel sky castle silhouette on the right destination
      ctx.fillStyle = '#2d305c';
      ctx.fillRect(284, 24, 54, 50);
      ctx.fillRect(292, 12, 12, 14);
      ctx.fillRect(318, 12, 12, 14);
      ctx.fillStyle = '#5c60a6';
      ctx.fillRect(296, 6, 4, 6);
      ctx.fillRect(322, 6, 4, 6);
      ctx.fillStyle = '#ffd166';
      for (const [wx, wy] of [[296, 30], [322, 30], [309, 40], [309, 54]]) {
        ctx.fillRect(wx, wy, 4, 6);
      }
      // Shimmering starlight bridge
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(0, GROUND_Y - 2, W, 3);
      ctx.fillStyle = '#272a54';
      ctx.fillRect(0, GROUND_Y + 1, W, H - GROUND_Y - 1);
      ctx.fillStyle = '#4e5494';
      for (let x = 0; x < W; x += 18) ctx.fillRect(x, GROUND_Y + 5, 10, 2);
      break;
    }
  }

  // Start signpost (left) & goal flag (right)
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(14, GROUND_Y - 16, 2, 16);
  ctx.fillStyle = '#fffaf2';
  ctx.fillRect(10, GROUND_Y - 16, 10, 6);
  ctx.fillStyle = '#d97736';
  ctx.fillRect(12, GROUND_Y - 14, 6, 2);

  ctx.fillStyle = '#4a3728';
  ctx.fillRect(342, GROUND_Y - 22, 2, 22);
  ctx.fillStyle = '#f5b82e';
  ctx.fillRect(344, GROUND_Y - 22, 10, 7);
  ctx.fillStyle = '#fffaf2';
  ctx.fillRect(347, GROUND_Y - 20, 4, 3);
}

export function createJourneyScene(canvas, badgeEl, initialCat = STARTER_CAT) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  let cat = typeof initialCat === 'string' ? getCat(initialCat) : initialCat;
  let chapter = null;
  let targetProgress = 0; // 0..1
  let displayProgress = 0;
  let liveWpm = 0;
  let isActive = false;
  let stumbleMs = 0;
  let animTime = 0;
  let rafId = null;
  let lastMs = 0;
  let enabled = false;

  function renderFrame(dt) {
    animTime += dt;
    if (stumbleMs > 0) stumbleMs = Math.max(0, stumbleMs - dt * 1000);
    const diff = targetProgress - displayProgress;
    displayProgress += Math.abs(diff) > 0.001 ? diff * Math.min(1, dt * 8) : diff;

    const theme = chapter?.theme || 'cafe';
    drawJourneyBackdrop(ctx, theme, animTime);

    const catX = START_X + displayProgress * (END_X - START_X);
    const catY = GROUND_Y - SPRITE_H + 1;

    // Progress bar line along road edge
    ctx.fillStyle = 'rgba(255, 250, 242, 0.35)';
    ctx.fillRect(START_X, GROUND_Y + 13, END_X - START_X + 12, 3);
    ctx.fillStyle = '#f5b82e';
    ctx.fillRect(START_X, GROUND_Y + 13, Math.round((END_X - START_X + 12) * Math.min(1, displayProgress)), 3);

    let pose = 'idle';
    let fps = 2.2;
    if (stumbleMs > 0) {
      pose = 'stumble';
      fps = 1;
    } else if (isActive && (liveWpm > 0 || Math.abs(diff) > 0.002)) {
      pose = liveWpm >= 65 ? 'sprint' : 'run';
      fps = Math.min(16, Math.max(6, 6 + liveWpm * 0.1));
    }
    const frame = Math.floor(animTime * fps) % poseFrameCount(pose);

    ctx.fillStyle = 'rgba(43, 30, 22, 0.28)';
    ctx.fillRect(Math.round(catX + 3), GROUND_Y + 1, 10, 2);
    drawCat(ctx, { pose, frame, cat, x: catX, y: catY, flipX: false });

    if (badgeEl && chapter) {
      const pct = Math.min(100, Math.round(targetProgress * 100));
      badgeEl.textContent = `CH. ${chapter.id} · ${chapter.title.toUpperCase()} · ${pct}%`;
    }
  }

  function loop(nowMs) {
    if (!enabled || document.hidden) {
      rafId = null;
      return;
    }
    const dt = lastMs ? Math.min(0.05, (nowMs - lastMs) / 1000) : 0.016;
    lastMs = nowMs;
    renderFrame(dt);
    rafId = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (enabled && rafId === null && !document.hidden) {
      lastMs = 0;
      rafId = requestAnimationFrame(loop);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) startLoop();
  });

  return {
    setCat(catOrId) {
      cat = typeof catOrId === 'string' ? getCat(catOrId) : catOrId;
    },
    setChapter(ch) {
      chapter = ch;
      targetProgress = 0;
      displayProgress = 0;
      liveWpm = 0;
      isActive = false;
      stumbleMs = 0;
      renderFrame(0);
    },
    updateTelemetry({ progress, liveWpm: wpm, active }) {
      targetProgress = Math.max(0, Math.min(1, progress));
      liveWpm = wpm;
      isActive = active;
    },
    triggerError() {
      stumbleMs = 180;
    },
    reset() {
      targetProgress = 0;
      displayProgress = 0;
      liveWpm = 0;
      isActive = false;
      stumbleMs = 0;
    },
    start() {
      enabled = true;
      startLoop();
    },
    stop() {
      enabled = false;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    },
  };
}
