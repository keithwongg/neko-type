import { drawCat, poseFrameCount, SPRITE_H, SPRITE_W, STARTER_CAT } from './cat-sprites.js';
import { LAP_CHARS } from './typing-engine.js';

const W = 360;
const H = 96;
const CX = 180;
const CY = 50;
const STRAIGHT_HALF = 98;
const LANE_R = 26;
const LANE_HALF_W = 8;
const PERIMETER = 4 * STRAIGHT_HALF + 2 * Math.PI * LANE_R;

const MAX_PARTICLES = 24;

function sampleTrackPoint(lapFraction) {
  const d = (((lapFraction % 1) + 1) % 1) * PERIMETER;
  const s = STRAIGHT_HALF;
  const arc = Math.PI * LANE_R;

  if (d < s) {
    return { x: CX + d, y: CY + LANE_R, flipX: false };
  }
  if (d < s + arc) {
    const a = Math.PI / 2 - (d - s) / LANE_R;
    return {
      x: CX + s + LANE_R * Math.cos(a),
      y: CY + LANE_R * Math.sin(a),
      flipX: a <= 0,
    };
  }
  if (d < 3 * s + arc) {
    return { x: CX + s - (d - s - arc), y: CY - LANE_R, flipX: true };
  }
  if (d < 3 * s + 2 * arc) {
    const a = -Math.PI / 2 - (d - 3 * s - arc) / LANE_R;
    return {
      x: CX - s + LANE_R * Math.cos(a),
      y: CY + LANE_R * Math.sin(a),
      flipX: a >= -Math.PI,
    };
  }
  return { x: CX - s + (d - 3 * s - 2 * arc), y: CY + LANE_R, flipX: false };
}

function drawStadiumPath(ctx, radius) {
  ctx.beginPath();
  ctx.moveTo(CX - STRAIGHT_HALF, CY - radius);
  ctx.lineTo(CX + STRAIGHT_HALF, CY - radius);
  ctx.arc(CX + STRAIGHT_HALF, CY, radius, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(CX - STRAIGHT_HALF, CY + radius);
  ctx.arc(CX - STRAIGHT_HALF, CY, radius, Math.PI / 2, (3 * Math.PI) / 2);
  ctx.closePath();
}

function buildTrackBackdrop() {
  const off = document.createElement('canvas');
  off.width = W;
  off.height = H;
  const ctx = off.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  // Cozy warm dark ground surround
  ctx.fillStyle = '#211e1c';
  ctx.fillRect(0, 0, W, H);

  // Subtle corner pixel tufts
  ctx.fillStyle = '#2d392d';
  for (const [tx, ty] of [[14, 14], [34, 82], [336, 16], [326, 80], [20, 48], [342, 54]]) {
    ctx.fillRect(tx, ty, 3, 2);
    ctx.fillRect(tx + 1, ty - 1, 1, 1);
  }

  // Outer track curb
  drawStadiumPath(ctx, LANE_R + LANE_HALF_W + 2);
  ctx.fillStyle = '#38302c';
  ctx.fill();

  // Outer chalk ring
  drawStadiumPath(ctx, LANE_R + LANE_HALF_W);
  ctx.fillStyle = '#d6c6b2';
  ctx.fill();

  // Clay running surface
  drawStadiumPath(ctx, LANE_R + LANE_HALF_W - 1);
  ctx.fillStyle = '#8b4a38';
  ctx.fill();

  // Dashed lane divider
  drawStadiumPath(ctx, LANE_R);
  ctx.save();
  ctx.strokeStyle = '#a8644f';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.stroke();
  ctx.restore();

  // Inner chalk ring
  drawStadiumPath(ctx, LANE_R - LANE_HALF_W + 1);
  ctx.fillStyle = '#d6c6b2';
  ctx.fill();

  // Grassy infield
  drawStadiumPath(ctx, LANE_R - LANE_HALF_W);
  ctx.fillStyle = '#415c44';
  ctx.fill();

  // Mowed grass vertical stripes clipped inside infield
  ctx.save();
  drawStadiumPath(ctx, LANE_R - LANE_HALF_W);
  ctx.clip();
  ctx.fillStyle = '#49684c';
  for (let x = 60; x < 300; x += 20) {
    ctx.fillRect(x, 20, 10, 60);
  }
  ctx.restore();

  // Cozy infield props: small water bowl + red yarn ball + tiny paw emblem
  // Water bowl (left infield)
  ctx.fillStyle = '#c8b8a6';
  ctx.fillRect(112, 49, 10, 4);
  ctx.fillStyle = '#7db0ce';
  ctx.fillRect(113, 49, 8, 2);

  // Yarn ball (right infield)
  ctx.fillStyle = '#d96b75';
  ctx.fillRect(240, 47, 6, 5);
  ctx.fillRect(241, 46, 4, 7);
  ctx.fillStyle = '#ef9aa2';
  ctx.fillRect(241, 48, 3, 1);
  ctx.fillRect(246, 51, 3, 1);

  // Tiny subtle center paw mark
  ctx.fillStyle = '#38503b';
  ctx.fillRect(CX - 3, CY - 1, 6, 4);
  ctx.fillRect(CX - 4, CY - 4, 2, 2);
  ctx.fillRect(CX - 1, CY - 5, 2, 2);
  ctx.fillRect(CX + 2, CY - 4, 2, 2);

  // Checkered start/finish strip on bottom straightaway
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 2; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#f2e9dc' : '#2a221f';
      ctx.fillRect(CX - 2 + col * 2, CY + LANE_R - 7 + row * 2, 2, 2);
    }
  }

  return off;
}

export function createTrainingTrack(canvas, lapLabelEl, cat = STARTER_CAT) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const backdrop = buildTrackBackdrop();

  let targetDist = 0;
  let displayDist = 0;
  let rollingWpm = 0;
  let isActive = false;
  let stumbleMs = 0;
  let animTime = 0;
  let dustCooldown = 0;
  let lastLapShown = -1;
  let rafId = null;
  let lastFrameMs = 0;
  let enabled = true;

  // Pooled particles (zero allocations during typing)
  const particles = Array.from({ length: MAX_PARTICLES }, () => ({
    alive: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 0.4,
    color: '#d6c6b2',
    size: 1,
  }));

  function spawnParticle(x, y, vx, vy, maxLife, color, size = 1) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (!p.alive) {
        p.alive = true;
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.life = maxLife;
        p.maxLife = maxLife;
        p.color = color;
        p.size = size;
        return;
      }
    }
  }

  function updateLapHud() {
    const completedLaps = Math.floor(displayDist / LAP_CHARS);
    if (completedLaps !== lastLapShown) {
      lastLapShown = completedLaps;
      if (lapLabelEl) lapLabelEl.textContent = `${cat.name.toUpperCase()} · LAPS ${completedLaps}`;
    }
  }

  function renderFrame(dt) {
    const deltaDist = targetDist - displayDist;
    const step = deltaDist > 0.01 ? deltaDist * Math.min(1, dt * 8.5) : deltaDist;
    displayDist += step;
    const charsPerSec = dt > 0 ? step / dt : 0;

    if (stumbleMs > 0) stumbleMs = Math.max(0, stumbleMs - dt * 1000);

    let pose = 'idle';
    let fps = 2.2;
    if (stumbleMs > 0) {
      pose = 'stumble';
      fps = 1;
    } else if (isActive && (charsPerSec >= 0.7 || deltaDist > 0.4)) {
      const sprinting = rollingWpm >= 70 || charsPerSec >= 6.5;
      pose = sprinting ? 'sprint' : 'run';
      fps = Math.min(16, Math.max(7, 6 + charsPerSec * 1.1));
    }

    animTime += dt * fps;
    const frame = Math.floor(animTime) % poseFrameCount(pose);
    const pos = sampleTrackPoint(displayDist / LAP_CHARS);

    // Emit dust / sprint sparkles while moving
    dustCooldown -= dt;
    if ((pose === 'run' || pose === 'sprint') && dustCooldown <= 0) {
      const dir = pos.flipX ? 1 : -1;
      const tailX = pos.x + dir * 6;
      const pawY = pos.y + 3;
      spawnParticle(tailX, pawY, dir * 10, -4 - Math.random() * 6, 0.35, '#d6c6b2', 2);
      if (pose === 'sprint') {
        const sparkColor = Math.random() > 0.5 ? '#f5c065' : '#ffe9a8';
        spawnParticle(tailX, pos.y - 2 + Math.random() * 4, dir * 18, (Math.random() - 0.5) * 6, 0.28, sparkColor, 1);
      }
      dustCooldown = pose === 'sprint' ? 0.06 : 0.12;
    }

    // Draw backdrop
    ctx.drawImage(backdrop, 0, 0);

    // Update & draw particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // Ground shadow under Mochi
    ctx.fillStyle = 'rgba(20, 14, 12, 0.4)';
    ctx.fillRect(Math.round(pos.x - 5), Math.round(pos.y + 3), 10, 2);

    // Draw cat centered on lane
    drawCat(ctx, {
      pose,
      frame,
      cat,
      x: pos.x - SPRITE_W / 2,
      y: pos.y - SPRITE_H + 4,
      flipX: pos.flipX,
    });

    updateLapHud();
  }

  function loop(nowMs) {
    if (!enabled || document.hidden) {
      rafId = null;
      return;
    }
    const dt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 0.016;
    lastFrameMs = nowMs;
    renderFrame(dt);
    rafId = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (enabled && rafId === null && !document.hidden) {
      lastFrameMs = 0;
      rafId = requestAnimationFrame(loop);
    }
  }

  function start() {
    enabled = true;
    startLoop();
  }

  function stop() {
    enabled = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) startLoop();
  });

  function updateTelemetry({ trackChars, liveWpm, active }) {
    targetDist = trackChars;
    rollingWpm = liveWpm;
    isActive = active;
  }

  function triggerError() {
    stumbleMs = 180;
    const pos = sampleTrackPoint(displayDist / LAP_CHARS);
    spawnParticle(pos.x + (pos.flipX ? -4 : 4), pos.y - 10, 0, -14, 0.32, '#7bc4e8', 2);
  }

  function reset() {
    targetDist = 0;
    displayDist = 0;
    rollingWpm = 0;
    isActive = false;
    stumbleMs = 0;
    lastLapShown = -1;
    for (let i = 0; i < MAX_PARTICLES; i++) particles[i].alive = false;
    updateLapHud();
  }

  updateLapHud();
  startLoop();

  return { updateTelemetry, triggerError, reset, start, stop };
}
