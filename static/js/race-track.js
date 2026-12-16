import { drawCat, getCat, poseFrameCount, SPRITE_H, SPRITE_W } from './cat-sprites.js';

const W = 360;
const H = 128;
const STAR_COUNT = 34;
const SPARK_COUNT = 32;

export function createRaceTrack(canvas, rankBadgeEl, labelsEl) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  // Parallax twinkling pixel stars
  const stars = Array.from({ length: STAR_COUNT }, (_, i) => ({
    x: ((i * 53) % W),
    y: 5 + ((i * 29) % (H - 10)),
    layer: i % 2, // 0 = distant dot, 1 = brighter twinkle cross
    phase: i * 0.7,
  }));

  // Pooled rainbow star sparkles
  const sparks = Array.from({ length: SPARK_COUNT }, () => ({
    alive: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 0.35,
    color: '#ffffff',
  }));

  let youId = null;
  let racing = false;
  let localTrackChars = 0;
  let localLiveWpm = 0;
  let localStumbleMs = 0;
  let racers = new Map(); // id -> { id, name, cat_id, is_bot, serverChars, displayChars, wpm, order }
  let racerOrder = [];

  let animTime = 0;
  let sparkCooldown = 0;
  let rafId = null;
  let lastFrameMs = 0;
  let active = false;
  let lastLabelKey = '';
  const labelNodes = [];

  function spawnSpark(x, y, vx, vy, color, maxLife = 0.35) {
    for (let i = 0; i < SPARK_COUNT; i++) {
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
        return;
      }
    }
  }

  function setState({ racers: list, youId: me, racing: isRacing }) {
    youId = me ?? youId;
    racing = isRacing;
    const seen = new Set();
    const nextOrder = [];
    for (const r of list) {
      seen.add(r.id);
      nextOrder.push(r.id);
      const prev = racers.get(r.id);
      if (prev) {
        prev.name = r.name;
        prev.cat_id = r.cat_id;
        prev.hat_id = r.hat_id || null;
        prev.necklace_id = r.necklace_id || null;
        prev.is_bot = r.is_bot;
        prev.serverChars = r.chars;
        prev.wpm = r.wpm;
      } else {
        racers.set(r.id, {
          id: r.id,
          name: r.name,
          cat_id: r.cat_id,
          hat_id: r.hat_id || null,
          necklace_id: r.necklace_id || null,
          is_bot: r.is_bot,
          serverChars: r.chars,
          displayChars: r.chars,
          wpm: r.wpm,
        });
      }
    }
    for (const id of racers.keys()) {
      if (!seen.has(id)) racers.delete(id);
    }
    racerOrder = nextOrder;
  }

  function applyTick(tickRacers) {
    for (const tr of tickRacers) {
      const r = racers.get(tr.id);
      if (!r) continue;
      r.serverChars = tr.chars;
      r.wpm = tr.wpm;
    }
  }

  function setLocalProgress({ trackChars, liveWpm }) {
    localTrackChars = trackChars;
    localLiveWpm = liveWpm;
  }

  function triggerLocalError() {
    localStumbleMs = 180;
  }

  function reset() {
    localTrackChars = 0;
    localLiveWpm = 0;
    localStumbleMs = 0;
    for (const r of racers.values()) {
      r.serverChars = 0;
      r.displayChars = 0;
      r.wpm = 0;
    }
    for (const s of sparks) s.alive = false;
    lastLabelKey = '';
  }

  function drawRainbowTrail(cat, catX, catY, bandH, waveTick) {
    const colors = cat.trail;
    const totalH = colors.length * bandH;
    const startY = Math.round(catY + (SPRITE_H - totalH) / 2);
    const tailX = Math.round(catX + 3);
    const segW = 6;

    // Grid-aligned stepped rainbow streaming unbroken all the way back to x = 0
    let xEnd = tailX;
    while (xEnd > 0) {
      const col = Math.floor((xEnd - 1) / segW);
      const xStart = Math.max(0, col * segW);
      const drawW = xEnd - xStart;
      const waveOffset = ((col + waveTick) & 1) === 0 ? 0 : 1;
      for (let b = 0; b < colors.length; b++) {
        ctx.fillStyle = colors[b];
        ctx.fillRect(xStart, startY + b * bandH + waveOffset, drawW, bandH);
      }
      xEnd = xStart;
    }
  }

  function syncLaneLabels(visible, topPad, laneH) {
    if (!labelsEl) return;
    let key = `${visible.length}|${racing ? 1 : 0}`;
    for (let i = 0; i < visible.length; i++) {
      const r = visible[i];
      key += `|${r.id}:${r.name}:${r.id === youId ? 1 : 0}:${racing ? r.effectiveWpm : 0}`;
    }
    if (key === lastLabelKey) return;
    lastLabelKey = key;

    while (labelNodes.length < visible.length) {
      const el = document.createElement('div');
      el.className = 'race-lane-label';
      const nameSpan = document.createElement('span');
      const wpmSpan = document.createElement('span');
      wpmSpan.className = 'race-lane-wpm';
      el.append(nameSpan, wpmSpan);
      labelsEl.appendChild(el);
      labelNodes.push({ el, nameSpan, wpmSpan });
    }
    for (let i = visible.length; i < labelNodes.length; i++) {
      labelNodes[i].el.hidden = true;
    }

    for (let i = 0; i < visible.length; i++) {
      const r = visible[i];
      const node = labelNodes[i];
      const laneCy = topPad + i * laneH + laneH / 2;
      const isYou = r.id === youId;
      node.el.hidden = false;
      node.el.classList.toggle('is-you', isYou);
      node.el.style.top = `${(laneCy / H) * 100}%`;
      const displayName = r.name.length > 12 ? `${r.name.slice(0, 11)}…` : r.name;
      node.nameSpan.textContent = isYou ? `▸ ${displayName}` : displayName;
      node.wpmSpan.textContent = racing && r.effectiveWpm > 0 ? `${r.effectiveWpm} wpm` : '';
    }
  }

  function renderFrame(dt) {
    animTime += dt;
    if (localStumbleMs > 0) localStumbleMs = Math.max(0, localStumbleMs - dt * 1000);

    const all = racerOrder.map((id) => racers.get(id)).filter(Boolean);

    // Interpolate displayChars smoothly
    let leaderChars = 0;
    let leaderWpm = 0;
    for (const r of all) {
      const target = r.id === youId ? Math.max(r.serverChars, localTrackChars) : r.serverChars;
      const wpm = r.id === youId && racing ? Math.max(r.wpm, localLiveWpm) : r.wpm;
      r.effectiveWpm = wpm;
      const diff = target - r.displayChars;
      r.displayChars += Math.abs(diff) > 0.02 ? diff * Math.min(1, dt * 9) : diff;
      if (r.displayChars > leaderChars) leaderChars = r.displayChars;
      if (wpm > leaderWpm) leaderWpm = wpm;
    }

    // Compute live ranking (used for badge and Spotlight mode when >6 racers)
    const ranked = [...all].sort((a, b) => (b.displayChars - a.displayChars) || a.id.localeCompare(b.id));
    const youRank = ranked.findIndex((r) => r.id === youId) + 1;
    if (rankBadgeEl) {
      if (all.length > 0 && youRank > 0) {
        rankBadgeEl.textContent = `RANK #${youRank} / ${all.length}`;
      } else {
        rankBadgeEl.textContent = 'NYAN BATTLE';
      }
    }

    // Select visible lanes: all racers up to 6; Spotlight (Top 4 + You) for 7+
    let visible;
    let spotlightSplit = false;
    if (all.length <= 6) {
      visible = all;
    } else {
      const top4 = ranked.slice(0, 4);
      const me = racers.get(youId);
      if (me && !top4.some((r) => r.id === youId)) {
        visible = [...top4, me];
        spotlightSplit = true;
      } else {
        visible = ranked.slice(0, 5);
      }
    }

    // Deep space background
    ctx.fillStyle = '#141526';
    ctx.fillRect(0, 0, W, H);

    // Parallax scrolling pixel stars
    const scrollBase = racing ? 24 + leaderWpm * 1.15 : 14;
    for (let i = 0; i < STAR_COUNT; i++) {
      const st = stars[i];
      st.x -= scrollBase * (st.layer === 1 ? 1.0 : 0.45) * dt;
      if (st.x < -3) {
        st.x = W + 2;
        st.y = 4 + ((i * 37 + Math.floor(animTime * 11)) % (H - 8));
      }
      const sx = Math.round(st.x);
      const sy = Math.round(st.y);
      const twinkle = Math.sin(animTime * 4.5 + st.phase);
      if (st.layer === 0) {
        ctx.fillStyle = twinkle > 0 ? '#54588a' : '#35385c';
        ctx.fillRect(sx, sy, 1, 1);
      } else {
        ctx.fillStyle = twinkle > 0.2 ? '#fff4d6' : '#9aa3d9';
        ctx.fillRect(sx, sy, 1, 1);
        if (twinkle > 0.35) {
          ctx.fillRect(sx - 1, sy, 3, 1);
          ctx.fillRect(sx, sy - 1, 1, 3);
        }
      }
    }

    // Update sparkles
    for (let i = 0; i < SPARK_COUNT; i++) {
      const s = sparks[i];
      if (!s.alive) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.alive = false;
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      ctx.globalAlpha = Math.max(0, s.life / s.maxLife);
      ctx.fillStyle = s.color;
      ctx.fillRect(Math.round(s.x), Math.round(s.y), 2, 1);
    }
    ctx.globalAlpha = 1;

    const count = Math.max(1, visible.length);
    const topPad = 8;
    const laneH = (H - topPad * 2) / count;
    const bandH = count <= 4 ? 2 : 1;
    const waveTick = Math.floor(animTime * 9);
    sparkCooldown -= dt;
    const emitSpark = racing && sparkCooldown <= 0;
    if (emitSpark) sparkCooldown = 0.08;

    for (let i = 0; i < visible.length; i++) {
      const r = visible[i];
      const cat = getCat(r.cat_id);
      const laneTop = topPad + i * laneH;
      const laneCy = laneTop + laneH / 2;
      const isYou = r.id === youId;

      // Subtle lane tint for YOU + divider lines
      if (isYou) {
        ctx.fillStyle = 'rgba(229, 169, 92, 0.08)';
        ctx.fillRect(0, Math.round(laneTop), W, Math.round(laneH));
      }
      if (i > 0) {
        ctx.fillStyle = spotlightSplit && i === 4 ? 'rgba(229, 169, 92, 0.35)' : 'rgba(255, 255, 255, 0.05)';
        ctx.fillRect(0, Math.round(laneTop), W, 1);
      }

      // Compute relative horizontal X (leaves clean margin for crisp left-edge name pills)
      let catX;
      if (leaderChars < 40) {
        catX = 66 + (r.displayChars / 40) * 190;
      } else {
        const span = Math.max(80, leaderChars * 0.45);
        const gap = Math.max(0, leaderChars - r.displayChars);
        catX = Math.max(62, 294 - (gap / span) * 224);
      }
      const bob = racing && r.effectiveWpm > 0 ? (Math.sin(animTime * 11 + i) > 0 ? -1 : 0) : 0;
      const catY = laneCy - SPRITE_H / 2 + bob;

      // Unbroken Nyan Cat rainbow trail streaming all the way back to the left edge
      const waveRate = racing ? Math.floor(animTime * (7 + Math.min(10, r.effectiveWpm * 0.08))) : waveTick;
      drawRainbowTrail(cat, catX, catY, bandH, waveRate + i);

      // Emit trailing pixel star sparkles for fast cats
      if (emitSpark && r.effectiveWpm >= 55) {
        const sc = cat.trail[Math.floor(Math.random() * cat.trail.length)];
        spawnSpark(catX - 4, catY + 2 + Math.random() * 8, -45 - r.effectiveWpm * 0.4, (Math.random() - 0.5) * 14, sc);
      }

      let pose = 'idle';
      let fps = 2.5;
      if (isYou && localStumbleMs > 0) {
        pose = 'stumble';
        fps = 1;
      } else if (racing) {
        pose = r.effectiveWpm >= 65 ? 'sprint' : 'run';
        fps = Math.min(16, Math.max(6, 6 + r.effectiveWpm * 0.1));
      }
      const frame = Math.floor(animTime * fps) % poseFrameCount(pose);

      drawCat(ctx, {
        pose,
        frame,
        cat,
        x: catX,
        y: catY,
        flipX: false,
        outfit: { hat_id: r.hat_id, necklace_id: r.necklace_id },
      });

      // Tiny sweat-drop above player's cat on typo
      if (isYou && localStumbleMs > 0) {
        ctx.fillStyle = '#7bc4e8';
        ctx.fillRect(Math.round(catX + 12), Math.round(catY - 3), 2, 2);
      }
    }

    syncLaneLabels(visible, topPad, laneH);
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
    triggerLocalError,
    reset,
  };
}
