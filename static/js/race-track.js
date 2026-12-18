import { drawCat, getCat, poseFrameCount, SPRITE_H, SPRITE_W } from './cat-sprites.js';

const W = 360;
const H = 128;
const STAR_COUNT = 34;
const SPARK_COUNT = 36;

export function normalizeRaceTheme(style) {
  if (style === 'beach' || style === 'city' || style === 'jungle' || style === 'mountain' || style === 'space') {
    return style;
  }
  return 'space';
}

function drawPalmTree(ctx, x, baseY) {
  // Curved pixel trunk
  ctx.fillStyle = '#7a4f2d';
  ctx.fillRect(x, baseY - 12, 2, 4);
  ctx.fillRect(x + 1, baseY - 8, 2, 4);
  ctx.fillRect(x + 2, baseY - 4, 2, 5);
  ctx.fillStyle = '#9c683d';
  ctx.fillRect(x, baseY - 12, 1, 4);
  ctx.fillRect(x + 1, baseY - 8, 1, 4);
  // Lush pixel fronds
  ctx.fillStyle = '#2d7d46';
  ctx.fillRect(x - 6, baseY - 13, 6, 2);
  ctx.fillRect(x - 7, baseY - 11, 3, 2);
  ctx.fillRect(x + 2, baseY - 13, 6, 2);
  ctx.fillRect(x + 6, baseY - 11, 3, 2);
  ctx.fillStyle = '#4fb35e';
  ctx.fillRect(x - 4, baseY - 15, 5, 2);
  ctx.fillRect(x + 1, baseY - 15, 5, 2);
  ctx.fillRect(x - 2, baseY - 16, 6, 2);
  // Tiny coconuts
  ctx.fillStyle = '#5c381e';
  ctx.fillRect(x - 1, baseY - 12, 2, 2);
  ctx.fillRect(x + 1, baseY - 11, 2, 2);
}

function drawBeachUmbrella(ctx, x, baseY) {
  ctx.fillStyle = '#6b4d35';
  ctx.fillRect(x + 4, baseY - 8, 1, 9);
  ctx.fillStyle = '#e55959';
  ctx.fillRect(x, baseY - 10, 9, 3);
  ctx.fillRect(x + 1, baseY - 11, 7, 1);
  ctx.fillStyle = '#fff9ed';
  ctx.fillRect(x + 2, baseY - 10, 2, 3);
  ctx.fillRect(x + 6, baseY - 10, 2, 3);
  ctx.fillRect(x + 3, baseY - 11, 3, 1);
}

export function drawRaceBackdrop(ctx, theme, scrollDist, animTime, stars = null) {
  if (theme === 'beach') {
    // Sunny sky gradient bands
    ctx.fillStyle = '#74c5e8';
    ctx.fillRect(0, 0, W, 10);
    ctx.fillStyle = '#9cdcf2';
    ctx.fillRect(0, 10, W, 6);

    // Pixel sun
    ctx.fillStyle = '#fff2b2';
    ctx.fillRect(315, 3, 10, 10);
    ctx.fillStyle = '#ffd966';
    ctx.fillRect(317, 5, 6, 6);

    // Drifting clouds
    const cloudShift = Math.floor(scrollDist * 0.12) % (W + 40);
    for (const [cx, cy, cw] of [[42, 4, 18], [156, 6, 22], [248, 3, 16], [340, 7, 18]]) {
      let x = cx - cloudShift;
      if (x < -26) x += W + 40;
      ctx.fillStyle = '#fffdf7';
      ctx.fillRect(x, cy + 2, cw, 3);
      ctx.fillRect(x + 3, cy, cw - 6, 3);
      ctx.fillStyle = '#dff3fb';
      ctx.fillRect(x + 1, cy + 4, cw - 2, 1);
    }

    // Turquoise ocean + animated whitecaps
    ctx.fillStyle = '#259ab8';
    ctx.fillRect(0, 16, W, 6);
    ctx.fillStyle = '#47bed1';
    ctx.fillRect(0, 22, W, 5);
    const waveShift = Math.floor(scrollDist * 0.45);
    ctx.fillStyle = '#e5fbff';
    for (let i = 0; i < 16; i++) {
      const wx = ((i * 29 - waveShift) % (W + 24) + (W + 24)) % (W + 24) - 12;
      const wy = 18 + (i % 3) * 3;
      const bob = Math.sin(animTime * 4 + i) > 0 ? 0 : 1;
      ctx.fillRect(wx, wy + bob, 6 + (i % 3) * 2, 1);
    }

    // Frothy surf edge & wet shoreline sand
    const foamPhase = Math.floor(animTime * 4);
    ctx.fillStyle = '#f0fcff';
    for (let x = 0; x < W; x += 6) {
      const bump = ((Math.floor(x / 6) + foamPhase) & 1) === 0 ? 0 : 1;
      ctx.fillRect(x, 26 + bump, 6, 2);
    }
    ctx.fillStyle = '#d9b576';
    ctx.fillRect(0, 28, W, 3);

    // Wide sunlit golden beach sand
    ctx.fillStyle = '#f3d79e';
    ctx.fillRect(0, 31, W, H - 31);
    ctx.fillStyle = '#eccb8c';
    for (let sy = 44; sy < H; sy += 24) {
      ctx.fillRect(0, sy, W, 12);
    }

    // Scrolling coastal palms & beach umbrellas along the upper shore
    const shoreShift = Math.floor(scrollDist * 0.55);
    for (let i = 0; i < 5; i++) {
      const px = ((i * 84 - shoreShift) % (W + 60) + (W + 60)) % (W + 60) - 24;
      if (i % 2 === 0) drawPalmTree(ctx, px, 29);
      else drawBeachUmbrella(ctx, px, 30);
    }

    // Scrolling seashells, pebbles & tiny starfish on the sand
    const sandShift = Math.floor(scrollDist * 0.95);
    for (let i = 0; i < 14; i++) {
      const sx = ((i * 31 - sandShift) % (W + 20) + (W + 20)) % (W + 20) - 10;
      const sy = 36 + ((i * 23) % (H - 42));
      if (i % 5 === 0) {
        // Tiny pixel starfish
        ctx.fillStyle = '#e27456';
        ctx.fillRect(sx, sy, 3, 1);
        ctx.fillRect(sx + 1, sy - 1, 1, 3);
      } else if (i % 3 === 0) {
        // Pink shell
        ctx.fillStyle = '#f09ba3';
        ctx.fillRect(sx, sy, 3, 2);
        ctx.fillStyle = '#ffe2e5';
        ctx.fillRect(sx + 1, sy, 1, 1);
      } else {
        // Warm sand pebble
        ctx.fillStyle = '#cfa968';
        ctx.fillRect(sx, sy, 2, 1);
      }
    }
    return;
  }

  if (theme === 'city') {
    // Twilight indigo-purple sky
    ctx.fillStyle = '#15132e';
    ctx.fillRect(0, 0, W, 14);
    ctx.fillStyle = '#231b46';
    ctx.fillRect(0, 14, W, 12);
    ctx.fillStyle = '#3c255c';
    ctx.fillRect(0, 26, W, 8);

    // Pixel full moon & subtle sky stars
    ctx.fillStyle = 'rgba(255, 240, 191, 0.16)';
    ctx.fillRect(175, 2, 10, 10);
    ctx.fillStyle = '#fff0bf';
    ctx.fillRect(178, 3, 4, 8);
    ctx.fillRect(176, 5, 8, 4);
    ctx.fillStyle = '#a8b0e6';
    for (const [sx, sy] of [[24, 5], [76, 8], [134, 4], [224, 7], [268, 5], [312, 9]]) {
      ctx.fillRect(sx, sy, 1, 1);
    }

    // Far skyline parallax
    const farShift = Math.floor(scrollDist * 0.16);
    const farBuildings = [
      [0, 18, 22], [20, 12, 18], [36, 20, 24], [58, 10, 20], [76, 17, 26],
      [100, 14, 18], [116, 22, 22], [136, 11, 24], [158, 19, 20], [176, 15, 26],
    ];
    for (let rep = 0; rep < 3; rep++) {
      for (const [bx, bh, bw] of farBuildings) {
        const x = rep * 202 + bx - (farShift % 202);
        if (x + bw < 0 || x > W) continue;
        ctx.fillStyle = '#20183d';
        ctx.fillRect(x, 34 - bh, bw, bh);
      }
    }

    // Near skyline parallax with lit amber / cyan / pink windows
    const nearShift = Math.floor(scrollDist * 0.38);
    const nearBuildings = [
      [0, 24, 24, '#ffd170'], [26, 18, 20, '#6ce5ff'], [48, 28, 22, '#ff86bc'],
      [72, 16, 26, '#ffd170'], [100, 25, 22, '#6ce5ff'], [124, 20, 24, '#ffd170'],
      [150, 27, 22, '#ff86bc'], [174, 19, 24, '#6ce5ff'],
    ];
    const span = 200;
    const blinkOn = Math.floor(animTime * 2) % 2 === 0;
    for (let rep = 0; rep < 3; rep++) {
      for (let idx = 0; idx < nearBuildings.length; idx++) {
        const [bx, bh, bw, winCol] = nearBuildings[idx];
        const x = rep * span + bx - (nearShift % span);
        if (x + bw < -4 || x > W + 4) continue;
        const topY = 34 - bh;
        ctx.fillStyle = '#121024';
        ctx.fillRect(x, topY, bw, bh);
        ctx.fillStyle = '#28244a';
        ctx.fillRect(x, topY, bw, 1);
        // Rooftop antenna beacon on tall towers
        if (bh >= 25) {
          ctx.fillStyle = '#4e527a';
          ctx.fillRect(x + Math.floor(bw / 2), topY - 4, 1, 4);
          ctx.fillStyle = blinkOn ? '#ff5c77' : '#6e2636';
          ctx.fillRect(x + Math.floor(bw / 2), topY - 5, 1, 1);
        }
        // Pixel window grid
        ctx.fillStyle = winCol;
        for (let wy = topY + 3; wy < 31; wy += 4) {
          for (let wx = x + 3; wx < x + bw - 3; wx += 4) {
            if (((wx + wy + idx) % 3) !== 0) {
              ctx.fillRect(wx, wy, 2, 2);
            }
          }
        }
      }
    }

    // Sidewalk curb & glowing streetlamps
    ctx.fillStyle = '#4a4e6d';
    ctx.fillRect(0, 34, W, 3);
    ctx.fillStyle = '#7379a3';
    ctx.fillRect(0, 34, W, 1);

    const lampShift = Math.floor(scrollDist * 0.72);
    for (let i = 0; i < 6; i++) {
      const lx = ((i * 76 - lampShift) % (W + 40) + (W + 40)) % (W + 40) - 20;
      ctx.fillStyle = '#62688c';
      ctx.fillRect(lx, 23, 2, 12);
      ctx.fillRect(lx + 1, 22, 4, 1);
      ctx.fillStyle = '#ffe599';
      ctx.fillRect(lx + 3, 23, 3, 2);
      ctx.fillStyle = 'rgba(255, 226, 140, 0.14)';
      ctx.fillRect(lx, 25, 9, 12);
    }

    // Night boulevard asphalt
    ctx.fillStyle = '#24263a';
    ctx.fillRect(0, 37, W, H - 37);
    ctx.fillStyle = '#2c2f47';
    ctx.fillRect(0, 37, W, 2);
    ctx.fillStyle = '#1b1d2e';
    ctx.fillRect(0, H - 3, W, 3);

    // Neon road dashes scrolling fast
    const dashShift = Math.floor(scrollDist * 1.15);
    ctx.fillStyle = '#494e73';
    for (let ry = 58; ry < H - 8; ry += 22) {
      for (let x = -(dashShift % 22); x < W; x += 22) {
        ctx.fillRect(x, ry, 10, 1);
      }
    }
    return;
  }

  if (theme === 'jungle') {
    // Deep emerald canopy sky bands + soft filtered sunbeams
    ctx.fillStyle = '#11301e';
    ctx.fillRect(0, 0, W, 11);
    ctx.fillStyle = '#18452b';
    ctx.fillRect(0, 11, W, 10);
    ctx.fillStyle = '#215b38';
    ctx.fillRect(0, 21, W, 11);
    ctx.fillStyle = 'rgba(217, 249, 157, 0.08)';
    const beamShift = Math.floor(scrollDist * 0.08) % (W + 60);
    for (const bx of [38, 148, 264, 344]) {
      let x = bx - beamShift;
      if (x < -30) x += W + 60;
      for (let row = 0; row < 32; row += 4) {
        ctx.fillRect(x + Math.floor(row / 3), row, 14, 4);
      }
    }

    // Far misty jungle mounds parallax
    const farShift = Math.floor(scrollDist * 0.14);
    ctx.fillStyle = '#174028';
    for (let i = 0; i < 10; i++) {
      const mx = ((i * 52 - farShift) % (W + 60) + (W + 60)) % (W + 60) - 30;
      const mh = 12 + (i % 3) * 5;
      ctx.fillRect(mx, 31 - mh, 40, mh);
      ctx.fillRect(mx + 6, 28 - mh, 28, 3);
    }

    // Mid canopy trees, trunks & gently swaying hanging vines
    const midShift = Math.floor(scrollDist * 0.42);
    const sway = Math.sin(animTime * 3) > 0 ? 1 : 0;
    for (let i = 0; i < 8; i++) {
      const tx = ((i * 58 - midShift) % (W + 58) + (W + 58)) % (W + 58) - 24;
      ctx.fillStyle = '#4e3320';
      ctx.fillRect(tx + 10, 14, 5, 17);
      ctx.fillStyle = '#66432a';
      ctx.fillRect(tx + 11, 14, 1, 17);
      ctx.fillStyle = '#1f5a36';
      ctx.fillRect(tx, 7, 26, 9);
      ctx.fillStyle = '#2d7d46';
      ctx.fillRect(tx + 3, 4, 20, 7);
      ctx.fillStyle = '#4fb35e';
      ctx.fillRect(tx + 6, 2, 14, 4);
      if (i % 2 === 0) {
        const vx = tx + 21;
        ctx.fillStyle = '#2f8a4b';
        ctx.fillRect(vx, 0, 1, 11);
        ctx.fillRect(vx + sway, 11, 1, 7 + (i % 4));
      }
    }

    // Mossy ridge & rich forest-floor trail
    ctx.fillStyle = '#2a6b3d';
    ctx.fillRect(0, 30, W, 2);
    ctx.fillStyle = '#429454';
    ctx.fillRect(0, 30, W, 1);
    ctx.fillStyle = '#3b2f21';
    ctx.fillRect(0, 32, W, H - 32);
    ctx.fillStyle = '#33281c';
    for (let sy = 46; sy < H - 4; sy += 24) {
      ctx.fillRect(0, sy, W, 12);
    }
    ctx.fillStyle = '#2d6a3c';
    ctx.fillRect(0, 32, W, 3);
    ctx.fillRect(0, H - 3, W, 3);

    // Scrolling pebbles, ferns & tiny tropical blooms
    const floorShift = Math.floor(scrollDist * 0.95);
    for (let i = 0; i < 16; i++) {
      const fx = ((i * 29 - floorShift) % (W + 20) + (W + 20)) % (W + 20) - 10;
      const fy = 38 + ((i * 23) % (H - 44));
      if (i % 5 === 0) {
        ctx.fillStyle = i % 10 === 0 ? '#fbbf24' : '#f472b6';
        ctx.fillRect(fx, fy, 2, 2);
      } else if (i % 3 === 0) {
        ctx.fillStyle = '#3f8f4e';
        ctx.fillRect(fx, fy, 4, 1);
        ctx.fillRect(fx + 1, fy - 1, 2, 1);
      } else {
        ctx.fillStyle = '#564532';
        ctx.fillRect(fx, fy, 2, 1);
      }
    }
    return;
  }

  if (theme === 'mountain') {
    // Crisp alpine sky bands + pale sun
    ctx.fillStyle = '#68a4d4';
    ctx.fillRect(0, 0, W, 11);
    ctx.fillStyle = '#8cc0e6';
    ctx.fillRect(0, 11, W, 10);
    ctx.fillStyle = '#b4d9f2';
    ctx.fillRect(0, 21, W, 11);
    ctx.fillStyle = '#fff8dc';
    ctx.fillRect(306, 4, 9, 9);
    ctx.fillStyle = '#ffe699';
    ctx.fillRect(308, 6, 5, 5);

    // Drifting clouds
    const cloudShift = Math.floor(scrollDist * 0.1) % (W + 44);
    for (const [cx, cy, cw] of [[34, 4, 20], [142, 6, 24], [244, 3, 18]]) {
      let x = cx - cloudShift;
      if (x < -28) x += W + 44;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, cy + 2, cw, 3);
      ctx.fillRect(x + 4, cy, cw - 8, 3);
      ctx.fillStyle = '#dbeefe';
      ctx.fillRect(x + 1, cy + 4, cw - 2, 1);
    }

    // Far snow-capped mountain range parallax
    const farShift = Math.floor(scrollDist * 0.14);
    for (let rep = 0; rep < 3; rep++) {
      for (const [px, ph] of [[24, 20], [72, 26], [126, 18], [176, 24]]) {
        const cx = rep * 210 + px - (farShift % 210);
        if (cx + ph < 0 || cx - ph > W) continue;
        for (let row = 0; row < ph; row++) {
          const half = row + 1;
          ctx.fillStyle = row < 6 ? '#eef6fc' : '#5c7899';
          ctx.fillRect(cx - half, 31 - ph + row, half, 1);
          ctx.fillStyle = row < 6 ? '#d9eaf7' : '#4b6482';
          ctx.fillRect(cx, 31 - ph + row, half, 1);
        }
      }
    }

    // Near granite alpine peaks
    const nearShift = Math.floor(scrollDist * 0.28);
    for (let rep = 0; rep < 3; rep++) {
      for (const [px, ph] of [[44, 17], [112, 22], [182, 15]]) {
        const cx = rep * 220 + px - (nearShift % 220);
        if (cx + ph < 0 || cx - ph > W) continue;
        for (let row = 0; row < ph; row++) {
          const half = row + 1;
          ctx.fillStyle = row < 5 ? '#f8fbff' : '#465c78';
          ctx.fillRect(cx - half, 31 - ph + row, half, 1);
          ctx.fillStyle = row < 5 ? '#e1effa' : '#374a62';
          ctx.fillRect(cx, 31 - ph + row, half, 1);
        }
      }
    }

    // Scrolling evergreen pine treeline with snow flecks
    const pineShift = Math.floor(scrollDist * 0.5);
    for (let i = 0; i < 16; i++) {
      const tx = ((i * 27 - pineShift) % (W + 24) + (W + 24)) % (W + 24) - 12;
      ctx.fillStyle = '#244a3c';
      ctx.fillRect(tx, 26, 9, 4);
      ctx.fillStyle = '#346954';
      ctx.fillRect(tx + 2, 23, 5, 4);
      ctx.fillRect(tx + 3, 21, 3, 2);
      ctx.fillStyle = '#eef6fc';
      ctx.fillRect(tx + 3, 21, 2, 1);
    }

    // Snow bank & bright alpine trail
    ctx.fillStyle = '#b8cfe0';
    ctx.fillRect(0, 30, W, 2);
    ctx.fillStyle = '#eef6fc';
    ctx.fillRect(0, 30, W, 1);
    ctx.fillStyle = '#dce8f2';
    ctx.fillRect(0, 32, W, H - 32);
    ctx.fillStyle = '#d0dfec';
    for (let sy = 46; sy < H - 2; sy += 24) {
      ctx.fillRect(0, sy, W, 12);
    }

    // Scrolling slate pebbles, ice patches & snow sparkles
    const snowShift = Math.floor(scrollDist * 0.95);
    for (let i = 0; i < 16; i++) {
      const sx = ((i * 29 - snowShift) % (W + 20) + (W + 20)) % (W + 20) - 10;
      const sy = 37 + ((i * 23) % (H - 42));
      if (i % 4 === 0) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx, sy, 2, 1);
      } else if (i % 3 === 0) {
        ctx.fillStyle = '#bfd8ec';
        ctx.fillRect(sx, sy, 5, 2);
      } else {
        ctx.fillStyle = '#7b8fa6';
        ctx.fillRect(sx, sy, 2, 1);
      }
    }
    return;
  }

  // Space theme (default)
  ctx.fillStyle = '#141526';
  ctx.fillRect(0, 0, W, H);
  const starList = stars || Array.from({ length: STAR_COUNT }, (_, i) => ({
    x: ((i * 53 - Math.floor(scrollDist * (i % 2 === 1 ? 1.0 : 0.45))) % W + W) % W,
    y: 5 + ((i * 29) % (H - 10)),
    layer: i % 2,
    phase: i * 0.7,
  }));
  for (let i = 0; i < starList.length; i++) {
    const st = starList[i];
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
}

export function createRaceTrack(canvas, rankBadgeEl, labelsEl) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  // Parallax twinkling pixel stars for Space theme
  const stars = Array.from({ length: STAR_COUNT }, (_, i) => ({
    x: ((i * 53) % W),
    y: 5 + ((i * 29) % (H - 10)),
    layer: i % 2,
    phase: i * 0.7,
  }));

  // Pooled trail sparkles / sea-foam / neon embers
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

  let theme = 'space';
  let youId = null;
  let racing = false;
  let localTrackChars = 0;
  let localLiveWpm = 0;
  let localStumbleMs = 0;
  let racers = new Map();
  let racerOrder = [];

  let animTime = 0;
  let scrollDist = 0;
  let sparkCooldown = 0;
  let rafId = null;
  let lastFrameMs = 0;
  let active = false;
  let lastLabelKey = '';
  const labelNodes = [];

  function setTheme(nextTheme) {
    const normalized = normalizeRaceTheme(nextTheme);
    if (theme !== normalized) {
      theme = normalized;
      lastLabelKey = '';
    }
  }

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

  function drawTrail(cat, catX, catY, bandH, waveTick) {
    const colors = theme === 'beach'
      ? [cat.trail[0], '#54d0e0', '#fff7df']
      : theme === 'city'
        ? [cat.trail[0], '#6ce5ff', '#ff7eb6']
        : theme === 'jungle'
          ? [cat.trail[0], '#65d67a', '#fde68a']
          : theme === 'mountain'
            ? [cat.trail[0], '#7dd3fc', '#ffffff']
            : cat.trail;
    const totalH = colors.length * bandH;
    const startY = Math.round(catY + (SPRITE_H - totalH) / 2) + (theme === 'space' ? 0 : 2);
    const tailX = Math.round(catX + 3);
    const segW = 6;

    // Grid-aligned stepped ribbon streaming unbroken all the way back to x = 0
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
    let key = `${theme}|${visible.length}|${racing ? 1 : 0}`;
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

    const ranked = [...all].sort((a, b) => (b.displayChars - a.displayChars) || a.id.localeCompare(b.id));
    const youRank = ranked.findIndex((r) => r.id === youId) + 1;
    if (rankBadgeEl) {
      if (all.length > 0 && youRank > 0) {
        rankBadgeEl.textContent = `RANK #${youRank} / ${all.length}`;
      } else {
        rankBadgeEl.textContent = theme === 'beach'
          ? 'BEACH BATTLE'
          : theme === 'city'
            ? 'CITY BATTLE'
            : theme === 'jungle'
              ? 'JUNGLE BATTLE'
              : theme === 'mountain'
                ? 'MOUNTAIN BATTLE'
                : 'SPACE BATTLE';
      }
    }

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

    const scrollBase = racing ? 24 + leaderWpm * 1.15 : 14;
    scrollDist += scrollBase * dt;

    if (theme === 'space') {
      for (let i = 0; i < STAR_COUNT; i++) {
        const st = stars[i];
        st.x -= scrollBase * (st.layer === 1 ? 1.0 : 0.45) * dt;
        if (st.x < -3) {
          st.x = W + 2;
          st.y = 4 + ((i * 37 + Math.floor(animTime * 11)) % (H - 8));
        }
      }
    }
    drawRaceBackdrop(ctx, theme, scrollDist, animTime, theme === 'space' ? stars : null);

    // Update sparkles / foam / neon dust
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
    const topPad = theme === 'city' ? 37 : theme === 'beach' ? 31 : (theme === 'jungle' || theme === 'mountain') ? 32 : 8;
    const isLightGround = theme === 'beach' || theme === 'mountain';
    const bottomPad = theme === 'space' ? 8 : 3;
    const laneH = (H - topPad - bottomPad) / count;
    const bandH = count <= 4 ? (theme === 'space' ? 2 : 1) : 1;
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

      if (isYou) {
        ctx.fillStyle = isLightGround
          ? 'rgba(217, 119, 36, 0.12)'
          : 'rgba(229, 169, 92, 0.09)';
        ctx.fillRect(0, Math.round(laneTop), W, Math.round(laneH));
      }
      if (i > 0) {
        const divider = spotlightSplit && i === 4
          ? 'rgba(229, 169, 92, 0.45)'
          : isLightGround
            ? 'rgba(92, 108, 126, 0.18)'
            : 'rgba(255, 255, 255, 0.06)';
        ctx.fillStyle = divider;
        ctx.fillRect(0, Math.round(laneTop), W, 1);
      }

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

      const waveRate = racing ? Math.floor(animTime * (7 + Math.min(10, r.effectiveWpm * 0.08))) : waveTick;
      drawTrail(cat, catX, catY, bandH, waveRate + i);

      // Soft ground shadow on grounded maps
      if (theme !== 'space') {
        ctx.fillStyle = theme === 'beach'
          ? 'rgba(110, 74, 34, 0.25)'
          : theme === 'mountain'
            ? 'rgba(42, 62, 86, 0.24)'
            : 'rgba(10, 10, 22, 0.42)';
        ctx.fillRect(Math.round(catX + 3), Math.round(laneCy + SPRITE_H / 2 - 1), 10, 2);
      }

      if (emitSpark && r.effectiveWpm >= 50) {
        const sc = theme === 'beach'
          ? (Math.random() > 0.5 ? '#ffffff' : '#ffe8a8')
          : theme === 'city'
            ? (Math.random() > 0.5 ? '#6ce5ff' : '#ff86bc')
            : theme === 'jungle'
              ? (Math.random() > 0.5 ? '#d9f99d' : '#fde047')
              : theme === 'mountain'
                ? (Math.random() > 0.5 ? '#ffffff' : '#bae6fd')
                : cat.trail[Math.floor(Math.random() * cat.trail.length)];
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
    setTheme,
    setState,
    applyTick,
    setLocalProgress,
    triggerLocalError,
    reset,
  };
}
