import { drawCat, getCat, poseFrameCount, SPRITE_H, SPRITE_W, STARTER_CAT } from './cat-sprites.js';
import { LAP_CHARS } from './typing-engine.js';

const W = 360;
const H = 96;
const CX = 180;
const CY = 50;
const STRAIGHT_HALF = 98;
const LANE_R = 26;
const LANE_HALF_W = 9;
const LANE_OFFSETS = [0, -4, 4, -2, 2, -5, 5];
const MAX_PARTICLES = 32;

function sampleTrackPoint(lapFraction, laneOffset = 0) {
  const r = LANE_R + laneOffset;
  const s = STRAIGHT_HALF;
  const arc = Math.PI * r;
  const perim = 4 * s + 2 * arc;
  const d = (((lapFraction % 1) + 1) % 1) * perim;

  if (d < s) {
    return { x: CX + d, y: CY + r, flipX: false };
  }
  if (d < s + arc) {
    const a = Math.PI / 2 - (d - s) / r;
    return {
      x: CX + s + r * Math.cos(a),
      y: CY + r * Math.sin(a),
      flipX: a <= 0,
    };
  }
  if (d < 3 * s + arc) {
    return { x: CX + s - (d - s - arc), y: CY - r, flipX: true };
  }
  if (d < 3 * s + 2 * arc) {
    const a = -Math.PI / 2 - (d - 3 * s - arc) / r;
    return {
      x: CX - s + r * Math.cos(a),
      y: CY + r * Math.sin(a),
      flipX: a >= -Math.PI,
    };
  }
  return { x: CX - s + (d - 3 * s - 2 * arc), y: CY + r, flipX: false };
}

function parseHex(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Crisp, zero-antialiasing pixel-art oval stadium rasterizer via exact signed distance.
function rasterizeStadium(ctx, w, h, cx, cy, straightHalf, laneR, laneHalfW, stripeW = 10) {
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const C = {
    surround: parseHex('#dde5cc'),
    outline: parseHex('#4a3728'),
    chalk: parseHex('#fff5e4'),
    clay: parseHex('#c9714d'),
    dash: parseHex('#e8a98a'),
    grassA: parseHex('#7da672'),
    grassB: parseHex('#89b37d'),
  };

  const outerOutline = laneR + laneHalfW + 2;
  const outerChalk = laneR + laneHalfW;
  const outerClay = laneR + laneHalfW - 1;
  const innerChalk = laneR - laneHalfW + 1;
  const innerGrass = laneR - laneHalfW;

  for (let y = 0; y < h; y++) {
    const py = y + 0.5;
    const dy = py - cy;
    for (let x = 0; x < w; x++) {
      const px = x + 0.5;
      const dx = Math.max(0, Math.abs(px - cx) - straightHalf);
      const dist = Math.hypot(dx, dy);

      let rgb;
      if (dist > outerOutline) {
        rgb = C.surround;
      } else if (dist > outerChalk) {
        rgb = C.outline;
      } else if (dist > outerClay) {
        rgb = C.chalk;
      } else if (dist > innerChalk) {
        // Hard-edged dashed center lane divider
        const onMid = Math.abs(dist - laneR) <= 0.55;
        const dashPhase = dx === 0
          ? Math.floor(px / 4) & 1
          : Math.floor((Math.atan2(dy, px - (px > cx ? cx + straightHalf : cx - straightHalf)) * laneR) / 4) & 1;
        rgb = onMid && dashPhase === 0 ? C.dash : C.clay;
      } else if (dist > innerGrass) {
        rgb = C.chalk;
      } else {
        rgb = (Math.floor(x / stripeW) & 1) === 0 ? C.grassA : C.grassB;
      }

      const idx = (y * w + x) * 4;
      data[idx] = rgb[0];
      data[idx + 1] = rgb[1];
      data[idx + 2] = rgb[2];
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function buildTrackBackdrop() {
  const off = document.createElement('canvas');
  off.width = W;
  off.height = H;
  const ctx = off.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  rasterizeStadium(ctx, W, H, CX, CY, STRAIGHT_HALF, LANE_R, LANE_HALF_W, 10);

  // Subtle corner pixel grass tufts & tiny daisies
  for (const [tx, ty, flower] of [
    [14, 14, true], [34, 82, false], [336, 16, true],
    [324, 80, false], [20, 50, false], [342, 54, true],
  ]) {
    ctx.fillStyle = '#9bb580';
    ctx.fillRect(tx, ty, 3, 2);
    ctx.fillRect(tx + 1, ty - 1, 1, 1);
    if (flower) {
      ctx.fillStyle = '#fffaf2';
      ctx.fillRect(tx + 1, ty - 2, 1, 1);
    }
  }

  // Cozy infield props: ceramic water bowl + berry yarn ball + subtle paw emblem
  ctx.fillStyle = '#fffaf2';
  ctx.fillRect(112, 49, 10, 4);
  ctx.fillStyle = '#73b3d6';
  ctx.fillRect(113, 49, 8, 2);

  ctx.fillStyle = '#d96b75';
  ctx.fillRect(240, 47, 6, 5);
  ctx.fillRect(241, 46, 4, 7);
  ctx.fillStyle = '#f5a8b0';
  ctx.fillRect(241, 48, 3, 1);
  ctx.fillRect(246, 51, 3, 1);

  ctx.fillStyle = '#6c9462';
  ctx.fillRect(CX - 3, CY - 1, 6, 4);
  ctx.fillRect(CX - 4, CY - 4, 2, 2);
  ctx.fillRect(CX - 1, CY - 5, 2, 2);
  ctx.fillRect(CX + 2, CY - 4, 2, 2);

  // Checkered start/finish strip on bottom straightaway
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 2; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#fffaf2' : '#3b2b20';
      ctx.fillRect(CX - 2 + col * 2, CY + LANE_R - 8 + row * 2, 2, 2);
    }
  }

  return off;
}

// Mini pixel preview cards for the Battle Mode & Map selector (96x34 logical pixels)
export function renderStylePreview(canvas, style, catId = 'mochi') {
  const pw = 96;
  const ph = 34;
  canvas.width = pw;
  canvas.height = ph;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const chosenCat = getCat(catId);
  const rival = chosenCat.id === 'matcha' ? getCat('sakura') : getCat('matcha');

  if (style === 'track') {
    rasterizeStadium(ctx, pw, ph, 48, 17, 22, 10, 4, 6);
    for (let row = 0; row < 4; row++) {
      ctx.fillStyle = row % 2 === 0 ? '#fffaf2' : '#3b2b20';
      ctx.fillRect(47, 23 + row * 2, 2, 2);
    }
    drawCat(ctx, { pose: 'run', frame: 0, cat: chosenCat, x: 52, y: 18, flipX: false });
    drawCat(ctx, { pose: 'run', frame: 2, cat: rival, x: 26, y: 1, flipX: true });
    return;
  }

  if (style === 'beach') {
    ctx.fillStyle = '#7ec8e3';
    ctx.fillRect(0, 0, pw, 9);
    ctx.fillStyle = '#ffe58f';
    ctx.fillRect(80, 2, 5, 5);
    ctx.fillStyle = '#2da4bf';
    ctx.fillRect(0, 9, pw, 6);
    ctx.fillStyle = '#e5fbff';
    ctx.fillRect(10, 11, 8, 1);
    ctx.fillRect(46, 13, 10, 1);
    ctx.fillRect(0, 15, pw, 1);
    ctx.fillStyle = '#f3d79e';
    ctx.fillRect(0, 16, pw, ph - 16);
    // Mini palm tree
    ctx.fillStyle = '#825431';
    ctx.fillRect(14, 8, 2, 8);
    ctx.fillStyle = '#3f9c54';
    ctx.fillRect(10, 6, 10, 2);
    ctx.fillRect(12, 5, 6, 2);
    // Surf trail + cat
    const catX = 62;
    const catY = 17;
    const cols = [chosenCat.trail[0], '#54d0e0', '#fff7df'];
    for (let b = 0; b < cols.length; b++) {
      ctx.fillStyle = cols[b];
      ctx.fillRect(0, catY + 5 + b, catX + 2, 1);
    }
    drawCat(ctx, { pose: 'run', frame: 0, cat: chosenCat, x: catX, y: catY, flipX: false });
    return;
  }

  if (style === 'city') {
    ctx.fillStyle = '#191636';
    ctx.fillRect(0, 0, pw, 16);
    ctx.fillStyle = '#fff0bf';
    ctx.fillRect(82, 3, 4, 4);
    ctx.fillStyle = '#191636';
    ctx.fillRect(84, 2, 3, 4);
    for (const [bx, bh, bw, col] of [
      [2, 12, 12, '#ffd170'], [16, 15, 13, '#6ce5ff'], [31, 10, 11, '#ff86bc'],
      [44, 14, 14, '#ffd170'], [60, 11, 12, '#6ce5ff'], [74, 13, 12, '#ff86bc'],
    ]) {
      ctx.fillStyle = '#110f24';
      ctx.fillRect(bx, 16 - bh, bw, bh);
      ctx.fillStyle = col;
      for (let wy = 16 - bh + 2; wy < 14; wy += 3) {
        for (let wx = bx + 2; wx < bx + bw - 2; wx += 3) {
          ctx.fillRect(wx, wy, 1, 1);
        }
      }
    }
    ctx.fillStyle = '#595e82';
    ctx.fillRect(0, 16, pw, 2);
    ctx.fillStyle = '#25273d';
    ctx.fillRect(0, 18, pw, ph - 18);
    ctx.fillStyle = '#4f557d';
    for (let x = 4; x < pw; x += 12) ctx.fillRect(x, 26, 6, 1);
    const catX = 62;
    const catY = 17;
    const cols = [chosenCat.trail[0], '#6ce5ff', '#ff7eb6'];
    for (let b = 0; b < cols.length; b++) {
      ctx.fillStyle = cols[b];
      ctx.fillRect(0, catY + 5 + b, catX + 2, 1);
    }
    drawCat(ctx, { pose: 'sprint', frame: 0, cat: chosenCat, x: catX, y: catY, flipX: false });
    return;
  }

  if (style === 'jungle') {
    ctx.fillStyle = '#11301e';
    ctx.fillRect(0, 0, pw, 8);
    ctx.fillStyle = '#1d5232';
    ctx.fillRect(0, 8, pw, 8);
    for (const [tx, tw] of [[4, 16], [26, 18], [52, 16], [76, 18]]) {
      ctx.fillStyle = '#4e3320';
      ctx.fillRect(tx + 6, 9, 3, 7);
      ctx.fillStyle = '#2d7d46';
      ctx.fillRect(tx, 5, tw, 5);
      ctx.fillStyle = '#4fb35e';
      ctx.fillRect(tx + 3, 3, tw - 6, 3);
    }
    ctx.fillStyle = '#3f8f4e';
    ctx.fillRect(0, 15, pw, 2);
    ctx.fillStyle = '#3b2f21';
    ctx.fillRect(0, 17, pw, ph - 17);
    ctx.fillStyle = '#33281c';
    ctx.fillRect(0, 25, pw, 5);
    const catX = 62;
    const catY = 17;
    const cols = [chosenCat.trail[0], '#65d67a', '#fde68a'];
    for (let b = 0; b < cols.length; b++) {
      ctx.fillStyle = cols[b];
      ctx.fillRect(0, catY + 5 + b, catX + 2, 1);
    }
    drawCat(ctx, { pose: 'run', frame: 0, cat: chosenCat, x: catX, y: catY, flipX: false });
    return;
  }

  if (style === 'mountain') {
    ctx.fillStyle = '#68a4d4';
    ctx.fillRect(0, 0, pw, 9);
    ctx.fillStyle = '#9ecbeb';
    ctx.fillRect(0, 9, pw, 7);
    for (const [px, peakH, col] of [[18, 12, '#465c78'], [46, 14, '#5c7899'], [76, 11, '#465c78']]) {
      for (let row = 0; row < peakH; row++) {
        const w = row * 2 + 2;
        ctx.fillStyle = row < 4 ? '#f4f9fd' : col;
        ctx.fillRect(px - row, 16 - peakH + row, w, 1);
      }
    }
    ctx.fillStyle = '#b8cfe0';
    ctx.fillRect(0, 16, pw, 1);
    ctx.fillStyle = '#dce8f2';
    ctx.fillRect(0, 17, pw, ph - 17);
    ctx.fillStyle = '#d0dfec';
    ctx.fillRect(0, 25, pw, 5);
    const catX = 62;
    const catY = 17;
    const cols = [chosenCat.trail[0], '#7dd3fc', '#ffffff'];
    for (let b = 0; b < cols.length; b++) {
      ctx.fillStyle = cols[b];
      ctx.fillRect(0, catY + 5 + b, catX + 2, 1);
    }
    drawCat(ctx, { pose: 'run', frame: 0, cat: chosenCat, x: catX, y: catY, flipX: false });
    return;
  }

  if (style === 'duel') {
    // Sunset pixel dojo arena preview with 2 facing cats + mini HP bars + golden clash spark
    ctx.fillStyle = '#261a38';
    ctx.fillRect(0, 0, pw, 12);
    ctx.fillStyle = '#47254a';
    ctx.fillRect(0, 12, pw, 10);
    ctx.fillStyle = '#5c3b2e';
    ctx.fillRect(0, 22, pw, ph - 22);
    ctx.fillStyle = '#7c513e';
    ctx.fillRect(0, 22, pw, 2);
    // Mini 10-HP bars at top left & top right
    ctx.fillStyle = '#171124';
    ctx.fillRect(6, 4, 30, 4);
    ctx.fillRect(pw - 36, 4, 30, 4);
    ctx.fillStyle = '#5ec76a';
    ctx.fillRect(7, 5, 24, 2);
    ctx.fillStyle = '#e85d6c';
    ctx.fillRect(pw - 35, 5, 22, 2);
    // Golden center clash spark
    ctx.fillStyle = '#ffcf5c';
    ctx.fillRect(47, 13, 2, 8);
    ctx.fillRect(44, 16, 8, 2);
    ctx.fillStyle = '#fff9d9';
    ctx.fillRect(47, 16, 2, 2);
    drawCat(ctx, { pose: 'sprint', frame: 0, cat: chosenCat, x: 18, y: 12, flipX: false });
    drawCat(ctx, { pose: 'sprint', frame: 1, cat: rival, x: 62, y: 12, flipX: true });
    return;
  }

  // Space mini preview: starry cosmos + stepped rainbow + flying cat
  ctx.fillStyle = '#141526';
  ctx.fillRect(0, 0, pw, ph);
  ctx.fillStyle = '#fff4d6';
  for (const [sx, sy] of [[8, 6], [24, 26], [42, 5], [72, 28], [86, 8], [16, 22], [60, 4]]) {
    ctx.fillRect(sx, sy, 1, 1);
  }
  const catX = 62;
  const catY = 11;
  const colors = chosenCat.trail;
  let xEnd = catX + 3;
  while (xEnd > 0) {
    const col = Math.floor((xEnd - 1) / 5);
    const xStart = Math.max(0, col * 5);
    const wave = (col & 1) === 0 ? 0 : 1;
    for (let b = 0; b < colors.length; b++) {
      ctx.fillStyle = colors[b];
      ctx.fillRect(xStart, catY + 3 + b + wave, xEnd - xStart, 1);
    }
    xEnd = xStart;
  }
  drawCat(ctx, { pose: 'sprint', frame: 0, cat: chosenCat, x: catX, y: catY, flipX: false });
}

export function createTrainingTrack(canvas, lapLabelEl, standingsStripEl = null, initialCat = STARTER_CAT) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const backdrop = buildTrackBackdrop();

  let mode = 'solo'; // 'solo' | 'battle'
  let soloCat = typeof initialCat === 'string' ? getCat(initialCat) : initialCat;
  let targetDist = 0;
  let displayDist = 0;
  let rollingWpm = 0;
  let isActive = false;
  let stumbleMs = 0;

  // Multi-cat battle state
  let youId = null;
  let battleRacers = new Map();
  let battleOrder = [];
  let localTrackChars = 0;
  let localLiveWpm = 0;
  let lastStripKey = '';

  let animTime = 0;
  let dustCooldown = 0;
  let lastLapShown = -1;
  let rafId = null;
  let lastFrameMs = 0;
  let enabled = true;

  const particles = Array.from({ length: MAX_PARTICLES }, () => ({
    alive: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 0.4,
    color: '#fff2dc',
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

  function updateSoloHud() {
    const completedLaps = Math.floor(displayDist / LAP_CHARS);
    if (completedLaps !== lastLapShown) {
      lastLapShown = completedLaps;
      if (lapLabelEl) lapLabelEl.textContent = `${soloCat.name.toUpperCase()} · LAPS ${completedLaps}`;
    }
  }

  function updateBattleStrip(ranked) {
    if (!standingsStripEl) return;
    let shown;
    if (ranked.length <= 5) {
      shown = ranked;
    } else {
      const top4 = ranked.slice(0, 4);
      const me = ranked.find((r) => r.id === youId);
      shown = me && !top4.some((r) => r.id === youId) ? [...top4, me] : ranked.slice(0, 5);
    }

    let key = '';
    for (const r of shown) {
      const laps = (r.displayDist / LAP_CHARS).toFixed(1);
      key += `${r.rank}:${r.id}:${r.name}:${laps}|`;
    }
    if (key === lastStripKey) return;
    lastStripKey = key;

    standingsStripEl.replaceChildren();
    for (const r of shown) {
      const pill = document.createElement('span');
      pill.className = `track-lap-pill${r.id === youId ? ' is-you' : ''}`;
      const shortName = r.name.length > 9 ? `${r.name.slice(0, 8)}…` : r.name;
      const laps = (r.displayDist / LAP_CHARS).toFixed(1);
      pill.textContent = `#${r.rank} ${shortName} ${laps}L`;
      standingsStripEl.appendChild(pill);
    }
  }

  function renderParticles(dt) {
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
  }

  function renderSoloFrame(dt) {
    const deltaDist = targetDist - displayDist;
    const step = deltaDist > 0.01 ? deltaDist * Math.min(1, dt * 8.5) : deltaDist;
    displayDist += step;
    const charsPerSec = dt > 0 ? step / dt : 0;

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
    const pos = sampleTrackPoint(displayDist / LAP_CHARS, 0);

    dustCooldown -= dt;
    if ((pose === 'run' || pose === 'sprint') && dustCooldown <= 0) {
      const dir = pos.flipX ? 1 : -1;
      const tailX = pos.x + dir * 6;
      const pawY = pos.y + 3;
      spawnParticle(tailX, pawY, dir * 10, -4 - Math.random() * 6, 0.35, '#fff0d6', 2);
      if (pose === 'sprint') {
        const sparkColor = Math.random() > 0.5 ? '#f5b841' : '#fff4c2';
        spawnParticle(tailX, pos.y - 2 + Math.random() * 4, dir * 18, (Math.random() - 0.5) * 6, 0.28, sparkColor, 1);
      }
      dustCooldown = pose === 'sprint' ? 0.06 : 0.12;
    }

    ctx.drawImage(backdrop, 0, 0);
    renderParticles(dt);

    ctx.fillStyle = 'rgba(43, 30, 22, 0.32)';
    ctx.fillRect(Math.round(pos.x - 5), Math.round(pos.y + 3), 10, 2);

    drawCat(ctx, {
      pose,
      frame,
      cat: soloCat,
      x: pos.x - SPRITE_W / 2,
      y: pos.y - SPRITE_H + 4,
      flipX: pos.flipX,
    });

    updateSoloHud();
  }

  function renderBattleFrame(dt) {
    animTime += dt;
    dustCooldown -= dt;
    const emitDust = isActive && dustCooldown <= 0;
    if (emitDust) dustCooldown = 0.11;

    const all = battleOrder.map((id) => battleRacers.get(id)).filter(Boolean);
    const drawList = [];

    for (let i = 0; i < all.length; i++) {
      const r = all[i];
      const isYou = r.id === youId;
      const target = isYou ? Math.max(r.serverChars, localTrackChars) : r.serverChars;
      const wpm = isYou && isActive ? Math.max(r.wpm, localLiveWpm) : r.wpm;
      const diff = target - r.displayDist;
      const step = Math.abs(diff) > 0.02 ? diff * Math.min(1, dt * 8.5) : diff;
      r.displayDist += step;
      const cps = dt > 0 ? step / dt : 0;

      const laneOffset = LANE_OFFSETS[i % LANE_OFFSETS.length];
      const pos = sampleTrackPoint(r.displayDist / LAP_CHARS, laneOffset);

      let pose = 'idle';
      let fps = 2.2;
      if (isYou && stumbleMs > 0) {
        pose = 'stumble';
        fps = 1;
      } else if (isActive && (cps >= 0.6 || wpm > 0)) {
        pose = wpm >= 70 ? 'sprint' : 'run';
        fps = Math.min(16, Math.max(6, 6 + wpm * 0.1));
      }
      const frame = Math.floor(animTime * fps) % poseFrameCount(pose);

      if (emitDust && (pose === 'run' || pose === 'sprint')) {
        const dir = pos.flipX ? 1 : -1;
        spawnParticle(pos.x + dir * 6, pos.y + 3, dir * 10, -4, 0.3, '#fff0d6', 1);
      }

      drawList.push({ r, isYou, pos, pose, frame });
    }

    // Rank racers by progress for badge + crisp lap strip
    const ranked = [...all]
      .sort((a, b) => (b.displayDist - a.displayDist) || a.id.localeCompare(b.id))
      .map((r, idx) => ({ ...r, rank: idx + 1 }));
    const meRanked = ranked.find((r) => r.id === youId);
    if (lapLabelEl) {
      if (meRanked) {
        const myLaps = (meRanked.displayDist / LAP_CHARS).toFixed(1);
        lapLabelEl.textContent = `RANK #${meRanked.rank}/${ranked.length} · ${myLaps} LAPS`;
      } else {
        lapLabelEl.textContent = 'TRACK BATTLE';
      }
    }
    updateBattleStrip(ranked);

    ctx.drawImage(backdrop, 0, 0);
    renderParticles(dt);

    // Painter's Y-sort so lower/outer cats pass naturally in front when overtaking
    drawList.sort((a, b) => a.pos.y - b.pos.y);

    for (const item of drawList) {
      const { r, isYou, pos, pose, frame } = item;
      const cat = getCat(r.cat_id);
      ctx.fillStyle = 'rgba(43, 30, 22, 0.3)';
      ctx.fillRect(Math.round(pos.x - 5), Math.round(pos.y + 3), 10, 2);

      drawCat(ctx, {
        pose,
        frame,
        cat,
        x: pos.x - SPRITE_W / 2,
        y: pos.y - SPRITE_H + 4,
        flipX: pos.flipX,
        outfit: { hat_id: r.hat_id, necklace_id: r.necklace_id },
      });

      // Tiny golden pointer above YOUR cat so you never lose it during overtakes
      if (isYou) {
        const mx = Math.round(pos.x);
        const my = Math.round(pos.y - SPRITE_H);
        ctx.fillStyle = '#3b2b20';
        ctx.fillRect(mx - 2, my - 1, 5, 2);
        ctx.fillStyle = '#f5b841';
        ctx.fillRect(mx - 1, my - 1, 3, 1);
        ctx.fillRect(mx, my, 1, 1);
      }
    }
  }

  function renderFrame(dt) {
    if (stumbleMs > 0) stumbleMs = Math.max(0, stumbleMs - dt * 1000);
    if (mode === 'battle') renderBattleFrame(dt);
    else renderSoloFrame(dt);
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

  function setCat(catOrId) {
    soloCat = typeof catOrId === 'string' ? getCat(catOrId) : catOrId;
    lastLapShown = -1;
    if (mode === 'solo') updateSoloHud();
  }

  function updateTelemetry({ trackChars, liveWpm, active }) {
    mode = 'solo';
    targetDist = trackChars;
    rollingWpm = liveWpm;
    isActive = active;
  }

  function setBattleState({ racers: list, youId: me, racing }) {
    mode = 'battle';
    youId = me ?? youId;
    isActive = racing;
    const seen = new Set();
    const nextOrder = [];
    for (const r of list) {
      seen.add(r.id);
      nextOrder.push(r.id);
      const prev = battleRacers.get(r.id);
      if (prev) {
        prev.name = r.name;
        prev.cat_id = r.cat_id;
        prev.hat_id = r.hat_id || null;
        prev.necklace_id = r.necklace_id || null;
        prev.serverChars = r.chars;
        prev.wpm = r.wpm;
      } else {
        battleRacers.set(r.id, {
          id: r.id,
          name: r.name,
          cat_id: r.cat_id,
          hat_id: r.hat_id || null,
          necklace_id: r.necklace_id || null,
          serverChars: r.chars,
          displayDist: r.chars,
          wpm: r.wpm,
        });
      }
    }
    for (const id of battleRacers.keys()) {
      if (!seen.has(id)) battleRacers.delete(id);
    }
    battleOrder = nextOrder;
  }

  function applyBattleTick(tickRacers) {
    for (const tr of tickRacers) {
      const r = battleRacers.get(tr.id);
      if (!r) continue;
      r.serverChars = tr.chars;
      r.wpm = tr.wpm;
    }
  }

  function setLocalProgress({ trackChars, liveWpm }) {
    localTrackChars = trackChars;
    localLiveWpm = liveWpm;
  }

  function triggerError() {
    stumbleMs = 180;
    const dist = mode === 'battle'
      ? (battleRacers.get(youId)?.displayDist ?? 0)
      : displayDist;
    const pos = sampleTrackPoint(dist / LAP_CHARS, 0);
    spawnParticle(pos.x + (pos.flipX ? -4 : 4), pos.y - 10, 0, -14, 0.32, '#5caad6', 2);
  }

  function reset() {
    targetDist = 0;
    displayDist = 0;
    rollingWpm = 0;
    localTrackChars = 0;
    localLiveWpm = 0;
    isActive = false;
    stumbleMs = 0;
    lastLapShown = -1;
    lastStripKey = '';
    for (const r of battleRacers.values()) {
      r.serverChars = 0;
      r.displayDist = 0;
      r.wpm = 0;
    }
    for (let i = 0; i < MAX_PARTICLES; i++) particles[i].alive = false;
    if (standingsStripEl) standingsStripEl.replaceChildren();
    if (mode === 'solo') updateSoloHud();
  }

  updateSoloHud();
  startLoop();

  return {
    setCat,
    updateTelemetry,
    setBattleState,
    applyBattleTick,
    setLocalProgress,
    triggerError,
    reset,
    start,
    stop,
  };
}
