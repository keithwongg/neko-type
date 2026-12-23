import { compareCatsByRarity, getCat, RARITY_RANK, renderCatPreview, renderCatSilhouette } from './cat-sprites.js';
import { fetchJson } from './http.js';
import { createIcon } from './icons.js';

const MACHINE_W = 48;
const MACHINE_H = 58;

export function bestRevealRarity(pulls) {
  let best = 'common';
  for (const item of pulls || []) {
    if (item.event_race_lost) continue;
    if ((RARITY_RANK[item.rarity] ?? 0) > (RARITY_RANK[best] ?? 0)) {
      best = item.rarity;
    }
  }
  return best;
}

export function summarizeRevealPulls(pulls) {
  const list = pulls || [];
  if (list.length <= 5) {
    return list.map((item) => ({ ...item, count: 1 }));
  }
  const byCat = new Map();
  const lost = [];
  for (const item of list) {
    if (item.event_race_lost) {
      lost.push({ ...item, count: 1 });
      continue;
    }
    const prev = byCat.get(item.cat_id);
    if (prev) {
      prev.count += 1;
      prev.is_new = prev.is_new || Boolean(item.is_new);
      prev.refund_points += item.refund_points || 0;
    } else {
      byCat.set(item.cat_id, {
        cat_id: item.cat_id,
        name: item.name,
        rarity: item.rarity,
        is_new: Boolean(item.is_new),
        refund_points: item.refund_points || 0,
        event_race_lost: false,
        count: 1,
      });
    }
  }
  const grouped = [...byCat.values()].sort((a, b) => {
    const rd = (RARITY_RANK[b.rarity] ?? 0) - (RARITY_RANK[a.rarity] ?? 0);
    if (rd !== 0) return rd;
    if (a.is_new !== b.is_new) return a.is_new ? -1 : 1;
    return b.count - a.count;
  });
  return [...lost, ...grouped];
}
const STORAGE_GACHA_MUTED = 'neko_gacha_muted';
export const STORAGE_SYNC_PROMPT_DISMISSED = 'neko_gacha_sync_prompt_dismissed';
const SYNC_PROMPT_DELAY_MS = 600;

export function shouldPromptGachaSync(profile, dismissed = false) {
  return Boolean(profile) && !profile.is_synced && !dismissed;
}

// Zero-dependency Web Audio synth for crank clicks and per-rarity reveal chimes
function createGachaSfx() {
  let ctx = null;
  let muted = false;
  try {
    muted = localStorage.getItem(STORAGE_GACHA_MUTED) === '1';
  } catch { /* ignore */ }

  function ensureCtx() {
    if (muted) return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) ctx = new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(audioCtx, freq, startOffset, duration, type = 'triangle', gainPeak = 0.12) {
    const t0 = audioCtx.currentTime + startOffset;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  return {
    isMuted: () => muted,
    toggleMute() {
      muted = !muted;
      try {
        localStorage.setItem(STORAGE_GACHA_MUTED, muted ? '1' : '0');
      } catch { /* ignore */ }
      return muted;
    },
    playTick() {
      const c = ensureCtx();
      if (!c) return;
      tone(c, 320 + Math.random() * 90, 0, 0.045, 'square', 0.04);
    },
    playReveal(rarity) {
      const c = ensureCtx();
      if (!c) return;
      if (rarity === 'common') {
        tone(c, 523.25, 0.0, 0.14, 'triangle', 0.1);
        tone(c, 659.25, 0.08, 0.18, 'sine', 0.09);
      } else if (rarity === 'rare') {
        tone(c, 659.25, 0.0, 0.18, 'triangle', 0.11);
        tone(c, 830.61, 0.09, 0.2, 'triangle', 0.11);
        tone(c, 987.77, 0.18, 0.34, 'sine', 0.12);
      } else if (rarity === 'epic') {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, i) => {
          tone(c, f, i * 0.085, 0.28, 'triangle', 0.12);
          tone(c, f * 1.5, i * 0.085 + 0.02, 0.22, 'sine', 0.05);
        });
      } else if (rarity === 'legendary' || rarity === 'god' || rarity === 'event') {
        // Grand celebratory fanfare + warm major chord swell (extra shimmer for god/event)
        const fanfare = rarity === 'event'
          ? [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98, 2093.0, 2637.02]
          : rarity === 'god'
            ? [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98, 2093.0]
            : [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51];
        fanfare.forEach((f, i) => {
          tone(c, f, i * 0.08, i === fanfare.length - 1 ? 0.8 : 0.26, 'triangle', 0.14);
        });
        tone(c, 261.63, 0.36, 0.72, 'sine', 0.11);
        tone(c, 329.63, 0.38, 0.7, 'sine', 0.09);
        tone(c, 392.0, 0.4, 0.68, 'sine', 0.09);
      }
    },
  };
}

// Crisp round 8x8 pixel gacha capsule anchored at center (cx, cy)
function drawCapsule(ctx, cx, cy, topColor, hiColor) {
  const x = cx - 4;
  const y = cy - 4;
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(x + 2, y, 4, 8);
  ctx.fillRect(x + 1, y + 1, 6, 6);
  ctx.fillRect(x, y + 2, 8, 4);

  ctx.fillStyle = topColor;
  ctx.fillRect(x + 2, y + 1, 4, 3);
  ctx.fillRect(x + 1, y + 2, 6, 2);

  ctx.fillStyle = hiColor;
  ctx.fillRect(x + 2, y + 1, 2, 1);
  ctx.fillRect(x + 1, y + 2, 1, 1);

  ctx.fillStyle = '#fffaf2';
  ctx.fillRect(x + 1, y + 4, 6, 2);
  ctx.fillStyle = '#e6d7c3';
  ctx.fillRect(x + 2, y + 6, 4, 1);

  ctx.fillStyle = '#4a3728';
  ctx.fillRect(x + 1, y + 4, 6, 1);
  ctx.fillStyle = '#fffaf2';
  ctx.fillRect(x + 3, y + 4, 2, 1);
}

function drawGachaMachine(ctx, { crankPhase = 0, rolling = false, dropRarity = null, tick = 0 } = {}) {
  ctx.clearRect(0, 0, MACHINE_W, MACHINE_H);

  const OUT = '#4a3728';
  const BODY = '#d97736';
  const BODY_HI = '#f09d5e';
  const BODY_SH = '#b35622';
  const CREAM = '#fff5e4';
  const CREAM_SH = '#e6d3b8';

  // Soft floor shadow
  ctx.fillStyle = 'rgba(74, 55, 40, 0.16)';
  ctx.fillRect(9, 55, 30, 2);
  ctx.fillRect(11, 54, 26, 3);

  // Cat ears on top cap
  ctx.fillStyle = OUT;
  ctx.fillRect(12, 1, 2, 1);
  ctx.fillRect(11, 2, 4, 1);
  ctx.fillRect(11, 3, 5, 1);
  ctx.fillRect(10, 4, 7, 2);
  ctx.fillStyle = BODY;
  ctx.fillRect(12, 2, 2, 4);
  ctx.fillRect(11, 4, 5, 2);
  ctx.fillStyle = '#f4a3b0';
  ctx.fillRect(12, 3, 2, 2);

  ctx.fillStyle = OUT;
  ctx.fillRect(34, 1, 2, 1);
  ctx.fillRect(33, 2, 4, 1);
  ctx.fillRect(32, 3, 5, 1);
  ctx.fillRect(31, 4, 7, 2);
  ctx.fillStyle = BODY;
  ctx.fillRect(34, 2, 2, 4);
  ctx.fillRect(32, 4, 5, 2);
  ctx.fillStyle = '#f4a3b0';
  ctx.fillRect(34, 3, 2, 2);

  // Top lid cap + finial
  ctx.fillStyle = OUT;
  ctx.fillRect(12, 5, 24, 1);
  ctx.fillRect(9, 6, 30, 1);
  ctx.fillRect(8, 7, 32, 4);
  ctx.fillStyle = BODY;
  ctx.fillRect(12, 6, 24, 1);
  ctx.fillRect(9, 7, 30, 3);
  ctx.fillStyle = BODY_HI;
  ctx.fillRect(12, 6, 16, 1);
  ctx.fillRect(10, 7, 14, 1);
  ctx.fillStyle = BODY_SH;
  ctx.fillRect(35, 7, 4, 3);
  ctx.fillStyle = OUT;
  ctx.fillRect(22, 3, 4, 2);
  ctx.fillStyle = '#f5b82e';
  ctx.fillRect(23, 4, 2, 1);

  // Clear glass dome
  ctx.fillStyle = OUT;
  ctx.fillRect(8, 10, 32, 22);
  ctx.fillRect(7, 12, 34, 19);
  ctx.fillStyle = '#eaf6fb';
  ctx.fillRect(9, 11, 30, 20);
  ctx.fillRect(8, 13, 32, 17);
  ctx.fillStyle = '#d3ebf5';
  ctx.fillRect(36, 13, 3, 17);
  ctx.fillRect(9, 29, 30, 2);

  // Round gacha capsules inside dome
  const capsules = [
    { x: 14, y: 27, c: '#5b9bd5', h: '#a5cef2' },
    { x: 21, y: 27, c: '#e06c75', h: '#f7adb2' },
    { x: 28, y: 27, c: '#f5b82e', h: '#ffe694' },
    { x: 34, y: 27, c: '#9b5de5', h: '#d4b2fc' },
    { x: 14, y: 21, c: '#5eb884', h: '#a1e5bd' },
    { x: 20, y: 22, c: '#f5b82e', h: '#ffe694' },
    { x: 27, y: 21, c: '#f29ea6', h: '#ffd4d8' },
    { x: 33, y: 22, c: '#5b9bd5', h: '#a5cef2' },
    { x: 18, y: 16, c: '#9b5de5', h: '#d4b2fc' },
    { x: 25, y: 16, c: '#f09d5e', h: '#ffd2ab' },
    { x: 31, y: 16, c: '#e06c75', h: '#f7adb2' },
  ];
  for (let i = 0; i < capsules.length; i++) {
    const cap = capsules[i];
    const jx = rolling ? ((tick + i) % 3) - 1 : 0;
    const jy = rolling ? ((tick * 2 + i * 3) % 3) - 1 : 0;
    const cx = Math.max(13, Math.min(34, cap.x + jx));
    const cy = Math.max(15, Math.min(27, cap.y + jy));
    drawCapsule(ctx, cx, cy, cap.c, cap.h);
  }

  // Translucent glass highlights across dome
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.fillRect(10, 12, 2, 7);
  ctx.fillRect(11, 12, 2, 2);
  ctx.fillRect(10, 20, 1, 3);
  ctx.fillRect(36, 13, 1, 5);

  // Collar rim
  ctx.fillStyle = OUT;
  ctx.fillRect(7, 31, 34, 4);
  ctx.fillStyle = CREAM;
  ctx.fillRect(8, 32, 32, 2);
  ctx.fillStyle = CREAM_SH;
  ctx.fillRect(8, 33, 32, 1);

  // Cabinet body
  ctx.fillStyle = OUT;
  ctx.fillRect(8, 35, 32, 19);
  ctx.fillStyle = BODY;
  ctx.fillRect(9, 35, 30, 18);
  ctx.fillStyle = BODY_HI;
  ctx.fillRect(9, 35, 3, 18);
  ctx.fillStyle = BODY_SH;
  ctx.fillRect(36, 35, 3, 18);
  ctx.fillRect(9, 51, 30, 2);

  // Recessed cream front panel
  ctx.fillStyle = OUT;
  ctx.fillRect(12, 36, 24, 15);
  ctx.fillStyle = CREAM;
  ctx.fillRect(13, 37, 22, 13);
  ctx.fillStyle = CREAM_SH;
  ctx.fillRect(13, 37, 22, 1);

  // Turning crank dial
  const kx = 20;
  const ky = 42;
  ctx.fillStyle = OUT;
  ctx.fillRect(kx - 3, ky - 4, 7, 9);
  ctx.fillRect(kx - 4, ky - 3, 9, 7);
  ctx.fillStyle = '#e8dfd2';
  ctx.fillRect(kx - 3, ky - 3, 7, 7);
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(kx - 2, ky - 3, 3, 2);

  const phase = crankPhase % 4;
  ctx.fillStyle = OUT;
  if (phase === 0) {
    ctx.fillRect(kx - 3, ky - 1, 7, 3);
    ctx.fillStyle = '#f5b82e';
    ctx.fillRect(kx - 2, ky, 5, 1);
  } else if (phase === 1) {
    for (let d = -2; d <= 2; d++) {
      ctx.fillRect(kx + d - 1, ky + d, 3, 1);
      ctx.fillRect(kx + d, ky + d - 1, 1, 3);
    }
    ctx.fillStyle = '#f5b82e';
    for (let d = -2; d <= 2; d++) ctx.fillRect(kx + d, ky + d, 1, 1);
  } else if (phase === 2) {
    ctx.fillRect(kx - 1, ky - 3, 3, 7);
    ctx.fillStyle = '#f5b82e';
    ctx.fillRect(kx, ky - 2, 1, 5);
  } else {
    for (let d = -2; d <= 2; d++) {
      ctx.fillRect(kx + d - 1, ky - d, 3, 1);
      ctx.fillRect(kx + d, ky - d - 1, 1, 3);
    }
    ctx.fillStyle = '#f5b82e';
    for (let d = -2; d <= 2; d++) ctx.fillRect(kx + d, ky - d, 1, 1);
  }

  // Coin slot
  ctx.fillStyle = OUT;
  ctx.fillRect(28, 38, 5, 6);
  ctx.fillStyle = '#d6c8b6';
  ctx.fillRect(29, 39, 3, 4);
  ctx.fillStyle = OUT;
  ctx.fillRect(30, 40, 1, 2);
  ctx.fillStyle = '#f5b82e';
  ctx.fillRect(29, 37, 3, 1);

  // Capsule dispenser chute
  ctx.fillStyle = OUT;
  ctx.fillRect(25, 45, 9, 6);
  ctx.fillStyle = '#2f2219';
  ctx.fillRect(26, 46, 7, 4);
  ctx.fillStyle = '#6b5342';
  ctx.fillRect(26, 46, 7, 1);

  // Cute pixel paw mark
  ctx.fillStyle = '#d97736';
  ctx.fillRect(15, 47, 3, 2);
  ctx.fillRect(14, 46, 1, 1);
  ctx.fillRect(16, 45, 1, 1);
  ctx.fillRect(18, 46, 1, 1);

  // Base feet
  ctx.fillStyle = OUT;
  ctx.fillRect(7, 53, 34, 2);
  ctx.fillStyle = BODY_SH;
  ctx.fillRect(8, 53, 32, 1);
  ctx.fillStyle = OUT;
  ctx.fillRect(10, 55, 6, 1);
  ctx.fillRect(32, 55, 6, 1);

  // Dispensed capsule + legendary pixel sparkles
  if (dropRarity) {
    const palette = {
      common: ['#d97736', '#f7b988'],
      rare: ['#5b9bd5', '#a5cef2'],
      epic: ['#9b5de5', '#d4b2fc'],
      legendary: ['#f5b82e', '#fff0a8'],
      god: ['#b565f7', '#80ffdb'],
      event: ['#7ee8fa', '#ffffff'],
    };
    const [c, h] = palette[dropRarity] || palette.common;
    drawCapsule(ctx, 30, 50, c, h);
    if (dropRarity === 'legendary' || dropRarity === 'god' || dropRarity === 'event') {
      const godColors = ['#ff4b5c', '#ffe156', '#4cc9f0', '#b565f7'];
      const eventColors = ['#7ee8fa', '#d5aaff', '#ffafcc', '#b8f2e6'];
      const coords = [[4, 14], [43, 18], [5, 36], [42, 42]];
      coords.forEach(([sx, sy], i) => {
        ctx.fillStyle = dropRarity === 'event' ? eventColors[i] : dropRarity === 'god' ? godColors[i] : '#f5b82e';
        ctx.fillRect(sx, sy - 1, 1, 3);
        ctx.fillRect(sx - 1, sy, 3, 1);
        ctx.fillStyle = '#fffaf2';
        ctx.fillRect(sx, sy, 1, 1);
      });
    }
  }
}

// Unified self-cleaning canvas burst for Rare / Epic / Legendary pulls
function launchRarityBurst(originEl, rarity) {
  const configs = {
    rare: {
      count: 32,
      colors: ['#5b9bd5', '#8ecae6', '#caf0f8', '#ffffff'],
      speedMin: 160,
      speedRange: 260,
      gravity: 540,
      lifeMin: 0.75,
      lifeRange: 0.5,
      sparkle: true,
    },
    epic: {
      count: 68,
      colors: ['#9b5de5', '#c77dff', '#f15bb5', '#ffd166', '#ffffff'],
      speedMin: 210,
      speedRange: 380,
      gravity: 700,
      lifeMin: 1.15,
      lifeRange: 0.75,
      sparkle: true,
    },
    legendary: {
      count: 140,
      colors: ['#f5b82e', '#ffd166', '#d97736', '#ef476f', '#9b5de5', '#5b9bd5', '#52b788', '#fffaf2'],
      speedMin: 260,
      speedRange: 540,
      gravity: 880,
      lifeMin: 1.7,
      lifeRange: 1.0,
      sparkle: false,
    },
    god: {
      count: 220,
      colors: ['#ff4b5c', '#ff9a3c', '#ffe156', '#52d681', '#4cc9f0', '#b565f7', '#ffffff'],
      speedMin: 290,
      speedRange: 600,
      gravity: 820,
      lifeMin: 2.0,
      lifeRange: 1.2,
      sparkle: false,
    },
    event: {
      count: 240,
      colors: ['#e8eef5', '#7ee8fa', '#ffffff', '#d5aaff', '#ffafcc', '#b8f2e6', '#ffe169'],
      speedMin: 300,
      speedRange: 620,
      gravity: 800,
      lifeMin: 2.1,
      lifeRange: 1.2,
      sparkle: false,
    },
  };
  const cfg = configs[rarity];
  if (!cfg) return;

  if (rarity === 'epic' || rarity === 'legendary' || rarity === 'god' || rarity === 'event') {
    const flash = document.createElement('div');
    flash.className = `gacha-flash-overlay rarity-${rarity}`;
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 600);
  }

  const rect = originEl.getBoundingClientRect();
  const ox = rect.left + rect.width / 2;
  const oy = rect.top + rect.height * 0.45;

  const canvas = document.createElement('canvas');
  canvas.className = 'confetti-canvas';
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  const particles = Array.from({ length: cfg.count }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.5;
    const speed = cfg.speedMin + Math.random() * cfg.speedRange;
    return {
      x: ox + (Math.random() - 0.5) * 36,
      y: oy + (Math.random() - 0.5) * 26,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 80,
      w: cfg.sparkle ? 4 + Math.floor(Math.random() * 4) : 5 + Math.floor(Math.random() * 6),
      h: cfg.sparkle ? 4 + Math.floor(Math.random() * 4) : 4 + Math.floor(Math.random() * 5),
      color: cfg.colors[Math.floor(Math.random() * cfg.colors.length)],
      spin: Math.random() * Math.PI * 2,
      spinV: (Math.random() - 0.5) * 14,
      life: cfg.lifeMin + Math.random() * cfg.lifeRange,
    };
  });

  let lastMs = performance.now();
  function step(nowMs) {
    const dt = Math.min(0.05, (nowMs - lastMs) / 1000);
    lastMs = nowMs;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    let alive = 0;
    for (const p of particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      alive++;
      p.vy += cfg.gravity * dt;
      p.vx *= Math.pow(0.985, dt * 60);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.spin += p.spinV * dt;

      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life / 0.45);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.spin);
      if (cfg.sparkle) {
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -1, p.w, 2);
        ctx.fillRect(-1, -p.h / 2, 2, p.h);
      } else {
        ctx.scale(Math.cos(p.spin * 1.7), 1);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      ctx.restore();
    }

    if (alive > 0) {
      requestAnimationFrame(step);
    } else {
      canvas.remove();
    }
  }
  requestAnimationFrame(step);
}

export function createGachaController({ onProfileRefresh, onCatalogRefresh, onEquipCat, onOpenSync }) {
  const rootEl = document.getElementById('gacha-root');
  const errorEl = document.getElementById('gacha-error');

  // Gacha machine
  const machineEl = document.getElementById('gacha-machine');
  const oddsTextEl = document.getElementById('gacha-odds-text');
  const sfxBtn = document.getElementById('btn-gacha-sfx');
  const machineCanvas = document.getElementById('gacha-machine-canvas');
  const machineCtx = machineCanvas.getContext('2d');
  machineCanvas.width = MACHINE_W;
  machineCanvas.height = MACHINE_H;
  machineCtx.imageSmoothingEnabled = false;

  const pull1Btn = document.getElementById('btn-pull-1');
  const pull5Btn = document.getElementById('btn-pull-5');
  const pull100Btn = document.getElementById('btn-pull-100');
  const revealEl = document.getElementById('gacha-reveal');

  // Cat Dex & Event Dex
  const eventDexPanelEl = document.getElementById('event-dex-panel');
  const eventDexCountEl = document.getElementById('event-dex-count');
  const eventDexGridEl = document.getElementById('event-dex-grid');
  const dexCountEl = document.getElementById('dex-count');
  const dexGridEl = document.getElementById('cat-dex-grid');

  // Race-condition compensation modal
  const raceModalEl = document.getElementById('event-race-modal');
  const raceCanvasEl = document.getElementById('event-race-canvas');
  const raceTitleEl = document.getElementById('event-race-title');
  const raceBodyEl = document.getElementById('event-race-body');
  const raceCloseBtn = document.getElementById('btn-event-race-close');
  if (raceCloseBtn && raceModalEl) {
    raceCloseBtn.addEventListener('click', () => raceModalEl.close());
    raceModalEl.addEventListener('click', (e) => {
      if (e.target === raceModalEl) raceModalEl.close();
    });
  }

  // Guest sync-code reminder modal
  const syncModalEl = document.getElementById('gacha-sync-modal');
  const syncGoBtn = document.getElementById('btn-gacha-sync-go');
  const syncLaterBtn = document.getElementById('btn-gacha-sync-later');
  const syncDismissBtn = document.getElementById('btn-gacha-sync-dismiss');
  let syncPromptDismissed = false;
  try {
    syncPromptDismissed = localStorage.getItem(STORAGE_SYNC_PROMPT_DISMISSED) === '1';
  } catch { /* ignore */ }
  let syncPromptTimerId = null;
  let pendingSyncAfterRace = false;

  function cancelPendingSyncPrompt() {
    if (syncPromptTimerId !== null) {
      clearTimeout(syncPromptTimerId);
      syncPromptTimerId = null;
    }
    pendingSyncAfterRace = false;
  }

  function closeSyncPrompt() {
    if (!syncModalEl) return;
    if (typeof syncModalEl.close === 'function') {
      if (syncModalEl.open) syncModalEl.close();
    } else {
      syncModalEl.removeAttribute('open');
    }
  }

  function openSyncPrompt() {
    if (!syncModalEl || rootEl.hidden || rolling) return;
    if (!shouldPromptGachaSync(profile, syncPromptDismissed)) return;
    if (typeof syncModalEl.showModal === 'function') {
      if (!syncModalEl.open) syncModalEl.showModal();
    } else {
      syncModalEl.setAttribute('open', '');
    }
  }

  function scheduleSyncPrompt() {
    cancelPendingSyncPrompt();
    if (!syncModalEl || !shouldPromptGachaSync(profile, syncPromptDismissed)) return;
    syncPromptTimerId = setTimeout(() => {
      syncPromptTimerId = null;
      openSyncPrompt();
    }, SYNC_PROMPT_DELAY_MS);
  }

  if (raceModalEl) {
    raceModalEl.addEventListener('close', () => {
      if (!pendingSyncAfterRace) return;
      pendingSyncAfterRace = false;
      openSyncPrompt();
    });
  }
  if (syncGoBtn) {
    syncGoBtn.addEventListener('click', () => {
      closeSyncPrompt();
      onOpenSync?.();
    });
  }
  if (syncLaterBtn) syncLaterBtn.addEventListener('click', closeSyncPrompt);
  if (syncDismissBtn) {
    syncDismissBtn.addEventListener('click', () => {
      syncPromptDismissed = true;
      try {
        localStorage.setItem(STORAGE_SYNC_PROMPT_DISMISSED, '1');
      } catch { /* ignore */ }
      closeSyncPrompt();
    });
  }
  if (syncModalEl) {
    syncModalEl.addEventListener('click', (e) => {
      if (e.target === syncModalEl) closeSyncPrompt();
    });
  }

  const sfx = createGachaSfx();
  let catalog = null;
  let profile = null;
  let rolling = false;
  let crankPhase = 0;
  let rollTick = 0;
  let rollTimerId = null;
  let lastDropRarity = null;

  const VOL_ON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.2a9.5 9.5 0 0 1 0 13.6"/></svg>';
  const VOL_OFF_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>';

  function renderSfxBtn() {
    const muted = sfx.isMuted();
    sfxBtn.innerHTML = muted ? VOL_OFF_SVG : VOL_ON_SVG;
    sfxBtn.setAttribute('aria-pressed', String(!muted));
    sfxBtn.setAttribute('aria-label', muted ? 'Unmute sound effects' : 'Mute sound effects');
    sfxBtn.title = muted ? 'Sound effects muted (click to unmute)' : 'Sound effects on (click to mute)';
  }
  renderSfxBtn();

  sfxBtn.addEventListener('click', () => {
    sfx.toggleMute();
    renderSfxBtn();
  });

  function drawMachine() {
    drawGachaMachine(machineCtx, {
      crankPhase,
      rolling,
      dropRarity: rolling ? null : lastDropRarity,
      tick: rollTick,
    });
  }

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  }

  function buildDexCard(cat, owned, subText) {
    const card = document.createElement('div');
    card.className = `dex-card rarity-${cat.rarity}${owned ? '' : ' is-locked'}${profile.active_cat_id === cat.id ? ' is-equipped' : ''}`;

    const top = document.createElement('div');
    top.className = 'dex-card-top';
    const rar = document.createElement('span');
    rar.className = `rarity-pill rarity-${cat.rarity}`;
    rar.textContent = cat.rarity;
    top.appendChild(rar);
    if (owned && owned.in_house) {
      const home = document.createElement('span');
      home.className = 'tag tag-host';
      home.textContent = 'house';
      top.appendChild(home);
    }

    const cv = document.createElement('canvas');
    cv.className = 'cat-preview-canvas';
    if (owned) renderCatPreview(cv, cat);
    else renderCatSilhouette(cv);

    const name = document.createElement('span');
    name.className = 'dex-name';
    name.textContent = owned ? cat.name : '???';

    const sub = document.createElement('span');
    sub.className = 'dex-sub';
    sub.textContent = subText;

    card.append(top, cv, name, sub);

    if (owned) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isActive = profile.active_cat_id === cat.id;
      btn.className = isActive ? 'btn-dex-equipped' : 'btn-dex-equip';
      btn.textContent = isActive ? 'equipped' : 'equip';
      btn.disabled = isActive;
      btn.addEventListener('click', () => onEquipCat(cat.id));
      card.appendChild(btn);
    }
    return card;
  }

  function showRaceLossModal(loss) {
    if (!raceModalEl || !loss) return;
    if (raceCanvasEl) renderCatPreview(raceCanvasEl, getCat(loss.cat_id), null, { friendship: false });
    if (raceTitleEl) raceTitleEl.textContent = `So close — ${loss.cat_name} was just claimed!`;
    if (raceBodyEl) {
      const pts = Number(loss.compensation_points || 2000).toLocaleString();
      raceBodyEl.textContent = `${loss.winner_nickname} claimed ${loss.cat_name} slightly earlier due to unfortunate timing differences. As compensation, +${pts} Neko Points have been added to your balance!`;
    }
    if (typeof raceModalEl.showModal === 'function') {
      if (!raceModalEl.open) raceModalEl.showModal();
    } else {
      raceModalEl.setAttribute('open', '');
    }
  }

  function render() {
    if (!catalog || !profile) return;
    drawMachine();

    const r = catalog.gacha.rates;
    if (oddsTextEl && r) {
      const eventPart = r.event != null ? ` · Event ${r.event}%` : '';
      oddsTextEl.textContent = `Common ${r.common}% · Rare ${r.rare}% · Epic ${r.epic}% · Legendary ${r.legendary}% · God ${r.god}%${eventPart} · duplicates refund points`;
    }

    // Pull buttons
    const c1 = catalog.gacha.cost_single;
    const c5 = catalog.gacha.cost_five;
    const c100 = catalog.gacha.cost_hundred;
    const setPullLabel = (btn, count, cost, suffix = '') => {
      const amt = cost.toLocaleString();
      btn.replaceChildren(`roll ${count}× (`, createIcon('points', { inline: true }), `${amt}${suffix})`);
      btn.setAttribute('aria-label', `roll ${count}× (${amt} points${suffix})`);
    };
    setPullLabel(pull1Btn, 1, c1);
    setPullLabel(pull5Btn, 5, c5, ' · rare+ guaranteed');
    pull1Btn.disabled = rolling || profile.points < c1;
    pull5Btn.disabled = rolling || profile.points < c5;
    if (pull100Btn && c100 != null) {
      setPullLabel(pull100Btn, 100, c100, ' · 2 rare+ & 1 epic+');
      pull100Btn.disabled = rolling || profile.points < c100;
    }

    const ownedMap = new Map(profile.cats.map((c) => [c.cat_id, c]));
    const eventByCat = new Map((catalog.events || []).map((e) => [e.cat_id, e]));
    const eventCats = catalog.cats.filter((c) => c.rarity === 'event').sort(compareCatsByRarity);
    const regularCats = catalog.cats.filter((c) => c.rarity !== 'event').sort(compareCatsByRarity);

    // Event Cat Discovery Dex
    if (eventDexPanelEl && eventDexGridEl && eventDexCountEl) {
      eventDexPanelEl.hidden = eventCats.length === 0;
      const ownedEvent = eventCats.filter((c) => ownedMap.has(c.id)).length;
      eventDexCountEl.textContent = `${ownedEvent} / ${eventCats.length} discovered`;
      eventDexGridEl.replaceChildren();
      for (const cat of eventCats) {
        const owned = ownedMap.get(cat.id);
        const ev = eventByCat.get(cat.id);
        const totalBonus = cat.house_bonus_pct + (owned?.friendship_bonus_pct || 0);
        const subText = owned
          ? `+${totalBonus}% house · 1 of 1`
          : ev?.claimed_by
            ? `Claimed by ${ev.claimed_by.nickname}`
            : ev?.active
              ? '1 of 1 · unclaimed'
              : 'Event ended';
        eventDexGridEl.appendChild(buildDexCard(cat, owned, subText));
      }
    }

    // Cat Discovery Dex (regular pool only)
    const ownedRegular = regularCats.filter((c) => ownedMap.has(c.id)).length;
    dexCountEl.textContent = `${ownedRegular} / ${regularCats.length} discovered`;
    dexGridEl.replaceChildren();
    for (const cat of regularCats) {
      const owned = ownedMap.get(cat.id);
      const totalBonus = cat.house_bonus_pct + (owned?.friendship_bonus_pct || 0);
      const subText = owned
        ? `+${totalBonus}% house · ×${owned.count}`
        : `+${cat.house_bonus_pct}% house`;
      dexGridEl.appendChild(buildDexCard(cat, owned, subText));
    }
  }

  let refreshedDuringPull = false;

  function updatePullButtons() {
    if (!catalog || !profile) return;
    const c1 = catalog.gacha.cost_single;
    const c5 = catalog.gacha.cost_five;
    const c100 = catalog.gacha.cost_hundred;
    pull1Btn.disabled = rolling || profile.points < c1;
    pull5Btn.disabled = rolling || profile.points < c5;
    if (pull100Btn && c100 != null) {
      pull100Btn.disabled = rolling || profile.points < c100;
    }
  }

  async function doPull(count) {
    if (rolling) return;
    cancelPendingSyncPrompt();
    rolling = true;
    refreshedDuringPull = false;
    lastDropRarity = null;
    showError('');
    revealEl.hidden = true;
    machineEl.classList.remove('fx-rare', 'fx-epic', 'fx-legendary', 'fx-god', 'fx-event');
    machineEl.classList.add('shaking');
    updatePullButtons();
    drawMachine();
    sfx.playTick();

    const activeUnclaimed = catalog?.events?.find((e) => e.active && !e.claimed_by) ?? null;
    const hadActiveEvent = Boolean(catalog?.events?.some((e) => e.active));

    rollTimerId = setInterval(() => {
      if (rootEl.hidden) {
        clearInterval(rollTimerId);
        rollTimerId = null;
        return;
      }
      crankPhase = (crankPhase + 1) % 4;
      rollTick++;
      drawMachine();
      sfx.playTick();
    }, 90);

    try {
      const [{ res, data }] = await Promise.all([
        fetchJson('/api/gacha/pull', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            count,
            expected_event_id: activeUnclaimed ? activeUnclaimed.id : null,
          }),
        }),
        new Promise((r) => setTimeout(r, 540)),
      ]);
      if (!res.ok) throw new Error(data.error || 'pull failed');

      const hasAwarded = data.pulls.some((item) => !item.event_race_lost);
      const bestRarity = hasAwarded ? bestRevealRarity(data.pulls) : null;
      lastDropRarity = bestRarity;

      clearInterval(rollTimerId);
      rollTimerId = null;
      machineEl.classList.remove('shaking');

      if (hadActiveEvent || data.event_race_loss) {
        await Promise.all([onProfileRefresh(), onCatalogRefresh ? onCatalogRefresh() : Promise.resolve()]);
      } else {
        await onProfileRefresh();
      }
      rolling = false;
      renderReveal(data);
      if (!rootEl.hidden) {
        if (bestRarity) {
          sfx.playReveal(bestRarity);
          if (bestRarity !== 'common') {
            void machineEl.offsetWidth;
            machineEl.classList.add(`fx-${bestRarity}`);
            launchRarityBurst(machineCanvas, bestRarity);
          }
        }
        if (data.event_race_loss && raceModalEl) {
          showRaceLossModal(data.event_race_loss);
          pendingSyncAfterRace = shouldPromptGachaSync(profile, syncPromptDismissed);
        } else {
          scheduleSyncPrompt();
        }
      }
    } catch (err) {
      showError(err.message || 'Gacha pull failed.');
    } finally {
      clearInterval(rollTimerId);
      rollTimerId = null;
      machineEl.classList.remove('shaking');
      rolling = false;
      if (refreshedDuringPull) {
        updatePullButtons();
        drawMachine();
      } else {
        render();
      }
    }
  }

  function renderReveal(data) {
    revealEl.replaceChildren();
    const isBulk = data.pulls.length > 5;
    if (isBulk) {
      const newCount = data.pulls.filter((i) => i.is_new && !i.event_race_lost).length;
      const summary = document.createElement('p');
      summary.className = 'gacha-reveal-summary';
      summary.textContent = `${data.pulls.length} pulls · ${newCount} new · +${Number(data.total_refund || 0).toLocaleString()} pts refunded`;
      revealEl.appendChild(summary);
    }
    for (const item of summarizeRevealPulls(data.pulls)) {
      const cat = getCat(item.cat_id);
      const card = document.createElement('div');
      card.className = `reveal-card rarity-${item.rarity}`;

      const badge = document.createElement('span');
      if (item.event_race_lost) {
        badge.className = 'tag tag-bot';
        badge.textContent = `CLAIMED · +${Number(item.refund_points || 2000).toLocaleString()}`;
      } else if (item.count > 1) {
        badge.className = item.is_new ? 'tag tag-you' : 'tag tag-bot';
        badge.textContent = item.is_new
          ? `NEW! ×${item.count}`
          : `×${item.count} · +${item.refund_points.toLocaleString()}`;
      } else {
        badge.className = item.is_new ? 'tag tag-you' : 'tag tag-bot';
        badge.textContent = item.is_new ? 'NEW!' : `DUPE +${item.refund_points}`;
      }

      const cv = document.createElement('canvas');
      cv.className = 'cat-preview-canvas';
      renderCatPreview(cv, cat);

      const nm = document.createElement('span');
      nm.className = 'dex-name';
      nm.textContent = cat.name;

      const rar = document.createElement('span');
      rar.className = `rarity-pill rarity-${item.rarity}`;
      rar.textContent = item.rarity;

      if (item.event_race_lost) {
        const note = document.createElement('span');
        note.className = 'dex-sub';
        note.textContent = `Claimed by ${data.event_race_loss?.winner_nickname ?? 'another player'}`;
        card.append(badge, cv, nm, rar, note);
      } else {
        card.append(badge, cv, nm, rar);
        if (item.is_new && item.refund_points > 0) {
          const note = document.createElement('span');
          note.className = 'dex-sub';
          note.textContent = `dupes +${item.refund_points.toLocaleString()}`;
          card.appendChild(note);
        }
        const equipBtn = document.createElement('button');
        equipBtn.type = 'button';
        equipBtn.className = 'btn-dex-equip';
        equipBtn.textContent = 'equip';
        equipBtn.addEventListener('click', () => onEquipCat(cat.id));
        card.appendChild(equipBtn);
      }
      revealEl.appendChild(card);
    }
    revealEl.hidden = false;
  }

  pull1Btn.addEventListener('click', () => doPull(1));
  pull5Btn.addEventListener('click', () => doPull(5));
  if (pull100Btn) pull100Btn.addEventListener('click', () => doPull(100));

  drawMachine();

  let lastPlayerId = '';

  function setData(catData, profData) {
    const nextPlayerId = profData?.player_id || '';
    if (lastPlayerId && nextPlayerId !== lastPlayerId) {
      revealEl.replaceChildren();
      revealEl.hidden = true;
      lastDropRarity = null;
      cancelPendingSyncPrompt();
      closeSyncPrompt();
    }
    lastPlayerId = nextPlayerId;
    catalog = catData;
    profile = profData;
    if (rolling) refreshedDuringPull = true;
    if (!rootEl.hidden) render();
  }

  function show() {
    rootEl.hidden = false;
    showError('');
    render();
  }

  function hide() {
    clearInterval(rollTimerId);
    rollTimerId = null;
    machineEl.classList.remove('shaking');
    cancelPendingSyncPrompt();
    closeSyncPrompt();
    rootEl.hidden = true;
  }

  return { setData, show, hide };
}
