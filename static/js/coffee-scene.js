import { drawCat, getCat, STARTER_CAT } from './cat-sprites.js';

const W = 360;
const H = 96;
const IDLE_TIMEOUT_MS = 450;

function drawSpeechBubble(ctx, cx, topY, pointLeft, glyph) {
  const bw = 28;
  const bh = 15;
  const x = Math.round(cx - bw / 2);
  const y = Math.round(topY);

  // Outer dark border (rounded pixel corners)
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(x + 1, y, bw - 2, bh);
  ctx.fillRect(x, y + 1, bw, bh - 2);
  // Inner cream fill
  ctx.fillStyle = '#fffaf2';
  ctx.fillRect(x + 2, y + 1, bw - 4, bh - 2);
  ctx.fillRect(x + 1, y + 2, bw - 2, bh - 4);

  // Bubble pointer tail
  const tx = pointLeft ? x + 6 : x + bw - 10;
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(tx, y + bh, 4, 2);
  ctx.fillRect(pointLeft ? tx : tx + 2, y + bh + 2, 2, 2);
  ctx.fillStyle = '#fffaf2';
  ctx.fillRect(tx + 1, y + bh - 1, 2, 2);

  // Cute pixel glyph inside bubble
  const gx = x + 6;
  const gy = y + 4;
  switch (glyph % 5) {
    case 0: {
      // Three animated chat lines
      ctx.fillStyle = '#b85614';
      ctx.fillRect(gx, gy + 1, 12, 2);
      ctx.fillStyle = '#786352';
      ctx.fillRect(gx, gy + 5, 16, 2);
      break;
    }
    case 1: {
      // Three dots "..."
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(gx + 1, gy + 3, 3, 3);
      ctx.fillRect(gx + 7, gy + 3, 3, 3);
      ctx.fillRect(gx + 13, gy + 3, 3, 3);
      break;
    }
    case 2: {
      // Pixel heart
      ctx.fillStyle = '#d94854';
      ctx.fillRect(gx + 4, gy + 1, 3, 2);
      ctx.fillRect(gx + 9, gy + 1, 3, 2);
      ctx.fillRect(gx + 3, gy + 2, 10, 3);
      ctx.fillRect(gx + 5, gy + 5, 6, 2);
      ctx.fillRect(gx + 7, gy + 7, 2, 1);
      break;
    }
    case 3: {
      // Musical note
      ctx.fillStyle = '#b85614';
      ctx.fillRect(gx + 5, gy + 1, 8, 2);
      ctx.fillRect(gx + 5, gy + 2, 2, 5);
      ctx.fillRect(gx + 11, gy + 2, 2, 4);
      ctx.fillRect(gx + 3, gy + 5, 3, 3);
      ctx.fillRect(gx + 9, gy + 4, 3, 3);
      break;
    }
    default: {
      // Excited "!?"
      ctx.fillStyle = '#b85614';
      ctx.fillRect(gx + 4, gy + 1, 2, 4);
      ctx.fillRect(gx + 4, gy + 6, 2, 2);
      ctx.fillStyle = '#2d6a39';
      ctx.fillRect(gx + 9, gy + 1, 5, 2);
      ctx.fillRect(gx + 12, gy + 2, 2, 2);
      ctx.fillRect(gx + 10, gy + 4, 3, 1);
      ctx.fillRect(gx + 10, gy + 6, 2, 2);
      break;
    }
  }
}

function drawCoffeeMug(ctx, x, y, cupColor, handleRight, t, phase) {
  // Handle
  ctx.fillStyle = '#4a3728';
  const hx = handleRight ? x + 10 : x - 3;
  ctx.fillRect(hx, y + 3, 3, 5);
  ctx.fillStyle = '#f5e8d3';
  ctx.fillRect(handleRight ? hx : hx + 1, y + 4, 2, 3);

  // Cup body
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(x, y, 10, 10);
  ctx.fillStyle = cupColor;
  ctx.fillRect(x + 1, y + 2, 8, 7);
  // Warm coffee surface rim
  ctx.fillStyle = '#6f4222';
  ctx.fillRect(x + 1, y + 1, 8, 1);
  // Specular highlight
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x + 2, y + 3, 1, 4);

  // Animated rising steam wisps (soft warm-gray & cream for visibility against window)
  const s = Math.floor(t * 3 + phase) % 5;
  ctx.fillStyle = '#c9b59c';
  ctx.fillRect(x + 3, y - 3 - s, 1, 3);
  ctx.fillRect(x + 6, y - 5 - ((s + 2) % 5), 1, 3);
  ctx.fillStyle = '#fffaf2';
  ctx.fillRect(x + 4, y - 4 - s, 1, 2);
}

export function drawCoffeeScene(ctx, { leftCat, rightCat, leftOutfit = null, rightOutfit = null, talking = false, talkBeat = 0, animTime = 0 }) {
  // Cozy cafe cream walls + timber paneling
  ctx.fillStyle = '#f5e8d3';
  ctx.fillRect(0, 0, W, 62);
  ctx.fillStyle = '#ebd7b7';
  for (let x = 0; x < W; x += 36) ctx.fillRect(x, 0, 2, 62);
  ctx.fillStyle = '#d4b387';
  ctx.fillRect(0, 60, W, 3);
  ctx.fillStyle = '#c99c6d';
  ctx.fillRect(0, 63, W, H - 63);
  ctx.fillStyle = '#b58454';
  for (let x = 12; x < W; x += 28) ctx.fillRect(x, 65, 2, H - 65);

  // Left chalkboard menu sign ("CAFE")
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(16, 14, 48, 34);
  ctx.fillStyle = '#2d4034';
  ctx.fillRect(18, 16, 44, 30);
  ctx.fillStyle = '#f5e8d3';
  ctx.fillRect(23, 21, 18, 2);
  ctx.fillRect(23, 27, 28, 2);
  ctx.fillRect(23, 33, 22, 2);
  ctx.fillStyle = '#f5b82e';
  ctx.fillRect(46, 21, 10, 2);
  ctx.fillRect(50, 33, 6, 2);

  // Right floating shelf with tea tins & potted plant
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(294, 32, 50, 4);
  ctx.fillStyle = '#9c6334';
  ctx.fillRect(295, 33, 48, 2);
  // Potted plant on shelf
  ctx.fillStyle = '#c95f36';
  ctx.fillRect(326, 23, 10, 9);
  ctx.fillStyle = '#4b8a57';
  ctx.fillRect(325, 16, 12, 7);
  ctx.fillStyle = '#73b87a';
  ctx.fillRect(328, 13, 6, 5);
  // Tea tins
  ctx.fillStyle = '#5b9bd5';
  ctx.fillRect(300, 22, 8, 10);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(311, 24, 8, 8);

  // Center sunny cafe window with drifting clouds
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(114, 8, 132, 46);
  ctx.fillStyle = '#bde0f5';
  ctx.fillRect(117, 11, 126, 40);
  ctx.fillStyle = '#dff2fc';
  ctx.fillRect(117, 34, 126, 17);
  // Slow clouds outside window
  ctx.fillStyle = '#fffaf2';
  for (let i = 0; i < 3; i++) {
    const cx = 119 + (((i * 44 + Math.floor(animTime * 4)) % 116));
    const cy = 17 + (i % 2) * 8;
    const cw = Math.min(20, 242 - cx);
    if (cw > 2) {
      ctx.fillRect(cx, cy, cw, 4);
      if (cw > 8) ctx.fillRect(cx + 3, cy - 2, cw - 6, 2);
    }
  }
  // Window mullions + warm sill
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(179, 11, 2, 40);
  ctx.fillRect(117, 30, 126, 2);
  ctx.fillStyle = '#fffaf2';
  ctx.fillRect(111, 52, 138, 4);
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(111, 55, 138, 2);

  // Hanging warm pendant lamp above table
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(179, 0, 2, 10);
  ctx.fillStyle = '#d97736';
  ctx.fillRect(172, 10, 16, 6);
  ctx.fillStyle = '#ffe97d';
  ctx.fillRect(176, 16, 8, 3);

  // Cafe chairs tucked neatly beside the table
  for (const [cx, backOnLeft] of [[84, true], [249, false]]) {
    ctx.fillStyle = '#4a3728';
    ctx.fillRect(backOnLeft ? cx : cx + 22, 48, 5, 44);
    ctx.fillRect(cx, 72, 27, 6);
    ctx.fillRect(cx + 2, 78, 4, 16);
    ctx.fillRect(cx + 21, 78, 4, 16);
    ctx.fillStyle = '#8c542c';
    ctx.fillRect(backOnLeft ? cx + 1 : cx + 23, 49, 3, 42);
    ctx.fillRect(cx + 1, 73, 25, 4);
  }

  // Both cats stay cozy & seated on their chairs, gently bobbing and talking when typing!
  const speakerLeft = talking && (Math.floor(talkBeat / 2) % 2 === 0);
  const speakerRight = talking && !speakerLeft;
  const mouthOpen = talking && (talkBeat % 2 === 0);
  const leftBob = talking ? (speakerLeft ? (mouthOpen ? -2 : 0) : (mouthOpen ? 0 : -1)) : 0;
  const rightBob = talking ? (speakerRight ? (mouthOpen ? -2 : 0) : (mouthOpen ? 0 : -1)) : 0;
  const idleFrame = Math.floor(animTime * 2) % 2;

  // Draw Left Cat (equipped cat, seated facing right, 2x crisp pixel scale)
  const leftX = 93;
  const leftY = 52 + leftBob;
  ctx.save();
  ctx.translate(leftX, leftY);
  ctx.scale(2, 2);
  drawCat(ctx, { pose: 'idle', frame: talking ? (talkBeat % 2) : idleFrame, cat: leftCat, x: 0, y: 0, flipX: false, outfit: leftOutfit });
  ctx.restore();
  if (speakerLeft && mouthOpen) {
    ctx.fillStyle = '#2b1e16';
    ctx.fillRect(leftX + 26, leftY + 11, 4, 4);
    ctx.fillStyle = '#f28482';
    ctx.fillRect(leftX + 27, leftY + 12, 2, 2);
  }

  // Draw Right Cat (companion cat, seated facing left, 2x crisp pixel scale)
  const rightX = 235;
  const rightY = 52 + rightBob;
  ctx.save();
  ctx.translate(rightX, rightY);
  ctx.scale(2, 2);
  drawCat(ctx, { pose: 'idle', frame: talking ? ((talkBeat + 1) % 2) : idleFrame, cat: rightCat, x: 0, y: 0, flipX: true, outfit: rightOutfit });
  ctx.restore();
  if (speakerRight && mouthOpen) {
    ctx.fillStyle = '#2b1e16';
    ctx.fillRect(rightX + 2, rightY + 11, 4, 4);
    ctx.fillStyle = '#f28482';
    ctx.fillRect(rightX + 3, rightY + 12, 2, 2);
  }

  // Foreground wooden coffee table (sits cleanly between the two cats)
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(122, 69, 116, 9);
  ctx.fillRect(134, 78, 8, 18);
  ctx.fillRect(218, 78, 8, 18);
  ctx.fillStyle = '#b87640';
  ctx.fillRect(124, 71, 112, 5);
  ctx.fillStyle = '#d99b62';
  ctx.fillRect(124, 71, 112, 2);
  ctx.fillStyle = '#8c542c';
  ctx.fillRect(136, 78, 4, 18);
  ctx.fillRect(220, 78, 4, 18);

  // Two steaming ceramic coffee mugs + biscuit plate on table
  drawCoffeeMug(ctx, 134, 60, '#fffaf2', true, animTime, 0);
  drawCoffeeMug(ctx, 216, 60, '#98d2e8', false, animTime, 2);

  // Center saucer + golden croissant
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(168, 66, 24, 3);
  ctx.fillStyle = '#fffaf2';
  ctx.fillRect(170, 67, 20, 1);
  ctx.fillStyle = '#d97736';
  ctx.fillRect(173, 62, 14, 4);
  ctx.fillStyle = '#f5b82e';
  ctx.fillRect(176, 61, 8, 3);

  // Expressive conversation bubbles above both cats ONLY while typing!
  if (talking) {
    if (speakerLeft) {
      drawSpeechBubble(ctx, leftX + 26, 22, true, Math.floor(talkBeat / 2));
      drawSpeechBubble(ctx, rightX + 6, 26, false, 1);
    } else {
      drawSpeechBubble(ctx, rightX + 6, 22, false, Math.floor(talkBeat / 2) + 2);
      drawSpeechBubble(ctx, leftX + 26, 26, true, 1);
    }
  }
}

export function createCoffeeScene(canvas, badgeEl, initialCat = STARTER_CAT) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  let leftCat = typeof initialCat === 'string' ? getCat(initialCat) : initialCat;
  let rightCat = getCat('latte');
  if (rightCat.id === leftCat.id) rightCat = getCat('tuxedo');
  let lastHitMs = 0;
  let talkBeat = 0;
  let animTime = 0;
  let rafId = null;
  let lastMs = 0;
  let enabled = false;

  function updateBadge() {
    if (badgeEl) {
      badgeEl.textContent = `${leftCat.name.toUpperCase()} & ${rightCat.name.toUpperCase()} · COFFEE CHAT`;
    }
  }

  function renderFrame(dt, nowMs) {
    animTime += dt;
    const talking = lastHitMs > 0 && (nowMs - lastHitMs) < IDLE_TIMEOUT_MS;
    drawCoffeeScene(ctx, {
      leftCat,
      rightCat,
      talking,
      talkBeat,
      animTime,
    });
  }

  function loop(nowMs) {
    if (!enabled || document.hidden) {
      rafId = null;
      return;
    }
    const dt = lastMs ? Math.min(0.05, (nowMs - lastMs) / 1000) : 0.016;
    lastMs = nowMs;
    renderFrame(dt, nowMs);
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

  updateBadge();
  renderFrame(0, 0);

  return {
    setCats(activeCatId, companionCatId = null) {
      leftCat = getCat(activeCatId);
      if (companionCatId && companionCatId !== leftCat.id) {
        rightCat = getCat(companionCatId);
      } else {
        const fallback = leftCat.id === 'latte' ? getCat('tofu') : getCat('latte');
        rightCat = fallback.id === leftCat.id ? getCat('tuxedo') : fallback;
      }
      updateBadge();
      if (!enabled) renderFrame(0, performance.now());
    },
    hit() {
      lastHitMs = performance.now();
      talkBeat += 1;
    },
    reset() {
      lastHitMs = 0;
      talkBeat = 0;
      if (enabled) renderFrame(0, performance.now());
    },
    start() {
      enabled = true;
      startLoop();
    },
    stop() {
      enabled = false;
      lastHitMs = 0;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    },
  };
}
