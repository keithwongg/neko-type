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

// 36x22 procedural pixel Bongo Keyboard Cat (slanted desk, keyboard, toe-bean paws & coffee cup)
// tinted automatically with the active cat's exact palette.
const BONGO_W = 36;
const BONGO_H = 22;
const BONGO_EXTRAS = {
  d: '#ffffff', // keyboard keycaps & coffee cup body
  g: '#aeb8c6', // keycap grid & coffee lid/sleeve
  p: '#f0943b', // subtle keystroke tap spark
};

const BONGO_FRAMES = {
  // Both paws raised with cute pink toe beans when idle / stopped typing
  rest: [
    '....................................',
    '.............oo.....................',
    '............offo....................',
    '..........oofssfoo..................',
    '........ooffsfffffoo...oo...........',
    '.......offffffffffffsooffo..........',
    '.....oooffffffffffffffffffo.........',
    '....obebfoffkkffffffffffffo.........',
    '...obebebfffkkffkfkfffffffo.........',
    '...obeeebffffffffkoffoooffo.........',
    '...obbbbbffffffffkkfobebbofo........',
    '.oo.ooooooodddoooooobebebbo.........',
    'oddoooo..odgddgdddoobeeebbo..ooooo..',
    'odgddgdooodgddgddgdoobbbbo..ogggggo.',
    '.oodgddgddgddgddgdddooooo..o.odddo.o',
    '...oodgddgddgddgddgdddooo....ogggo..',
    '.....oodgddgddgddgddgdddo....ogggo..',
    '.......oodgddgddgddgdddo.....odddo..',
    '.........oodgddgddgdddo.......ooo...',
    '...........ooooooooooo..............',
    '....................................',
    '....................................',
  ],
  // Left paw slaps down onto the keyboard while right paw lifts showing pink toe beans
  left: [
    '....................................',
    '.............oo.....................',
    '............offo....................',
    '..........oofssfoo..................',
    '........ooffsfffffoo...oo...........',
    '.......offffffffffffsooffo..........',
    '......offfffffffffffffffffo.........',
    '.....offffffkkffffffffffffo.........',
    '....offfffffkkffkfkfffffffo.........',
    '...offfffffffffffkoffoooffo.........',
    '..p.offffffffffffkkfobebbofo........',
    '.p.ooffffooooodddooobebebbo.........',
    'oddooooooo.dgddgddoobeeebbo..ooooo..',
    'odgddgdooodgddgddgdoobbbbo..ogggggo.',
    '.oodgddgddgddgddgdddooooo..o.odddo.o',
    '...oodgddgddgddgddgdddooo....ogggo..',
    '.....oodgddgddgddgddgdddo....ogggo..',
    '.......oodgddgddgddgdddo.....odddo..',
    '.........oodgddgddgdddo.......ooo...',
    '...........ooooooooooo..............',
    '....................................',
    '....................................',
  ],
  // Right paw slaps down onto the keyboard while left paw lifts showing pink toe beans
  right: [
    '....................................',
    '.............oo.....................',
    '............offo....................',
    '..........oofssfoo..................',
    '........ooffsfffffoo...oo...........',
    '.......offffffffffffsooffo..........',
    '.....oooffffffffffffffffffo.........',
    '....obebfoffkkffffffffffffo.........',
    '...obebebfffkkffkfkfffffffo.........',
    '...obeeebffffffffkofffffffo.........',
    '...obbbbbffffffffkkfffffffpo........',
    '.oo.ooooooodddoooooffffffo.p........',
    'oddoooo..odgddgdddooffffoo...ooooo..',
    'odgddgdooodgddgddgdoooffoo..ogggggo.',
    '.oodgddgddgddgddgdddooooo..o.odddo.o',
    '...oodgddgddgddgddgdddooo....ogggo..',
    '.....oodgddgddgddgddgdddo....ogggo..',
    '.......oodgddgddgddgdddo.....odddo..',
    '.........oodgddgddgdddo.......ooo...',
    '...........ooooooooooo..............',
    '....................................',
    '....................................',
  ],
};

const bongoCache = new Map();

function getBongoSprite(frameName, cat) {
  const key = `${cat.id}:${frameName}`;
  let off = bongoCache.get(key);
  if (off) return off;

  off = document.createElement('canvas');
  off.width = BONGO_W;
  off.height = BONGO_H;
  const octx = off.getContext('2d');
  const grid = BONGO_FRAMES[frameName] ?? BONGO_FRAMES.rest;
  const pal = { ...BONGO_EXTRAS, ...cat.palette };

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
