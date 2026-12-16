import { drawCat, getCat, poseFrameCount, SPRITE_H, SPRITE_W } from './cat-sprites.js';

const W = 360;
const H = 128;
const LEFT_BASE_X = 76;
const RIGHT_BASE_X = 252;
const STAGE_Y = 82;
const CAT_SCALE = 2;
const MAX_SPARKS = 40;

// Tiny 3x5 pixel bitmap glyphs for razor-sharp floating combat text (-1, -2, CRIT!, CLASH, KO!)
const PIXEL_FONT = {
  '-': ['...', '...', '111', '...', '...'],
  '0': ['111', '1.1', '1.1', '1.1', '111'],
  '1': ['.1.', '11.', '.1.', '.1.', '111'],
  '2': ['111', '..1', '111', '1..', '111'],
  '!': ['1', '1', '1', '.', '1'],
  'C': ['111', '1..', '1..', '1..', '111'],
  'R': ['11.', '1.1', '11.', '1.1', '1.1'],
  'I': ['111', '.1.', '.1.', '.1.', '111'],
  'T': ['111', '.1.', '.1.', '.1.', '.1.'],
  'K': ['1.1', '1.1', '11.', '1.1', '1.1'],
  'O': ['111', '1.1', '1.1', '1.1', '111'],
  'L': ['1..', '1..', '1..', '1..', '111'],
  'A': ['.1.', '1.1', '111', '1.1', '1.1'],
  'S': ['111', '1..', '111', '..1', '111'],
  'H': ['1.1', '1.1', '111', '1.1', '1.1'],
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
    action = null, // { type: 'hit'|'clash', attackerSide: 'left'|'right'|null, damage, crit, ko, t }
    sparks = [],
  } = state;

  // Screen shake on impact
  let shakeX = 0;
  let shakeY = 0;
  if (action && action.t >= 0.32 && action.t <= 0.66) {
    const decay = 1 - (action.t - 0.32) / 0.34;
    const mag = action.crit ? 5 : action.type === 'clash' ? 2 : 3;
    shakeX = Math.round(Math.sin(action.t * 85) * mag * decay);
    shakeY = Math.round(Math.cos(action.t * 72) * (mag * 0.6) * decay);
  }

  ctx.save();
  ctx.translate(shakeX, shakeY);
  drawDojoBackdrop(ctx, animTime);

  const leftCat = getCat(left?.cat_id || 'mochi');
  const rightCat = getCat(right?.cat_id || 'midnight');

  // Subtle lean-in as each fighter types through the quote
  let lx = LEFT_BASE_X + (racing ? Math.round(Math.min(1, leftProgress) * 18) : 0);
  let ly = STAGE_Y - Math.round(leftBounce * 3);
  let rx = RIGHT_BASE_X - (racing ? Math.round(Math.min(1, rightProgress) * 18) : 0);
  let ry = STAGE_Y;

  let lPose = racing && leftBounce > 0.05 ? 'run' : 'idle';
  let rPose = racing && rightProgress > 0.02 ? 'run' : 'idle';
  let lFlash = null;
  let rFlash = null;
  let trailBanner = null; // { fromX, toX, y, color }
  let slash = null;
  let floatingText = null;
  let lKo = Boolean(left && left.hp <= 0 && (!action || action.t >= 0.35));
  let rKo = Boolean(right && right.hp <= 0 && (!action || action.t >= 0.35));

  if (action) {
    const t = action.t;
    if (action.type === 'clash') {
      // Exact tie: both dash toward center, collide, and hop back
      const centerL = 148;
      const centerR = 180;
      if (t < 0.34) {
        const p = t / 0.34;
        lx = LEFT_BASE_X + (centerL - LEFT_BASE_X) * p;
        rx = RIGHT_BASE_X + (centerR - RIGHT_BASE_X) * p;
        lPose = 'sprint';
        rPose = 'sprint';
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
    } else if (action.type === 'hit') {
      const attackerIsLeft = action.attackerSide === 'left';
      const knockDist = action.crit ? 26 : 16;
      const atkStart = attackerIsLeft ? LEFT_BASE_X : RIGHT_BASE_X;
      const atkStrike = attackerIsLeft ? RIGHT_BASE_X - 28 : LEFT_BASE_X + 28;
      const defStart = attackerIsLeft ? RIGHT_BASE_X : LEFT_BASE_X;
      const defDir = attackerIsLeft ? 1 : -1;

      if (t < 0.34) {
        // Lunge dash toward opponent
        const p = t / 0.34;
        const eased = p * p;
        const ax = atkStart + (atkStrike - atkStart) * eased;
        const ay = STAGE_Y - Math.sin(p * Math.PI) * 7;
        trailBanner = {
          fromX: atkStart + 16,
          toX: ax + 16,
          y: STAGE_Y + 12,
          color: action.crit ? 'rgba(255, 213, 74, 0.55)' : 'rgba(255, 245, 224, 0.38)',
        };
        if (attackerIsLeft) {
          lx = ax;
          ly = ay;
          lPose = 'sprint';
        } else {
          rx = ax;
          ry = ay;
          rPose = 'sprint';
        }
      } else if (t < 0.92) {
        // Impact flash + defender knockback + floating damage popup
        const p = (t - 0.34) / 0.58;
        const recoil = Math.sin(Math.min(1, p * 1.4) * Math.PI * 0.5) * knockDist;
        const hop = Math.sin(Math.min(1, p * 1.3) * Math.PI) * (action.crit ? 10 : 6);
        const blink = Math.floor(t * 28) % 2 === 0;
        const flash = p < 0.48 && blink ? 'blink' : null;

        if (attackerIsLeft) {
          lx = atkStrike - p * 8;
          lPose = 'sprint';
          rx = defStart + defDir * recoil;
          ry = STAGE_Y - hop;
          rPose = 'stumble';
          rFlash = flash;
        } else {
          rx = atkStrike + p * 8;
          rPose = 'sprint';
          lx = defStart + defDir * recoil;
          ly = STAGE_Y - hop;
          lPose = 'stumble';
          lFlash = flash;
        }

        if (p < 0.55) {
          slash = {
            cx: (attackerIsLeft ? rx : lx) + 16,
            cy: STAGE_Y + 11,
            p: p / 0.55,
            crit: action.crit,
          };
        }
        const label = action.crit ? `CRIT! -${action.damage}` : `-${action.damage}`;
        floatingText = {
          text: label,
          cx: (attackerIsLeft ? rx : lx) + 16,
          y: STAGE_Y - 12 - p * 18,
          color: action.crit ? '#ffe05c' : '#ff7b89',
        };
      } else {
        // Return hop to stance (or KO / victory bounce)
        const p = Math.min(1, (t - 0.92) / 0.6);
        const ax = (attackerIsLeft ? atkStrike - 8 : atkStrike + 8)
          + (atkStart - (attackerIsLeft ? atkStrike - 8 : atkStrike + 8)) * p;
        const hop = Math.sin(p * Math.PI) * 5;
        if (attackerIsLeft) {
          lx = ax;
          ly = STAGE_Y - hop;
          lPose = p < 0.95 ? 'run' : 'idle';
          if (rKo) {
            rx = defStart + knockDist * 0.7;
            rPose = 'stumble';
          } else {
            rx = defStart + knockDist * (1 - p);
            rPose = p < 0.5 ? 'stumble' : 'idle';
          }
        } else {
          rx = ax;
          ry = STAGE_Y - hop;
          rPose = p < 0.95 ? 'run' : 'idle';
          if (lKo) {
            lx = defStart - knockDist * 0.7;
            lPose = 'stumble';
          } else {
            lx = defStart - knockDist * (1 - p);
            lPose = p < 0.5 ? 'stumble' : 'idle';
          }
        }

        if (action.ko) {
          const victorHop = Math.abs(Math.sin(animTime * 9)) * 5;
          if (attackerIsLeft) ly = STAGE_Y - victorHop;
          else ry = STAGE_Y - victorHop;
          floatingText = {
            text: 'KO!',
            cx: (attackerIsLeft ? rx : lx) + 16,
            y: STAGE_Y - 16,
            color: '#ffe05c',
          };
        }
      }
    }
  } else if (lKo || rKo) {
    // Persistent post-KO stance while final standings are displayed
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

  // Dash speed streak behind lunging attacker
  if (trailBanner) {
    const sx = Math.min(trailBanner.fromX, trailBanner.toX);
    const sw = Math.abs(trailBanner.toX - trailBanner.fromX);
    ctx.fillStyle = trailBanner.color;
    ctx.fillRect(Math.round(sx), Math.round(trailBanner.y), Math.round(sw), 8);
    ctx.fillRect(Math.round(sx), Math.round(trailBanner.y - 3), Math.round(sw * 0.75), 2);
    ctx.fillRect(Math.round(sx), Math.round(trailBanner.y + 9), Math.round(sw * 0.75), 2);
  }

  // Ground shadows anchored directly beneath each cat's paws
  ctx.fillStyle = 'rgba(34, 18, 12, 0.44)';
  ctx.fillRect(Math.round(lx + 5), STAGE_Y + 20, 22, 3);
  if (right) {
    ctx.fillRect(Math.round(rx + 5), STAGE_Y + 20, 22, 3);
  }

  const lFrame = Math.floor(animTime * (lPose === 'idle' ? 2.4 : 11)) % poseFrameCount(lPose);
  const rFrame = Math.floor(animTime * (rPose === 'idle' ? 2.4 : 11)) % poseFrameCount(rPose);

  // Draw defender first, attacker on top during lunge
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
    if (lKo) drawDizzyStars(ctx, lx + 16, ly - 2, animTime);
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
    if (rKo) drawDizzyStars(ctx, rx + 16, ry - 2, animTime);
  };

  if (action && action.attackerSide === 'left') {
    drawRight();
    drawLeft();
  } else {
    drawLeft();
    drawRight();
  }

  // Slash & CRIT starburst
  if (slash) {
    drawSlashEffect(ctx, slash.cx, slash.cy, slash.p, slash.crit);
  }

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
    const total = Math.max(1, maxHp || 10);
    if (container.childElementCount !== total) {
      container.replaceChildren();
      for (let i = 0; i < total; i++) {
        const pip = document.createElement('span');
        pip.className = 'duel-hp-pip';
        container.appendChild(pip);
      }
    }
    for (let i = 0; i < total; i++) {
      const pip = container.children[i];
      const filled = i < hp;
      const justLost = !filled && prevHp != null && i < prevHp;
      pip.classList.toggle('filled', filled);
      pip.classList.toggle('low', filled && hp <= 3);
      pip.classList.toggle('lost', justLost);
    }
  }

  function syncHud(force = false) {
    const l = leftFighter;
    const r = rightFighter;
    const lProg = Math.min(100, Math.round(((Math.max(l?.chars || 0, localChars)) / Math.max(1, maxChars)) * 100));
    const rProg = Math.min(100, Math.round(((r?.chars || 0) / Math.max(1, maxChars)) * 100));
    const key = `${round}|${l?.name}:${l?.hp}:${l?.prevHp}:${lProg}|${r?.name}:${r?.hp}:${r?.prevHp}:${rProg}`;
    if (!force && key === lastHudKey) return;
    lastHudKey = key;

    if (hud.roundBadgeEl) {
      hud.roundBadgeEl.textContent = `ROUND ${Math.max(1, round)}`;
    }
    if (hud.leftNameEl) hud.leftNameEl.textContent = l ? `▸ ${l.name}` : 'you';
    if (hud.leftHpEl) hud.leftHpEl.textContent = l ? `${l.hp}/${l.max_hp || 10} HP` : '10/10 HP';
    if (hud.leftHpBarEl) renderHpPips(hud.leftHpBarEl, l?.hp ?? 10, l?.max_hp ?? 10, l?.prevHp);
    if (hud.leftProgEl) hud.leftProgEl.style.width = `${lProg}%`;

    if (hud.rightNameEl) hud.rightNameEl.textContent = r ? r.name : 'waiting...';
    if (hud.rightHpEl) hud.rightHpEl.textContent = r ? `${r.hp}/${r.max_hp || 10} HP` : '10/10 HP';
    if (hud.rightHpBarEl) renderHpPips(hud.rightHpBarEl, r?.hp ?? 10, r?.max_hp ?? 10, r?.prevHp);
    if (hud.rightProgEl) hud.rightProgEl.style.width = `${rProg}%`;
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

    if (!racing) {
      localChars = 0;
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

  function hit() {
    localBounce = 1;
    const cat = getCat(leftFighter?.cat_id || 'mochi');
    const col = cat.trail[Math.floor(Math.random() * cat.trail.length)] || '#ffe066';
    spawnSpark(LEFT_BASE_X + 28, STAGE_Y + 8 + Math.random() * 12, 24 + Math.random() * 24, -18 - Math.random() * 14, col, 0.28, 2);
  }

  function triggerRoundResult(msg) {
    // Capture previous HP before updating so lost pips flash crisply
    if (leftFighter) leftFighter.prevHp = leftFighter.hp;
    if (rightFighter) rightFighter.prevHp = rightFighter.hp;
    for (const f of msg.fighters || []) {
      if (leftFighter && leftFighter.id === f.id) leftFighter.hp = f.hp;
      if (rightFighter && rightFighter.id === f.id) rightFighter.hp = f.hp;
    }

    if (!msg.winner_id || !msg.damage) {
      action = { type: 'clash', attackerSide: null, damage: 0, crit: false, ko: false, t: 0 };
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        spawnSpark(W / 2, STAGE_Y + 12, Math.cos(a) * 55, Math.sin(a) * 40 - 10, '#9ee8ff', 0.45, 2);
      }
    } else {
      const attackerSide = leftFighter && msg.winner_id === leftFighter.id ? 'left' : 'right';
      action = {
        type: 'hit',
        attackerSide,
        damage: msg.damage,
        crit: Boolean(msg.crit),
        ko: Boolean(msg.ko),
        t: 0,
        burstDone: false,
      };
    }

    if (hud.bannerEl) {
      let text;
      if (!msg.winner_id || !msg.damage) {
        text = `ROUND ${msg.round}: CLASH! 0 DMG`;
      } else {
        const winner = (msg.fighters || []).find((f) => f.id === msg.winner_id);
        const wName = winner ? winner.name : 'winner';
        const critTag = msg.crit ? 'CRIT! 100% ACC · ' : '';
        const koTag = msg.ko ? ' · KO!' : '';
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
      // Trigger impact particle burst right at strike contact (t >= 0.34)
      if (action.type === 'hit' && !action.burstDone && action.t >= 0.34) {
        action.burstDone = true;
        const hitX = (action.attackerSide === 'left' ? RIGHT_BASE_X : LEFT_BASE_X) + 16;
        const count = action.crit ? 18 : 9;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + Math.random() * 0.25;
          const speed = (action.crit ? 68 : 46) + Math.random() * 34;
          const color = action.crit
            ? (i % 2 === 0 ? '#ffe05c' : '#fff8d6')
            : (i % 2 === 0 ? '#ff6b7a' : '#fff4e0');
          spawnSpark(hitX, STAGE_Y + 12, Math.cos(a) * speed, Math.sin(a) * speed - 18, color, 0.48, action.crit ? 3 : 2);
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

    const lProg = Math.min(1, Math.max(leftFighter?.chars || 0, localChars) / Math.max(1, maxChars));
    const rProg = Math.min(1, (rightFighter?.chars || 0) / Math.max(1, maxChars));

    drawDuelFrame(ctx, {
      animTime,
      left: leftFighter,
      right: rightFighter,
      racing,
      leftBounce: localBounce,
      leftProgress: lProg,
      rightProgress: rProg,
      action,
      sparks,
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
    hit,
    triggerRoundResult,
    clearBanner,
    reset,
  };
}
