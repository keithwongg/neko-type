// Palette-driven 16x12 procedural pixel-art cat sprites.
// Shared across Phase 1 (solo training), Phase 2 (Nyan Cat battles), and Phase 3 (gacha cats).

export const SPRITE_W = 16;
export const SPRITE_H = 12;

export const CAT_ROSTER = [
  {
    id: 'mochi',
    name: 'Mochi',
    tagline: 'classic nyan rainbow',
    palette: {
      o: '#241b18',
      f: '#e89c52',
      s: '#b8662c',
      b: '#f7ead8',
      e: '#e89598',
      k: '#1b1918',
      w: '#ffffff',
    },
    trail: ['#ff4b5c', '#ff9a3c', '#ffe156', '#6bcb77', '#4d96ff', '#9b5de5'],
  },
  {
    id: 'matcha',
    name: 'Matcha',
    tagline: 'mint-gold rainbow',
    palette: {
      o: '#1b261e',
      f: '#77b28c',
      s: '#4b7f60',
      b: '#f5f0dc',
      e: '#f2a6a6',
      k: '#1b1918',
      w: '#ffffff',
    },
    trail: ['#f4f1bb', '#ffe156', '#80ed99', '#56c596', '#38a3a5', '#a8e6cf'],
  },
  {
    id: 'midnight',
    name: 'Midnight',
    tagline: 'cosmic neon rainbow',
    palette: {
      o: '#0f0f1c',
      f: '#363858',
      s: '#22243d',
      b: '#545780',
      e: '#c77dff',
      k: '#ffd166',
      w: '#fff8d6',
    },
    trail: ['#ff2e93', '#b5179e', '#7209b7', '#4361ee', '#4cc9f0', '#80ffdb'],
  },
  {
    id: 'sakura',
    name: 'Sakura',
    tagline: 'sunset pastel rainbow',
    palette: {
      o: '#331e27',
      f: '#f2a7bb',
      s: '#d97a96',
      b: '#fff4f0',
      e: '#ffcad4',
      k: '#2b1e24',
      w: '#ffffff',
    },
    trail: ['#ff8fab', '#ffb3c6', '#ffd6a5', '#fdffb6', '#caffbf', '#bdb2ff'],
  },
];

export const STARTER_CAT = CAT_ROSTER[0];

export function getCat(id) {
  return CAT_ROSTER.find((c) => c.id === id) ?? STARTER_CAT;
}

const POSES = {
  idle: [
    [
      '.........o...o..',
      '.o......oeo.oeo.',
      'o.o....ofssfsfo.',
      '.o.oooooffffwko.',
      '..ofsfsfffffebo.',
      '..offfffffffbbo.',
      '..ofbbbbffffoo..',
      '...ooffffffoo...',
      '...obbo..obbo...',
      '....oo....oo....',
      '................',
      '................',
    ],
    [
      '................',
      '..o......o...o..',
      '.o.o....oeo.oeo.',
      '..o.oooofssfsfo.',
      '..ofsfsfffffwko.',
      '..offfffffffebo.',
      '..ofbbbbffffbbo.',
      '...oofffffffoo..',
      '...obbo..obbo...',
      '....oo....oo....',
      '................',
      '................',
    ],
  ],
  run: [
    [
      '.........o...o..',
      '........oeo.oeo.',
      'ooo....ofssfsfo.',
      '..ooooooffffwko.',
      '..ofsfsfffffebo.',
      '..offfffffffbbo.',
      '..ofbbbbffffoo..',
      '.obbo......obbo.',
      '.oo..........oo.',
      '................',
      '................',
      '................',
    ],
    [
      '.........o...o..',
      '.oo.....oeo.oeo.',
      '...ooooofssfsfo.',
      '..ofsfsfffffwko.',
      '..offfffffffebo.',
      '..ofbbbbffffbbo.',
      '...oofffffffoo..',
      '....obbo.obbo...',
      '.....oo...oo....',
      '................',
      '................',
      '................',
    ],
    [
      '.........o...o..',
      '........oeo.oeo.',
      '.oo....ofssfsfo.',
      '...oooooffffwko.',
      '..ofsfsfffffebo.',
      '..offfffffffbbo.',
      '..ofbbbbffffoo..',
      '..obbo....obbo..',
      '...oo......oo...',
      '................',
      '................',
      '................',
    ],
    [
      '................',
      '.........o...o..',
      'ooo.....oeo.oeo.',
      '..ooooooffssfsfo',
      '..ofsfsfffffwko.',
      '..offfffffffebo.',
      '..ofbbbbffffbbo.',
      '...oofffffffoo..',
      '....obbo.obbo...',
      '.....oo...oo....',
      '................',
      '................',
    ],
  ],
  sprint: [
    [
      '................',
      '........oo..oo..',
      'oooo...ofssfsfo.',
      '...oooooffffwko.',
      '..ofsfsfffffebo.',
      '..offfffffffbbo.',
      '..ofbbbbffffoo..',
      'obbo........obbo',
      'oo............oo',
      '................',
      '................',
      '................',
    ],
    [
      '........oo..oo..',
      'oooo...ofssfsfo.',
      '...oooooffffwko.',
      '..ofsfsfffffebo.',
      '..offfffffffbbo.',
      '..ofbbbbffffoo..',
      '...obbo..obbo...',
      '....oo....oo....',
      '................',
      '................',
      '................',
      '................',
    ],
    [
      '................',
      '........oo..oo..',
      '.oooo..ofssfsfo.',
      '...oooooffffwko.',
      '..ofsfsfffffebo.',
      '..offfffffffbbo.',
      '..ofbbbbffffoo..',
      '.obbo......obbo.',
      '.oo..........oo.',
      '................',
      '................',
      '................',
    ],
    [
      '........oo..oo..',
      '.oooo..ofssfsfo.',
      '...oooooffffwko.',
      '..ofsfsfffffebo.',
      '..offfffffffbbo.',
      '..ofbbbbffffoo..',
      '....obboobbo....',
      '.....oo..oo.....',
      '................',
      '................',
      '................',
      '................',
    ],
  ],
  stumble: [
    [
      '.........o...o..',
      '..o.....oeo.oeo.',
      '.o.o...ofssfsfo.',
      '..o.ooooffffkwo.',
      '..ofsfsfffffwko.',
      '..offfffffffebo.',
      '..ofbbbbffffoo..',
      '..obbo....obbo..',
      '..oo........oo..',
      '................',
      '................',
      '................',
    ],
  ],
};

const spriteCache = new Map();

function getOffscreenSprite(pose, frameIndex, cat) {
  const frames = POSES[pose] ?? POSES.idle;
  const idx = ((frameIndex % frames.length) + frames.length) % frames.length;
  const key = `${cat.id}:${pose}:${idx}`;
  let off = spriteCache.get(key);
  if (off) return off;

  off = document.createElement('canvas');
  off.width = SPRITE_W;
  off.height = SPRITE_H;
  const octx = off.getContext('2d');
  const grid = frames[idx];
  const pal = cat.palette;

  for (let y = 0; y < grid.length; y++) {
    const row = grid[y];
    for (let x = 0; x < row.length; x++) {
      const color = pal[row[x]];
      if (color) {
        octx.fillStyle = color;
        octx.fillRect(x, y, 1, 1);
      }
    }
  }

  spriteCache.set(key, off);
  return off;
}

export function poseFrameCount(pose) {
  return (POSES[pose] ?? POSES.idle).length;
}

export function drawCat(ctx, { pose = 'idle', frame = 0, cat = STARTER_CAT, x = 0, y = 0, flipX = false }) {
  const sprite = getOffscreenSprite(pose, frame, cat);
  const dx = Math.round(x);
  const dy = Math.round(y);
  if (!flipX) {
    ctx.drawImage(sprite, dx, dy);
    return;
  }
  ctx.save();
  ctx.translate(dx + SPRITE_W, dy);
  ctx.scale(-1, 1);
  ctx.drawImage(sprite, 0, 0);
  ctx.restore();
}

export function renderCatPreview(canvas, catOrId) {
  const cat = typeof catOrId === 'string' ? getCat(catOrId) : catOrId;
  canvas.width = SPRITE_W;
  canvas.height = SPRITE_H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, SPRITE_W, SPRITE_H);
  drawCat(ctx, { pose: 'idle', frame: 0, cat, x: 0, y: 1, flipX: false });
}

// 38x24 procedural pixel Bongo Keyboard Cat (exact 1:4 slanted desk, parallel mechanical keyboard,
// tilted squishy cat dome, pink toe-bean paws & takeaway coffee cup) using the active cat's palette.
const BONGO_W = 38;
const BONGO_H = 24;

const STAMP_PAW_UP_CLEAN = [
  '.oooo.',
  'obbbbo',
  'oebebo',
  'obeebo',
  'obbbbo',
  '.oooo.',
];

const STAMP_PAW_DOWN_L = [
  '..oooo',
  '.offffo',
  'offfffo',
  'offfffo',
  '.ooooo.',
];

const STAMP_PAW_DOWN_R = [
  'oooo..',
  'offffo.',
  'offfffo',
  'offfffo',
  '.ooooo.',
];

const STAMP_CUP = [
  '.ooooo.',
  'ogggggo',
  'ooooooo',
  '.odddo.',
  '.ogggo.',
  '.ogggo.',
  '.odddo.',
  '..ooo..',
];

const bongoCache = new Map();

function deskY(x) {
  return 10 + Math.floor(x / 4);
}

function paintStamp(ctx, stamp, ox, oy, pal) {
  for (let y = 0; y < stamp.length; y++) {
    const row = stamp[y];
    for (let x = 0; x < row.length; x++) {
      const c = pal[row[x]];
      if (c) {
        ctx.fillStyle = c;
        ctx.fillRect(ox + x, oy + y, 1, 1);
      }
    }
  }
}

function drawBongoKeyboard(ctx, pal) {
  // Crisp parallel slanted mechanical keyboard: exact 1:4 slope, clean closed outline,
  // wide white keycaps with subtle light-gray grid and bottom spacebar.
  const startX = 3;
  const startY = 11;
  const len = 24;
  const depth = 7; // 0=top border, 1..2=top keys, 3=row line, 4=bottom keys, 5=3D lip, 6=bottom border

  for (let u = 0; u < len; u++) {
    const slopeY = Math.floor(u / 4);
    for (let v = 0; v < depth; v++) {
      const skewX = v >= 3 ? -1 : 0;
      const px = startX + u + skewX;
      const py = startY + slopeY + v;
      let color;
      if (v === 0 || v === depth - 1 || u === 0 || u === len - 1) {
        color = pal.o;
      } else if (v === depth - 2) {
        color = pal.g; // clean 1px 3D keyboard front bevel
      } else if (v === 3) {
        color = pal.kgrid; // subtle horizontal row divider
      } else if (v === 4 && u >= 7 && u <= 16) {
        color = pal.d; // crisp spacebar
      } else if (u % 4 === 0) {
        color = pal.kgrid; // clean wide keycap dividers
      } else {
        color = pal.d;
      }
      ctx.fillStyle = color;
      ctx.fillRect(px, py, 1, 1);
    }
  }
}

function drawBongoDome(ctx, pal) {
  // Smooth tilted Bongo Cat dome with integrated left & right ears (no seam lines)
  const domeRows = [
    [1,  '.............oo..........'],
    [2,  '............offo.........'],
    [3,  '..........oofssfoo.......'],
    [4,  '........ooffsfffffoo..oo.'],
    [5,  '.......offffffffffffooffo'],
    [6,  '......offfffffffffffffffo'],
    [7,  '.....offffffffffffffffffo'],
    [8,  '....offfffffffffffffffffo'],
    [9,  '...offffffffffffffffffffo'],
    [10, '...offffffffffffffffffffo'],
    [11, '..offfffffffffffffffffffo'],
    [12, '..offfffffffffffffffffffo'],
    [13, '..offfffffffffffffffffffo'],
    [14, '..offfffffffffffffffffffo'],
    [15, '..offfffffffffffffffffffo'],
    [16, '..offfffffffffffffffffffo'],
  ];

  for (const [y, row] of domeRows) {
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '.') continue;
      const x = 4 + i;
      if (y > deskY(x)) continue;
      const color = pal[ch];
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // Wide-set dot eyes + crisp tilted 'ω' mouth with clean space from paws
  ctx.fillStyle = pal.k;
  // Left eye (2x2)
  ctx.fillRect(12, 8, 2, 2);
  // Cute 'ω' mouth centered between eyes
  ctx.fillRect(15, 9, 1, 1);
  ctx.fillRect(16, 10, 1, 1);
  ctx.fillRect(17, 9, 1, 1);
  ctx.fillRect(18, 10, 1, 1);
  ctx.fillRect(19, 9, 1, 1);
  // Right eye (2x2, tilted lower matching desk slope)
  ctx.fillRect(21, 10, 2, 2);
}

function getBongoSprite(frameName, cat) {
  const key = `${cat.id}:${frameName}`;
  let off = bongoCache.get(key);
  if (off) return off;

  off = document.createElement('canvas');
  off.width = BONGO_W;
  off.height = BONGO_H;
  const octx = off.getContext('2d');
  const pal = {
    d: '#ffffff',
    g: '#b4becc',
    kgrid: '#cfd7e3',
    p: '#f0943b',
    ...cat.palette,
  };

  // 1. Cat dome behind desk
  drawBongoDome(octx, pal);

  // 2. Clean 1:4 slanted desk line flush with keyboard & coffee cup
  octx.fillStyle = pal.o;
  for (let x = 2; x < 34; x++) {
    octx.fillRect(x, deskY(x), 1, 1);
  }

  // 3. Crisp parallel slanted mechanical keyboard
  drawBongoKeyboard(octx, pal);

  // 4. Paws (alternating key-slaps vs raised pink toe beans)
  if (frameName === 'left') {
    paintStamp(octx, STAMP_PAW_DOWN_L, 5, 10, pal);
    paintStamp(octx, STAMP_PAW_UP_CLEAN, 24, 10, pal);
    octx.fillStyle = pal.p;
    octx.fillRect(3, 9, 1, 1);
    octx.fillRect(2, 11, 1, 1);
  } else if (frameName === 'right') {
    paintStamp(octx, STAMP_PAW_UP_CLEAN, 5, 6, pal);
    paintStamp(octx, STAMP_PAW_DOWN_R, 19, 13, pal);
    octx.fillStyle = pal.p;
    octx.fillRect(27, 13, 1, 1);
    octx.fillRect(28, 15, 1, 1);
  } else {
    paintStamp(octx, STAMP_PAW_UP_CLEAN, 5, 6, pal);
    paintStamp(octx, STAMP_PAW_UP_CLEAN, 24, 10, pal);
  }

  // 5. Cute takeaway coffee cup perched on bottom-right of desk
  paintStamp(octx, STAMP_CUP, 31, 14, pal);

  bongoCache.set(key, off);
  return off;
}

export function createBongoCat(canvas, initialCat = STARTER_CAT) {
  canvas.width = BONGO_W;
  canvas.height = BONGO_H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  let cat = typeof initialCat === 'string' ? getCat(initialCat) : initialCat;
  let nextSide = 'left';
  let currentFrame = 'rest';
  let restTimer = null;

  function draw(frameName) {
    currentFrame = frameName;
    ctx.clearRect(0, 0, BONGO_W, BONGO_H);
    ctx.drawImage(getBongoSprite(frameName, cat), 0, 0);
  }

  function setCat(catOrId) {
    cat = typeof catOrId === 'string' ? getCat(catOrId) : catOrId;
    draw(currentFrame);
  }

  function hit() {
    draw(nextSide);
    nextSide = nextSide === 'left' ? 'right' : 'left';
    clearTimeout(restTimer);
    restTimer = setTimeout(() => draw('rest'), 140);
  }

  function reset() {
    clearTimeout(restTimer);
    draw('rest');
  }

  draw('rest');
  return { setCat, hit, reset };
}
