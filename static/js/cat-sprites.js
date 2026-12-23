// Palette-driven 16x12 procedural pixel-art cat sprites + 38x24 Bongo Keyboard Cat
// with dynamic 16-cat catalog hydration and procedural pixel accessories.

export const SPRITE_W = 16;
export const SPRITE_H = 12;
export const FRIENDSHIP_AURA_MIN_RUNS = 100;

export const RARITY_RANK = { event: 5, god: 4, legendary: 3, epic: 2, rare: 1, common: 0 };

export function compareCatsByRarity(a, b) {
  return (RARITY_RANK[b?.rarity] ?? 0) - (RARITY_RANK[a?.rarity] ?? 0)
    || String(a?.name || '').localeCompare(String(b?.name || ''));
}

export const STARTER_CAT = {
  id: 'mochi',
  name: 'Mochi',
  rarity: 'common',
  house_bonus_pct: 1,
  accessory: null,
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
};

export let CAT_ROSTER = [STARTER_CAT];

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
const bongoCache = new Map();
const outfitMap = new Map();
const bondedCatIds = new Set();
const auraModeMap = new Map();

export function hydrateCatalogCats(cats) {
  if (!Array.isArray(cats) || cats.length === 0) return;
  CAT_ROSTER = cats;
  spriteCache.clear();
  bongoCache.clear();
}

export function isCatFriendshipBonded(catOrId) {
  const id = typeof catOrId === 'string' ? catOrId : catOrId?.id;
  return Boolean(id && bondedCatIds.has(id));
}

export function hydrateProfileOutfits(ownedCats) {
  if (!Array.isArray(ownedCats)) return;
  const next = new Map();
  const nextBonded = new Set();
  const nextAura = new Map();
  for (const c of ownedCats) {
    if (c.hat_id || c.necklace_id) {
      next.set(c.cat_id, { hat_id: c.hat_id || null, necklace_id: c.necklace_id || null });
    }
    if ((c.runs || 0) >= FRIENDSHIP_AURA_MIN_RUNS || (c.friendship_bonus_pct || 0) >= 1) {
      nextBonded.add(c.cat_id);
    }
    if (c.aura_mode === 'default' || c.aura_mode === 'friendship' || c.aura_mode === 'mixed') {
      nextAura.set(c.cat_id, c.aura_mode);
    }
  }
  let changed = next.size !== outfitMap.size
    || nextBonded.size !== bondedCatIds.size
    || nextAura.size !== auraModeMap.size;
  if (!changed) {
    for (const [id, o] of next) {
      const prev = outfitMap.get(id);
      if (!prev || prev.hat_id !== o.hat_id || prev.necklace_id !== o.necklace_id) {
        changed = true;
        break;
      }
    }
  }
  if (!changed) {
    for (const id of nextBonded) {
      if (!bondedCatIds.has(id)) {
        changed = true;
        break;
      }
    }
  }
  if (!changed) {
    for (const [id, mode] of nextAura) {
      if (auraModeMap.get(id) !== mode) {
        changed = true;
        break;
      }
    }
  }
  if (!changed) return;
  outfitMap.clear();
  for (const [id, o] of next) outfitMap.set(id, o);
  bondedCatIds.clear();
  for (const id of nextBonded) bondedCatIds.add(id);
  auraModeMap.clear();
  for (const [id, mode] of nextAura) auraModeMap.set(id, mode);
  bongoCache.clear();
}

export function getCat(id) {
  const key = id === 'capu' ? 'sora' : id;
  return CAT_ROSTER.find((c) => c.id === key) ?? CAT_ROSTER[0] ?? STARTER_CAT;
}

function drawRunnerAccessory(octx, acc) {
  if (!acc) return;
  switch (acc) {
    case 'leaf':
      octx.fillStyle = '#3b8c47';
      octx.fillRect(10, 0, 2, 1);
      octx.fillStyle = '#7bd36c';
      octx.fillRect(11, 0, 2, 1);
      octx.fillRect(11, 1, 1, 1);
      break;
    case 'ribbon':
      octx.fillStyle = '#e04f7b';
      octx.fillRect(10, 1, 3, 1);
      octx.fillStyle = '#ff8fab';
      octx.fillRect(11, 1, 1, 1);
      break;
    case 'scarf':
      octx.fillStyle = '#d94854';
      octx.fillRect(8, 5, 4, 1);
      octx.fillRect(7, 6, 2, 1);
      break;
    case 'bell':
      octx.fillStyle = '#d94854';
      octx.fillRect(9, 5, 3, 1);
      octx.fillStyle = '#ffd166';
      octx.fillRect(11, 6, 1, 1);
      break;
    case 'glasses':
      octx.fillStyle = '#2b1e16';
      octx.fillRect(11, 3, 3, 1);
      octx.fillStyle = '#bde0fe';
      octx.fillRect(12, 3, 1, 1);
      break;
    case 'star':
      octx.fillStyle = '#ffd166';
      octx.fillRect(11, 1, 1, 1);
      octx.fillRect(10, 2, 3, 1);
      break;
    case 'wizard':
      octx.fillStyle = '#482878';
      octx.fillRect(9, 1, 5, 1);
      octx.fillRect(10, 0, 3, 1);
      octx.fillStyle = '#ffd166';
      octx.fillRect(11, 1, 1, 1);
      break;
    case 'visor':
      octx.fillStyle = '#ff2e93';
      octx.fillRect(11, 3, 4, 1);
      octx.fillStyle = '#80ffdb';
      octx.fillRect(12, 3, 2, 1);
      break;
    case 'crown':
      octx.fillStyle = '#ffd700';
      octx.fillRect(10, 0, 1, 2);
      octx.fillRect(11, 1, 1, 1);
      octx.fillRect(12, 0, 1, 2);
      octx.fillStyle = '#ff4b5c';
      octx.fillRect(11, 1, 1, 1);
      break;
    case 'halo':
      octx.fillStyle = '#ffe97d';
      octx.fillRect(9, 0, 4, 1);
      octx.fillStyle = '#ffffff';
      octx.fillRect(10, 0, 2, 1);
      break;
    case 'antenna':
      octx.fillStyle = '#33210b';
      octx.fillRect(10, 0, 1, 2);
      octx.fillRect(12, 0, 1, 2);
      octx.fillStyle = '#ffd166';
      octx.fillRect(10, 0, 1, 1);
      octx.fillRect(12, 0, 1, 1);
      break;
    case 'bow':
      octx.fillStyle = '#ff6b9d';
      octx.fillRect(9, 1, 4, 1);
      octx.fillStyle = '#ffccd5';
      octx.fillRect(10, 1, 2, 1);
      break;
    case 'petal':
      octx.fillStyle = '#ff8fab';
      octx.fillRect(10, 0, 2, 2);
      octx.fillStyle = '#fff3b0';
      octx.fillRect(11, 1, 1, 1);
      break;
    case 'straw':
      octx.fillStyle = '#291b12';
      octx.fillRect(11, 0, 1, 2);
      octx.fillStyle = '#ffd166';
      octx.fillRect(12, 0, 1, 1);
      break;
    case 'mask':
      octx.fillStyle = '#ffffff';
      octx.fillRect(10, 1, 3, 2);
      octx.fillStyle = '#e0483e';
      octx.fillRect(10, 1, 1, 1);
      octx.fillRect(12, 1, 1, 1);
      break;
    case 'headband':
      octx.fillStyle = '#ffffff';
      octx.fillRect(9, 2, 5, 1);
      octx.fillStyle = '#e0483e';
      octx.fillRect(11, 2, 1, 1);
      break;
    case 'sparkle':
      octx.fillStyle = '#ffd166';
      octx.fillRect(3, 0, 1, 3);
      octx.fillRect(2, 1, 3, 1);
      octx.fillStyle = '#ffffff';
      octx.fillRect(3, 1, 1, 1);
      break;
    case 'flame':
      octx.fillStyle = '#ff6d00';
      octx.fillRect(10, 1, 3, 1);
      octx.fillStyle = '#ffd166';
      octx.fillRect(11, 0, 1, 2);
      break;
    case 'prism':
      octx.fillStyle = '#4cc9f0';
      octx.fillRect(10, 0, 1, 1);
      octx.fillStyle = '#ffffff';
      octx.fillRect(11, 0, 1, 1);
      octx.fillStyle = '#ff6b9d';
      octx.fillRect(12, 0, 1, 1);
      octx.fillStyle = '#ffe156';
      octx.fillRect(11, 1, 1, 1);
      break;
    case 'santa_hat':
      octx.fillStyle = '#d93848';
      octx.fillRect(10, 1, 3, 1);
      octx.fillRect(9, 0, 3, 1);
      octx.fillStyle = '#b02432';
      octx.fillRect(9, 1, 1, 1);
      octx.fillStyle = '#ffffff';
      octx.fillRect(9, 2, 4, 1);
      octx.fillRect(8, 1, 1, 1);
      break;
  }
}

function drawRunnerHat(octx, hatId, dx = 0, dy = 0) {
  if (!hatId) return;
  switch (hatId) {
    case 'beanie':
      octx.fillStyle = '#d95d39';
      octx.fillRect(9 + dx, 1 + dy, 5, 2);
      octx.fillRect(10 + dx, 0 + dy, 3, 1);
      octx.fillStyle = '#fff5e4';
      octx.fillRect(9 + dx, 2 + dy, 5, 1);
      octx.fillRect(11 + dx, 0 + dy, 1, 1);
      break;
    case 'beret':
      octx.fillStyle = '#7c2d48';
      octx.fillRect(8 + dx, 1 + dy, 6, 2);
      octx.fillRect(10 + dx, 0 + dy, 3, 1);
      octx.fillStyle = '#3b1522';
      octx.fillRect(11 + dx, 0 + dy, 1, 1);
      break;
    case 'straw_hat':
      octx.fillStyle = '#f2c94c';
      octx.fillRect(8 + dx, 2 + dy, 7, 1);
      octx.fillRect(10 + dx, 0 + dy, 3, 2);
      octx.fillStyle = '#d94854';
      octx.fillRect(10 + dx, 1 + dy, 3, 1);
      break;
    case 'party_hat':
      octx.fillStyle = '#5b9bd5';
      octx.fillRect(10 + dx, 1 + dy, 3, 2);
      octx.fillRect(11 + dx, 0 + dy, 1, 1);
      octx.fillStyle = '#ff6b9d';
      octx.fillRect(10 + dx, 2 + dy, 3, 1);
      octx.fillStyle = '#ffd166';
      octx.fillRect(11 + dx, 0 + dy, 1, 1);
      break;
    case 'top_hat':
      octx.fillStyle = '#242730';
      octx.fillRect(8 + dx, 2 + dy, 7, 1);
      octx.fillRect(10 + dx, 0 + dy, 3, 2);
      octx.fillStyle = '#f5b82e';
      octx.fillRect(10 + dx, 1 + dy, 3, 1);
      break;
    case 'witch_hat':
      octx.fillStyle = '#5b2c87';
      octx.fillRect(8 + dx, 2 + dy, 7, 1);
      octx.fillRect(10 + dx, 1 + dy, 3, 1);
      octx.fillRect(11 + dx, 0 + dy, 2, 1);
      octx.fillStyle = '#ffd166';
      octx.fillRect(11 + dx, 1 + dy, 1, 1);
      break;
    case 'chef_hat':
      octx.fillStyle = '#4a3728';
      octx.fillRect(9 + dx, 0 + dy, 5, 3);
      octx.fillStyle = '#ffffff';
      octx.fillRect(10 + dx, 0 + dy, 3, 2);
      octx.fillRect(9 + dx, 1 + dy, 5, 1);
      octx.fillStyle = '#d9cfc1';
      octx.fillRect(10 + dx, 2 + dy, 3, 1);
      break;
    case 'royal_crown':
      octx.fillStyle = '#f5b82e';
      octx.fillRect(9 + dx, 1 + dy, 5, 2);
      octx.fillRect(9 + dx, 0 + dy, 1, 1);
      octx.fillRect(11 + dx, 0 + dy, 1, 1);
      octx.fillRect(13 + dx, 0 + dy, 1, 1);
      octx.fillStyle = '#e0483e';
      octx.fillRect(11 + dx, 1 + dy, 1, 1);
      break;
    case 'traveler_cap':
      octx.fillStyle = '#5c724a';
      octx.fillRect(9 + dx, 1 + dy, 6, 2);
      octx.fillRect(10 + dx, 0 + dy, 4, 1);
      octx.fillStyle = '#3d4d31';
      octx.fillRect(13 + dx, 2 + dy, 3, 1);
      octx.fillStyle = '#f5b82e';
      octx.fillRect(10 + dx, 1 + dy, 3, 1);
      octx.fillStyle = '#bde0fe';
      octx.fillRect(11 + dx, 1 + dy, 1, 1);
      break;
  }
}

function drawRunnerNecklace(octx, necklaceId, dx = 0, dy = 0) {
  if (!necklaceId) return;
  switch (necklaceId) {
    case 'red_collar':
      octx.fillStyle = '#d94854';
      octx.fillRect(9 + dx, 6 + dy, 4, 1);
      break;
    case 'bell_collar':
      octx.fillStyle = '#d94854';
      octx.fillRect(9 + dx, 6 + dy, 4, 1);
      octx.fillStyle = '#ffd166';
      octx.fillRect(11 + dx, 7 + dy, 2, 1);
      break;
    case 'bowtie':
      octx.fillStyle = '#e0483e';
      octx.fillRect(9 + dx, 6 + dy, 4, 1);
      octx.fillRect(10 + dx, 7 + dy, 2, 1);
      octx.fillStyle = '#ff8fab';
      octx.fillRect(11 + dx, 6 + dy, 1, 1);
      break;
    case 'scarf_neck':
      octx.fillStyle = '#d97736';
      octx.fillRect(8 + dx, 6 + dy, 5, 1);
      octx.fillRect(8 + dx, 7 + dy, 2, 2);
      octx.fillStyle = '#fff5e4';
      octx.fillRect(10 + dx, 6 + dy, 1, 1);
      octx.fillRect(8 + dx, 8 + dy, 1, 1);
      break;
    case 'pearl_necklace':
      octx.fillStyle = '#8fa4b8';
      octx.fillRect(9 + dx, 6 + dy, 5, 1);
      octx.fillStyle = '#ffffff';
      octx.fillRect(9 + dx, 6 + dy, 1, 1);
      octx.fillRect(11 + dx, 7 + dy, 1, 1);
      octx.fillRect(13 + dx, 6 + dy, 1, 1);
      break;
    case 'star_pendant':
      octx.fillStyle = '#483d8b';
      octx.fillRect(9 + dx, 6 + dy, 4, 1);
      octx.fillStyle = '#ffd166';
      octx.fillRect(11 + dx, 7 + dy, 1, 2);
      octx.fillRect(10 + dx, 7 + dy, 3, 1);
      break;
  }
}

export function renderAccessoryPreview(canvas, accessoryId) {
  canvas.width = 16;
  canvas.height = 12;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 16, 12);
  if (!accessoryId) return;
  const isHat = ['beanie', 'beret', 'straw_hat', 'party_hat', 'top_hat', 'witch_hat', 'chef_hat', 'royal_crown', 'traveler_cap'].includes(accessoryId);
  if (isHat) {
    drawRunnerHat(ctx, accessoryId, -3, 4);
  } else {
    drawRunnerNecklace(ctx, accessoryId, -3, -1);
  }
}

function getOffscreenSprite(pose, frameIndex, cat, outfit = null) {
  const frames = POSES[pose] ?? POSES.idle;
  const idx = ((frameIndex % frames.length) + frames.length) % frames.length;
  const resolved = outfit ?? outfitMap.get(cat.id) ?? { hat_id: null, necklace_id: null };
  const hatId = resolved.hat_id || '';
  const neckId = resolved.necklace_id || '';
  const key = `${cat.id}:${pose}:${idx}:${hatId}:${neckId}`;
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
  if (hatId) {
    drawRunnerHat(octx, hatId, 0, 0);
  } else {
    drawRunnerAccessory(octx, cat.accessory);
  }
  if (neckId) {
    drawRunnerNecklace(octx, neckId, 0, 0);
  }

  spriteCache.set(key, off);
  return off;
}

export function poseFrameCount(pose) {
  return (POSES[pose] ?? POSES.idle).length;
}

function resolveFriendshipFlag(cat, friendship) {
  if (!cat) return false;
  if (friendship !== null && friendship !== undefined) return Boolean(friendship);
  return bondedCatIds.has(cat.id);
}

export function resolveCatAura(cat, { friendship = null, auraMode = undefined } = {}) {
  if (!cat) return { rarityGlow: null, pinkGlow: false };
  const baseRarity = (cat.rarity === 'legendary' || cat.rarity === 'god' || cat.rarity === 'event')
    ? cat.rarity
    : null;
  const hasBond = resolveFriendshipFlag(cat, friendship);
  if (!hasBond) return { rarityGlow: baseRarity, pinkGlow: false };

  const mode = auraMode !== undefined
    ? auraMode
    : (friendship === null || friendship === undefined ? (auraModeMap.get(cat.id) ?? null) : null);

  if (mode === 'default') return { rarityGlow: baseRarity, pinkGlow: false };
  if (mode === 'friendship') return { rarityGlow: null, pinkGlow: true };
  if (mode === 'mixed') return { rarityGlow: baseRarity, pinkGlow: true };
  // Uncustomized default: keep rarity aura clean for Legendary/God/Event; auto-enable pink on Common/Rare/Epic
  return baseRarity
    ? { rarityGlow: baseRarity, pinkGlow: false }
    : { rarityGlow: null, pinkGlow: true };
}

function getRarityGlowColor(rarity, hueOffset = 0) {
  if (!rarity) return null;
  if (rarity === 'legendary') return 'rgba(245, 184, 46, 0.95)';
  if (rarity === 'god' || rarity === 'event') {
    const reduced = Boolean(globalThis.window?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    const now = globalThis.performance?.now?.() ?? 0;
    const isEvent = rarity === 'event';
    const base = reduced ? (isEvent ? 195 : 320) : (now * (isEvent ? 0.09 : 0.15)) % 360;
    return isEvent
      ? `hsl(${((base + hueOffset) % 360).toFixed(1)} 85% 78%)`
      : `hsl(${((base + hueOffset) % 360).toFixed(1)} 95% 60%)`;
  }
  return null;
}

export function getCatGlowColor(cat, hueOffset = 0, opts = {}) {
  if (!cat) return null;
  const { rarityGlow, pinkGlow } = resolveCatAura(cat, opts);
  const rarityColor = getRarityGlowColor(rarityGlow, hueOffset);
  if (rarityColor) return rarityColor;
  if (pinkGlow) {
    return hueOffset ? 'rgba(255, 158, 208, 0.9)' : 'rgba(255, 102, 172, 0.95)';
  }
  return null;
}

export function applyCatGlow(canvas, cat, opts = {}) {
  if (!canvas?.classList) return;
  const { rarityGlow, pinkGlow } = resolveCatAura(cat, opts);
  canvas.classList.toggle('cat-glow-legendary', rarityGlow === 'legendary');
  canvas.classList.toggle('cat-glow-god', rarityGlow === 'god');
  canvas.classList.toggle('cat-glow-event', rarityGlow === 'event');
  canvas.classList.toggle('cat-glow-friendship', pinkGlow);
}

export function drawCat(ctx, { pose = 'idle', frame = 0, cat = STARTER_CAT, x = 0, y = 0, flipX = false, outfit = null, glow = true, friendship = null, auraMode = undefined }) {
  const sprite = getOffscreenSprite(pose, frame, cat, outfit);
  const dx = Math.round(x);
  const dy = Math.round(y);
  const { rarityGlow, pinkGlow } = glow ? resolveCatAura(cat, { friendship, auraMode }) : { rarityGlow: null, pinkGlow: false };
  const rarityColor = getRarityGlowColor(rarityGlow);
  if (!flipX && !rarityColor && !pinkGlow) {
    ctx.drawImage(sprite, dx, dy);
    return;
  }
  ctx.save();
  if (flipX) {
    ctx.translate(dx + SPRITE_W, dy);
    ctx.scale(-1, 1);
  } else {
    ctx.translate(dx, dy);
  }
  if (rarityColor && pinkGlow) {
    // Mixed aura: soft pink outer friendship halo + crisp inner rarity core
    ctx.shadowColor = 'rgba(255, 102, 172, 0.92)';
    ctx.shadowBlur = 11;
    ctx.drawImage(sprite, 0, 0);
    const outerOffset = rarityGlow === 'god' ? 140 : rarityGlow === 'event' ? 160 : 0;
    ctx.shadowColor = outerOffset ? getRarityGlowColor(rarityGlow, outerOffset) : rarityColor;
    ctx.shadowBlur = 5;
    ctx.drawImage(sprite, 0, 0);
    ctx.shadowColor = rarityColor;
    ctx.shadowBlur = 2.5;
  } else if (rarityColor) {
    const outerOffset = rarityGlow === 'god' ? 140 : rarityGlow === 'event' ? 160 : 0;
    ctx.shadowColor = outerOffset ? getRarityGlowColor(rarityGlow, outerOffset) : rarityColor;
    ctx.shadowBlur = 8;
    ctx.drawImage(sprite, 0, 0);
    ctx.shadowColor = rarityColor;
    ctx.shadowBlur = 3;
  } else if (pinkGlow) {
    // Pure sakura-pink friendship aura
    ctx.shadowColor = 'rgba(255, 158, 208, 0.9)';
    ctx.shadowBlur = 9;
    ctx.drawImage(sprite, 0, 0);
    ctx.shadowColor = 'rgba(255, 102, 172, 0.95)';
    ctx.shadowBlur = 3.5;
  }
  ctx.drawImage(sprite, 0, 0);
  ctx.restore();
}

export function renderCatPreview(canvas, catOrId, outfit = null, opts = {}) {
  const cat = typeof catOrId === 'string' ? getCat(catOrId) : catOrId;
  canvas.width = SPRITE_W;
  canvas.height = SPRITE_H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, SPRITE_W, SPRITE_H);
  applyCatGlow(canvas, cat, opts);
  drawCat(ctx, { pose: 'idle', frame: 0, cat, x: 0, y: 1, flipX: false, outfit, glow: false });
}

export function renderCatSilhouette(canvas) {
  canvas.width = SPRITE_W;
  canvas.height = SPRITE_H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, SPRITE_W, SPRITE_H);
  applyCatGlow(canvas, null);
  const grid = POSES.idle[0];
  ctx.fillStyle = '#b9aa9a';
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      if (grid[y][x] !== '.') ctx.fillRect(x, y + 1, 1, 1);
    }
  }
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
  const startX = 3;
  const startY = 11;
  const len = 24;
  const depth = 7;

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
        color = pal.g;
      } else if (v === 3) {
        color = pal.kgrid;
      } else if (v === 4 && u >= 7 && u <= 16) {
        color = pal.d;
      } else if (u % 4 === 0) {
        color = pal.kgrid;
      } else {
        color = pal.d;
      }
      ctx.fillStyle = color;
      ctx.fillRect(px, py, 1, 1);
    }
  }
}

function drawBongoAccessory(ctx, acc) {
  if (!acc) return;
  switch (acc) {
    case 'leaf':
      ctx.fillStyle = '#3b8c47';
      ctx.fillRect(20, 2, 3, 2);
      ctx.fillStyle = '#7bd36c';
      ctx.fillRect(21, 1, 3, 2);
      break;
    case 'ribbon':
      ctx.fillStyle = '#e04f7b';
      ctx.fillRect(22, 3, 4, 2);
      ctx.fillStyle = '#ff8fab';
      ctx.fillRect(23, 3, 2, 1);
      break;
    case 'glasses':
      ctx.fillStyle = '#2b1e16';
      ctx.fillRect(11, 8, 4, 2);
      ctx.fillRect(15, 9, 5, 1);
      ctx.fillRect(20, 10, 4, 2);
      ctx.fillStyle = '#bde0fe';
      ctx.fillRect(12, 8, 2, 1);
      ctx.fillRect(21, 10, 2, 1);
      break;
    case 'star':
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(21, 5, 3, 1);
      ctx.fillRect(22, 4, 1, 3);
      break;
    case 'wizard':
      ctx.fillStyle = '#482878';
      ctx.fillRect(17, 2, 7, 2);
      ctx.fillRect(19, 0, 4, 2);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(20, 2, 2, 1);
      break;
    case 'visor':
      ctx.fillStyle = '#ff2e93';
      ctx.fillRect(11, 8, 13, 2);
      ctx.fillStyle = '#80ffdb';
      ctx.fillRect(13, 8, 9, 1);
      break;
    case 'crown':
      ctx.fillStyle = '#ffd700';
      ctx.fillRect(19, 1, 6, 3);
      ctx.fillRect(19, 0, 1, 1);
      ctx.fillRect(21, 0, 2, 1);
      ctx.fillRect(24, 0, 1, 1);
      ctx.fillStyle = '#ff4b5c';
      ctx.fillRect(21, 2, 2, 1);
      break;
    case 'halo':
      ctx.fillStyle = '#ffe97d';
      ctx.fillRect(18, 0, 7, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(19, 0, 5, 1);
      break;
    case 'scarf':
      ctx.fillStyle = '#d94854';
      ctx.fillRect(11, 11, 13, 1);
      break;
    case 'bell':
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(17, 12, 2, 2);
      break;
    case 'antenna':
      ctx.fillStyle = '#33210b';
      ctx.fillRect(19, 1, 1, 3);
      ctx.fillRect(23, 1, 1, 3);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(18, 0, 2, 2);
      ctx.fillRect(23, 0, 2, 2);
      break;
    case 'bow':
      ctx.fillStyle = '#ff6b9d';
      ctx.fillRect(21, 3, 5, 2);
      ctx.fillStyle = '#ffccd5';
      ctx.fillRect(23, 3, 1, 2);
      break;
    case 'petal':
      ctx.fillStyle = '#ff8fab';
      ctx.fillRect(21, 2, 3, 3);
      ctx.fillStyle = '#fff3b0';
      ctx.fillRect(22, 3, 1, 1);
      break;
    case 'straw':
      ctx.fillStyle = '#291b12';
      ctx.fillRect(21, 0, 2, 4);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(22, 0, 2, 1);
      break;
    case 'mask':
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(19, 2, 5, 3);
      ctx.fillStyle = '#e0483e';
      ctx.fillRect(19, 2, 1, 2);
      ctx.fillRect(23, 2, 1, 2);
      break;
    case 'headband':
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(13, 5, 13, 2);
      ctx.fillStyle = '#e0483e';
      ctx.fillRect(18, 5, 3, 2);
      break;
    case 'sparkle':
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(25, 1, 1, 3);
      ctx.fillRect(24, 2, 3, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(25, 2, 1, 1);
      break;
    case 'flame':
      ctx.fillStyle = '#ff6d00';
      ctx.fillRect(19, 1, 5, 2);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(21, 0, 2, 2);
      break;
    case 'prism':
      ctx.fillStyle = '#4cc9f0';
      ctx.fillRect(19, 1, 2, 1);
      ctx.fillStyle = '#ff6b9d';
      ctx.fillRect(23, 1, 2, 1);
      ctx.fillStyle = '#ffe156';
      ctx.fillRect(21, 0, 2, 1);
      ctx.fillStyle = '#b565f7';
      ctx.fillRect(21, 2, 2, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(21, 1, 2, 1);
      break;
    case 'santa_hat':
      ctx.fillStyle = '#d93848';
      ctx.fillRect(18, 1, 7, 2);
      ctx.fillRect(17, 0, 5, 1);
      ctx.fillStyle = '#b02432';
      ctx.fillRect(16, 1, 2, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(17, 3, 8, 1);
      ctx.fillRect(15, 1, 2, 2);
      break;
  }
}

function drawBongoHat(ctx, hatId) {
  if (!hatId) return;
  switch (hatId) {
    case 'beanie':
      ctx.fillStyle = '#d95d39';
      ctx.fillRect(17, 1, 8, 3);
      ctx.fillRect(19, 0, 4, 1);
      ctx.fillStyle = '#fff5e4';
      ctx.fillRect(17, 3, 8, 1);
      ctx.fillRect(20, 0, 2, 1);
      break;
    case 'beret':
      ctx.fillStyle = '#7c2d48';
      ctx.fillRect(16, 1, 10, 3);
      ctx.fillRect(19, 0, 4, 1);
      ctx.fillStyle = '#3b1522';
      ctx.fillRect(20, 0, 2, 1);
      break;
    case 'straw_hat':
      ctx.fillStyle = '#f2c94c';
      ctx.fillRect(15, 3, 12, 2);
      ctx.fillRect(18, 0, 6, 3);
      ctx.fillStyle = '#d94854';
      ctx.fillRect(18, 2, 6, 1);
      break;
    case 'party_hat':
      ctx.fillStyle = '#5b9bd5';
      ctx.fillRect(18, 2, 6, 2);
      ctx.fillRect(19, 1, 4, 1);
      ctx.fillRect(20, 0, 2, 1);
      ctx.fillStyle = '#ff6b9d';
      ctx.fillRect(18, 3, 6, 1);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(20, 0, 2, 1);
      break;
    case 'top_hat':
      ctx.fillStyle = '#242730';
      ctx.fillRect(16, 3, 10, 1);
      ctx.fillRect(18, 0, 6, 3);
      ctx.fillStyle = '#f5b82e';
      ctx.fillRect(18, 2, 6, 1);
      break;
    case 'witch_hat':
      ctx.fillStyle = '#5b2c87';
      ctx.fillRect(15, 3, 12, 1);
      ctx.fillRect(18, 1, 6, 2);
      ctx.fillRect(20, 0, 3, 1);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(20, 2, 2, 1);
      break;
    case 'chef_hat':
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(17, 0, 8, 3);
      ctx.fillRect(18, 3, 6, 1);
      ctx.fillStyle = '#d9cfc1';
      ctx.fillRect(18, 3, 6, 1);
      break;
    case 'royal_crown':
      ctx.fillStyle = '#f5b82e';
      ctx.fillRect(18, 1, 7, 3);
      ctx.fillRect(18, 0, 1, 1);
      ctx.fillRect(21, 0, 1, 1);
      ctx.fillRect(24, 0, 1, 1);
      ctx.fillStyle = '#e0483e';
      ctx.fillRect(21, 2, 1, 1);
      break;
    case 'traveler_cap':
      ctx.fillStyle = '#5c724a';
      ctx.fillRect(16, 1, 10, 3);
      ctx.fillRect(18, 0, 6, 1);
      ctx.fillStyle = '#3d4d31';
      ctx.fillRect(24, 3, 4, 1);
      ctx.fillStyle = '#f5b82e';
      ctx.fillRect(18, 2, 6, 1);
      ctx.fillStyle = '#bde0fe';
      ctx.fillRect(19, 2, 1, 1);
      ctx.fillRect(22, 2, 1, 1);
      break;
  }
}

function drawBongoNecklace(ctx, necklaceId) {
  if (!necklaceId) return;
  switch (necklaceId) {
    case 'red_collar':
      ctx.fillStyle = '#d94854';
      ctx.fillRect(12, 12, 10, 1);
      break;
    case 'bell_collar':
      ctx.fillStyle = '#d94854';
      ctx.fillRect(12, 12, 10, 1);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(16, 13, 2, 2);
      break;
    case 'bowtie':
      ctx.fillStyle = '#e0483e';
      ctx.fillRect(14, 12, 6, 2);
      ctx.fillStyle = '#ff8fab';
      ctx.fillRect(16, 12, 2, 2);
      break;
    case 'scarf_neck':
      ctx.fillStyle = '#d97736';
      ctx.fillRect(11, 12, 12, 2);
      ctx.fillStyle = '#fff5e4';
      ctx.fillRect(14, 12, 2, 2);
      ctx.fillRect(19, 12, 2, 2);
      break;
    case 'pearl_necklace':
      ctx.fillStyle = '#ffffff';
      for (let x = 12; x <= 21; x += 2) ctx.fillRect(x, 12 + (x === 16 || x === 18 ? 1 : 0), 1, 1);
      break;
    case 'star_pendant':
      ctx.fillStyle = '#483d8b';
      ctx.fillRect(12, 12, 10, 1);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(16, 13, 3, 1);
      ctx.fillRect(17, 12, 1, 3);
      break;
  }
}

function drawBongoDome(ctx, pal, acc, outfit) {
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

  ctx.fillStyle = pal.k;
  ctx.fillRect(12, 8, 2, 2);
  ctx.fillRect(15, 9, 1, 1);
  ctx.fillRect(16, 10, 1, 1);
  ctx.fillRect(17, 9, 1, 1);
  ctx.fillRect(18, 10, 1, 1);
  ctx.fillRect(19, 9, 1, 1);
  ctx.fillRect(21, 10, 2, 2);

  if (outfit?.hat_id) {
    drawBongoHat(ctx, outfit.hat_id);
  } else {
    drawBongoAccessory(ctx, acc);
  }
  if (outfit?.necklace_id) {
    drawBongoNecklace(ctx, outfit.necklace_id);
  }
}

function getBongoSprite(frameName, cat) {
  const outfit = outfitMap.get(cat.id) ?? { hat_id: null, necklace_id: null };
  const key = `${cat.id}:${frameName}:${outfit.hat_id || ''}:${outfit.necklace_id || ''}`;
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

  drawBongoDome(octx, pal, cat.accessory, outfit);

  octx.fillStyle = pal.o;
  for (let x = 2; x < 34; x++) {
    octx.fillRect(x, deskY(x), 1, 1);
  }

  drawBongoKeyboard(octx, pal);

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
    applyCatGlow(canvas, cat);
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
