import { drawCat, getCat, poseFrameCount, SPRITE_H, SPRITE_W } from './cat-sprites.js';
import { drawWeapon, ELEMENT_ORDER, ELEMENTS, sanitizeWeapon, weaponLabel } from './weapons.js';

const W = 360;
const H = 128;
const LEFT_BASE_X = 76;
const RIGHT_BASE_X = 252;
const STAGE_Y = 82;
const CAT_SCALE = 2;
const MAX_SPARKS = 40;
const DEFAULT_MAX_HP = 5;

// Tiny 3x5 pixel bitmap glyphs for razor-sharp floating combat text
export const PIXEL_FONT = {
  '-': ['...', '...', '111', '...', '...'],
  '+': ['...', '.1.', '111', '.1.', '...'],
  '0': ['111', '1.1', '1.1', '1.1', '111'],
  '1': ['.1.', '11.', '.1.', '.1.', '111'],
  '2': ['111', '..1', '111', '1..', '111'],
  '3': ['111', '..1', '111', '..1', '111'],
  '4': ['1.1', '1.1', '111', '..1', '..1'],
  '5': ['111', '1..', '111', '..1', '111'],
  '!': ['1', '1', '1', '.', '1'],
  'A': ['.1.', '1.1', '111', '1.1', '1.1'],
  'B': ['11.', '1.1', '11.', '1.1', '11.'],
  'C': ['111', '1..', '1..', '1..', '111'],
  'D': ['11.', '1.1', '1.1', '1.1', '11.'],
  'E': ['111', '1..', '11.', '1..', '111'],
  'F': ['111', '1..', '11.', '1..', '1..'],
  'G': ['111', '1..', '1.1', '1.1', '111'],
  'H': ['1.1', '1.1', '111', '1.1', '1.1'],
  'I': ['111', '.1.', '.1.', '.1.', '111'],
  'K': ['1.1', '1.1', '11.', '1.1', '1.1'],
  'L': ['1..', '1..', '1..', '1..', '111'],
  'M': ['1.1', '111', '1.1', '1.1', '1.1'],
  'N': ['111', '1.1', '1.1', '1.1', '1.1'],
  'O': ['111', '1.1', '1.1', '1.1', '111'],
  'P': ['111', '1.1', '111', '1..', '1..'],
  'R': ['11.', '1.1', '11.', '1.1', '1.1'],
  'S': ['111', '1..', '111', '..1', '111'],
  'T': ['111', '.1.', '.1.', '.1.', '.1.'],
  'U': ['1.1', '1.1', '1.1', '1.1', '111'],
  'W': ['1.1', '1.1', '1.1', '111', '1.1'],
  'X': ['1.1', '1.1', '.1.', '1.1', '1.1'],
  'Y': ['1.1', '1.1', '.1.', '.1.', '.1.'],
  ' ': ['..', '..', '..', '..', '..'],
};

function drawPixelText(ctx, text, cx, y, fill, outline = '#1b1124', scale = 2) {
  let totalW = 0;
  for (let i = 0; i < text.length; i++) {
    const g = PIXEL_FONT[text[i]];
    if (!g) continue;
    totalW += g[0].length * scale + scale;
  }
  totalW = Math.max(0, totalW - scale);
  let penX = Math.round(cx - totalW / 2);
  const py = Math.round(y);

  for (let i = 0; i < text.length; i++) {
    const g = PIXEL_FONT[text[i]];
    if (!g) continue;
    // 1px dark outline
    ctx.fillStyle = outline;
    for (let r = 0; r < g.length; r++) {
      for (let c = 0; c < g[r].length; c++) {
        if (g[r][c] === '1') {
          ctx.fillRect(penX + c * scale - 1, py + r * scale - 1, scale + 2, scale + 2);
        }
      }
    }
    ctx.fillStyle = fill;
    for (let r = 0; r < g.length; r++) {
      for (let c = 0; c < g[r].length; c++) {
        if (g[r][c] === '1') {
          ctx.fillRect(penX + c * scale, py + r * scale, scale, scale);
        }
      }
    }
    penX += (g[0].length + 1) * scale;
  }
}

function drawDojoBackdrop(ctx, animTime) {
  // Sunset indigo-to-terracotta dojo backdrop
  ctx.fillStyle = '#1b1530';
  ctx.fillRect(0, 0, W, 24);
  ctx.fillStyle = '#311d42';
  ctx.fillRect(0, 24, W, 20);
  ctx.fillStyle = '#5a2b4a';
  ctx.fillRect(0, 44, W, 18);

  // Warm golden full harvest moon & twilight stars
  ctx.fillStyle = 'rgba(255, 224, 148, 0.16)';
  ctx.fillRect(172, 10, 16, 16);
  ctx.fillStyle = '#ffd98a';
  ctx.fillRect(176, 12, 8, 12);
  ctx.fillRect(174, 14, 12, 8);
  ctx.fillStyle = '#fff3cc';
  ctx.fillRect(176, 14, 7, 7);
  ctx.fillStyle = '#b4a8db';
  for (const [sx, sy] of [[52, 10], [116, 18], [238, 12], [298, 20], [142, 8], [214, 22]]) {
    ctx.fillRect(sx, sy, 1, 1);
  }

  // Distant silhouette temple roof eaves on left & right
  ctx.fillStyle = '#241736';
  ctx.fillRect(0, 48, 88, 14);
  ctx.fillRect(272, 48, 88, 14);
  ctx.fillRect(0, 44, 72, 4);
  ctx.fillRect(288, 44, 72, 4);

  // Wooden dojo balcony railing
  ctx.fillStyle = '#3b2421';
  ctx.fillRect(0, 60, W, 3);
  ctx.fillStyle = '#54352e';
  ctx.fillRect(0, 60, W, 1);
  ctx.fillStyle = '#2d1a19';
  ctx.fillRect(0, 63, W, 9);
  ctx.fillStyle = '#472c26';
  for (let rx = 34; rx < W - 28; rx += 26) {
    ctx.fillRect(rx, 63, 4, 9);
  }

  // Framing wooden temple pillars + hanging warm paper lanterns
  for (const px of [12, W - 24]) {
    ctx.fillStyle = '#38221f';
    ctx.fillRect(px, 0, 12, 74);
    ctx.fillStyle = '#52342d';
    ctx.fillRect(px + 2, 0, 3, 74);
    ctx.fillStyle = '#261614';
    ctx.fillRect(px + 10, 0, 2, 74);
  }
  const sway = Math.sin(animTime * 2.4) > 0 ? 1 : 0;
  for (const lx of [34, W - 44]) {
    const cx = lx + sway;
    ctx.fillStyle = '#2d1c19';
    ctx.fillRect(cx + 4, 0, 1, 20);
    // Warm lantern halo
    ctx.fillStyle = 'rgba(255, 204, 98, 0.14)';
    ctx.fillRect(cx - 3, 18, 15, 16);
    // Lantern caps + body
    ctx.fillStyle = '#3a221d';
    ctx.fillRect(cx + 1, 20, 7, 2);
    ctx.fillRect(cx + 1, 30, 7, 2);
    ctx.fillStyle = '#f28c4b';
    ctx.fillRect(cx, 22, 9, 8);
    ctx.fillStyle = '#ffd573';
    ctx.fillRect(cx + 1, 23, 7, 6);
    ctx.fillStyle = '#fff5cf';
    ctx.fillRect(cx + 3, 24, 3, 4);
  }

  // Warm timber sparring floor
  ctx.fillStyle = '#8a5a3f';
  ctx.fillRect(0, 72, W, 3);
  ctx.fillStyle = '#6c4431';
  ctx.fillRect(0, 75, W, H - 75);
  ctx.fillStyle = '#573627';
  for (let fy = 86; fy < H; fy += 12) {
    ctx.fillRect(0, fy, W, 1);
  }
  ctx.fillStyle = '#4a2c20';
  ctx.fillRect(0, H - 3, W, 3);

  // Subtle dojo sparring mat border on the stage floor
  ctx.fillStyle = '#7e523a';
  ctx.fillRect(54, 82, W - 108, 34);
  ctx.fillStyle = '#996747';
  ctx.fillRect(54, 82, W - 108, 2);
  ctx.fillRect(54, 114, W - 108, 2);
  ctx.fillRect(54, 82, 2, 34);
  ctx.fillRect(W - 56, 82, 2, 34);
  // Center mat divider line
  ctx.fillStyle = '#8b5c41';
  ctx.fillRect(Math.floor(W / 2) - 1, 84, 2, 30);
}

function drawScaledCat(ctx, { pose, frame, cat, x, y, flipX, outfit, hitTint = null }) {
  if (hitTint === 'blink') {
    // Classic retro arcade hit-invulnerability blink frame + crisp impact ring
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(CAT_SCALE, CAT_SCALE);
    drawCat(ctx, { pose, frame, cat, x: 0, y: 0, flipX, outfit });
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(CAT_SCALE, CAT_SCALE);
  drawCat(ctx, { pose, frame, cat, x: 0, y: 0, flipX, outfit });
  ctx.restore();
}

function drawSlashEffect(ctx, cx, cy, progress, crit) {
  const r = Math.round(6 + progress * (crit ? 22 : 14));
  // Diagonal crisp pixel slash strokes
  ctx.fillStyle = crit ? '#fffbe6' : '#ffffff';
  for (let i = -r; i <= r; i += 2) {
    ctx.fillRect(Math.round(cx + i), Math.round(cy - i * 0.7), crit ? 3 : 2, crit ? 3 : 2);
    if (crit) {
      ctx.fillRect(Math.round(cx + i), Math.round(cy + i * 0.7), 3, 2);
    }
  }
  ctx.fillStyle = crit ? '#ffd54a' : '#ff6b7a';
  for (let i = -r; i <= r; i += 3) {
    ctx.fillRect(Math.round(cx + i - 2), Math.round(cy - i * 0.7 + 2), 2, 2);
  }
  if (crit) {
    // Golden CRIT starburst ring
    const ring = Math.round(10 + progress * 24);
    ctx.fillStyle = '#ffcf48';
    ctx.fillRect(Math.round(cx - ring), Math.round(cy - 1), 6, 3);
    ctx.fillRect(Math.round(cx + ring - 6), Math.round(cy - 1), 6, 3);
    ctx.fillRect(Math.round(cx - 1), Math.round(cy - ring), 3, 6);
    ctx.fillRect(Math.round(cx - 1), Math.round(cy + ring - 6), 3, 6);
  }
}

function drawBeamEffect(ctx, { fromX, toX, y, progress, amplified, litElements = [], animTime = 0 }) {
  const sx = Math.round(Math.min(fromX, toX));
  const sw = Math.max(2, Math.round(Math.abs(toX - fromX)));
  const fade = progress > 0.75 ? Math.max(0, 1 - (progress - 0.75) / 0.25) : 1;
  const flicker = Math.sin(animTime * 48) * 1.2;
  ctx.save();
  ctx.globalAlpha = fade;
  if (amplified) {
    const bands = ['#ff5d3a', '#2cb8ff', '#45b854', '#f0b429'];
    const bandH = 4;
    const top = Math.round(y - 8 + flicker * 0.4);
    for (let i = 0; i < bands.length; i++) {
      ctx.fillStyle = bands[i];
      ctx.fillRect(sx, top + i * bandH, sw, bandH);
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx, Math.round(y - 2), sw, 4);
  } else {
    const lastEl = litElements.length > 0 ? ELEMENTS[litElements[litElements.length - 1]] : null;
    const outer = lastEl ? lastEl.color : '#a86bff';
    const core = lastEl ? lastEl.core : '#f6ecff';
    const thickness = Math.round(10 + flicker);
    ctx.fillStyle = outer;
    ctx.fillRect(sx, Math.round(y - thickness / 2), sw, thickness);
    ctx.fillStyle = core;
    ctx.fillRect(sx, Math.round(y - 2), sw, 4);
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(Math.round(toX) - 5, Math.round(y - 6), 10, 12);
  ctx.restore();
}

function drawIaiEffect(ctx, { cy, progress }) {
  const fade = Math.max(0, 1 - progress);
  ctx.save();
  ctx.fillStyle = `rgba(14, 18, 42, ${(0.52 * fade).toFixed(2)})`;
  ctx.fillRect(0, 0, W, H);
  const h = Math.max(1, Math.round((1 - progress) * 7));
  ctx.fillStyle = '#7cf7ff';
  ctx.fillRect(0, Math.round(cy - h / 2) - 1, W, h + 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, Math.round(cy - h / 2), W, h);
  ctx.restore();
}

function drawSmashShockwave(ctx, { cx, y, progress, power = 1 }) {
  const spread = Math.round(10 + progress * (26 + power * 10));
  const fade = Math.max(0, 1 - progress);
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = power >= 3 ? '#ff9f1c' : '#ffe6a7';
  ctx.fillRect(Math.round(cx - spread), Math.round(y - 3), spread * 2, 4);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(Math.round(cx - spread * 0.6), Math.round(y - 10 * fade), Math.round(spread * 1.2), 3);
  // Dust pillars flanking impact
  const ph = Math.round(12 * fade + power * 3);
  ctx.fillStyle = '#d6c1a3';
  ctx.fillRect(Math.round(cx - spread), Math.round(y - ph), 5, ph);
  ctx.fillRect(Math.round(cx + spread - 5), Math.round(y - ph), 5, ph);
  ctx.restore();
}

function drawParryEffect(ctx, { cx, cy, progress }) {
  const r = Math.round(6 + progress * 20);
  const fade = Math.max(0, 1 - progress);
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = '#7cf7ff';
  ctx.fillRect(Math.round(cx - r), Math.round(cy - r), r * 2, 2);
  ctx.fillRect(Math.round(cx - r), Math.round(cy + r - 2), r * 2, 2);
  ctx.fillRect(Math.round(cx - r), Math.round(cy - r), 2, r * 2);
  ctx.fillRect(Math.round(cx + r - 2), Math.round(cy - r), 2, r * 2);
  ctx.fillStyle = '#fffbe6';
  ctx.fillRect(Math.round(cx - r - 6), Math.round(cy - 1), (r + 6) * 2, 2);
  ctx.fillRect(Math.round(cx - 1), Math.round(cy - r - 6), 2, (r + 6) * 2);
  ctx.restore();
}

function drawChargeOrb(ctx, { cx, cy, progress, element = null }) {
  const r = Math.round(3 + progress * 7);
  const el = element && ELEMENTS[element] ? ELEMENTS[element] : null;
  ctx.fillStyle = el ? el.color : '#a86bff';
  ctx.fillRect(Math.round(cx - r), Math.round(cy - r), r * 2, r * 2);
  ctx.fillStyle = '#ffffff';
  const cr = Math.max(2, Math.round(r * 0.5));
  ctx.fillRect(Math.round(cx - cr), Math.round(cy - cr), cr * 2, cr * 2);
}

const ORB_ARC_OFFSETS = [
  [-18, -4],
  [-7, -14],
  [7, -14],
  [18, -4],
];

function normalizeOrbs(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    if (typeof raw === 'string' && ELEMENTS[raw] && !seen.has(raw)) {
      seen.add(raw);
      out.push(raw);
    }
  }
  return out;
}

function weaponAuraFor(fighter) {
  if (!fighter) return null;
  const w = sanitizeWeapon(fighter.weapon);
  if (w === 'katana' && fighter.iai_armed) return 'iai';
  if (w === 'staff' && (fighter.orbs?.length || 0) >= 4) return 'surge';
  if (w === 'hammer') {
    if (fighter.hammer_streak >= 2) return 'heat2';
    if (fighter.hammer_streak === 1) return 'heat1';
  }
  return null;
}

function drawOrbArc(ctx, cx, cy, bankedOrbs, liveOrbs, animTime) {
  const banked = new Set(normalizeOrbs(bankedOrbs));
  const live = new Set(normalizeOrbs(liveOrbs));
  const total = new Set([...banked, ...live]).size;
  const prevAlpha = ctx.globalAlpha;
  for (let i = 0; i < ELEMENT_ORDER.length; i++) {
    const id = ELEMENT_ORDER[i];
    const meta = ELEMENTS[id];
    const [dx, dy] = ORB_ARC_OFFSETS[i];
    const bob = Math.round(Math.sin(animTime * 3.8 + i * 1.4));
    const ox = Math.round(cx + dx);
    const oy = Math.round(cy + dy + bob);
    const isBanked = banked.has(id);
    const isLive = live.has(id);
    if (!isBanked && !isLive) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.fillRect(ox - 3, oy - 3, 7, 1);
      ctx.fillRect(ox - 3, oy + 3, 7, 1);
      ctx.fillRect(ox - 3, oy - 2, 1, 5);
      ctx.fillRect(ox + 3, oy - 2, 1, 5);
      continue;
    }
    const pulse = (isLive && !isBanked) || total >= 4 ? 0.48 + 0.14 * Math.sin(animTime * 8 + i) : 0.28;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = meta.color;
    ctx.fillRect(ox - 4, oy - 4, 9, 9);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#1b1124';
    ctx.fillRect(ox - 3, oy - 3, 7, 7);
    ctx.fillStyle = meta.color;
    ctx.fillRect(ox - 2, oy - 2, 5, 5);
    ctx.fillStyle = meta.core;
    ctx.fillRect(ox - 2, oy - 2, 2, 2);
    drawPixelText(ctx, meta.code, ox + 4, oy + 4, '#ffffff', '#1b1124', 1);
  }
  ctx.globalAlpha = prevAlpha;
}

function drawIceShield(ctx, x, y, animTime) {
  const sx = Math.round(x);
  const sy = Math.round(y);
  const prevAlpha = ctx.globalAlpha;
  ctx.globalAlpha = 0.72 + 0.18 * Math.sin(animTime * 6);
  ctx.fillStyle = '#2cb8ff';
  ctx.fillRect(sx, sy, 2, 20);
  ctx.fillStyle = '#7cf7ff';
  ctx.fillRect(sx, sy + 1, 1, 4);
  ctx.fillRect(sx, sy + 15, 1, 4);
  ctx.fillRect(sx - 1, sy, 4, 1);
  ctx.fillRect(sx - 1, sy + 19, 4, 1);
  ctx.globalAlpha = prevAlpha;
}

function drawDizzyStars(ctx, cx, cy, animTime) {
  for (let i = 0; i < 3; i++) {
    const a = animTime * 5 + (i * Math.PI * 2) / 3;
    const sx = Math.round(cx + Math.cos(a) * 12);
    const sy = Math.round(cy + Math.sin(a) * 4);
    ctx.fillStyle = i % 2 === 0 ? '#ffe066' : '#fff8d6';
    ctx.fillRect(sx, sy, 3, 1);
    ctx.fillRect(sx + 1, sy - 1, 1, 3);
  }
}

// Pure frame renderer exported so visual checks can snapshot any animation state cleanly
export function drawDuelFrame(ctx, state) {
  const {
    animTime = 0,
    left = null,
    right = null,
    racing = false,
    leftBounce = 0,
    leftProgress = 0,
    rightProgress = 0,
    action = null, // { type: 'hit'|'clash', attackerSide: 'left'|'right'|null, damage, crit, ko, shieldBlocked, t }
    qte = null, // { attackerSide, attackerWeapon, litElements, delayMs, windowMs, isDefender, t }
    sparks = [],
    leftLiveOrbs = [],
    healPopups = [],
  } = state;

  const kind = action ? (action.attackKind || (action.type === 'clash' ? 'clash' : 'slash')) : null;

  // Screen shake on impact
  let shakeX = 0;
  let shakeY = 0;
  if (action) {
    const startT = kind === 'beam' ? 0.28 : kind === 'smash' ? 0.38 : kind === 'iai' ? 0.44 : 0.32;
    const endT = startT + 0.34;
    if (action.t >= startT && action.t <= endT) {
      const decay = 1 - (action.t - startT) / 0.34;
      let mag = 3;
      if (kind === 'clash') mag = 2;
      else if (kind === 'parry') mag = 4;
      else if (kind === 'iai') mag = 7;
      else if (kind === 'smash') mag = 2 + (action.damage || 1) * 2;
      else if (kind === 'beam') mag = action.amplified ? 6 : 3;
      else if (action.crit) mag = 5;
      shakeX = Math.round(Math.sin(action.t * 85) * mag * decay);
      shakeY = Math.round(Math.cos(action.t * 72) * (mag * 0.6) * decay);
    }
  }

  ctx.save();
  ctx.translate(shakeX, shakeY);
  drawDojoBackdrop(ctx, animTime);

  const leftCat = getCat(left?.cat_id || 'mochi');
  const rightCat = getCat(right?.cat_id || 'midnight');

  // Subtle lean-in as each fighter types through the prompt
  let lx = LEFT_BASE_X + (racing ? Math.round(Math.min(1, leftProgress) * 18) : 0);
  let ly = STAGE_Y - Math.round(leftBounce * 3);
  let rx = RIGHT_BASE_X - (racing ? Math.round(Math.min(1, rightProgress) * 18) : 0);
  let ry = STAGE_Y;
  let lWeaponAngle = 0;
  let rWeaponAngle = 0;
  let lWeaponEl = null;
  let rWeaponEl = null;

  let lPose = racing && leftBounce > 0.05 ? 'run' : 'idle';
  let rPose = racing && rightProgress > 0.02 ? 'run' : 'idle';
  let lFlash = null;
  let rFlash = null;
  let trailBanner = null;
  let slash = null;
  let beam = null;
  let chargeOrb = null;
  let iaiFx = null;
  let afterimages = [];
  let shockwave = null;
  let parryFx = null;
  let floatingText = null;
  const koRevealT = kind === 'iai' ? 0.62 : kind === 'smash' ? 0.42 : kind === 'beam' ? 0.40 : 0.35;
  let lKo = Boolean(left && left.hp <= 0 && (!action || action.t >= koRevealT));
  let rKo = Boolean(right && right.hp <= 0 && (!action || action.t >= koRevealT));

  const setSide = (isLeft, patch) => {
    if (isLeft) {
      if (patch.x !== undefined) lx = patch.x;
      if (patch.y !== undefined) ly = patch.y;
      if (patch.pose !== undefined) lPose = patch.pose;
      if (patch.flash !== undefined) lFlash = patch.flash;
      if (patch.angle !== undefined) lWeaponAngle = patch.angle;
      if (patch.el !== undefined) lWeaponEl = patch.el;
    } else {
      if (patch.x !== undefined) rx = patch.x;
      if (patch.y !== undefined) ry = patch.y;
      if (patch.pose !== undefined) rPose = patch.pose;
      if (patch.flash !== undefined) rFlash = patch.flash;
      if (patch.angle !== undefined) rWeaponAngle = patch.angle;
      if (patch.el !== undefined) rWeaponEl = patch.el;
    }
  };

  let qteOverlay = null;
  if (action) {
    const t = action.t;
    if (kind === 'clash') {
      const centerL = 148;
      const centerR = 180;
      if (t < 0.34) {
        const p = t / 0.34;
        lx = LEFT_BASE_X + (centerL - LEFT_BASE_X) * p;
        rx = RIGHT_BASE_X + (centerR - RIGHT_BASE_X) * p;
        lPose = 'sprint';
        rPose = 'sprint';
        lWeaponAngle = 0.35;
        rWeaponAngle = 0.35;
      } else if (t < 0.85) {
        const p = (t - 0.34) / 0.51;
        lx = centerL - (centerL - LEFT_BASE_X) * p;
        rx = centerR + (RIGHT_BASE_X - centerR) * p;
        const hop = Math.sin(p * Math.PI) * 6;
        ly = STAGE_Y - hop;
        ry = STAGE_Y - hop;
        lPose = 'stumble';
        rPose = 'stumble';
        if (t < 0.65) {
          slash = { cx: W / 2, cy: STAGE_Y + 12, p: (t - 0.34) / 0.31, crit: false };
        }
        floatingText = { text: 'CLASH!', cx: W / 2, y: STAGE_Y - 12 - p * 14, color: '#9ee8ff' };
      }
    } else {
      const atkIsLeft = action.attackerSide === 'left';
      const atkStart = atkIsLeft ? LEFT_BASE_X : RIGHT_BASE_X;
      const atkStrike = atkIsLeft ? RIGHT_BASE_X - 28 : LEFT_BASE_X + 28;
      const defStart = atkIsLeft ? RIGHT_BASE_X : LEFT_BASE_X;
      const defDir = atkIsLeft ? 1 : -1;
      const lastLitEl = action.litElements?.length
        ? action.litElements[action.litElements.length - 1]
        : null;
      const blocked = Boolean(action.shieldBlocked && (action.damage || 0) === 0);

      if (kind === 'beam') {
        const tipX = atkIsLeft ? atkStart + 31 : atkStart + 1;
        const tipY = STAGE_Y + 6;
        if (t < 0.28) {
          const p = t / 0.28;
          setSide(atkIsLeft, { angle: 0.45 * p, el: lastLitEl });
          chargeOrb = { cx: tipX, cy: tipY, progress: p, element: lastLitEl };
        } else if (t < 0.78) {
          const p = (t - 0.28) / 0.50;
          const hitX = defStart + (atkIsLeft ? 14 : 18);
          const recoil = Math.sin(Math.min(1, p * 1.5) * Math.PI * 0.5) * (blocked ? 6 : action.amplified ? 22 : 12);
          const blink = !blocked && Math.floor(t * 28) % 2 === 0;
          setSide(atkIsLeft, { x: atkStart - defDir * 3, angle: 0.65, el: lastLitEl });
          setSide(!atkIsLeft, {
            x: defStart + defDir * recoil,
            y: STAGE_Y - Math.sin(Math.min(1, p * 1.2) * Math.PI) * 4,
            pose: 'stumble',
            flash: p < 0.6 && blink ? 'blink' : null,
          });
          beam = {
            fromX: tipX,
            toX: hitX + defDir * recoil,
            y: tipY + 2,
            progress: p,
            amplified: Boolean(action.amplified),
            litElements: action.litElements || [],
            animTime,
          };
          floatingText = blocked
            ? { text: 'BLOCKED!', cx: defStart + 16 + defDir * recoil, y: STAGE_Y - 14 - p * 16, color: '#7cf7ff' }
            : {
                text: action.amplified ? `SURGE! -${action.damage}` : `BEAM! -${action.damage}`,
                cx: defStart + 16 + defDir * recoil,
                y: STAGE_Y - 14 - p * 16,
                color: action.amplified ? '#ffe05c' : (ELEMENTS[lastLitEl]?.color || '#d2a8ff'),
              };
        } else {
          const p = Math.min(1, (t - 0.78) / 0.5);
          const defKo = atkIsLeft ? rKo : lKo;
          setSide(atkIsLeft, { x: atkStart, angle: 0.65 * (1 - p), el: lastLitEl });
          setSide(!atkIsLeft, {
            x: defKo ? defStart + defDir * 14 : defStart + defDir * 12 * (1 - p),
            pose: defKo || p < 0.4 ? 'stumble' : 'idle',
          });
          if (action.ko) {
            setSide(atkIsLeft, { y: STAGE_Y - Math.abs(Math.sin(animTime * 9)) * 5 });
            floatingText = { text: 'KO!', cx: defStart + 16 + defDir * 14, y: STAGE_Y - 16, color: '#ffe05c' };
          }
        }
      } else if (kind === 'parry') {
        const isStaffAtk = action.attackerWeapon === 'staff';
        const guardX = atkIsLeft ? defStart + 4 : defStart + 28;
        const tipX = atkIsLeft ? atkStart + 31 : atkStart + 1;
        if (t < 0.36) {
          const p = t / 0.36;
          if (isStaffAtk) {
            setSide(atkIsLeft, { angle: 0.55, el: lastLitEl });
            if (p < 0.5) {
              chargeOrb = { cx: tipX, cy: STAGE_Y + 6, progress: p * 2, element: lastLitEl };
            } else {
              const bp = (p - 0.5) * 2;
              beam = {
                fromX: tipX,
                toX: tipX + (guardX - tipX) * bp,
                y: STAGE_Y + 8,
                progress: bp * 0.4,
                amplified: false,
                litElements: action.litElements || [],
                animTime,
              };
            }
          } else {
            const ax = atkStart + (atkStrike - atkStart) * (p * p);
            setSide(atkIsLeft, { x: ax, y: STAGE_Y - Math.sin(p * Math.PI) * 6, pose: 'sprint', angle: -0.4 + p * 0.9 });
          }
          setSide(!atkIsLeft, { angle: -0.35 * p });
        } else if (t < 1.0) {
          const p = (t - 0.36) / 0.64;
          if (isStaffAtk) {
            setSide(atkIsLeft, { x: atkStart - defDir * Math.sin(Math.min(1, p * 2) * Math.PI) * 10, pose: p < 0.5 ? 'stumble' : 'idle', angle: -0.3 });
          } else {
            const ax = atkStrike + (atkStart - atkStrike) * Math.min(1, p * 1.3);
            setSide(atkIsLeft, {
              x: ax,
              y: STAGE_Y - Math.sin(Math.min(1, p * 1.3) * Math.PI) * 9,
              pose: p < 0.7 ? 'stumble' : 'idle',
              angle: -0.8 * (1 - p),
            });
          }
          setSide(!atkIsLeft, { x: defStart + defDir * (1 - p) * 3, angle: -0.65 });
          if (p < 0.6) {
            parryFx = { cx: guardX, cy: STAGE_Y + 10, progress: p / 0.6 };
          }
          floatingText = { text: 'PARRY!', cx: defStart + 16, y: STAGE_Y - 14 - p * 16, color: '#7cf7ff' };
        }
      } else if (kind === 'iai') {
        const atkBehind = atkIsLeft ? Math.min(W - 44, RIGHT_BASE_X + 38) : Math.max(12, LEFT_BASE_X - 38);
        if (t < 0.26) {
          const p = t / 0.26;
          setSide(atkIsLeft, { y: STAGE_Y + 3, angle: -1.1 });
          chargeOrb = { cx: atkIsLeft ? atkStart + 22 : atkStart + 10, cy: STAGE_Y + 14, progress: p, element: 'ice' };
        } else if (t < 0.44) {
          const p = (t - 0.26) / 0.18;
          const ax = atkStart + (atkBehind - atkStart) * p;
          for (let i = 1; i <= 3; i++) {
            const ap = Math.max(0, p - i * 0.16);
            afterimages.push({
              x: atkStart + (atkBehind - atkStart) * ap,
              y: STAGE_Y,
              isLeft: atkIsLeft,
              alpha: 0.38 - i * 0.09,
            });
          }
          setSide(atkIsLeft, { x: ax, pose: 'sprint', angle: 1.1 });
          trailBanner = { fromX: atkStart + 16, toX: ax + 16, y: STAGE_Y + 10, color: 'rgba(124, 247, 255, 0.7)' };
        } else if (t < 0.72) {
          const p = (t - 0.44) / 0.28;
          setSide(atkIsLeft, { x: atkBehind, angle: 0.9 });
          setSide(!atkIsLeft, { flash: !blocked && Math.floor(t * 30) % 2 === 0 ? 'blink' : null, pose: 'stumble' });
          iaiFx = { cy: STAGE_Y + 11, progress: p };
          floatingText = {
            text: blocked ? 'BLOCKED!' : `IAI! -${action.damage}`,
            cx: defStart + 16,
            y: STAGE_Y - 14 - p * 12,
            color: '#7cf7ff',
          };
        } else {
          const p = Math.min(1, (t - 0.72) / 0.65);
          const defKo = atkIsLeft ? rKo : lKo;
          setSide(atkIsLeft, {
            x: atkBehind + (atkStart - atkBehind) * p,
            y: STAGE_Y - Math.sin(p * Math.PI) * 6,
            pose: p < 0.9 ? 'run' : 'idle',
          });
          setSide(!atkIsLeft, {
            x: defStart - defDir * (defKo ? 18 : 18 * (1 - p)),
            pose: defKo || p < 0.6 ? 'stumble' : 'idle',
          });
          if (action.ko) {
            floatingText = { text: 'KO!', cx: defStart + 16 - defDir * 12, y: STAGE_Y - 16, color: '#ffe05c' };
          }
        }
      } else if (kind === 'smash') {
        const power = action.damage || 1;
        const knockDist = 14 + power * 6;
        if (t < 0.38) {
          const p = t / 0.38;
          const ax = atkStart + (atkStrike - atkStart) * p;
          const ay = STAGE_Y - Math.sin(p * Math.PI) * (24 + power * 4);
          setSide(atkIsLeft, { x: ax, y: ay, pose: 'sprint', angle: -1.3 + p * 2.4 });
        } else if (t < 0.92) {
          const p = (t - 0.38) / 0.54;
          const recoil = Math.sin(Math.min(1, p * 1.4) * Math.PI * 0.5) * knockDist;
          const blink = !blocked && Math.floor(t * 28) % 2 === 0;
          setSide(atkIsLeft, { x: atkStrike, pose: 'sprint', angle: 1.25 });
          setSide(!atkIsLeft, {
            x: defStart + defDir * recoil,
            y: STAGE_Y - Math.sin(Math.min(1, p * 1.3) * Math.PI) * (6 + power * 2),
            pose: 'stumble',
            flash: p < 0.5 && blink ? 'blink' : null,
          });
          if (p < 0.6) {
            shockwave = { cx: defStart + 16, y: STAGE_Y + 22, progress: p / 0.6, power };
          }
          floatingText = blocked
            ? { text: 'BLOCKED!', cx: defStart + 16 + defDir * recoil, y: STAGE_Y - 14 - p * 18, color: '#7cf7ff' }
            : {
                text: action.shieldBlocked ? `SMASH! -${action.damage}` : `SMASH X${power} -${power}`,
                cx: defStart + 16 + defDir * recoil,
                y: STAGE_Y - 14 - p * 18,
                color: power >= 3 ? '#ff9f1c' : '#ffe05c',
              };
        } else {
          const p = Math.min(1, (t - 0.92) / 0.6);
          const defKo = atkIsLeft ? rKo : lKo;
          setSide(atkIsLeft, {
            x: atkStrike + (atkStart - atkStrike) * p,
            y: STAGE_Y - Math.sin(p * Math.PI) * 5,
            pose: p < 0.95 ? 'run' : 'idle',
            angle: 1.25 * (1 - p),
          });
          setSide(!atkIsLeft, {
            x: defKo ? defStart + defDir * knockDist * 0.7 : defStart + defDir * knockDist * (1 - p),
            pose: defKo || p < 0.5 ? 'stumble' : 'idle',
          });
          if (action.ko) {
            setSide(atkIsLeft, { y: STAGE_Y - Math.abs(Math.sin(animTime * 9)) * 5 });
            floatingText = { text: 'KO!', cx: defStart + 16 + defDir * knockDist * 0.7, y: STAGE_Y - 16, color: '#ffe05c' };
          }
        }
      } else {
        // Default slash (Sword & uncharged Katana)
        const knockDist = action.crit ? 26 : 16;
        if (t < 0.34) {
          const p = t / 0.34;
          const ax = atkStart + (atkStrike - atkStart) * (p * p);
          trailBanner = {
            fromX: atkStart + 16,
            toX: ax + 16,
            y: STAGE_Y + 12,
            color: action.crit ? 'rgba(255, 213, 74, 0.55)' : 'rgba(255, 245, 224, 0.38)',
          };
          setSide(atkIsLeft, { x: ax, y: STAGE_Y - Math.sin(p * Math.PI) * 7, pose: 'sprint', angle: -0.5 + p * 0.4 });
        } else if (t < 0.92) {
          const p = (t - 0.34) / 0.58;
          const recoil = Math.sin(Math.min(1, p * 1.4) * Math.PI * 0.5) * knockDist;
          const hop = Math.sin(Math.min(1, p * 1.3) * Math.PI) * (action.crit ? 10 : 6);
          const blink = !blocked && Math.floor(t * 28) % 2 === 0;
          setSide(atkIsLeft, { x: atkStrike - defDir * p * 8, pose: 'sprint', angle: 0.95 });
          setSide(!atkIsLeft, {
            x: defStart + defDir * recoil,
            y: STAGE_Y - hop,
            pose: 'stumble',
            flash: p < 0.48 && blink ? 'blink' : null,
          });
          if (p < 0.55) {
            slash = { cx: (atkIsLeft ? rx : lx) + 16, cy: STAGE_Y + 11, p: p / 0.55, crit: action.crit };
          }
          floatingText = blocked
            ? { text: 'BLOCKED!', cx: (atkIsLeft ? rx : lx) + 16, y: STAGE_Y - 12 - p * 18, color: '#7cf7ff' }
            : {
                text: action.crit ? `CRIT! -${action.damage}` : `-${action.damage}`,
                cx: (atkIsLeft ? rx : lx) + 16,
                y: STAGE_Y - 12 - p * 18,
                color: action.crit ? '#ffe05c' : '#ff7b89',
              };
        } else {
          const p = Math.min(1, (t - 0.92) / 0.6);
          const fromX = atkStrike - defDir * 8;
          const defKo = atkIsLeft ? rKo : lKo;
          setSide(atkIsLeft, {
            x: fromX + (atkStart - fromX) * p,
            y: STAGE_Y - Math.sin(p * Math.PI) * 5,
            pose: p < 0.95 ? 'run' : 'idle',
            angle: 0.95 * (1 - p),
          });
          setSide(!atkIsLeft, {
            x: defKo ? defStart + defDir * knockDist * 0.7 : defStart + defDir * knockDist * (1 - p),
            pose: defKo || p < 0.5 ? 'stumble' : 'idle',
          });
          if (action.ko) {
            setSide(atkIsLeft, { y: STAGE_Y - Math.abs(Math.sin(animTime * 9)) * 5 });
            floatingText = { text: 'KO!', cx: (atkIsLeft ? rx : lx) + 16, y: STAGE_Y - 16, color: '#ffe05c' };
          }
        }
      }
    }
  } else if (qte) {
    const atkIsLeft = qte.attackerSide === 'left';
    const atkStart = atkIsLeft ? LEFT_BASE_X : RIGHT_BASE_X;
    const atkStrike = atkIsLeft ? RIGHT_BASE_X - 28 : LEFT_BASE_X + 28;
    const defStart = atkIsLeft ? RIGHT_BASE_X : LEFT_BASE_X;
    const guardX = atkIsLeft ? defStart + 4 : defStart + 28;
    const tipX = atkIsLeft ? atkStart + 31 : atkStart + 1;
    const isStaffAtk = qte.attackerWeapon === 'staff';
    const lastLitEl = qte.litElements?.length ? qte.litElements[qte.litElements.length - 1] : null;
    const tMs = qte.t * 1000;
    const delayMs = Math.max(1, qte.delayMs || 800);
    const windowMs = Math.max(1, qte.windowMs || 500);
    const p = Math.min(1, tMs / delayMs);
    const inWindow = tMs >= delayMs;

    if (isStaffAtk) {
      setSide(atkIsLeft, { angle: 0.55 * p, el: lastLitEl });
      if (p < 0.55) {
        chargeOrb = { cx: tipX, cy: STAGE_Y + 6, progress: p / 0.55, element: lastLitEl };
      } else {
        const bp = (p - 0.55) / 0.45;
        beam = {
          fromX: tipX,
          toX: tipX + (guardX - tipX) * bp,
          y: STAGE_Y + 8,
          progress: 0.35 * bp,
          amplified: false,
          litElements: qte.litElements || [],
          animTime,
        };
      }
    } else {
      const jitter = inWindow ? Math.round(Math.sin(animTime * 90) * 1.5) : 0;
      const ax = atkStart + (atkStrike - atkStart) * (p * p) + jitter;
      setSide(atkIsLeft, { x: ax, y: STAGE_Y - Math.sin(p * Math.PI) * 5, pose: 'sprint', angle: -0.4 + p * 0.9 });
    }
    setSide(!atkIsLeft, { angle: inWindow ? -0.55 : -0.35 * p });
    if (inWindow) {
      const rem = Math.max(0, 1 - (tMs - delayMs) / windowMs);
      qteOverlay = { guardX, rem, pulse: Math.floor(animTime * 24) % 2 === 0, isDefender: qte.isDefender };
    }
  } else if (lKo || rKo) {
    const hop = Math.abs(Math.sin(animTime * 8)) * 4;
    if (lKo) {
      lPose = 'stumble';
      ry = STAGE_Y - hop;
    }
    if (rKo) {
      rPose = 'stumble';
      ly = STAGE_Y - hop;
    }
  }

  if (trailBanner) {
    const sx = Math.min(trailBanner.fromX, trailBanner.toX);
    const sw = Math.abs(trailBanner.toX - trailBanner.fromX);
    ctx.fillStyle = trailBanner.color;
    ctx.fillRect(Math.round(sx), Math.round(trailBanner.y), Math.round(sw), 8);
    ctx.fillRect(Math.round(sx), Math.round(trailBanner.y - 3), Math.round(sw * 0.75), 2);
    ctx.fillRect(Math.round(sx), Math.round(trailBanner.y + 9), Math.round(sw * 0.75), 2);
  }

  for (const ghost of afterimages) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, ghost.alpha);
    drawScaledCat(ctx, {
      pose: 'sprint',
      frame: 0,
      cat: ghost.isLeft ? leftCat : rightCat,
      x: ghost.x,
      y: ghost.y,
      flipX: !ghost.isLeft,
      outfit: {},
    });
    ctx.restore();
  }

  ctx.fillStyle = 'rgba(34, 18, 12, 0.44)';
  ctx.fillRect(Math.round(lx + 5), STAGE_Y + 20, 22, 3);
  if (right) {
    ctx.fillRect(Math.round(rx + 5), STAGE_Y + 20, 22, 3);
  }

  const lFrame = Math.floor(animTime * (lPose === 'idle' ? 2.4 : 11)) % poseFrameCount(lPose);
  const rFrame = Math.floor(animTime * (rPose === 'idle' ? 2.4 : 11)) % poseFrameCount(rPose);
  const idleBob = Math.round(Math.sin(animTime * 4));

  const drawLeft = () => {
    if (!left) return;
    drawScaledCat(ctx, {
      pose: lPose,
      frame: lFrame,
      cat: leftCat,
      x: lx,
      y: ly,
      flipX: false,
      outfit: { hat_id: left.hat_id || null, necklace_id: left.necklace_id || null },
      hitTint: lFlash,
    });
    if (!lKo) {
      drawWeapon(ctx, left.weapon || 'sword', {
        x: lx + 24,
        y: ly + 13 + (action ? 0 : idleBob),
        flipX: false,
        scale: 1,
        angle: lWeaponAngle,
        aura: weaponAuraFor(left),
        element: lWeaponEl,
        animTime,
      });
      if (sanitizeWeapon(left.weapon) === 'staff') {
        drawOrbArc(ctx, lx + 16, ly - 2, left.orbs, leftLiveOrbs, animTime);
      }
      if ((left.shield || 0) > 0) {
        drawIceShield(ctx, lx + 30, ly + 4, animTime);
      }
    } else {
      drawDizzyStars(ctx, lx + 16, ly - 2, animTime);
    }
  };

  const drawRight = () => {
    if (!right) return;
    drawScaledCat(ctx, {
      pose: rPose,
      frame: rFrame,
      cat: rightCat,
      x: rx,
      y: ry,
      flipX: true,
      outfit: { hat_id: right.hat_id || null, necklace_id: right.necklace_id || null },
      hitTint: rFlash,
    });
    if (!rKo) {
      drawWeapon(ctx, right.weapon || 'sword', {
        x: rx + 8,
        y: ry + 13 + (action ? 0 : -idleBob),
        flipX: true,
        scale: 1,
        angle: rWeaponAngle,
        aura: weaponAuraFor(right),
        element: rWeaponEl,
        animTime,
      });
      if (sanitizeWeapon(right.weapon) === 'staff') {
        drawOrbArc(ctx, rx + 16, ry - 2, right.orbs, [], animTime);
      }
      if ((right.shield || 0) > 0) {
        drawIceShield(ctx, rx, ry + 4, animTime);
      }
    } else {
      drawDizzyStars(ctx, rx + 16, ry - 2, animTime);
    }
  };

  const frontIsLeft = (action && action.attackerSide === 'left') || (!action && qte && qte.attackerSide === 'left');
  if (frontIsLeft) {
    drawRight();
    drawLeft();
  } else {
    drawLeft();
    drawRight();
  }

  if (chargeOrb) drawChargeOrb(ctx, chargeOrb);
  if (beam) drawBeamEffect(ctx, beam);
  if (slash) drawSlashEffect(ctx, slash.cx, slash.cy, slash.p, slash.crit);
  if (shockwave) drawSmashShockwave(ctx, shockwave);
  if (parryFx) drawParryEffect(ctx, parryFx);
  if (iaiFx) drawIaiEffect(ctx, iaiFx);

  // Pooled combat & typing sparks
  for (let i = 0; i < sparks.length; i++) {
    const s = sparks[i];
    if (!s.alive) continue;
    ctx.globalAlpha = Math.max(0, s.life / s.maxLife);
    ctx.fillStyle = s.color;
    ctx.fillRect(Math.round(s.x), Math.round(s.y), s.size, s.size);
  }
  ctx.globalAlpha = 1;

  // Floating combat popup (-1 / CRIT! -2 / CLASH! / KO!)
  if (floatingText) {
    drawPixelText(ctx, floatingText.text, floatingText.cx, floatingText.y, floatingText.color);
  }
  for (const hp of healPopups) {
    const p = Math.min(1, Math.max(0, (hp.t || 0) / (hp.duration || 0.9)));
    const hcx = (hp.side === 'left' ? LEFT_BASE_X : RIGHT_BASE_X) + 16;
    drawPixelText(ctx, '+1', hcx, STAGE_Y - 18 - p * 14, '#6ad476');
  }

  // Pixel-art Katana parry QTE telegraph & draining window bar (fillRect only)
  if (qteOverlay) {
    ctx.fillStyle = 'rgba(10, 14, 28, 0.28)';
    ctx.fillRect(0, 0, W, H);
    const gx = Math.round(qteOverlay.guardX);
    const gy = STAGE_Y + 10;
    const r = qteOverlay.pulse ? 13 : 10;
    ctx.fillStyle = qteOverlay.pulse ? '#ffffff' : '#7cf7ff';
    ctx.fillRect(gx - r, gy - r, r * 2, 2);
    ctx.fillRect(gx - r, gy + r - 2, r * 2, 2);
    ctx.fillRect(gx - r, gy - r, 2, r * 2);
    ctx.fillRect(gx + r - 2, gy - r, 2, r * 2);
    drawPixelText(ctx, '!', gx, gy - r - 12, '#7cf7ff');
    const barW = 88;
    const barX = Math.round((W - barW) / 2);
    const barY = Math.max(8, STAGE_Y - 26);
    ctx.fillStyle = 'rgba(15, 22, 36, 0.9)';
    ctx.fillRect(barX - 2, barY - 2, barW + 4, 10);
    ctx.fillStyle = qteOverlay.isDefender ? '#7cf7ff' : '#ffd166';
    ctx.fillRect(barX, barY, Math.round(barW * qteOverlay.rem), 6);
  }

  ctx.restore();
}

export function createDuelArena(canvas, hud = {}) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  let youId = null;
  let racing = false;
  let round = 1;
  let maxChars = 60;
  let spellMaxChars = 0;
  let leftFighter = null;
  let rightFighter = null;
  let localChars = 0;
  let localOrbs = [];
  let localBounce = 0;
  let action = null;
  let qte = null;
  const healPopups = [];

  let animTime = 0;
  let rafId = null;
  let lastFrameMs = 0;
  let active = false;
  let lastHudKey = '';

  const sparks = Array.from({ length: MAX_SPARKS }, () => ({
    alive: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 0.4,
    color: '#ffe066',
    size: 2,
  }));

  function spawnSpark(x, y, vx, vy, color, maxLife = 0.42, size = 2) {
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = sparks[i];
      if (!s.alive) {
        s.alive = true;
        s.x = x;
        s.y = y;
        s.vx = vx;
        s.vy = vy;
        s.life = maxLife;
        s.maxLife = maxLife;
        s.color = color;
        s.size = size;
        return;
      }
    }
  }

  function renderHpPips(container, hp, maxHp, prevHp) {
    if (!container) return;
    const total = Math.max(1, maxHp || DEFAULT_MAX_HP);
    if (container.childElementCount !== total) {
      container.replaceChildren();
      for (let i = 0; i < total; i++) {
        const pip = document.createElement('span');
        pip.className = 'duel-hp-pip';
        container.appendChild(pip);
      }
    }
    const lowThresh = Math.max(1, Math.floor(total * 0.4));
    for (let i = 0; i < total; i++) {
      const pip = container.children[i];
      const filled = i < hp;
      const justLost = !filled && prevHp != null && i < prevHp;
      pip.classList.toggle('filled', filled);
      pip.classList.toggle('low', filled && hp <= lowThresh);
      pip.classList.toggle('lost', justLost);
    }
  }

  function fighterMaxChars(f) {
    if (f && f.weapon === 'staff' && spellMaxChars > 0) return spellMaxChars;
    return Math.max(1, maxChars);
  }

  function renderStatusHtml(f) {
    if (!f) return '';
    const w = sanitizeWeapon(f.weapon);
    let html = `<span class="duel-weapon-tag">${weaponLabel(w)}</span>`;
    if (w === 'katana' && f.iai_armed) {
      html += ' <span class="duel-status-pill is-iai">IAI READY</span>';
    } else if (w === 'hammer' && f.hammer_streak > 0) {
      const label = f.hammer_streak >= 3 ? 'MAX' : `×${f.hammer_streak}`;
      html += ` <span class="duel-status-pill is-hammer">${label}</span>`;
    } else if (w === 'staff' && (f.orbs?.length || 0) >= 4) {
      html += ' <span class="duel-status-pill is-surge">SURGE READY</span>';
    }
    if ((f.shield || 0) > 0) {
      html += ' <span class="duel-status-pill is-shield">SHIELD</span>';
    }
    return html;
  }

  function syncHud(force = false) {
    const l = leftFighter;
    const r = rightFighter;
    const lIsYou = Boolean(l && youId && l.id === youId);
    const lChars = lIsYou ? Math.max(l?.chars || 0, localChars) : (l?.chars || 0);
    const lProg = Math.min(100, Math.round((lChars / fighterMaxChars(l)) * 100));
    const rProg = Math.min(100, Math.round(((r?.chars || 0) / fighterMaxChars(r)) * 100));
    const lMax = l?.max_hp || DEFAULT_MAX_HP;
    const rMax = r?.max_hp || DEFAULT_MAX_HP;
    const lOrbs = (l?.orbs || []).join(',');
    const rOrbs = (r?.orbs || []).join(',');
    const key = `${round}|${lIsYou}|${l?.name}:${l?.hp}:${l?.prevHp}:${l?.weapon}:${l?.iai_armed}:${l?.hammer_streak}:${lOrbs}:${l?.shield || 0}:${lProg}|${r?.name}:${r?.hp}:${r?.prevHp}:${r?.weapon}:${r?.iai_armed}:${r?.hammer_streak}:${rOrbs}:${r?.shield || 0}:${rProg}`;
    if (!force && key === lastHudKey) return;
    lastHudKey = key;

    if (hud.roundBadgeEl) {
      hud.roundBadgeEl.textContent = `ROUND ${Math.max(1, round)}`;
    }
    if (hud.leftNameEl) hud.leftNameEl.textContent = l ? (lIsYou ? `▸ ${l.name}` : l.name) : 'you';
    if (hud.leftHpEl) hud.leftHpEl.textContent = l ? `${l.hp}/${lMax} HP` : `${DEFAULT_MAX_HP}/${DEFAULT_MAX_HP} HP`;
    if (hud.leftHpBarEl) renderHpPips(hud.leftHpBarEl, l?.hp ?? DEFAULT_MAX_HP, lMax, l?.prevHp);
    if (hud.leftProgEl) hud.leftProgEl.style.width = `${lProg}%`;
    if (hud.leftStatusEl) hud.leftStatusEl.innerHTML = renderStatusHtml(l);

    if (hud.rightNameEl) hud.rightNameEl.textContent = r ? r.name : 'waiting...';
    if (hud.rightHpEl) hud.rightHpEl.textContent = r ? `${r.hp}/${rMax} HP` : `${DEFAULT_MAX_HP}/${DEFAULT_MAX_HP} HP`;
    if (hud.rightHpBarEl) renderHpPips(hud.rightHpBarEl, r?.hp ?? DEFAULT_MAX_HP, rMax, r?.prevHp);
    if (hud.rightProgEl) hud.rightProgEl.style.width = `${rProg}%`;
    if (hud.rightStatusEl) hud.rightStatusEl.innerHTML = renderStatusHtml(r);
  }

  function setState({ racers = [], youId: me, racing: isRacing, round: rnd, maxChars: mc, spellMaxChars: smc }) {
    youId = me ?? youId;
    racing = Boolean(isRacing);
    if (rnd != null && rnd > 0) round = rnd;
    if (mc != null && mc > 0) maxChars = mc;
    if (smc != null) spellMaxChars = smc > 0 ? smc : 0;

    const mine = racers.find((f) => f.id === youId) || racers[0] || null;
    const opp = racers.find((f) => f.id !== (mine?.id ?? '')) || null;

    if (mine) {
      const prevHp = leftFighter && leftFighter.id === mine.id ? leftFighter.prevHp : mine.hp;
      leftFighter = { ...mine, orbs: normalizeOrbs(mine.orbs), shield: mine.shield || 0, prevHp: prevHp ?? mine.hp };
    } else {
      leftFighter = null;
    }

    if (opp) {
      const prevHp = rightFighter && rightFighter.id === opp.id ? rightFighter.prevHp : opp.hp;
      rightFighter = { ...opp, orbs: normalizeOrbs(opp.orbs), shield: opp.shield || 0, prevHp: prevHp ?? opp.hp };
    } else {
      rightFighter = null;
    }

    if (!racing) {
      localChars = 0;
      localOrbs = [];
    }
    syncHud();
  }

  function applyTick(tickRacers = []) {
    for (const tr of tickRacers) {
      if (leftFighter && leftFighter.id === tr.id) {
        leftFighter.chars = tr.chars;
        leftFighter.wpm = tr.wpm;
      } else if (rightFighter && rightFighter.id === tr.id) {
        rightFighter.chars = tr.chars;
        rightFighter.wpm = tr.wpm;
      }
    }
    syncHud();
  }

  function setLocalProgress({ trackChars }) {
    localChars = trackChars || 0;
    syncHud();
  }

  function setLocalOrbs(orbs) {
    localOrbs = normalizeOrbs(orbs);
  }

  function hit() {
    localBounce = 1;
    const cat = getCat(leftFighter?.cat_id || 'mochi');
    const col = cat.trail[Math.floor(Math.random() * cat.trail.length)] || '#ffe066';
    spawnSpark(LEFT_BASE_X + 28, STAGE_Y + 8 + Math.random() * 12, 24 + Math.random() * 24, -18 - Math.random() * 14, col, 0.28, 2);
  }

  function burstTFor(k) {
    return k === 'beam' ? 0.28 : k === 'parry' ? 0.36 : k === 'iai' ? 0.44 : k === 'smash' ? 0.38 : 0.34;
  }

  function syncQteBanner() {
    if (!qte || !hud.bannerEl) return;
    const inWindow = qte.t * 1000 >= qte.delayMs;
    hud.bannerEl.textContent = qte.isDefender
      ? (inWindow ? '! PRESS SPACE !' : 'GET READY…')
      : `⚔ ${qte.defenderName} PARRYING…`;
    hud.bannerEl.classList.remove('is-crit', 'is-ko');
    hud.bannerEl.classList.toggle('is-parry-qte', qte.isDefender && inWindow);
    hud.bannerEl.hidden = false;
  }

  function triggerParryQte(msg) {
    const attackerSide = leftFighter && msg.attacker_id === leftFighter.id ? 'left' : 'right';
    const defFighter = (leftFighter && msg.defender_id === leftFighter.id)
      ? leftFighter
      : (rightFighter && msg.defender_id === rightFighter.id ? rightFighter : null);
    action = null;
    qte = {
      attackerSide,
      attackerWeapon: msg.attacker_weapon ? sanitizeWeapon(msg.attacker_weapon) : 'sword',
      litElements: Array.isArray(msg.lit_elements) ? msg.lit_elements : [],
      delayMs: Math.max(1, Number(msg.delay_ms) || 800),
      windowMs: Math.max(1, Number(msg.window_ms) || 500),
      isDefender: Boolean(youId && msg.defender_id === youId),
      defenderName: defFighter ? defFighter.name : 'defender',
      t: 0,
    };
    syncQteBanner();
  }

  function clearParryQte() {
    qte = null;
    if (hud.bannerEl) {
      hud.bannerEl.classList.remove('is-parry-qte');
    }
  }

  function triggerRoundResult(msg) {
    const fromQte = Boolean(qte);
    clearParryQte();
    localOrbs = [];
    // Capture previous HP before updating so lost pips flash crisply
    if (leftFighter) leftFighter.prevHp = leftFighter.hp;
    if (rightFighter) rightFighter.prevHp = rightFighter.hp;
    for (const f of msg.fighters || []) {
      const patch = {
        hp: f.hp,
        max_hp: f.max_hp || DEFAULT_MAX_HP,
        weapon: f.weapon ? sanitizeWeapon(f.weapon) : undefined,
        iai_armed: Boolean(f.iai_armed),
        hammer_streak: f.hammer_streak || 0,
        orbs: normalizeOrbs(f.orbs),
        shield: f.shield || 0,
      };
      const isLeft = Boolean(leftFighter && leftFighter.id === f.id);
      const isRight = Boolean(rightFighter && rightFighter.id === f.id);
      if (isLeft) {
        Object.assign(leftFighter, patch, { weapon: patch.weapon || leftFighter.weapon });
      }
      if (isRight) {
        Object.assign(rightFighter, patch, { weapon: patch.weapon || rightFighter.weapon });
      }
      if (f.healed && (isLeft || isRight)) {
        healPopups.push({ side: isLeft ? 'left' : 'right', t: 0, duration: 0.9 });
        const hx = (isLeft ? LEFT_BASE_X : RIGHT_BASE_X) + 16;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          spawnSpark(hx, STAGE_Y + 6, Math.cos(a) * 28, Math.sin(a) * 20 - 30, i % 2 === 0 ? '#6ad476' : '#e3ffda', 0.5, 2);
        }
      }
    }

    const attackKind = msg.attack_kind || (!msg.winner_id || (!msg.damage && !msg.parried) ? 'clash' : 'slash');
    if (attackKind === 'clash') {
      action = { type: 'clash', attackKind: 'clash', attackerSide: null, damage: 0, crit: false, ko: false, shieldBlocked: false, t: 0 };
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        spawnSpark(W / 2, STAGE_Y + 12, Math.cos(a) * 55, Math.sin(a) * 40 - 10, '#9ee8ff', 0.45, 2);
      }
    } else {
      const attackerSide = leftFighter && msg.winner_id === leftFighter.id ? 'left' : 'right';
      action = {
        type: 'hit',
        attackKind,
        attackerSide,
        attackerWeapon: msg.attacker_weapon ? sanitizeWeapon(msg.attacker_weapon) : 'sword',
        defenderWeapon: msg.defender_weapon ? sanitizeWeapon(msg.defender_weapon) : 'sword',
        damage: msg.damage || 0,
        crit: Boolean(msg.crit),
        parried: Boolean(msg.parried),
        shieldBlocked: Boolean(msg.shield_blocked),
        amplified: Boolean(msg.amplified),
        litElements: Array.isArray(msg.lit_elements) ? msg.lit_elements : [],
        ko: Boolean(msg.ko),
        t: fromQte ? burstTFor(attackKind) : 0,
        burstDone: false,
      };
    }

    if (hud.bannerEl) {
      const winner = (msg.fighters || []).find((f) => f.id === msg.winner_id);
      const loser = (msg.fighters || []).find((f) => f.id === msg.loser_id);
      const wName = winner ? winner.name : 'winner';
      const dName = loser ? loser.name : 'defender';
      const koTag = msg.ko ? ' · KO!' : '';
      let text;
      if (attackKind === 'clash') {
        text = `ROUND ${msg.round}: CLASH! 0 DMG`;
      } else if (attackKind === 'parry') {
        text = `PARRY! ${dName} blocked · IAI ARMED!`;
      } else if (attackKind === 'iai') {
        text = `IAI SLASH! ${wName} deals ${msg.damage} dmg${koTag}`;
      } else if (attackKind === 'beam') {
        const k = Array.isArray(msg.lit_elements) ? msg.lit_elements.length : 0;
        text = msg.amplified
          ? `ELEMENTAL SURGE (4/4)! ${wName} deals ${msg.damage} dmg${koTag}`
          : `BEAM (${k}/4)! ${wName} deals ${msg.damage} dmg${koTag}`;
      } else if (attackKind === 'smash') {
        text = msg.shield_blocked
          ? `SMASH! ${wName} deals ${msg.damage} dmg${koTag}`
          : `SMASH ×${msg.damage}! ${wName} deals ${msg.damage} dmg${koTag}`;
      } else {
        const critTag = msg.crit ? 'CRIT! 100% ACC · ' : '';
        text = `${critTag}${wName} deals ${msg.damage} dmg${koTag}`;
      }
      if (msg.parry_missed) {
        text = `MISSED PARRY! · ${text}`;
      }
      if (msg.shield_blocked) {
        text += ' · SHIELD';
      }
      for (const f of msg.fighters || []) {
        if (f.healed) text += ` · ${f.name} +1 HP`;
      }
      const big = Boolean(msg.crit || msg.amplified || attackKind === 'iai' || attackKind === 'parry');
      hud.bannerEl.textContent = text;
      hud.bannerEl.classList.remove('is-parry-qte');
      hud.bannerEl.classList.toggle('is-crit', big);
      hud.bannerEl.classList.toggle('is-ko', Boolean(msg.ko));
      hud.bannerEl.hidden = false;
    }

    syncHud(true);
  }

  function clearBanner() {
    qte = null;
    if (hud.bannerEl) {
      hud.bannerEl.hidden = true;
      hud.bannerEl.classList.remove('is-crit', 'is-ko', 'is-parry-qte');
    }
    if (leftFighter) leftFighter.prevHp = leftFighter.hp;
    if (rightFighter) rightFighter.prevHp = rightFighter.hp;
    syncHud();
  }

  function reset() {
    localChars = 0;
    localOrbs = [];
    localBounce = 0;
    spellMaxChars = 0;
    action = null;
    healPopups.length = 0;
    lastHudKey = '';
    for (const s of sparks) s.alive = false;
    clearBanner();
  }

  function renderFrame(dt) {
    animTime += dt;
    if (localBounce > 0) localBounce = Math.max(0, localBounce - dt * 7);

    if (qte) {
      qte.t += dt;
      syncQteBanner();
    }

    if (action) {
      action.t += dt;
      const k = action.attackKind || 'slash';
      const burstT = burstTFor(k);
      if (action.type === 'hit' && !action.burstDone && action.t >= burstT) {
        action.burstDone = true;
        const hitX = (action.attackerSide === 'left' ? RIGHT_BASE_X : LEFT_BASE_X) + (k === 'parry' ? (action.attackerSide === 'left' ? 4 : 28) : 16);
        const heavy = action.crit || action.amplified || k === 'iai' || k === 'parry' || (k === 'smash' && action.damage >= 3);
        const count = heavy ? 18 : 10;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + Math.random() * 0.25;
          const speed = (heavy ? 70 : 46) + Math.random() * 34;
          let color;
          if (k === 'parry' || k === 'iai') color = i % 2 === 0 ? '#7cf7ff' : '#ffffff';
          else if (k === 'beam') color = action.amplified ? ['#ff5d3a', '#2cb8ff', '#45b854', '#f0b429'][i % 4] : '#d2a8ff';
          else if (k === 'smash') color = i % 2 === 0 ? '#ff9f1c' : '#ffe6a7';
          else color = action.crit ? (i % 2 === 0 ? '#ffe05c' : '#fff8d6') : (i % 2 === 0 ? '#ff6b7a' : '#fff4e0');
          spawnSpark(hitX, STAGE_Y + 12, Math.cos(a) * speed, Math.sin(a) * speed - 18, color, 0.48, heavy ? 3 : 2);
        }
        if (action.shieldBlocked) {
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            spawnSpark(hitX, STAGE_Y + 12, Math.cos(a) * 52, Math.sin(a) * 44 - 22, i % 2 === 0 ? '#7cf7ff' : '#2cb8ff', 0.45, 2);
          }
        }
      }
      if (action.t >= 2.25 && !action.ko) {
        action = null;
      }
    }

    for (let i = healPopups.length - 1; i >= 0; i--) {
      healPopups[i].t += dt;
      if (healPopups[i].t >= healPopups[i].duration) healPopups.splice(i, 1);
    }

    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = sparks[i];
      if (!s.alive) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.alive = false;
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 85 * dt;
    }

    const lIsYou = Boolean(leftFighter && youId && leftFighter.id === youId);
    const lProg = Math.min(1, (lIsYou ? Math.max(leftFighter?.chars || 0, localChars) : (leftFighter?.chars || 0)) / fighterMaxChars(leftFighter));
    const rProg = Math.min(1, (rightFighter?.chars || 0) / fighterMaxChars(rightFighter));

    drawDuelFrame(ctx, {
      animTime,
      left: leftFighter,
      right: rightFighter,
      racing,
      leftBounce: localBounce,
      leftProgress: lProg,
      rightProgress: rProg,
      action,
      qte,
      sparks,
      leftLiveOrbs: racing && lIsYou ? localOrbs : [],
      healPopups,
    });
  }

  function loop(nowMs) {
    if (!active || document.hidden) {
      rafId = null;
      return;
    }
    const dt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 0.016;
    lastFrameMs = nowMs;
    renderFrame(dt);
    rafId = requestAnimationFrame(loop);
  }

  function start() {
    active = true;
    if (rafId === null && !document.hidden) {
      lastFrameMs = 0;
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

  document.addEventListener('visibilitychange', () => {
    if (active && !document.hidden && rafId === null) {
      lastFrameMs = 0;
      rafId = requestAnimationFrame(loop);
    }
  });

  return {
    start,
    stop,
    setState,
    applyTick,
    setLocalProgress,
    setLocalOrbs,
    hit,
    triggerParryQte,
    clearParryQte,
    triggerRoundResult,
    clearBanner,
    reset,
  };
}
