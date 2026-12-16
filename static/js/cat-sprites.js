// Palette-driven 16x12 procedural pixel-art cat sprites.
// Shared across Phase 1 (solo training), Phase 2 (Nyan Cat battles), and Phase 3 (gacha cats).

export const SPRITE_W = 16;
export const SPRITE_H = 12;

export const STARTER_CAT = {
  id: 'mochi',
  name: 'Mochi',
  palette: {
    o: '#241b18', // outline
    f: '#e89c52', // primary warm ginger fur
    s: '#b8662c', // tabby stripes
    b: '#f7ead8', // cream belly & paws
    e: '#e89598', // inner ear & cheek
    k: '#1b1918', // pupil
    w: '#ffffff', // eye highlight
  },
};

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
