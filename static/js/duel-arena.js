import { drawCat, getCat, poseFrameCount } from './cat-sprites.js';
import { createFrameLoop } from './frame-loop.js';
import { drawWeapon } from './weapons.js';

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
  ctx.fillStyle = '#1b1530';
  ctx.fillRect(0, 0, W, 24);
  ctx.fillStyle = '#311d42';
  ctx.fillRect(0, 24, W, 20);
  ctx.fillStyle = '#5a2b4a';
  ctx.fillRect(0, 44, W, 18);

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

  ctx.fillStyle = '#241736';
  ctx.fillRect(0, 48, 88, 14);
  ctx.fillRect(272, 48, 88, 14);
  ctx.fillRect(0, 44, 72, 4);
  ctx.fillRect(288, 44, 72, 4);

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
    ctx.fillStyle = 'rgba(255, 204, 98, 0.14)';
    ctx.fillRect(cx - 3, 18, 15, 16);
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

  ctx.fillStyle = '#7e523a';
  ctx.fillRect(54, 82, W - 108, 34);
  ctx.fillStyle = '#996747';
  ctx.fillRect(54, 82, W - 108, 2);
  ctx.fillRect(54, 114, W - 108, 2);
  ctx.fillRect(54, 82, 2, 34);
  ctx.fillRect(W - 56, 82, 2, 34);
  ctx.fillStyle = '#8b5c41';
  ctx.fillRect(Math.floor(W / 2) - 1, 84, 2, 30);
}

function drawScaledCat(ctx, { pose, frame, cat, x, y, flipX, outfit, hitTint = null, friendship = null }) {
  ctx.save();
  if (hitTint === 'blink') ctx.globalAlpha = 0.45;
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(CAT_SCALE, CAT_SCALE);
  drawCat(ctx, { pose, frame, cat, x: 0, y: 0, flipX, outfit, friendship });
  ctx.restore();
}

function drawSlashEffect(ctx, cx, cy, progress, crit) {
  const r = Math.round(6 + progress * (crit ? 22 : 14));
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
    const ring = Math.round(10 + progress * 24);
    ctx.fillStyle = '#ffcf48';
    ctx.fillRect(Math.round(cx - ring), Math.round(cy - 1), 6, 3);
    ctx.fillRect(Math.round(cx + ring - 6), Math.round(cy - 1), 6, 3);
    ctx.fillRect(Math.round(cx - 1), Math.round(cy - ring), 3, 6);
    ctx.fillRect(Math.round(cx - 1), Math.round(cy + ring - 6), 3, 6);
  }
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

export function drawDuelFrame(ctx, state) {
  const {
    animTime = 0,
    left = null,
    right = null,
    lIsYou = false,
    racing = false,
    leftBounce = 0,
    leftProgress = 0,
    rightProgress = 0,
    action = null, // { type: 'hit'|'clash', attackKind: 'slash'|'clash', attackerSide, damage, crit, ko, t }
    sparks = [],
  } = state;

  const kind = action ? (action.attackKind || (action.type === 'clash' ? 'clash' : 'slash')) : null;

  let shakeX = 0;
  let shakeY = 0;
  if (action && action.t >= 0.32 && action.t <= 0.66) {
    const decay = 1 - (action.t - 0.32) / 0.34;
    const mag = kind === 'clash' ? 2 : action.crit ? 5 : 3;
    shakeX = Math.round(Math.sin(action.t * 85) * mag * decay);
    shakeY = Math.round(Math.cos(action.t * 72) * (mag * 0.6) * decay);
  }

  ctx.save();
  ctx.translate(shakeX, shakeY);
  drawDojoBackdrop(ctx, animTime);

  const leftCat = getCat(left?.cat_id || 'mochi');
  const rightCat = getCat(right?.cat_id || 'midnight');

  let lx = LEFT_BASE_X + (racing ? Math.round(Math.min(1, leftProgress) * 18) : 0);
  let ly = STAGE_Y - Math.round(leftBounce * 3);
  let rx = RIGHT_BASE_X - (racing ? Math.round(Math.min(1, rightProgress) * 18) : 0);
  let ry = STAGE_Y;
  let lWeaponAngle = 0;
  let rWeaponAngle = 0;

  let lPose = racing && leftBounce > 0.05 ? 'run' : 'idle';
  let rPose = racing && rightProgress > 0.02 ? 'run' : 'idle';
  let lFlash = null;
  let rFlash = null;
  let trailBanner = null;
  let slash = null;
  let floatingText = null;
  let lKo = Boolean(left && left.hp <= 0 && (!action || action.t >= 0.35));
  let rKo = Boolean(right && right.hp <= 0 && (!action || action.t >= 0.35));

  const setSide = (isLeft, patch) => {
    if (isLeft) {
      if (patch.x !== undefined) lx = patch.x;
      if (patch.y !== undefined) ly = patch.y;
      if (patch.pose !== undefined) lPose = patch.pose;
      if (patch.flash !== undefined) lFlash = patch.flash;
      if (patch.angle !== undefined) lWeaponAngle = patch.angle;
    } else {
      if (patch.x !== undefined) rx = patch.x;
      if (patch.y !== undefined) ry = patch.y;
      if (patch.pose !== undefined) rPose = patch.pose;
      if (patch.flash !== undefined) rFlash = patch.flash;
      if (patch.angle !== undefined) rWeaponAngle = patch.angle;
    }
  };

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
        const blink = Math.floor(t * 28) % 2 === 0;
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
        floatingText = {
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
      friendship: lIsYou ? null : false,
    });
    if (!lKo) {
      drawWeapon(ctx, 'sword', {
        x: lx + 24,
        y: ly + 13 + (action ? 0 : idleBob),
        flipX: false,
        scale: 1,
        angle: lWeaponAngle,
        animTime,
      });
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
      friendship: false,
    });
    if (!rKo) {
      drawWeapon(ctx, 'sword', {
        x: rx + 8,
        y: ry + 13 + (action ? 0 : -idleBob),
        flipX: true,
        scale: 1,
        angle: rWeaponAngle,
        animTime,
      });
    } else {
      drawDizzyStars(ctx, rx + 16, ry - 2, animTime);
    }
  };

  if (action && action.attackerSide === 'left') {
    drawRight();
    drawLeft();
  } else {
    drawLeft();
    drawRight();
  }

  if (slash) drawSlashEffect(ctx, slash.cx, slash.cy, slash.p, slash.crit);

  for (let i = 0; i < sparks.length; i++) {
    const s = sparks[i];
    if (!s.alive) continue;
    ctx.globalAlpha = Math.max(0, s.life / s.maxLife);
    ctx.fillStyle = s.color;
    ctx.fillRect(Math.round(s.x), Math.round(s.y), s.size, s.size);
  }
  ctx.globalAlpha = 1;

  if (floatingText) {
    drawPixelText(ctx, floatingText.text, floatingText.cx, floatingText.y, floatingText.color);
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
  let leftFighter = null;
  let rightFighter = null;
  let localChars = 0;
  let localBounce = 0;
  let action = null;

  let animTime = 0;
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

  function syncHud(force = false) {
    const l = leftFighter;
    const r = rightFighter;
    const lIsYou = Boolean(l && youId && l.id === youId);
    const lChars = lIsYou ? Math.max(l?.chars || 0, localChars) : (l?.chars || 0);
    const cap = Math.max(1, maxChars);
    const lProg = Math.min(100, Math.round((lChars / cap) * 100));
    const rProg = Math.min(100, Math.round(((r?.chars || 0) / cap) * 100));
    const lMax = l?.max_hp || DEFAULT_MAX_HP;
    const rMax = r?.max_hp || DEFAULT_MAX_HP;
    const key = `${round}|${lIsYou}|${l?.name}:${l?.hp}:${l?.prevHp}:${lProg}|${r?.name}:${r?.hp}:${r?.prevHp}:${rProg}`;
    if (!force && key === lastHudKey) return;
    lastHudKey = key;

    if (hud.roundBadgeEl) hud.roundBadgeEl.textContent = `ROUND ${Math.max(1, round)}`;
    if (hud.leftNameEl) hud.leftNameEl.textContent = l ? (lIsYou ? `▸ ${l.name}` : l.name) : 'you';
    if (hud.leftHpEl) hud.leftHpEl.textContent = l ? `${l.hp}/${lMax} HP` : `${DEFAULT_MAX_HP}/${DEFAULT_MAX_HP} HP`;
    if (hud.leftHpBarEl) renderHpPips(hud.leftHpBarEl, l?.hp ?? DEFAULT_MAX_HP, lMax, l?.prevHp);
    if (hud.leftProgEl) hud.leftProgEl.style.width = `${lProg}%`;
    if (hud.leftStatusEl) hud.leftStatusEl.innerHTML = '';

    if (hud.rightNameEl) hud.rightNameEl.textContent = r ? r.name : 'waiting...';
    if (hud.rightHpEl) hud.rightHpEl.textContent = r ? `${r.hp}/${rMax} HP` : `${DEFAULT_MAX_HP}/${DEFAULT_MAX_HP} HP`;
    if (hud.rightHpBarEl) renderHpPips(hud.rightHpBarEl, r?.hp ?? DEFAULT_MAX_HP, rMax, r?.prevHp);
    if (hud.rightProgEl) hud.rightProgEl.style.width = `${rProg}%`;
    if (hud.rightStatusEl) hud.rightStatusEl.innerHTML = '';
  }

  function setState({ racers = [], youId: me, racing: isRacing, round: rnd, maxChars: mc }) {
    youId = me ?? youId;
    racing = Boolean(isRacing);
    if (rnd != null && rnd > 0) round = rnd;
    if (mc != null && mc > 0) maxChars = mc;

    const mine = racers.find((f) => f.id === youId) || racers[0] || null;
    const opp = racers.find((f) => f.id !== (mine?.id ?? '')) || null;

    if (mine) {
      const prevHp = leftFighter && leftFighter.id === mine.id ? leftFighter.prevHp : mine.hp;
      leftFighter = { ...mine, prevHp: prevHp ?? mine.hp };
    } else {
      leftFighter = null;
    }

    if (opp) {
      const prevHp = rightFighter && rightFighter.id === opp.id ? rightFighter.prevHp : opp.hp;
      rightFighter = { ...opp, prevHp: prevHp ?? opp.hp };
    } else {
      rightFighter = null;
    }

    if (!racing) localChars = 0;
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

  function hit() {
    localBounce = 1;
    const cat = getCat(leftFighter?.cat_id || 'mochi');
    const col = cat.trail[Math.floor(Math.random() * cat.trail.length)] || '#ffe066';
    spawnSpark(LEFT_BASE_X + 28, STAGE_Y + 8 + Math.random() * 12, 24 + Math.random() * 24, -18 - Math.random() * 14, col, 0.28, 2);
  }

  function triggerRoundResult(msg) {
    if (leftFighter) leftFighter.prevHp = leftFighter.hp;
    if (rightFighter) rightFighter.prevHp = rightFighter.hp;
    for (const f of msg.fighters || []) {
      const patch = { hp: f.hp, max_hp: f.max_hp || DEFAULT_MAX_HP };
      if (leftFighter && leftFighter.id === f.id) Object.assign(leftFighter, patch);
      if (rightFighter && rightFighter.id === f.id) Object.assign(rightFighter, patch);
    }

    const attackKind = msg.attack_kind || (!msg.winner_id || !msg.damage ? 'clash' : 'slash');
    if (attackKind === 'clash') {
      action = { type: 'clash', attackKind: 'clash', attackerSide: null, damage: 0, crit: false, ko: false, t: 0 };
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        spawnSpark(W / 2, STAGE_Y + 12, Math.cos(a) * 55, Math.sin(a) * 40 - 10, '#9ee8ff', 0.45, 2);
      }
    } else {
      const attackerSide = leftFighter && msg.winner_id === leftFighter.id ? 'left' : 'right';
      action = {
        type: 'hit',
        attackKind: 'slash',
        attackerSide,
        damage: msg.damage || 1,
        crit: Boolean(msg.crit),
        ko: Boolean(msg.ko),
        t: 0,
        burstDone: false,
      };
    }

    if (hud.bannerEl) {
      const winner = (msg.fighters || []).find((f) => f.id === msg.winner_id);
      const wName = winner ? winner.name : 'winner';
      const koTag = msg.ko ? ' · KO!' : '';
      let text;
      if (attackKind === 'clash') {
        text = `ROUND ${msg.round}: CLASH! 0 DMG`;
      } else {
        const critTag = msg.crit ? 'CRIT! 100% ACC · ' : '';
        text = `${critTag}${wName} deals ${msg.damage} dmg${koTag}`;
      }
      hud.bannerEl.textContent = text;
      hud.bannerEl.classList.toggle('is-crit', Boolean(msg.crit));
      hud.bannerEl.classList.toggle('is-ko', Boolean(msg.ko));
      hud.bannerEl.hidden = false;
    }

    syncHud(true);
  }

  function clearBanner() {
    if (hud.bannerEl) {
      hud.bannerEl.hidden = true;
      hud.bannerEl.classList.remove('is-crit', 'is-ko');
    }
    if (leftFighter) leftFighter.prevHp = leftFighter.hp;
    if (rightFighter) rightFighter.prevHp = rightFighter.hp;
    syncHud();
  }

  function reset() {
    localChars = 0;
    localBounce = 0;
    action = null;
    lastHudKey = '';
    for (const s of sparks) s.alive = false;
    clearBanner();
  }

  function renderFrame(dt) {
    animTime += dt;
    if (localBounce > 0) localBounce = Math.max(0, localBounce - dt * 7);

    if (action) {
      action.t += dt;
      if (action.type === 'hit' && !action.burstDone && action.t >= 0.34) {
        action.burstDone = true;
        const hitX = (action.attackerSide === 'left' ? RIGHT_BASE_X : LEFT_BASE_X) + 16;
        const heavy = Boolean(action.crit);
        const count = heavy ? 18 : 10;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + Math.random() * 0.25;
          const speed = (heavy ? 70 : 46) + Math.random() * 34;
          const color = heavy
            ? (i % 2 === 0 ? '#ffe05c' : '#fff8d6')
            : (i % 2 === 0 ? '#ff6b7a' : '#fff4e0');
          spawnSpark(hitX, STAGE_Y + 12, Math.cos(a) * speed, Math.sin(a) * speed - 18, color, 0.48, heavy ? 3 : 2);
        }
      }
      if (action.t >= 2.25 && !action.ko) {
        action = null;
      }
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
    const cap = Math.max(1, maxChars);
    const lProg = Math.min(1, (lIsYou ? Math.max(leftFighter?.chars || 0, localChars) : (leftFighter?.chars || 0)) / cap);
    const rProg = Math.min(1, (rightFighter?.chars || 0) / cap);

    drawDuelFrame(ctx, {
      animTime,
      left: leftFighter,
      right: rightFighter,
      lIsYou,
      racing,
      leftBounce: localBounce,
      leftProgress: lProg,
      rightProgress: rProg,
      action,
      sparks,
    });
  }

  const frameLoop = createFrameLoop(renderFrame);

  return {
    start: frameLoop.start,
    stop: frameLoop.stop,
    setState,
    applyTick,
    setLocalProgress,
    hit,
    triggerRoundResult,
    clearBanner,
    reset,
  };
}
