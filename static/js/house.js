import { compareCatsByRarity, drawCat, getCat, poseFrameCount, renderCatPreview, SPRITE_H, SPRITE_W } from './cat-sprites.js';
import { createIcon } from './icons.js';

const W = 360;
const H = 160;
const WALL_Y_END = 78;
const FLOOR_X_MIN = 18;
const FLOOR_X_MAX = 342;
const FLOOR_Y_MIN = 84;
const FLOOR_Y_MAX = 152;
const WALL_Y_MIN = 18;
const WALL_Y_MAX = 60;

// Procedural crisp pixel furniture drawings anchored at cell center (cx, cy)
export function drawFurniture(ctx, itemId, cx, cy, animTime) {
  const x = Math.round(cx);
  const y = Math.round(cy);
  switch (itemId) {
    case 'rug':
      ctx.fillStyle = '#5c4033';
      ctx.fillRect(x - 15, y - 5, 30, 11);
      ctx.fillStyle = '#e07a5f';
      ctx.fillRect(x - 14, y - 4, 28, 9);
      ctx.fillStyle = '#f2cc8f';
      ctx.fillRect(x - 11, y - 2, 22, 5);
      ctx.fillStyle = '#e07a5f';
      ctx.fillRect(x - 3, y - 1, 6, 3);
      break;
    case 'cushion':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 9, y - 3, 18, 8);
      ctx.fillStyle = '#d96b75';
      ctx.fillRect(x - 8, y - 2, 16, 6);
      ctx.fillStyle = '#f29ea6';
      ctx.fillRect(x - 6, y - 1, 12, 2);
      ctx.fillStyle = '#fff5e4';
      ctx.fillRect(x - 1, y, 2, 2);
      break;
    case 'bowl':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 6, y, 12, 5);
      ctx.fillStyle = '#fffaf2';
      ctx.fillRect(x - 5, y + 1, 10, 3);
      ctx.fillStyle = '#a8643e';
      ctx.fillRect(x - 4, y, 8, 2);
      break;
    case 'plant':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 5, y - 2, 10, 8);
      ctx.fillStyle = '#c9714d';
      ctx.fillRect(x - 4, y - 1, 8, 6);
      ctx.fillStyle = '#3d7a47';
      ctx.fillRect(x - 7, y - 9, 14, 7);
      ctx.fillStyle = '#6db36b';
      ctx.fillRect(x - 6, y - 11, 5, 6);
      ctx.fillRect(x + 1, y - 10, 5, 5);
      ctx.fillRect(x - 2, y - 13, 4, 5);
      break;
    case 'scratcher':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 7, y + 2, 14, 4);
      ctx.fillStyle = '#c69460';
      ctx.fillRect(x - 6, y + 3, 12, 2);
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 3, y - 13, 6, 16);
      ctx.fillStyle = '#e6c79c';
      ctx.fillRect(x - 2, y - 12, 4, 14);
      ctx.fillStyle = '#c9a675';
      for (let r = -10; r < 1; r += 3) ctx.fillRect(x - 2, y + r, 4, 1);
      ctx.fillStyle = '#d96b75';
      ctx.fillRect(x + 3, y - 10, 3, 3);
      break;
    case 'bookshelf':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 10, y - 14, 20, 20);
      ctx.fillStyle = '#a66f46';
      ctx.fillRect(x - 9, y - 13, 18, 18);
      ctx.fillStyle = '#6e472b';
      ctx.fillRect(x - 8, y - 12, 16, 7);
      ctx.fillRect(x - 8, y - 3, 16, 7);
      // Colorful tiny book spines
      for (const [bx, c] of [[-7, '#e06c75'], [-4, '#e5a95c'], [-1, '#77b28c'], [3, '#7289da'], [6, '#f2a7bb']]) {
        ctx.fillStyle = c;
        ctx.fillRect(x + bx, y - 11, 2, 6);
        ctx.fillRect(x + bx, y - 2, 2, 6);
      }
      break;
    case 'cat_tree':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 11, y + 2, 22, 4);
      ctx.fillRect(x - 3, y - 17, 6, 20);
      ctx.fillRect(x - 10, y - 10, 12, 4);
      ctx.fillRect(x - 2, y - 20, 13, 4);
      ctx.fillStyle = '#e6c79c';
      ctx.fillRect(x - 2, y - 16, 4, 18);
      ctx.fillStyle = '#f4d9b5';
      ctx.fillRect(x - 10, y + 3, 20, 2);
      ctx.fillRect(x - 9, y - 9, 10, 2);
      ctx.fillRect(x - 1, y - 19, 11, 2);
      break;
    case 'fish_tank': {
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 11, y - 12, 22, 18);
      ctx.fillStyle = '#8d5d3c';
      ctx.fillRect(x - 10, y - 1, 20, 6);
      ctx.fillStyle = '#5bb7d4';
      ctx.fillRect(x - 9, y - 10, 18, 9);
      ctx.fillStyle = '#87d8ee';
      ctx.fillRect(x - 8, y - 9, 16, 2);
      // Animated swimming pixel goldfish
      const fx = x + Math.round(Math.sin(animTime * 1.6) * 5);
      ctx.fillStyle = '#ff7b3a';
      ctx.fillRect(fx - 1, y - 6, 3, 2);
      ctx.fillStyle = '#ffe156';
      ctx.fillRect(fx + (Math.cos(animTime * 1.6) > 0 ? -2 : 2), y - 6, 1, 2);
      break;
    }
    case 'window':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 12, y - 11, 24, 22);
      ctx.fillStyle = '#9fd3f2';
      ctx.fillRect(x - 10, y - 9, 20, 18);
      ctx.fillStyle = '#fffaf2';
      ctx.fillRect(x - 7, y - 6, 6, 3);
      ctx.fillRect(x + 2, y - 3, 5, 2);
      // Window mullions & sill
      ctx.fillStyle = '#fff5e4';
      ctx.fillRect(x - 1, y - 9, 2, 18);
      ctx.fillRect(x - 10, y - 1, 20, 2);
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 13, y + 10, 26, 3);
      ctx.fillStyle = '#e6c79c';
      ctx.fillRect(x - 12, y + 11, 24, 1);
      break;
    case 'cat_poster':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 8, y - 9, 16, 18);
      ctx.fillStyle = '#fffaf2';
      ctx.fillRect(x - 7, y - 8, 14, 16);
      ctx.fillStyle = '#e5a95c';
      ctx.fillRect(x - 3, y, 6, 4);
      ctx.fillRect(x - 4, y - 3, 2, 2);
      ctx.fillRect(x - 1, y - 4, 2, 2);
      ctx.fillRect(x + 2, y - 3, 2, 2);
      break;
    case 'shelf':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 12, y + 2, 24, 4);
      ctx.fillStyle = '#b87d4b';
      ctx.fillRect(x - 11, y + 3, 22, 2);
      // Tiny succulent + mini books on shelf
      ctx.fillStyle = '#c9714d';
      ctx.fillRect(x - 8, y - 2, 4, 4);
      ctx.fillStyle = '#6db36b';
      ctx.fillRect(x - 8, y - 5, 4, 3);
      ctx.fillStyle = '#7289da';
      ctx.fillRect(x + 2, y - 4, 3, 6);
      ctx.fillStyle = '#e06c75';
      ctx.fillRect(x + 5, y - 3, 3, 5);
      break;
    case 'fairy_lights': {
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 14, y - 4, 28, 1);
      const colors = ['#ffe156', '#ff9a3c', '#ff8fab', '#80ed99'];
      const phase = Math.floor(animTime * 3);
      for (let i = 0; i < 6; i++) {
        const lx = x - 12 + i * 5;
        const ly = y - 3 + (i === 0 || i === 5 ? 0 : i === 1 || i === 4 ? 1 : 2);
        const lit = ((i + phase) % 2) === 0;
        ctx.fillStyle = lit ? colors[i % colors.length] : '#7a685b';
        ctx.fillRect(lx, ly, 2, 2);
      }
      break;
    }
  }
}

export function drawThemePattern(c, kind, theme, x, y, w, h, animTime = 0) {
  const t = theme || { id: '', primary: '#e6dfd3', secondary: '#c8bfb0' };
  const small = w < 60;
  c.save();
  c.beginPath?.();
  c.rect?.(x, y, w, h);
  c.clip?.();
  c.translate(x, y);

  c.fillStyle = t.primary;
  c.fillRect(0, 0, w, h);
  c.fillStyle = t.secondary;

  if (kind === 'wall') {
    if (t.id === 'sakura') {
      const step = small ? 8 : 14;
      for (let px = 0; px < w; px += step) c.fillRect(px, 0, step >> 1, h);
    } else if (t.id === 'matcha') {
      const rail = Math.round(h * (52 / WALL_Y_END));
      c.fillRect(0, rail, w, h - rail);
      c.fillStyle = '#9bb58e';
      c.fillRect(0, rail - 1, w, small ? 1 : 2);
    } else if (t.id === 'midnight') {
      c.fillStyle = '#ffe97d';
      const count = small ? 6 : 18;
      for (let i = 0; i < count; i++) {
        const sx = small ? (i * 11 + 3) % w : (i * 43 + 11) % w;
        const sy = small ? 2 + ((i * 7) % Math.max(1, h - 4)) : 6 + ((i * 19) % Math.max(1, h - 20));
        if (small || Math.sin(animTime * 2.4 + i) > -0.2) c.fillRect(sx, sy, 1, 1);
      }
    } else if (t.id === 'brick') {
      const rh = 6;
      const bw = 12;
      for (let py = 0, r = 0; py < h; py += rh, r++) {
        const shift = r & 1 ? bw >> 1 : 0;
        for (let px = -shift, col = 0; px < w; px += bw, col++) {
          if ((r * 3 + col) % 5 === 0) {
            c.fillStyle = '#9f563f';
            c.fillRect(px + 1, py + 1, bw - 1, rh - 1);
          }
          c.fillStyle = t.secondary;
          c.fillRect(px, py, 1, rh);
        }
        c.fillStyle = t.secondary;
        c.fillRect(0, py, w, 1);
      }
    } else if (t.id === 'sky') {
      const spacing = small ? 18 : 56;
      for (let px = small ? 2 : 12, i = 0; px < w; px += spacing, i++) {
        const py = Math.round(h * (i & 1 ? 0.58 : 0.28));
        c.fillRect(px, py, 10, 3);
        c.fillRect(px + 2, py - 2, 5, 2);
        c.fillRect(px + 5, py - 1, 4, 2);
      }
    } else if (t.id === 'lavender') {
      const sx = small ? 8 : 12;
      const sy = small ? 6 : 10;
      for (let py = 2, r = 0; py < h; py += sy, r++) {
        for (let px = (r & 1 ? sx >> 1 : 0) + 1; px < w; px += sx) c.fillRect(px, py, 2, 2);
      }
    } else if (t.id === 'bamboo') {
      const step = small ? 7 : 18;
      for (let px = 3, i = 0; px < w; px += step, i++) {
        c.fillStyle = t.secondary;
        c.fillRect(px, 0, 2, h);
        c.fillStyle = '#a4c496';
        c.fillRect(px, 0, 1, h);
        c.fillStyle = '#55784b';
        for (let py = 5 + (i & 1) * 4; py < h; py += 11) c.fillRect(px - 1, py, 4, 1);
      }
    } else if (t.id === 'sunset') {
      const bands = ['#5e548e', '#9f6ba0', '#e07a8a', t.secondary, t.primary, '#fcd5a5'];
      for (let i = 0; i < bands.length; i++) {
        const y0 = Math.floor((i * h) / bands.length);
        const y1 = Math.floor(((i + 1) * h) / bands.length);
        c.fillStyle = bands[i];
        c.fillRect(0, y0, w, Math.max(1, y1 - y0));
      }
      c.fillStyle = '#fff3b0';
      const stars = small ? 3 : 10;
      const skyH = Math.max(2, Math.floor(h * 0.34));
      for (let i = 0; i < stars; i++) {
        const sx = small ? (i * 7 + 3) % w : (i * 37 + 12) % w;
        const sy = 1 + ((i * (small ? 3 : 7)) % skyH);
        c.fillRect(sx, sy, 1, 1);
      }
    } else if (t.id === 'library') {
      const pw = small ? 12 : 28;
      const pad = small ? 2 : 4;
      const rail = Math.round(h * 0.62);
      const topH = Math.max(2, rail - pad * 2);
      const botH = Math.max(2, h - rail - pad * 2);
      c.fillRect(0, rail, w, small ? 1 : 2);
      for (let px = 0; px < w; px += pw) {
        c.fillStyle = t.secondary;
        c.fillRect(px, 0, 1, h);
        const iw = pw - pad * 2;
        if (iw > 2) {
          c.fillStyle = '#5c3d2b';
          c.fillRect(px + pad, pad, iw, topH);
          c.fillStyle = '#825b42';
          c.fillRect(px + pad, pad, iw, 1);
          c.fillRect(px + pad, pad, 1, topH);
          c.fillStyle = t.secondary;
          c.fillRect(px + pad, rail + pad, iw, botH);
        }
      }
    } else {
      const step = small ? 10 : 60;
      const start = small ? 5 : 20;
      const inset = small ? 2 : 8;
      for (let px = start; px < w; px += step) c.fillRect(px, inset, small ? 1 : 2, Math.max(1, h - inset - 4));
    }
  } else if (t.id === 'checkered') {
    const sz = small ? 6 : 16;
    for (let py = 0; py < h; py += sz) {
      for (let px = 0; px < w; px += sz) {
        if (((Math.floor(py / sz) + Math.floor(px / sz)) & 1) === 0) c.fillRect(px, py, sz, sz);
      }
    }
  } else if (t.id === 'tatami') {
    const ry = small ? 9 : 26;
    const rx = small ? 12 : 60;
    const bw = small ? 1 : 2;
    for (let py = 0; py < h; py += ry) c.fillRect(0, py, w, bw);
    for (let px = 0; px < w; px += rx) c.fillRect(px, 0, bw, h);
  } else if (t.id === 'plush') {
    const ry = small ? 5 : 8;
    const rx = small ? 6 : 10;
    for (let py = small ? 2 : 4; py < h; py += ry) {
      for (let px = small ? 2 : 4; px < w; px += rx) c.fillRect(px, py, 2, 1);
    }
  } else if (t.id === 'pine' || t.id === 'walnut') {
    const rh = small ? 5 : 10;
    const pw = small ? 12 : 34;
    for (let py = 0, r = 0; py < h; py += rh, r++) {
      c.fillRect(0, py, w, 1);
      for (let px = r & 1 ? pw >> 1 : 0; px < w; px += pw) c.fillRect(px, py, 1, rh);
    }
  } else if (t.id === 'herringbone') {
    const u = small ? 2 : 4;
    for (let py = 0; py < h + u; py += u * 2) {
      for (let px = 0; px < w; px += u * 4) {
        c.fillRect(px, py, u, u);
        c.fillRect(px + u, py - u, u, u);
        c.fillRect(px + u * 2, py, u, u);
        c.fillRect(px + u * 3, py + u, u, u);
      }
    }
  } else if (t.id === 'terracotta') {
    const sz = small ? 6 : 14;
    for (let py = 0, r = 0; py < h; py += sz, r++) {
      for (let px = 0, col = 0; px < w; px += sz, col++) {
        if (((r + col) & 1) === 1) {
          c.fillStyle = '#bd6948';
          c.fillRect(px, py, sz, sz);
        }
      }
      c.fillStyle = t.secondary;
      c.fillRect(0, py, w, 1);
    }
    c.fillStyle = t.secondary;
    for (let px = 0; px < w; px += sz) c.fillRect(px, 0, 1, h);
  } else if (t.id === 'stone') {
    const rh = small ? 6 : 12;
    const bw = small ? 10 : 22;
    for (let py = 0, r = 0; py < h; py += rh, r++) {
      const shift = r & 1 ? bw >> 1 : 0;
      for (let px = -shift, col = 0; px < w; px += bw, col++) {
        if ((r + col) % 3 === 0) {
          c.fillStyle = '#a7afb6';
          c.fillRect(px + 1, py + 1, bw - 1, rh - 1);
        }
        c.fillStyle = t.secondary;
        c.fillRect(px, py, 1, rh);
        if ((r * 3 + col) % 4 === 0) {
          c.fillStyle = '#7ea36b';
          c.fillRect(px + 1, py, 2, 1);
        }
      }
      c.fillStyle = t.secondary;
      c.fillRect(0, py, w, 1);
    }
  } else if (t.id === 'marble') {
    const sz = small ? 10 : 20;
    for (let py = 0; py < h; py += sz) c.fillRect(0, py, w, 1);
    for (let px = 0; px < w; px += sz) c.fillRect(px, 0, 1, h);
    c.fillStyle = '#e0dbd1';
    for (let py = 0, r = 0; py < h; py += sz, r++) {
      for (let px = 0, col = 0; px < w; px += sz, col++) {
        const vx = px + 2 + ((r + col) & 1) * 3;
        c.fillRect(vx, py + 3, 3, 1);
        c.fillRect(vx + 2, py + 4, 3, 1);
        c.fillRect(vx + 4, py + 5, 2, 1);
        if (sz >= 20) {
          c.fillRect(px + 10, py + 12, 4, 1);
          c.fillRect(px + 13, py + 13, 3, 1);
        }
      }
    }
  } else {
    const step = small ? 5 : 12;
    const start = small ? 4 : 10;
    for (let py = start; py < h; py += step) c.fillRect(0, py, w, 1);
  }

  c.restore();
}

export function createDecorPreview(itemId, className = 'decor-preview-canvas') {
  const cv = document.createElement('canvas');
  cv.width = 36;
  cv.height = 30;
  cv.className = className;
  cv.setAttribute('aria-hidden', 'true');
  const sctx = cv.getContext('2d');
  if (sctx) {
    sctx.imageSmoothingEnabled = false;
    drawFurniture(sctx, itemId, 18, 18, 0);
  }
  return cv;
}

export function createThemeSwatch(kind, theme, className = 'theme-swatch', w = 24, h = 18) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  cv.className = className;
  cv.setAttribute('aria-hidden', 'true');
  const sctx = cv.getContext('2d');
  if (sctx) {
    sctx.imageSmoothingEnabled = false;
    drawThemePattern(sctx, kind, theme, 0, 0, w, h, 0);
  }
  return cv;
}

export function buildVisitActors(friendCats, visitorCat) {
  const list = (friendCats || []).map((c) => ({
    key: `host:${c.cat_id}`,
    catId: c.cat_id,
    outfit: { hat_id: c.hat_id || null, necklace_id: c.necklace_id || null },
    isVisitor: false,
  }));
  if (visitorCat && visitorCat.cat_id) {
    list.push({
      key: `visitor:${visitorCat.cat_id}`,
      catId: visitorCat.cat_id,
      outfit: { hat_id: visitorCat.hat_id || null, necklace_id: visitorCat.necklace_id || null },
      isVisitor: true,
    });
  }
  return list;
}

export function createHouseStage(canvas, { drawOverlay = null, onClick = null } = {}) {
  const ctx = canvas.getContext('2d');
  canvas.width = W;
  canvas.height = H;
  ctx.imageSmoothingEnabled = false;

  let scene = null;
  let active = false;
  let rafId = null;
  let lastFrameMs = 0;
  let animTime = 0;
  let actors = [];
  let hearts = [];

  function currentTierDef() {
    if (!scene || !scene.catalog) {
      return { tier: 0, name: 'Cozy Studio', capacity: 4, floor_cols: 6, floor_rows: 3, wall_slots: 4, cost: 0 };
    }
    return scene.catalog.house_tiers.find((t) => t.tier === scene.house_tier) ?? scene.catalog.house_tiers[0];
  }

  function cellRect(zone, gx, gy, tierDef) {
    if (zone === 'wall') {
      const cw = (FLOOR_X_MAX - FLOOR_X_MIN) / tierDef.wall_slots;
      return {
        x: FLOOR_X_MIN + gx * cw,
        y: WALL_Y_MIN,
        w: cw,
        h: WALL_Y_MAX - WALL_Y_MIN,
      };
    }
    const cw = (FLOOR_X_MAX - FLOOR_X_MIN) / tierDef.floor_cols;
    const ch = (FLOOR_Y_MAX - FLOOR_Y_MIN) / tierDef.floor_rows;
    return {
      x: FLOOR_X_MIN + gx * cw,
      y: FLOOR_Y_MIN + gy * ch,
      w: cw,
      h: ch,
    };
  }

  function syncActors() {
    if (!scene) {
      actors = [];
      hearts = [];
      return;
    }
    const prevMap = new Map(actors.map((a) => [a.key, a]));
    actors = (scene.cats || []).map((spec, i) => {
      const existing = prevMap.get(spec.key);
      if (existing) {
        existing.catId = spec.catId;
        existing.outfit = spec.outfit ?? null;
        existing.isVisitor = Boolean(spec.isVisitor);
        return existing;
      }
      return {
        key: spec.key,
        catId: spec.catId,
        outfit: spec.outfit ?? null,
        isVisitor: Boolean(spec.isVisitor),
        x: 50 + ((i * 57) % 260),
        y: 96 + ((i * 23) % 48),
        targetX: 60 + ((i * 83) % 240),
        targetY: 96 + ((i * 31) % 48),
        state: i % 2 === 0 ? 'walk' : 'sit',
        timer: 1.5 + (i % 4),
        flipX: i % 2 === 1,
      };
    });
  }

  function drawRoomBackdrop(c, tierDef) {
    const wallTheme = scene.catalog.wall_themes.find((t) => t.id === scene.wall_theme) ?? scene.catalog.wall_themes[0];
    const floorTheme = scene.catalog.floor_themes.find((t) => t.id === scene.floor_theme) ?? scene.catalog.floor_themes[0];

    drawThemePattern(c, 'wall', wallTheme, 0, 0, W, WALL_Y_END, animTime);

    if (tierDef.tier >= 1) {
      c.fillStyle = '#8b5e3c';
      c.fillRect(0, 0, W, 5);
      c.fillRect(0, 0, 5, WALL_Y_END);
      c.fillRect(W - 5, 0, 5, WALL_Y_END);
    }
    if (tierDef.tier >= 2) {
      c.fillStyle = '#6e472b';
      c.fillRect(0, 12, W, 3);
    }
    if (tierDef.tier >= 3) {
      c.fillStyle = '#e5a95c';
      c.fillRect(0, 5, W, 2);
      c.fillStyle = '#4a3728';
      c.fillRect(179, 5, 2, 7);
      c.fillRect(171, 11, 18, 2);
      c.fillStyle = '#ffe156';
      c.fillRect(171, 9, 2, 2);
      c.fillRect(179, 9, 2, 2);
      c.fillRect(187, 9, 2, 2);
    }

    c.fillStyle = '#5c4033';
    c.fillRect(0, WALL_Y_END - 2, W, 2);
    c.fillStyle = '#e6d3b8';
    c.fillRect(0, WALL_Y_END, W, 4);
    c.fillStyle = '#4a3728';
    c.fillRect(0, WALL_Y_END + 4, W, 1);

    const fy = WALL_Y_END + 5;
    drawThemePattern(c, 'floor', floorTheme, 0, fy, W, H - fy, animTime);
  }

  function updateActors(dt, tierDef) {
    const cozySpots = (scene.placements || [])
      .filter((p) => ['cushion', 'rug', 'cat_tree'].includes(p.item_id))
      .map((p) => {
        const r = cellRect('floor', p.gx, p.gy, tierDef);
        return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
      });

    for (const a of actors) {
      a.timer -= dt;
      if (a.state === 'walk') {
        const dx = a.targetX - a.x;
        const dy = a.targetY - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 2 || a.timer <= 0) {
          const nearCozy = cozySpots.some((s) => Math.hypot(s.x - a.x, s.y - a.y) < 16);
          a.state = nearCozy || Math.random() < 0.35 ? 'nap' : 'sit';
          a.timer = 2.5 + Math.random() * 3.5;
        } else {
          const spd = 22;
          a.x += (dx / dist) * spd * dt;
          a.y += (dy / dist) * spd * dt;
          a.flipX = dx < 0;
        }
      } else if (a.timer <= 0) {
        a.state = 'walk';
        a.timer = 3 + Math.random() * 4;
        if (cozySpots.length > 0 && Math.random() < 0.45) {
          const spot = cozySpots[Math.floor(Math.random() * cozySpots.length)];
          a.targetX = spot.x + (Math.random() - 0.5) * 10;
          a.targetY = spot.y + (Math.random() - 0.5) * 6;
        } else {
          a.targetX = FLOOR_X_MIN + 14 + Math.random() * (FLOOR_X_MAX - FLOOR_X_MIN - 28);
          a.targetY = FLOOR_Y_MIN + 8 + Math.random() * (FLOOR_Y_MAX - FLOOR_Y_MIN - 12);
        }
      }
    }
  }

  function renderFrame(dt, { targetCtx = ctx, showOverlay = true, advance = true } = {}) {
    if (!scene || !scene.catalog) return;
    if (advance) animTime += dt;
    const tierDef = currentTierDef();
    const placements = scene.placements || [];

    drawRoomBackdrop(targetCtx, tierDef);

    for (const p of placements) {
      if (p.zone !== 'wall') continue;
      const r = cellRect('wall', p.gx, p.gy, tierDef);
      drawFurniture(targetCtx, p.item_id, r.x + r.w / 2, r.y + r.h / 2, animTime);
    }

    for (const p of placements) {
      if (p.zone === 'floor' && p.item_id === 'rug') {
        const r = cellRect('floor', p.gx, p.gy, tierDef);
        drawFurniture(targetCtx, p.item_id, r.x + r.w / 2, r.y + r.h / 2, animTime);
      }
    }

    if (showOverlay && drawOverlay) {
      drawOverlay(targetCtx, tierDef, cellRect);
    }

    if (advance) updateActors(dt, tierDef);
    const drawables = [];
    for (const p of placements) {
      if (p.zone === 'floor' && p.item_id !== 'rug') {
        const r = cellRect('floor', p.gx, p.gy, tierDef);
        drawables.push({ kind: 'furn', y: r.y + r.h / 2, cx: r.x + r.w / 2, itemId: p.item_id });
      }
    }
    for (const a of actors) {
      drawables.push({ kind: 'cat', y: a.y, actor: a });
    }
    drawables.sort((a, b) => a.y - b.y);

    for (const d of drawables) {
      if (d.kind === 'furn') {
        drawFurniture(targetCtx, d.itemId, d.cx, d.y, animTime);
      } else {
        const a = d.actor;
        const cat = getCat(a.catId);
        const pose = a.state === 'walk' ? 'run' : 'idle';
        const fps = a.state === 'walk' ? 6 : 1.8;
        const frame = Math.floor(animTime * fps) % poseFrameCount(pose);

        targetCtx.fillStyle = 'rgba(43, 30, 22, 0.22)';
        targetCtx.fillRect(Math.round(a.x - 5), Math.round(a.y + 2), 10, 2);

        drawCat(targetCtx, {
          pose,
          frame,
          cat,
          x: a.x - SPRITE_W / 2,
          y: a.y - SPRITE_H + 3,
          flipX: a.flipX,
          outfit: a.outfit,
        });

        if (a.isVisitor) {
          const vx = Math.round(a.x);
          const vy = Math.round(a.y - SPRITE_H - 2);
          targetCtx.fillStyle = '#2b1e16';
          targetCtx.fillRect(vx - 3, vy - 2, 7, 2);
          targetCtx.fillRect(vx - 2, vy, 5, 1);
          targetCtx.fillRect(vx - 1, vy + 1, 3, 1);
          targetCtx.fillRect(vx, vy + 2, 1, 1);
          targetCtx.fillStyle = '#d97736';
          targetCtx.fillRect(vx - 2, vy - 1, 5, 1);
          targetCtx.fillRect(vx - 1, vy, 3, 1);
          targetCtx.fillRect(vx, vy + 1, 1, 1);
        }

        if (a.state === 'nap') {
          const zOff = Math.floor((animTime * 2) % 4);
          targetCtx.fillStyle = '#4a3728';
          targetCtx.fillRect(Math.round(a.x + 5), Math.round(a.y - 12 - zOff), 3, 1);
          targetCtx.fillRect(Math.round(a.x + 6), Math.round(a.y - 11 - zOff), 1, 1);
          targetCtx.fillRect(Math.round(a.x + 5), Math.round(a.y - 10 - zOff), 3, 1);
        }
      }
    }

    if (advance) {
      hearts = hearts.filter((h) => {
        h.life -= dt;
        if (h.life <= 0) return false;
        h.y -= 16 * dt;
        targetCtx.globalAlpha = Math.max(0, h.life / h.maxLife);
        targetCtx.fillStyle = '#e04f7b';
        const hx = Math.round(h.x);
        const hy = Math.round(h.y);
        targetCtx.fillRect(hx - 1, hy, 1, 1);
        targetCtx.fillRect(hx + 1, hy, 1, 1);
        targetCtx.fillRect(hx - 1, hy + 1, 3, 1);
        targetCtx.fillRect(hx, hy + 2, 1, 1);
        targetCtx.globalAlpha = 1;
        return true;
      });
    }
  }

  function isHidden() {
    return typeof document !== 'undefined' && Boolean(document.hidden);
  }

  function loop(nowMs) {
    if (!active || isHidden()) {
      rafId = null;
      return;
    }
    const dt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 0.016;
    lastFrameMs = nowMs;
    renderFrame(dt);
    rafId = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (active && rafId === null && !isHidden() && typeof requestAnimationFrame === 'function') {
      lastFrameMs = 0;
      rafId = requestAnimationFrame(loop);
    }
  }

  function stopLoop() {
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function start() {
    active = true;
    startLoop();
  }

  function stop() {
    active = false;
    stopLoop();
  }

  function addHearts(x, y) {
    hearts.push({ x, y, life: 0.75, maxLife: 0.75 });
    hearts.push({ x: x + 4, y: y + 2, life: 0.65, maxLife: 0.65 });
  }

  function canvasCoords(evt) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((evt.clientX - rect.left) / rect.width) * W,
      y: ((evt.clientY - rect.top) / rect.height) * H,
    };
  }

  function hitTestGrid(pt) {
    const tierDef = currentTierDef();
    if (pt.x < FLOOR_X_MIN || pt.x >= FLOOR_X_MAX) return null;
    if (pt.y >= WALL_Y_MIN && pt.y < WALL_Y_MAX) {
      const gx = Math.floor(((pt.x - FLOOR_X_MIN) / (FLOOR_X_MAX - FLOOR_X_MIN)) * tierDef.wall_slots);
      if (gx >= 0 && gx < tierDef.wall_slots) return { zone: 'wall', gx, gy: 0 };
    }
    if (pt.y >= FLOOR_Y_MIN && pt.y < FLOOR_Y_MAX) {
      const gx = Math.floor(((pt.x - FLOOR_X_MIN) / (FLOOR_X_MAX - FLOOR_X_MIN)) * tierDef.floor_cols);
      const gy = Math.floor(((pt.y - FLOOR_Y_MIN) / (FLOOR_Y_MAX - FLOOR_Y_MIN)) * tierDef.floor_rows);
      if (gx >= 0 && gx < tierDef.floor_cols && gy >= 0 && gy < tierDef.floor_rows) {
        return { zone: 'floor', gx, gy };
      }
    }
    return null;
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (active && !document.hidden) startLoop();
    });
  }

  canvas.addEventListener?.('click', (evt) => {
    if (!scene || !scene.catalog) return;
    const pt = canvasCoords(evt);
    if (onClick && onClick(pt)) return;
    for (const a of actors) {
      if (Math.hypot(pt.x - a.x, pt.y - (a.y - 4)) <= 14) {
        addHearts(a.x, a.y - 12);
        break;
      }
    }
  });

  function setScene(nextScene) {
    scene = nextScene;
    syncActors();
  }

  return {
    setScene,
    start,
    stop,
    renderFrame,
    getActors: () => actors,
    addHearts,
    canvasCoords,
    hitTestGrid,
  };
}

export function createHouseController({ onProfileRefresh }) {
  const rootEl = document.getElementById('house-root');
  const errorEl = document.getElementById('house-error');
  const canvas = document.getElementById('house-canvas');

  const tierNameEl = document.getElementById('house-tier-name');
  const tierMetaEl = document.getElementById('house-tier-meta');
  const shareToggleBtn = document.getElementById('btn-house-share');
  const shareBarEl = document.getElementById('house-share-bar');
  const copyPngBtn = document.getElementById('btn-house-copy-png');
  const downloadPngBtn = document.getElementById('btn-house-download-png');
  const shareMsgEl = document.getElementById('house-share-msg');
  const upgradeBtn = document.getElementById('btn-house-upgrade');
  const editToggleBtn = document.getElementById('btn-house-edit');
  const editHintEl = document.getElementById('house-edit-hint');

  const subTabBtns = Array.from(document.querySelectorAll('[data-house-tab]'));
  const catsPanelEl = document.getElementById('house-panel-cats');
  const decorPanelEl = document.getElementById('house-panel-decor');
  const shopPanelEl = document.getElementById('house-panel-shop');

  const houseCatsGridEl = document.getElementById('house-cats-grid');
  const decorTrayEl = document.getElementById('house-decor-tray');
  const wallThemeRowEl = document.getElementById('house-wall-themes');
  const floorThemeRowEl = document.getElementById('house-floor-themes');
  const shopGridEl = document.getElementById('house-shop-grid');

  let catalog = null;
  let profile = null;
  let active = false;
  let editMode = false;
  let subTab = 'cats';
  let selectedItemId = null;
  let hoverCell = null; // { zone, gx, gy }

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  }

  function currentTierDef() {
    if (!catalog || !profile) return { tier: 0, name: 'Cozy Studio', capacity: 4, floor_cols: 6, floor_rows: 3, wall_slots: 4, cost: 0 };
    return catalog.house_tiers.find((t) => t.tier === profile.house_tier) ?? catalog.house_tiers[0];
  }

  function drawEditOverlay(targetCtx, tierDef, cellRect) {
    if (!editMode || !catalog) return;
    const selDef = selectedItemId ? catalog.decor_items.find((d) => d.id === selectedItemId) : null;
    const drawGrid = (zone, cols, rows) => {
      for (let gy = 0; gy < rows; gy++) {
        for (let gx = 0; gx < cols; gx++) {
          const r = cellRect(zone, gx, gy, tierDef);
          const isHover = hoverCell && hoverCell.zone === zone && hoverCell.gx === gx && hoverCell.gy === gy;
          const matchZone = !selDef || selDef.zone === zone;
          targetCtx.strokeStyle = isHover
            ? '#d97736'
            : matchZone
              ? 'rgba(74, 55, 40, 0.35)'
              : 'rgba(74, 55, 40, 0.12)';
          targetCtx.lineWidth = 1;
          targetCtx.strokeRect(Math.round(r.x) + 1.5, Math.round(r.y) + 1.5, Math.round(r.w) - 3, Math.round(r.h) - 3);
          if (isHover) {
            targetCtx.fillStyle = 'rgba(217, 119, 54, 0.18)';
            targetCtx.fillRect(Math.round(r.x) + 2, Math.round(r.y) + 2, Math.round(r.w) - 4, Math.round(r.h) - 4);
          }
        }
      }
    };
    drawGrid('wall', tierDef.wall_slots, 1);
    drawGrid('floor', tierDef.floor_cols, tierDef.floor_rows);
  }

  function handleCanvasClick(pt) {
    if (!editMode || !profile || !catalog) return false;
    const cell = stage.hitTestGrid(pt);
    if (!cell) return true;

    const existingIdx = profile.placements.findIndex(
      (p) => p.zone === cell.zone && p.gx === cell.gx && p.gy === cell.gy,
    );
    if (existingIdx !== -1) {
      const next = profile.placements.filter((_, i) => i !== existingIdx);
      saveLayout(profile.wall_theme, profile.floor_theme, next);
      return true;
    }

    if (!selectedItemId) {
      showError('Select an owned furniture item below, then click an empty highlighted spot.');
      return true;
    }
    const def = catalog.decor_items.find((d) => d.id === selectedItemId);
    if (!def || def.zone !== cell.zone) {
      showError(`${def ? def.name : 'That item'} goes on the ${def ? def.zone : ''} zone.`);
      return true;
    }
    const owned = profile.owned_decor[selectedItemId] || 0;
    const placed = profile.placements.filter((p) => p.item_id === selectedItemId).length;
    if (placed >= owned) {
      showError(`All owned ${def.name} items are already placed — buy another in Shop or click one to pick it up.`);
      return true;
    }

    const next = [...profile.placements, { item_id: selectedItemId, zone: cell.zone, gx: cell.gx, gy: cell.gy }];
    saveLayout(profile.wall_theme, profile.floor_theme, next);
    return true;
  }

  const stage = createHouseStage(canvas, { drawOverlay: drawEditOverlay, onClick: handleCanvasClick });

  function syncScene() {
    if (!catalog || !profile) {
      stage.setScene(null);
      return;
    }
    stage.setScene({
      catalog,
      house_tier: profile.house_tier,
      wall_theme: profile.wall_theme,
      floor_theme: profile.floor_theme,
      placements: profile.placements,
      cats: profile.cats
        .filter((c) => c.in_house)
        .map((c) => ({
          key: c.cat_id,
          catId: c.cat_id,
          outfit: { hat_id: c.hat_id || null, necklace_id: c.necklace_id || null },
          isVisitor: false,
        })),
    });
  }

  function buildHouseSnapshotCanvas() {
    const raw = document.createElement('canvas');
    raw.width = W;
    raw.height = H;
    const rctx = raw.getContext('2d');
    rctx.imageSmoothingEnabled = false;
    stage.renderFrame(0, { targetCtx: rctx, showOverlay: false, advance: false });

    const scale = 4;
    const footerH = 64;
    const out = document.createElement('canvas');
    out.width = W * scale;
    out.height = H * scale + footerH;
    const octx = out.getContext('2d');
    octx.imageSmoothingEnabled = false;
    octx.drawImage(raw, 0, 0, W * scale, H * scale);

    // Crisp cozy postcard footer strip
    const fy = H * scale;
    octx.fillStyle = '#fffaf2';
    octx.fillRect(0, fy, out.width, footerH);
    octx.fillStyle = '#4a3728';
    octx.fillRect(0, fy, out.width, 4);

    const tierDef = currentTierDef();
    const catCount = stage.getActors().length;
    const nick = profile?.nickname || 'Neko';
    octx.textBaseline = 'middle';
    octx.font = '700 24px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    octx.fillStyle = '#2b1e16';
    octx.textAlign = 'left';
    octx.fillText(`=^._.^=  ${nick}'s ${tierDef.name} · ${catCount} cat${catCount === 1 ? '' : 's'}`, 28, fy + footerH / 2 + 2);

    octx.fillStyle = '#d97736';
    octx.textAlign = 'right';
    octx.fillText('neko type', out.width - 28, fy + footerH / 2 + 2);
    return out;
  }

  function snapshotBlobPromise() {
    const snap = buildHouseSnapshotCanvas();
    return new Promise((resolve, reject) => {
      snap.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not export PNG.'))), 'image/png');
    });
  }

  let houseBusy = false;

  async function saveLayout(wallTheme, floorTheme, placements) {
    if (houseBusy) return;
    houseBusy = true;
    showError('');
    try {
      const res = await fetch('/api/house/layout', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          wall_theme: wallTheme,
          floor_theme: floorTheme,
          placements,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'could not save layout');
      await onProfileRefresh();
    } catch (err) {
      showError(err.message);
    } finally {
      houseBusy = false;
    }
  }

  canvas.addEventListener('mousemove', (evt) => {
    if (!editMode || !profile) {
      hoverCell = null;
      return;
    }
    hoverCell = stage.hitTestGrid(stage.canvasCoords(evt));
  });

  canvas.addEventListener('mouseleave', () => { hoverCell = null; });

  function renderUI() {
    if (!catalog || !profile) return;
    const tierDef = currentTierDef();
    const inHouseCount = profile.cats.filter((c) => c.in_house).length;

    tierNameEl.textContent = tierDef.name;
    tierMetaEl.textContent = `${inHouseCount}/${tierDef.capacity} cats · +${profile.house_bonus_pct}% typing pts bonus`;

    const nextTier = catalog.house_tiers.find((t) => t.tier === tierDef.tier + 1);
    if (nextTier) {
      upgradeBtn.hidden = false;
      upgradeBtn.textContent = `upgrade → ${nextTier.name} (${nextTier.capacity} cats · ${nextTier.cost} pts)`;
      upgradeBtn.disabled = profile.points < nextTier.cost;
    } else {
      upgradeBtn.hidden = true;
    }

    editToggleBtn.classList.toggle('active', editMode);
    if (editMode) editToggleBtn.textContent = '✓ done decorating';
    else editToggleBtn.replaceChildren(createIcon('pencil', { inline: true }), 'decorate');
    editHintEl.hidden = !editMode;
    canvas.classList.toggle('is-editing', editMode);

    for (const btn of subTabBtns) {
      const on = btn.dataset.houseTab === subTab;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    catsPanelEl.hidden = subTab !== 'cats';
    decorPanelEl.hidden = subTab !== 'decor';
    shopPanelEl.hidden = subTab !== 'shop';

    if (subTab === 'cats') renderCatsPanel(tierDef);
    else if (subTab === 'decor') renderDecorPanel();
    else renderShopPanel();
  }

  function renderCatsPanel(tierDef) {
    houseCatsGridEl.replaceChildren();
    const inHouseIds = new Set(profile.cats.filter((c) => c.in_house).map((c) => c.cat_id));
    const isFull = inHouseIds.size >= tierDef.capacity;
    const sorted = [...profile.cats].sort((a, b) => compareCatsByRarity(getCat(a.cat_id), getCat(b.cat_id)));

    for (const owned of sorted) {
      const cat = getCat(owned.cat_id);
      const isIn = inHouseIds.has(owned.cat_id);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `dex-card house-cat-card rarity-${cat.rarity}${isIn ? ' is-in-house' : ''}`;
      card.disabled = !isIn && isFull;
      card.setAttribute('aria-pressed', String(isIn));

      const top = document.createElement('div');
      top.className = 'dex-card-top';
      const rar = document.createElement('span');
      rar.className = `rarity-pill rarity-${cat.rarity}`;
      rar.textContent = cat.rarity;
      top.appendChild(rar);
      if (isIn) {
        const badge = document.createElement('span');
        badge.className = 'tag tag-host';
        badge.textContent = 'inside';
        top.appendChild(badge);
      }

      const cv = document.createElement('canvas');
      cv.className = 'cat-preview-canvas';
      renderCatPreview(cv, cat, { hat_id: owned.hat_id, necklace_id: owned.necklace_id });

      const name = document.createElement('span');
      name.className = 'dex-name';
      name.textContent = cat.name;

      const sub = document.createElement('span');
      sub.className = 'dex-sub';
      const friendPct = owned.friendship_bonus_pct || 0;
      const totalBonus = cat.house_bonus_pct + friendPct;
      if (friendPct > 0) {
        sub.replaceChildren(`+${totalBonus}% house (+${friendPct}%`, createIcon('heart', { inline: true }), ')');
      } else {
        sub.textContent = `+${totalBonus}% house`;
      }

      const pill = document.createElement('span');
      pill.className = `house-cat-action ${isIn ? 'btn-dex-equipped' : 'btn-dex-equip'}`;
      pill.textContent = isIn ? 'remove' : (isFull ? 'full' : 'place');

      card.addEventListener('click', async () => {
        if (houseBusy || !profile) return;
        houseBusy = true;
        showError('');
        const currentInHouse = new Set(profile.cats.filter((c) => c.in_house).map((c) => c.cat_id));
        if (currentInHouse.has(owned.cat_id)) currentInHouse.delete(owned.cat_id);
        else currentInHouse.add(owned.cat_id);
        try {
          const res = await fetch('/api/house/cats', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ cat_ids: Array.from(currentInHouse) }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'failed');
          await onProfileRefresh();
        } catch (err) {
          showError(err.message);
        } finally {
          houseBusy = false;
        }
      });

      card.append(top, cv, name, sub, pill);
      houseCatsGridEl.appendChild(card);
    }
  }

  function renderDecorPanel() {
    decorTrayEl.replaceChildren();
    let anyOwned = false;

    for (const def of catalog.decor_items) {
      const owned = profile.owned_decor[def.id] || 0;
      if (owned <= 0) continue;
      anyOwned = true;
      const placed = profile.placements.filter((p) => p.item_id === def.id).length;
      const left = Math.max(0, owned - placed);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `decor-chip${selectedItemId === def.id ? ' selected' : ''}`;
      const label = document.createElement('span');
      label.className = 'decor-chip-text';
      const title = document.createElement('strong');
      title.textContent = def.name;
      const meta = document.createElement('small');
      meta.textContent = `${def.zone} · ${left}/${owned} free`;
      label.append(title, meta);
      btn.append(createDecorPreview(def.id, 'decor-preview-canvas'), label);
      btn.dataset.decorId = def.id;
      btn.addEventListener('click', () => {
        selectedItemId = selectedItemId === def.id ? null : def.id;
        if (selectedItemId && !editMode) {
          editMode = true;
          editToggleBtn.classList.add('active');
          editToggleBtn.textContent = '✓ done decorating';
          editHintEl.hidden = false;
          canvas.classList.add('is-editing');
        }
        for (const chip of decorTrayEl.children) {
          chip.classList.toggle('selected', chip.dataset.decorId === selectedItemId);
        }
      });
      decorTrayEl.appendChild(btn);
    }
    if (!anyOwned) {
      decorTrayEl.innerHTML = '<span class="room-status">Buy furniture in the Shop tab to decorate!</span>';
    }

    // Wall & Floor themes
    const renderThemes = (el, list, ownedArr, activeId, kind) => {
      el.replaceChildren();
      for (const th of list) {
        const isOwned = ownedArr.includes(th.id);
        const isAct = activeId === th.id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `theme-chip${isAct ? ' selected' : ''}`;
        const sw = createThemeSwatch(kind, th, 'theme-swatch', 24, 18);
        const tx = document.createElement('span');
        tx.textContent = isOwned ? th.name : `${th.name} (${th.cost} pts)`;
        btn.append(sw, tx);
        btn.disabled = !isOwned && profile.points < th.cost;
        btn.addEventListener('click', async () => {
          showError('');
          if (!isOwned) {
            await buyItem(kind, th.id);
          } else {
            const wall = kind === 'wall' ? th.id : profile.wall_theme;
            const floor = kind === 'floor' ? th.id : profile.floor_theme;
            await saveLayout(wall, floor, profile.placements);
          }
        });
        el.appendChild(btn);
      }
    };
    renderThemes(wallThemeRowEl, catalog.wall_themes, profile.owned_walls, profile.wall_theme, 'wall');
    renderThemes(floorThemeRowEl, catalog.floor_themes, profile.owned_floors, profile.floor_theme, 'floor');
  }

  async function buyItem(kind, id) {
    if (houseBusy) return;
    houseBusy = true;
    showError('');
    try {
      const res = await fetch('/api/house/buy-decor', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'purchase failed');
      await onProfileRefresh();
    } catch (err) {
      showError(err.message);
    } finally {
      houseBusy = false;
    }
  }

  function renderShopPanel() {
    shopGridEl.replaceChildren();
    for (const def of catalog.decor_items) {
      const owned = profile.owned_decor[def.id] || 0;
      const card = document.createElement('div');
      card.className = 'shop-card';

      const cv = createDecorPreview(def.id, 'shop-preview-canvas');

      const name = document.createElement('span');
      name.className = 'dex-name';
      name.textContent = def.name;

      const meta = document.createElement('span');
      meta.className = 'dex-sub';
      meta.textContent = `${def.zone} · owned ${owned}`;

      const buyBtn = document.createElement('button');
      buyBtn.type = 'button';
      buyBtn.className = 'btn-dex-equip';
      buyBtn.textContent = `buy · ${def.cost} pts`;
      buyBtn.disabled = profile.points < def.cost;
      buyBtn.addEventListener('click', () => buyItem('item', def.id));

      card.append(cv, name, meta, buyBtn);
      shopGridEl.appendChild(card);
    }
  }

  upgradeBtn.addEventListener('click', async () => {
    if (houseBusy) return;
    houseBusy = true;
    upgradeBtn.disabled = true;
    showError('');
    try {
      const res = await fetch('/api/house/upgrade', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'upgrade failed');
      await onProfileRefresh();
    } catch (err) {
      showError(err.message);
    } finally {
      houseBusy = false;
      if (active) renderUI();
    }
  });

  shareToggleBtn.addEventListener('click', () => {
    const nextOpen = shareBarEl.hidden;
    shareBarEl.hidden = !nextOpen;
    shareToggleBtn.classList.toggle('active', nextOpen);
    shareMsgEl.textContent = '';
  });

  copyPngBtn.addEventListener('click', async () => {
    if (!catalog || !profile) return;
    shareMsgEl.textContent = '';
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
      shareMsgEl.textContent = 'Clipboard image copy requires localhost or HTTPS — use download png instead.';
      return;
    }
    try {
      const blobPromise = snapshotBlobPromise();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]);
      copyPngBtn.textContent = 'copied!';
      shareMsgEl.textContent = 'Copied crisp house PNG to clipboard!';
      setTimeout(() => { copyPngBtn.textContent = 'copy image'; }, 1500);
    } catch {
      shareMsgEl.textContent = 'Could not copy image to clipboard — use download png instead.';
    }
  });

  downloadPngBtn.addEventListener('click', async () => {
    if (!catalog || !profile) return;
    shareMsgEl.textContent = '';
    try {
      const blob = await snapshotBlobPromise();
      const slug = (profile.nickname || 'neko').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'neko';
      const filename = `neko-house-${slug}.png`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      shareMsgEl.textContent = `Downloaded ${filename}!`;
    } catch (err) {
      shareMsgEl.textContent = err.message || 'PNG download failed.';
    }
  });

  editToggleBtn.addEventListener('click', () => {
    editMode = !editMode;
    if (editMode) subTab = 'decor';
    renderUI();
  });

  for (const btn of subTabBtns) {
    btn.addEventListener('click', () => {
      subTab = btn.dataset.houseTab;
      renderUI();
    });
  }

  function setData(catData, profData) {
    catalog = catData;
    profile = profData;
    syncScene();
    if (active) renderUI();
  }

  function show() {
    active = true;
    rootEl.hidden = false;
    showError('');
    syncScene();
    renderUI();
    stage.start();
  }

  function hide() {
    active = false;
    editMode = false;
    shareBarEl.hidden = true;
    shareToggleBtn.classList.remove('active');
    rootEl.hidden = true;
    stage.stop();
  }

  return { setData, show, hide };
}
