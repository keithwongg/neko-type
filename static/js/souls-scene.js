import { drawCat, getCat, poseFrameCount, STARTER_CAT } from './cat-sprites.js';
import { createFrameLoop } from './frame-loop.js';
import { drawWeapon } from './weapons.js';

const W = 360;
const H = 96;
const FLOOR_Y = 68;
const LEFT_BASE_X = 116;
const RIGHT_BASE_X = 198;
const CAT_Y = 28;
const MAX_SPARKS = 24;
const PARRY_DURATION = 0.22;
const IAI_DURATION = 0.78;
const FAIL_DURATION = 0.45;

const BOSS_CAT = {
  id: '__cinder_knight__',
  name: 'Cinder Knight',
  rarity: 'epic',
  accessory: null,
  palette: {
    o: '#0c0a12',
    f: '#262033',
    s: '#443857',
    b: '#69577d',
    e: '#ff5d6c',
    k: '#ff4252',
    w: '#ffe082',
  },
};

function drawRuinsBackdrop(ctx, animTime, idleThreat) {
  // Deep twilight sky gradient bands
  ctx.fillStyle = '#130e1e';
  ctx.fillRect(0, 0, W, 24);
  ctx.fillStyle = '#1d152c';
  ctx.fillRect(0, 24, W, 22);
  ctx.fillStyle = '#2a1c38';
  ctx.fillRect(0, 46, W, FLOOR_Y - 46);

  // Subtle stars
  ctx.fillStyle = 'rgba(241, 232, 255, 0.55)';
  for (const [sx, sy] of [[28, 10], [64, 16], [116, 8], [218, 12], [274, 9], [326, 15], [344, 24], [14, 26]]) {
    ctx.fillRect(sx, sy, 2, 2);
  }

  // Pale ashen moon (tints softly crimson when idle threat rises)
  const mx = 286;
  const my = 14;
  ctx.fillStyle = idleThreat > 0.2 ? 'rgba(255, 92, 92, 0.16)' : 'rgba(235, 226, 210, 0.12)';
  ctx.fillRect(mx - 6, my - 4, 28, 28);
  ctx.fillStyle = idleThreat > 0.4 ? '#f3b7ad' : '#ebe4d4';
  ctx.fillRect(mx + 2, my, 12, 16);
  ctx.fillRect(mx, my + 2, 16, 12);
  ctx.fillStyle = idleThreat > 0.4 ? '#d98f84' : '#cfc5b4';
  ctx.fillRect(mx + 4, my + 4, 4, 3);
  ctx.fillRect(mx + 10, my + 9, 3, 3);

  // Distant ruined cathedral silhouettes
  ctx.fillStyle = '#1b1426';
  ctx.fillRect(0, 44, 58, 24);
  ctx.fillRect(10, 32, 18, 36);
  ctx.fillRect(306, 40, 54, 28);
  ctx.fillRect(322, 26, 20, 42);

  // Flanking weathered stone pillars
  for (const [px, ph] of [[42, 48], [304, 44]]) {
    ctx.fillStyle = '#33283d';
    ctx.fillRect(px, FLOOR_Y - ph, 14, ph);
    ctx.fillStyle = '#483954';
    ctx.fillRect(px + 2, FLOOR_Y - ph, 4, ph);
    ctx.fillRect(px - 2, FLOOR_Y - ph, 18, 4);
    ctx.fillRect(px - 2, FLOOR_Y - 5, 18, 5);
    ctx.fillStyle = '#211929';
    ctx.fillRect(px + 6, FLOOR_Y - ph + 12, 5, 2);
    ctx.fillRect(px + 3, FLOOR_Y - ph + 28, 6, 2);
  }

  // Mid-background glowing bonfire with coiled sword (left of arena center)
  const bx = 84;
  const flicker = Math.sin(animTime * 11) > 0 ? 1 : 0;
  ctx.fillStyle = 'rgba(255, 140, 56, 0.16)';
  ctx.fillRect(bx - 16, FLOOR_Y - 30, 38, 30);
  ctx.fillStyle = 'rgba(255, 209, 102, 0.18)';
  ctx.fillRect(bx - 8, FLOOR_Y - 22, 22, 22);
  ctx.fillStyle = '#4d3f52';
  ctx.fillRect(bx - 6, FLOOR_Y - 4, 18, 5);
  ctx.fillStyle = '#e85d35';
  ctx.fillRect(bx - 3, FLOOR_Y - 12 - flicker, 12, 9 + flicker);
  ctx.fillRect(bx - 1, FLOOR_Y - 16 - flicker, 8, 5);
  ctx.fillStyle = '#ff9f1c';
  ctx.fillRect(bx - 1, FLOOR_Y - 10, 8, 7);
  ctx.fillRect(bx + 1, FLOOR_Y - 14 + flicker, 4, 5);
  ctx.fillStyle = '#fff1a8';
  ctx.fillRect(bx + 1, FLOOR_Y - 8, 4, 4);
  // Coiled sword
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(bx + 2, FLOOR_Y - 24, 2, 18);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(bx - 2, FLOOR_Y - 20, 10, 2);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(bx + 2, FLOOR_Y - 26, 2, 2);

  // Stone courtyard floor + flagstone joints
  ctx.fillStyle = '#3d3247';
  ctx.fillRect(0, FLOOR_Y, W, H - FLOOR_Y);
  ctx.fillStyle = '#52445e';
  ctx.fillRect(0, FLOOR_Y, W, 2);
  ctx.fillStyle = '#2c2334';
  ctx.fillRect(0, FLOOR_Y + 12, W, 2);
  ctx.fillRect(0, FLOOR_Y + 23, W, 2);
  for (let x = 10; x < W; x += 32) {
    ctx.fillRect(x, FLOOR_Y + 2, 2, 10);
    ctx.fillRect(x + 16, FLOOR_Y + 14, 2, 9);
  }

  // Subtle warm bonfire ground reflection
  ctx.fillStyle = 'rgba(255, 160, 72, 0.14)';
  ctx.fillRect(bx - 22, FLOOR_Y + 1, 52, 8);

  // Drifting ambient embers
  for (let i = 0; i < 8; i++) {
    const progress = ((animTime * (0.28 + (i % 3) * 0.11) + i * 0.19) % 1);
    const ex = Math.round(32 + i * 42 + Math.sin(animTime * 2.5 + i * 1.7) * 8);
    const ey = Math.round(FLOOR_Y - 4 - progress * 56);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 179, 71, 0.75)' : 'rgba(255, 118, 72, 0.65)';
    ctx.fillRect(ex, ey, 2, 2);
  }
}

function drawParryFlash(ctx, cx, cy, p) {
  // Expanding crisp pixel parry ring + starburst cross
  const inv = 1 - p;
  ctx.save();
  ctx.globalAlpha = Math.max(0, inv * 0.95);
  const arm = Math.round(4 + p * 12);
  ctx.fillStyle = '#7cf7ff';
  ctx.fillRect(cx - arm, cy - 1, arm * 2 + 1, 3);
  ctx.fillRect(cx - 1, cy - arm, 3, arm * 2 + 1);
  // Diagonal spark rays
  const diag = Math.round(2 + p * 7);
  ctx.fillStyle = '#ffe156';
  ctx.fillRect(cx - diag, cy - diag, 2, 2);
  ctx.fillRect(cx + diag - 1, cy - diag, 2, 2);
  ctx.fillRect(cx - diag, cy + diag - 1, 2, 2);
  ctx.fillRect(cx + diag - 1, cy + diag - 1, 2, 2);
  // Core white flash
  if (p < 0.55) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 3, cy - 3, 7, 7);
  }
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

function drawFloatingCallout(ctx, text, cx, y, color, alpha = 1) {
  if (!ctx.fillText) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = 'bold 10px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0c0a12';
  ctx.fillText(text, Math.round(cx) + 1, Math.round(y) + 1);
  ctx.fillStyle = color;
  ctx.fillText(text, Math.round(cx), Math.round(y));
  ctx.restore();
}

function drawCrimsonSlash(ctx, cx, cy, p) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, 1 - p * 0.9);
  for (let i = -10; i <= 10; i++) {
    const sx = Math.round(cx + i * 2);
    const sy = Math.round(cy - i * 1.4);
    ctx.fillStyle = '#ff3b4e';
    ctx.fillRect(sx - 1, sy - 1, 4, 4);
    ctx.fillStyle = '#fff0f3';
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.restore();
}

export function createSoulsScene(canvas, badgeEl, initialCat = STARTER_CAT) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  let playerCat = typeof initialCat === 'string' ? getCat(initialCat) : initialCat;
  let animTime = 0;
  let parryCount = 0;
  let parryTimer = 0;
  let parryStyle = 0;
  let iaiTimer = 0;
  let iaiMultTenths = 10;
  let iaiFlashSparked = false;
  let streakTier = 0;
  let idleThreat = 0;
  let failed = false;
  let failReason = null;
  let failTimer = 0;

  const sparks = Array.from({ length: MAX_SPARKS }, () => ({
    alive: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 0.3,
    color: '#7cf7ff',
  }));
  let sparkCursor = 0;

  function spawnSparks(cx, cy, count, palette) {
    for (let i = 0; i < count; i++) {
      const s = sparks[sparkCursor];
      sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
      const angle = (Math.PI * 2 * (i + (parryCount % 5) * 0.2)) / count + (i % 2 ? 0.22 : -0.18);
      const speed = 36 + ((i * 19 + parryCount * 11) % 58);
      s.alive = true;
      s.x = cx;
      s.y = cy;
      s.vx = Math.cos(angle) * speed;
      s.vy = Math.sin(angle) * speed - 22;
      s.life = 0;
      s.maxLife = 0.24 + (i % 3) * 0.08;
      s.color = palette[i % palette.length];
    }
  }

  function updateBadge() {
    if (!badgeEl) return;
    const prefix = `${playerCat.name.toUpperCase()} VS ${BOSS_CAT.name.toUpperCase()}`;
    if (failed) {
      badgeEl.textContent = failReason === 'idle'
        ? `${prefix} · STALLED OUT`
        : `${prefix} · GUARD BROKEN`;
    } else {
      badgeEl.textContent = `${prefix} · PARRIES ${parryCount}`;
    }
  }

  function renderFrame(dt) {
    animTime += dt;
    if (parryTimer > 0) parryTimer = Math.max(0, parryTimer - dt);
    if (iaiTimer > 0) {
      const prevElapsed = IAI_DURATION - iaiTimer;
      iaiTimer = Math.max(0, iaiTimer - dt);
      const curElapsed = IAI_DURATION - iaiTimer;
      if (!iaiFlashSparked && curElapsed >= 0.16 && prevElapsed < 0.44) {
        iaiFlashSparked = true;
        spawnSparks(RIGHT_BASE_X + 22, CAT_Y + 22, 14, ['#7cf7ff', '#ffffff', '#ffe156']);
      }
    }
    if (failed && failTimer < FAIL_DURATION) failTimer = Math.min(FAIL_DURATION, failTimer + dt);

    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = sparks[i];
      if (!s.alive) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.alive = false;
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 155 * dt;
    }

    const parryP = parryTimer > 0 ? 1 - parryTimer / PARRY_DURATION : 0;
    const impact = parryTimer > 0 ? Math.sin(parryP * Math.PI) : 0;
    const iaiT = iaiTimer > 0 ? IAI_DURATION - iaiTimer : 0;
    const failP = failed ? failTimer / FAIL_DURATION : 0;

    // Subtle crisp shake on blade clash, heavy shake on Iai draw-cut, or guard break
    let shakeX = 0;
    let shakeY = 0;
    if (failed && failP < 0.45) {
      shakeX = Math.round(Math.sin(failP * 48) * 3);
      shakeY = Math.round(Math.cos(failP * 36) * 2);
    } else if (iaiTimer > 0 && iaiT >= 0.16 && iaiT < 0.42) {
      const decay = 1 - (iaiT - 0.16) / 0.26;
      shakeX = Math.round(Math.sin(iaiT * 90) * 4 * decay);
      shakeY = Math.round(Math.cos(iaiT * 75) * 2.5 * decay);
    } else if (parryTimer > PARRY_DURATION * 0.55) {
      shakeX = (parryStyle % 2 === 0 ? 1 : -1);
      shakeY = 1;
    }

    ctx.save();
    if (shakeX || shakeY) ctx.translate(shakeX, shakeY);

    drawRuinsBackdrop(ctx, animTime, failed ? 1 : idleThreat);

    const idleBob = Math.floor(animTime * 2.5) % 2;

    // Fighter positions & sword choreography
    let leftX = LEFT_BASE_X;
    let leftY = CAT_Y;
    let rightX = RIGHT_BASE_X;
    let rightY = CAT_Y;
    let leftPose = 'idle';
    let rightPose = 'idle';
    let playerAngle = -0.18;
    let bossAngle = 0.22;
    let clashY = 51;
    let bossBlink = false;
    const afterimages = [];
    let trailBanner = null;
    let iaiFx = null;
    let callout = null;

    if (failed) {
      const easeOut = 1 - (1 - failP) * (1 - failP);
      leftX = Math.round(LEFT_BASE_X - easeOut * 26);
      leftY = CAT_Y + (failP < 0.35 ? -3 : 2);
      leftPose = 'stumble';
      rightX = Math.round(RIGHT_BASE_X - easeOut * 34);
      rightPose = failP < 0.55 ? 'sprint' : 'idle';
      playerAngle = -1.15 * easeOut;
      bossAngle = -0.95 + easeOut * 1.45;
    } else if (iaiTimer > 0) {
      // Iconic Iai dash-through draw-cut (matches duel-arena.js choreography)
      const atkBehind = Math.min(W - 44, RIGHT_BASE_X + 38);
      if (iaiT < 0.16) {
        const p = iaiT / 0.16;
        leftX = Math.round(LEFT_BASE_X + (atkBehind - LEFT_BASE_X) * p);
        leftPose = 'sprint';
        playerAngle = 1.1;
        for (let i = 1; i <= 3; i++) {
          const ap = Math.max(0, p - i * 0.18);
          afterimages.push({ x: Math.round(LEFT_BASE_X + (atkBehind - LEFT_BASE_X) * ap), alpha: 0.42 - i * 0.1 });
        }
        trailBanner = { fromX: LEFT_BASE_X + 22, toX: leftX + 22, y: CAT_Y + 22 };
      } else if (iaiT < 0.44) {
        const p = (iaiT - 0.16) / 0.28;
        leftX = atkBehind;
        leftPose = 'sprint';
        playerAngle = 0.9;
        rightX = Math.round(RIGHT_BASE_X + 10 * Math.sin(p * Math.PI * 0.5));
        rightPose = 'stumble';
        bossBlink = Math.floor(iaiT * 30) % 2 === 0;
        bossAngle = -0.55;
        iaiFx = { cy: CAT_Y + 22, progress: p };
        callout = {
          text: `IAI! ×${(iaiMultTenths / 10).toFixed(1)}`,
          cx: RIGHT_BASE_X + 22,
          y: Math.max(12, CAT_Y + 4 - p * 10),
          color: iaiMultTenths >= 17 ? '#ffe156' : '#7cf7ff',
          alpha: 1,
        };
      } else {
        const p = Math.min(1, (iaiT - 0.44) / (IAI_DURATION - 0.44));
        leftX = Math.round(atkBehind + (LEFT_BASE_X - atkBehind) * p);
        leftY = Math.round(CAT_Y - Math.sin(p * Math.PI) * 7);
        leftPose = p < 0.85 ? 'run' : 'idle';
        rightX = Math.round(RIGHT_BASE_X + 10 * (1 - p));
        rightPose = p < 0.55 ? 'stumble' : 'idle';
        callout = {
          text: `IAI! ×${(iaiMultTenths / 10).toFixed(1)}`,
          cx: RIGHT_BASE_X + 22,
          y: Math.max(10, CAT_Y - 6 - p * 4),
          color: iaiMultTenths >= 17 ? '#ffe156' : '#7cf7ff',
          alpha: 1 - p,
        };
      }
    } else if (parryTimer > 0) {
      // Rhythmic alternating high / mid / low parry deflections
      leftX = Math.round(LEFT_BASE_X + impact * 5 - (parryP < 0.3 ? 2 : 0));
      rightX = Math.round(RIGHT_BASE_X - impact * 14);
      leftPose = impact > 0.35 ? 'sprint' : 'run';
      rightPose = impact > 0.35 ? 'sprint' : 'run';
      if (parryStyle === 0) {
        playerAngle = -0.52 * impact - 0.12;
        bossAngle = 0.72 * impact + 0.1;
        clashY = 47;
      } else if (parryStyle === 1) {
        playerAngle = 0.28 * impact - 0.18;
        bossAngle = 0.45 * impact + 0.15;
        clashY = 54;
      } else {
        playerAngle = -0.35 * impact + 0.08;
        bossAngle = 0.85 * impact;
        clashY = 58;
      }
    } else if (idleThreat > 0) {
      // Cinder Knight winds up menacing crimson overhead cleave as player stalls
      const tremor = Math.sin(animTime * 28) * idleThreat * 1.5;
      rightX = Math.round(RIGHT_BASE_X - idleThreat * 8 + tremor);
      bossAngle = -0.55 * idleThreat;
      rightPose = idleThreat > 0.5 ? 'run' : 'idle';
    }

    // Ground shadows under both cats
    ctx.fillStyle = 'rgba(10, 6, 18, 0.52)';
    ctx.fillRect(leftX + 6, FLOOR_Y + 1, 32, 4);
    ctx.fillRect(rightX + 6, FLOOR_Y + 1, 32, 4);

    // Dash trail & afterimages during Iai draw-cut
    if (trailBanner) {
      ctx.fillStyle = 'rgba(124, 247, 255, 0.7)';
      ctx.fillRect(trailBanner.fromX, trailBanner.y, Math.max(2, trailBanner.toX - trailBanner.fromX), 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(trailBanner.fromX, trailBanner.y + 1, Math.max(2, trailBanner.toX - trailBanner.fromX), 2);
    }
    for (const img of afterimages) {
      ctx.save();
      ctx.globalAlpha = img.alpha;
      ctx.translate(img.x, CAT_Y);
      ctx.scale(2, 2);
      drawCat(ctx, { pose: 'sprint', frame: 0, cat: playerCat, x: 0, y: 0, flipX: false });
      ctx.restore();
    }

    // Draw Player Cat (left, facing right, with equipped outfit)
    ctx.save();
    ctx.translate(leftX, leftY);
    ctx.scale(2, 2);
    drawCat(ctx, {
      pose: leftPose,
      frame: leftPose === 'idle' ? idleBob : (parryCount % poseFrameCount(leftPose)),
      cat: playerCat,
      x: 0,
      y: 0,
      flipX: false,
    });
    ctx.restore();

    // Draw Cinder Knight Boss Cat (right, facing left)
    if (!bossBlink) {
      ctx.save();
      ctx.translate(rightX, rightY);
      ctx.scale(2, 2);
      drawCat(ctx, {
        pose: rightPose,
        frame: rightPose === 'idle' ? ((idleBob + 1) % 2) : (parryCount % poseFrameCount(rightPose)),
        cat: BOSS_CAT,
        x: 0,
        y: 0,
        flipX: true,
        outfit: { hat_id: null, necklace_id: null },
        glow: false,
      });
      ctx.restore();
    }

    // Player's Katana (gleams Iai cyan once accuracy streak is active!)
    drawWeapon(ctx, 'katana', {
      x: leftX + 34,
      y: leftY + 28,
      flipX: false,
      scale: 1.45,
      angle: playerAngle,
      aura: !failed && (streakTier > 0 || parryTimer > 0 || iaiTimer > 0) ? 'iai' : null,
      animTime,
    });

    // Boss Cinder Knight's Sword (pulses ember-crimson when winding up or breaking guard)
    drawWeapon(ctx, 'sword', {
      x: rightX + 10,
      y: rightY + 28,
      flipX: true,
      scale: 1.55,
      angle: bossAngle,
      animTime,
    });
    if ((idleThreat > 0.1 || failed) && ctx.fillRect) {
      ctx.save();
      ctx.globalAlpha = failed ? Math.max(0, 1 - failP) : (0.35 + 0.45 * Math.abs(Math.sin(animTime * 10))) * idleThreat;
      ctx.fillStyle = '#ff4252';
      ctx.fillRect(rightX - 4, rightY + 12, 16, 3);
      ctx.fillRect(rightX + 2, rightY + 6, 3, 15);
      ctx.restore();
    }

    // Full-screen anime Iai slash, parry clash starburst, or crimson guard-break slash
    const clashX = Math.round((leftX + 40 + rightX + 4) / 2);
    if (iaiFx) {
      drawIaiEffect(ctx, iaiFx);
    } else if (parryTimer > 0 && iaiTimer === 0) {
      drawParryFlash(ctx, clashX, clashY, parryP);
    } else if (failed && failP < 0.75) {
      drawCrimsonSlash(ctx, leftX + 24, leftY + 22, failP / 0.75);
    }

    if (callout) {
      drawFloatingCallout(ctx, callout.text, callout.cx, callout.y, callout.color, callout.alpha);
    }

    // Flying sparks
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = sparks[i];
      if (!s.alive) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - s.life / s.maxLife);
      ctx.fillStyle = s.color;
      ctx.fillRect(Math.round(s.x), Math.round(s.y), 2, 2);
      ctx.restore();
    }

    ctx.restore();
  }

  const frameLoop = createFrameLoop(renderFrame);

  updateBadge();
  renderFrame(0);

  return {
    setCat(catId) {
      playerCat = getCat(catId);
      updateBadge();
      if (!frameLoop.isRunning()) renderFrame(0);
    },
    setStreakTier(tier) {
      streakTier = tier > 0 ? tier : 0;
    },
    setIdleThreat(ratio) {
      idleThreat = Math.max(0, Math.min(1, Number(ratio) || 0));
    },
    parry() {
      if (failed) return;
      parryCount += 1;
      parryStyle = parryCount % 3;
      if (iaiTimer === 0) {
        parryTimer = PARRY_DURATION;
        const clashY = parryStyle === 0 ? 47 : parryStyle === 1 ? 54 : 58;
        spawnSparks(178, clashY, 7, ['#7cf7ff', '#ffffff', '#ffe156']);
      }
      idleThreat = 0;
      updateBadge();
    },
    iaiSlash(multTenths = 11) {
      if (failed) return;
      parryCount += 1;
      iaiMultTenths = Math.max(11, Math.round(Number(multTenths) || 11));
      iaiTimer = IAI_DURATION;
      iaiFlashSparked = false;
      parryTimer = 0;
      idleThreat = 0;
      spawnSparks(LEFT_BASE_X + 24, CAT_Y + 12, 8, ['#7cf7ff', '#ffffff']);
      updateBadge();
    },
    fail(reason = 'typo') {
      if (failed) return;
      failed = true;
      failReason = reason;
      failTimer = 0;
      parryTimer = 0;
      iaiTimer = 0;
      idleThreat = 1;
      spawnSparks(LEFT_BASE_X + 22, CAT_Y + 10, 14, ['#ff3b4e', '#ff9a3c', '#ffffff']);
      updateBadge();
      if (!frameLoop.isRunning()) renderFrame(0.25);
    },
    reset() {
      parryCount = 0;
      parryTimer = 0;
      parryStyle = 0;
      iaiTimer = 0;
      iaiMultTenths = 10;
      iaiFlashSparked = false;
      streakTier = 0;
      idleThreat = 0;
      failed = false;
      failReason = null;
      failTimer = 0;
      for (let i = 0; i < MAX_SPARKS; i++) sparks[i].alive = false;
      updateBadge();
      if (!frameLoop.isRunning()) renderFrame(0);
    },
    getParryCount: () => parryCount,
    isIaiActive: () => iaiTimer > 0,
    isFailed: () => failed,
    start: frameLoop.start,
    stop() {
      frameLoop.stop();
    },
  };
}
