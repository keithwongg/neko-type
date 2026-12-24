// Modular 22x21 Cozy Chibi (Option D) procedural pixel-art cat sprite engine
// + 38x24 style-consistent Bongo Keyboard Cat + legacy 16x12 Mochi preview renderer.

export const SPRITE_W = 22;
export const SPRITE_H = 21;
const Y0 = 2;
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

// Legacy 16x12 Mochi idle frame preserved solely for the "old -> new" redesign popup.
const LEGACY_MOCHI_GRID = [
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
];

// =========================================================================
// 1. ALL 30 CATALOG CAT VISUAL TRAITS & RICH PALETTES
// =========================================================================
const CAT_TRAITS = {
  // --- COMMON (10) ---
  mochi: {
    ears: 'classic', head: 'tabby', eyes: 'dark', blush: 'pink', body: 'striped', tail: 'striped', acc: null, back: null,
    pal: { o: '#231915', q: '#5c3621', v: '#6e4026', h: '#fbd18a', f: '#ee9b48', d: '#cc742c', s: '#a14e19', x: '#6b3110', b: '#fff7ea', c: '#cbb599', e: '#f4979e', p: '#f7adb3', k: '#1f1714', i: '#472f22', w: '#ffffff', r: '#d94854', g: '#ffd166', a: '#b56e08' },
  },
  sesame: {
    ears: 'sesame', head: 'mackerel', eyes: 'iris', blush: 'soft', body: 'striped', tail: 'striped', acc: null, back: null,
    pal: { o: '#171a21', q: '#3a404d', v: '#c0c8d6', h: '#838c9c', f: '#5d6470', d: '#434954', s: '#323740', x: '#21252c', b: '#eef1f5', c: '#a3adbd', e: '#e89ca8', p: '#d98c9a', k: '#1a1c20', i: '#7bd36c', w: '#ffffff', r: '#d94854', g: '#ffd166', a: '#b56e08' },
  },
  cream: {
    ears: 'folded', head: 'fluffy', eyes: 'dark', blush: 'pink', body: 'fluffy', tail: 'plume', acc: null, back: null,
    pal: { o: '#38281d', q: '#8a6540', v: '#8a6540', h: '#ffebad', f: '#f4d58d', d: '#d8a855', s: '#c48e3b', x: '#8f5d1e', b: '#fff8e7', c: '#d4be96', e: '#f2a6a6', p: '#f7b2b2', k: '#2b1e16', i: '#6e4522', w: '#ffffff', r: '#d94854', g: '#ffd166', a: '#b56e08' },
  },
  cocoa: {
    ears: 'siamese', head: 'siamese', eyes: 'iris', blush: 'soft', body: 'siamese', tail: 'slim_darktip', acc: null, back: null,
    pal: { o: '#211510', q: '#543627', v: '#694533', h: '#d6b394', f: '#b38664', d: '#8c5b40', s: '#69402b', x: '#422618', b: '#eddcc9', c: '#b5987e', e: '#d98d8d', p: '#d98d8d', k: '#1a2a38', i: '#4cc9f0', w: '#ffffff', r: '#d94854', g: '#ffd166', a: '#b56e08' },
  },
  snowball: {
    ears: 'fluffy', head: 'fluffy', eyes: 'iris', blush: 'pink', body: 'fluffy', tail: 'plume', acc: null, back: null,
    pal: { o: '#2b2f40', q: '#6a7696', v: '#5e6d8f', h: '#ffffff', f: '#f5f8fd', d: '#c8d2e6', s: '#c5cfe6', x: '#99a7c7', b: '#ffffff', c: '#aebad4', e: '#f7a3b8', p: '#fab9c9', k: '#203354', i: '#4ea8de', w: '#ffffff', r: '#e05a6d', g: '#ffd166', a: '#b56e08' },
  },
  marmalade: {
    ears: 'classic', head: 'blaze', eyes: 'iris', blush: 'pink', body: 'tuxedo', tail: 'slim_whitetip', acc: null, back: null,
    pal: { o: '#2e1d12', q: '#6e4020', v: '#784422', h: '#f5a864', f: '#d97b38', d: '#b35b20', s: '#9e4d18', x: '#662f0d', b: '#fae5c8', c: '#cca980', e: '#eb9a9a', p: '#f5a8a8', k: '#241b18', i: '#f5b82e', w: '#ffffff', r: '#d94854', g: '#ffd166', a: '#b56e08' },
  },
  tofu: {
    ears: 'rounded', head: 'white_clean', eyes: 'happy', blush: 'pink', body: 'fluffy', tail: 'bobtail', acc: null, back: null,
    pal: { o: '#382e24', q: '#7a6b58', v: '#7a6b58', h: '#fffdf8', f: '#f7f3e8', d: '#dfd5c0', s: '#cfc2a7', x: '#b3a384', b: '#fffdf8', c: '#c9beab', e: '#f2b5b5', p: '#f5b8bc', k: '#2b2119', i: '#574636', w: '#ffffff', r: '#d94854', g: '#ffd166', a: '#b56e08' },
  },
  ash: {
    ears: 'tall', head: 'classic', eyes: 'iris', blush: 'soft', body: 'standard', tail: 'classic', acc: null, back: null,
    pal: { o: '#1f242c', q: '#4e5866', v: '#556275', h: '#bcc6d4', f: '#9aa4b2', d: '#737f8f', s: '#626d7d', x: '#47515e', b: '#edf2f7', c: '#aab6c7', e: '#e6a4b4', p: '#ebadbd', k: '#1c2620', i: '#52d681', w: '#ffffff', r: '#d94854', g: '#ffd166', a: '#b56e08' },
  },
  cinnamon: {
    ears: 'classic', head: 'tabby', eyes: 'iris', blush: 'pink', body: 'striped', tail: 'plume', acc: null, back: null,
    pal: { o: '#29140d', q: '#69321f', v: '#69321f', h: '#d98662', f: '#b85d38', d: '#8f4022', s: '#732f16', x: '#4d1d0d', b: '#f6e5d2', c: '#c7ab91', e: '#e5989b', p: '#eba2a5', k: '#29140d', i: '#e89c52', w: '#ffffff', r: '#d94854', g: '#ffd166', a: '#b56e08' },
  },
  tux: {
    ears: 'classic', head: 'dark', eyes: 'iris', blush: 'soft', body: 'tuxedo', tail: 'slim_whitetip', acc: null, back: null,
    pal: { o: '#121318', q: '#2c303d', v: '#c2ccd9', h: '#586073', f: '#343a47', d: '#232730', s: '#1d2028', x: '#16181f', b: '#ffffff', c: '#9aa5b8', e: '#eb96a8', p: '#d48196', k: '#141418', i: '#ffd13b', w: '#fffbe6', r: '#d94854', g: '#ffd166', a: '#b56e08' },
  },
  // --- RARE (8) ---
  matcha: {
    ears: 'classic', head: 'classic', eyes: 'happy', blush: 'pink', body: 'striped', tail: 'classic', acc: 'leaf', back: null,
    pal: { o: '#1b261e', q: '#3d634a', v: '#355c42', h: '#a8ddb5', f: '#77b28c', d: '#568f6c', s: '#427355', x: '#2c523b', b: '#f5f0dc', c: '#bdb496', e: '#f2a6a6', p: '#f7b5b5', k: '#1b1918', i: '#2f4f3a', w: '#ffffff', r: '#3b8c47', g: '#7bd36c', a: '#b56e08' },
  },
  sakura: {
    ears: 'fluffy', head: 'fluffy', eyes: 'iris', blush: 'pink', body: 'fluffy', tail: 'plume', acc: 'ribbon', back: null,
    pal: { o: '#331e27', q: '#8c4b66', v: '#8c4b66', h: '#ffd1de', f: '#f2a7bb', d: '#d97a96', s: '#c45e7e', x: '#993c5a', b: '#fff4f0', c: '#debac6', e: '#ffcad4', p: '#ff8fab', k: '#331e27', i: '#d94878', w: '#ffffff', r: '#e03e73', g: '#ff9ebb', a: '#b56e08' },
  },
  blueberry: {
    ears: 'classic', head: 'classic', eyes: 'iris', blush: 'pink', body: 'standard', tail: 'classic', acc: 'scarf', back: null,
    pal: { o: '#1b2238', q: '#3e4f8a', v: '#3e4f8a', h: '#9bb0f2', f: '#7289da', d: '#4c62b3', s: '#394d96', x: '#25346e', b: '#edf2ff', c: '#aebae0', e: '#f29cb8', p: '#f5a8c0', k: '#1b2238', i: '#3b82f6', w: '#ffffff', r: '#ff6b81', g: '#fff4d6', a: '#b56e08' },
  },
  calico: {
    ears: 'calico', head: 'calico', eyes: 'dark', blush: 'pink', body: 'calico', tail: 'bobtail', acc: 'bell_collar', back: null,
    pal: { o: '#261b16', q: '#5e4033', v: '#6b493a', h: '#fffcf7', f: '#faf1e4', d: '#d6c0a5', s: '#e67e35', x: '#47322a', b: '#fffaf2', c: '#c2ae97', e: '#f2949e', p: '#f7acb5', k: '#211713', i: '#4d3529', w: '#ffffff', r: '#d94854', g: '#ffd166', a: '#b56e08' },
  },
  latte: {
    ears: 'classic', head: 'classic', eyes: 'dark', blush: 'pink', body: 'tuxedo', tail: 'plume', acc: 'glasses', back: null,
    pal: { o: '#2c2018', q: '#6e513c', v: '#6e513c', h: '#e3c4a4', f: '#c8a27c', d: '#99704b', s: '#7a5434', x: '#4f3520', b: '#fbf2e6', c: '#c7b299', e: '#e69c9c', p: '#eba6a6', k: '#2c2018', i: '#614027', w: '#ffffff', r: '#c98a2c', g: '#d4f2ff', a: '#b56e08' },
  },
  honey: {
    ears: 'classic', head: 'bee', eyes: 'dark', blush: 'pink', body: 'bee', tail: 'striped', acc: 'antenna', back: null,
    pal: { o: '#33210b', q: '#7a5018', v: '#7a5018', h: '#ffe082', f: '#f2b84b', d: '#c9831e', s: '#4a2e10', x: '#33210b', b: '#fff7dc', c: '#d4bd85', e: '#f2a0a0', p: '#f7a8a8', k: '#2b1d0c', i: '#6e4511', w: '#ffffff', r: '#33210b', g: '#ffd166', a: '#b56e08' },
  },
  mint: {
    ears: 'fluffy', head: 'fluffy', eyes: 'iris', blush: 'pink', body: 'fluffy', tail: 'plume', acc: 'bow', back: null,
    pal: { o: '#1b2e28', q: '#3c7563', v: '#3c7563', h: '#c7f5e3', f: '#98e2c6', d: '#5fb899', s: '#42997b', x: '#296b54', b: '#f3fff9', c: '#9ec9ba', e: '#f7a8b8', p: '#f7a8b8', k: '#1b2e28', i: '#10b981', w: '#ffffff', r: '#ff6b9d', g: '#ffccd5', a: '#b56e08' },
  },
  peach: {
    ears: 'rounded', head: 'classic', eyes: 'dark', blush: 'pink', body: 'standard', tail: 'plume', acc: 'petal', back: null,
    pal: { o: '#3b1f1b', q: '#8f4a3d', v: '#8f4a3d', h: '#ffcbb8', f: '#f7a88f', d: '#d97762', s: '#bd5d4a', x: '#8c3d2e', b: '#fff3ee', c: '#d9b2a7', e: '#ff8fab', p: '#ff8fab', k: '#331c18', i: '#7a3d33', w: '#ffffff', r: '#ff6b9d', g: '#fff3b0', a: '#b56e08' },
  },
  // --- EPIC (6) ---
  midnight: {
    ears: 'tall', head: 'dark', eyes: 'glow_iris', blush: 'soft', body: 'standard', tail: 'star_tail', acc: 'star_forehead', back: null,
    pal: { o: '#0f1021', q: '#2b2e52', v: '#b9bce0', h: '#5d6094', f: '#3b3e66', d: '#262847', s: '#202240', x: '#181a33', b: '#797db3', c: '#565a8a', e: '#d48cff', p: '#a663cc', k: '#141418', i: '#ffd166', w: '#fffbe6', r: '#c77dff', g: '#ffd166', a: '#b56e08' },
  },
  wizard: {
    ears: 'classic', head: 'classic', eyes: 'glow_iris', blush: 'soft', body: 'standard', tail: 'star_tail', acc: 'wizard_hat', back: null,
    pal: { o: '#1d132e', q: '#46306e', v: '#c5b0e8', h: '#9d7cc9', f: '#7252a1', d: '#52377a', s: '#422966', x: '#2e1a4a', b: '#f0e8ff', c: '#ae95d9', e: '#f2a6d4', p: '#e695c7', k: '#1d132e', i: '#ffe156', w: '#ffffff', r: '#482878', g: '#ffd166', a: '#b56e08' },
  },
  cyber: {
    ears: 'cyber', head: 'classic', eyes: 'visor', blush: 'none', body: 'tuxedo', tail: 'cyber_tail', acc: null, back: null,
    pal: { o: '#0d1f26', q: '#1e4c5c', v: '#26758c', h: '#8ce9f7', f: '#48cae4', d: '#0096c7', s: '#0077b6', x: '#023e8a', b: '#e0fbfc', c: '#89ccd6', e: '#ff4d94', p: '#ff4d94', k: '#0d1f26', i: '#80ffdb', w: '#ffffff', r: '#ff2e93', g: '#80ffdb', a: '#b56e08' },
  },
  boba: {
    ears: 'classic', head: 'classic', eyes: 'dark', blush: 'pink', body: 'boba', tail: 'classic', acc: 'boba_straw', back: null,
    pal: { o: '#291b12', q: '#694932', v: '#6e4c34', h: '#e6c39c', f: '#c99c6b', d: '#a67a4e', s: '#8a6139', x: '#3d271a', b: '#faf0e2', c: '#c7ae8d', e: '#e89aa0', p: '#f2a7ad', k: '#241710', i: '#4a3222', w: '#ffffff', r: '#291b12', g: '#ffd166', a: '#b56e08' },
  },
  kitsune: {
    ears: 'tall', head: 'white_clean', eyes: 'shrine', blush: 'none', body: 'kitsune', tail: 'twin_kitsune', acc: null, back: null,
    pal: { o: '#2e161a', q: '#7d3138', v: '#94444a', h: '#ffffff', f: '#fff8f4', d: '#d9b8b2', s: '#e0483e', x: '#ad2624', b: '#ffffff', c: '#c94f47', e: '#ff9eb0', p: '#f79cab', k: '#361116', i: '#e63946', w: '#ffffff', r: '#e0483e', g: '#ffd166', a: '#b56e08' },
  },
  sushi: {
    ears: 'classic', head: 'classic', eyes: 'dark', blush: 'pink', body: 'sushi', tail: 'classic', acc: 'headband', back: null,
    pal: { o: '#1d2621', q: '#4f3a33', v: '#6b4238', h: '#ffab91', f: '#ff7f5c', d: '#db5d3d', s: '#26322b', x: '#18211c', b: '#ffffff', c: '#bbc7c0', e: '#ffb4a2', p: '#ff9e8f', k: '#1d2621', i: '#26322b', w: '#ffffff', r: '#e0483e', g: '#ffd166', a: '#b56e08' },
  },
  // --- LEGENDARY (4) ---
  royal: {
    ears: 'fluffy', head: 'fluffy', eyes: 'iris', blush: 'pink', body: 'royal', tail: 'plume', acc: 'crown', back: null,
    pal: { o: '#33220a', q: '#855b1a', v: '#855b1a', h: '#ffe082', f: '#f5c249', d: '#d4941c', s: '#b57710', x: '#7a4d08', b: '#fff9e6', c: '#d4c098', e: '#f28482', p: '#f79e9c', k: '#2b1e16', i: '#d94854', w: '#ffffff', r: '#e0483e', g: '#ffd700', a: '#b56e08' },
  },
  celestial: {
    ears: 'fluffy', head: 'fluffy', eyes: 'iris', blush: 'pink', body: 'fluffy', tail: 'plume', acc: 'halo', back: 'angel_wings',
    pal: { o: '#241c3b', q: '#6b5da1', v: '#6b5da1', h: '#f7f4ff', f: '#e4dcff', d: '#b8a6eb', s: '#a390e8', x: '#7c67cc', b: '#ffffff', c: '#bdb0e8', e: '#ffb3d9', p: '#ffc4e1', k: '#241c3b', i: '#6c63ff', w: '#ffffff', r: '#ff99c8', g: '#ffe24a', a: '#b86d04' },
  },
  sora: {
    ears: 'fluffy', head: 'fluffy', eyes: 'iris', blush: 'pink', body: 'fluffy', tail: 'plume', acc: 'sparkle', back: null,
    pal: { o: '#24303d', q: '#467799', v: '#38698c', h: '#a8ebff', f: '#56ccf2', d: '#2f9ec8', s: '#1f7da3', x: '#175d7a', b: '#ffffff', c: '#a3d4e6', e: '#ff7b93', p: '#ff9eb0', k: '#1e2833', i: '#2563eb', w: '#ffffff', r: '#ff6b81', g: '#ffd166', a: '#b56e08' },
  },
  phoenix: {
    ears: 'flame_ears', head: 'classic', eyes: 'glow_iris', blush: 'none', body: 'striped', tail: 'flame_tail', acc: 'flame_crest', back: null,
    pal: { o: '#2e100d', q: '#7d261d', v: '#9e3a1e', h: '#ff7a59', f: '#e84838', d: '#b8291d', s: '#ff9f1c', x: '#7a1710', b: '#ffd166', c: '#cf8921', e: '#ff9f1c', p: '#ff9f1c', k: '#2e100d', i: '#fff3b0', w: '#ffffff', r: '#ff6d00', g: '#ffd166', a: '#b56e08' },
  },
  // --- GOD (1) & EVENT (1) ---
  prismatic: {
    ears: 'tall', head: 'fluffy', eyes: 'prism_eyes', blush: 'pink', body: 'fluffy', tail: 'prism_tail', acc: 'prism_crystal', back: null,
    pal: { o: '#2c1e4a', q: '#7659ab', v: '#7659ab', h: '#ffffff', f: '#f7f0ff', d: '#c6b2f5', s: '#b89eff', x: '#9075db', b: '#ffffff', c: '#c2b0f0', e: '#ff85c0', p: '#ffb3d9', k: '#261842', i: '#00c8ff', w: '#ffffff', r: '#ff5ca8', g: '#ffe156', a: '#b56e08' },
  },
  santa: {
    ears: 'santa_ears', head: 'santa_beard', eyes: 'dark', blush: 'pink', body: 'santa', tail: 'plume', acc: 'santa_hat', back: null,
    pal: { o: '#3b1d24', q: '#823342', v: '#9c6c73', h: '#f25c6b', f: '#d93848', d: '#a82432', s: '#8a1b27', x: '#241b18', b: '#fffaf5', c: '#c7b4a8', e: '#ff9eb5', p: '#ffa8bd', k: '#1f2937', i: '#1f2937', w: '#ffffff', r: '#d93848', g: '#ffd166', a: '#b56e08' },
  },
};

const LEGACY_ACC_ALIAS = {
  leaf: 'leaf',
  ribbon: 'ribbon',
  scarf: 'scarf',
  bell: 'bell_collar',
  glasses: 'glasses',
  star: 'star_forehead',
  wizard: 'wizard_hat',
  crown: 'crown',
  halo: 'halo',
  antenna: 'antenna',
  bow: 'bow',
  petal: 'petal',
  straw: 'boba_straw',
  headband: 'headband',
  sparkle: 'sparkle',
  flame: 'flame_crest',
  prism: 'prism_crystal',
  santa_hat: 'santa_hat',
};

function resolveCatVisual(cat) {
  const id = cat?.id === 'capu' ? 'sora' : cat?.id;
  if (id && CAT_TRAITS[id]) return CAT_TRAITS[id];
  const p = cat?.palette || STARTER_CAT.palette;
  const o = p.o || '#231915';
  const f = p.f || '#ee9b48';
  const s = p.s || '#a14e19';
  const b = p.b || '#fff7ea';
  const e = p.e || '#f4979e';
  const k = p.k || '#1f1714';
  const w = p.w || '#ffffff';
  const mappedAcc = cat?.accessory ? (LEGACY_ACC_ALIAS[cat.accessory] ?? null) : null;
  return {
    ears: 'classic',
    head: 'classic',
    eyes: cat?.accessory === 'visor' ? 'visor' : 'iris',
    blush: 'soft',
    body: 'standard',
    tail: 'classic',
    acc: mappedAcc,
    back: null,
    pal: {
      o,
      q: p.q || s,
      v: p.v || s,
      h: p.h || f,
      f,
      d: p.d || s,
      s,
      x: p.x || o,
      b,
      c: p.c || s,
      e,
      p: p.p || e,
      k,
      i: p.i || k,
      w,
      r: p.r || '#d94854',
      g: p.g || '#ffd166',
      a: p.a || '#b86d04',
    },
  };
}

// =========================================================================
// 2. MODULAR PIXEL LAYERS (22x21 Soft Chin + Raised Head)
// =========================================================================
const EARS = {
  classic:    [[4, 8, 'o....o'], [5, 7, 'ofo..ofo'], [6, 6, 'ofefoofefo']],
  sesame:     [[4, 8, 'o....o'], [5, 7, 'oso..oso'], [6, 6, 'osefoofeso']],
  tall:       [[3, 7, 'o......o'], [4, 6, 'oso....oso'], [5, 6, 'oseo..oeso'], [6, 6, 'ohheooehho']],
  siamese:    [[3, 7, 'o......o'], [4, 6, 'oxo....oxo'], [5, 6, 'oxeo..oexo'], [6, 6, 'oxseooesxo']],
  fluffy:     [[4, 8, 'o....o'], [5, 7, 'oho..oho'], [6, 6, 'oehhoohheo']],
  folded:     [[5, 6, 'ooo....ooo'], [6, 6, 'ohfeooefho']],
  rounded:    [[4, 7, 'oo....oo'], [5, 6, 'ohfo..ofho'], [6, 6, 'ofefoofefo']],
  calico:     [[4, 8, 'o....o'], [5, 7, 'oso..oxo'], [6, 6, 'osefoofexo']],
  flame_ears: [[3, 8, 'g....g'], [4, 7, 'ogo..ogo'], [5, 7, 'oso..oso'], [6, 6, 'ofefoofefo']],
  cyber:      [[4, 8, 'o....o'], [5, 7, 'oeo..oeo'], [6, 6, 'ofefoofefo']],
  santa_ears: [[5, 7, 'ofo..ofo'], [6, 6, 'ofefoofefo']],
  stumble:    [[5, 5, 'ooo......ooo'], [6, 5, 'ofeo....oefo']],
};

const HEADS = {
  classic:     [[7, 6, 'ohffffffho'], [8, 6, 'offffffhfo'], [9, 6, 'offffffhfo'], [10, 6, 'offfbbbfoo'], [11, 7, 'ofbbbbfo'], [12, 8, 'oqqqqo']],
  tabby:       [[7, 6, 'ohesfsfheo'], [8, 6, 'offffffhfo'], [9, 6, 'offffffhfo'], [10, 6, 'offfbbbfoo'], [11, 7, 'ofbbbbfo'], [12, 8, 'oqqqqo']],
  mackerel:    [[7, 6, 'osfsxsfsfo'], [8, 6, 'offffffhfo'], [9, 6, 'osfffffhso'], [10, 6, 'offfbbbfoo'], [11, 7, 'ofbbbbfo'], [12, 8, 'oqqqqo']],
  siamese:     [[7, 6, 'ohffffffho'], [8, 6, 'offfssfffo'], [9, 6, 'offssssffo'], [10, 6, 'offxsxxffo'], [11, 7, 'ofsxxsfo'], [12, 8, 'oqqqqo']],
  blaze:       [[7, 6, 'ossshhffho'], [8, 6, 'ossfhbbffo'], [9, 6, 'osffhbbffo'], [10, 6, 'offfbbbfoo'], [11, 7, 'ofbbbbfo'], [12, 8, 'oqqqqo']],
  bee:         [[7, 6, 'ohxsfxsfho'], [8, 6, 'offffffhfo'], [9, 6, 'offffffhfo'], [10, 6, 'offfbbbfoo'], [11, 7, 'ofbbbbfo'], [12, 8, 'oqqqqo']],
  fluffy:      [[7, 6, 'ohhhhhhhho'], [8, 6, 'ohhhhhhhho'], [9, 6, 'ohhhhhhhho'], [10, 5, 'qffhhbbbhhffq'], [11, 7, 'ohbbbbho'], [12, 8, 'oqqqqo']],
  calico:      [[7, 6, 'ossfhhfxxo'], [8, 6, 'ossffffxxo'], [9, 6, 'ossffffxxo'], [10, 6, 'offfbbbfoo'], [11, 7, 'ofbbbbfo'], [12, 8, 'oqqqqo']],
  dark:        [[7, 6, 'ohffffffho'], [8, 6, 'offffffhfo'], [9, 6, 'offffffhfo'], [10, 6, 'offffbbfoo'], [11, 7, 'offbbffo'], [12, 8, 'oqqqqo']],
  white_clean: [[7, 6, 'ohhhhhhhho'], [8, 6, 'ohhhhhhhho'], [9, 6, 'ohhhhhhhho'], [10, 6, 'offhbbbhfo'], [11, 7, 'ofhbbhfo'], [12, 8, 'oqqqqo']],
  santa_beard: [[7, 6, 'ohffffffho'], [8, 6, 'offffffhfo'], [9, 6, 'offffffhfo'], [10, 6, 'offbbbbbfo'], [11, 6, 'obbbbbbbbo'], [12, 7, 'oqqqqqqo']],
};

const WHISKERS = [[9, 4, 'vv'], [11, 5, 'vv'], [9, 16, 'vv'], [11, 15, 'vv']];

const EYES = {
  dark:       [[9, 9, 'k'], [10, 9, 'k'], [9, 12, 'k'], [10, 12, 'k']],
  iris:       [[9, 9, 'k'], [10, 9, 'i'], [9, 12, 'k'], [10, 12, 'i']],
  glow_iris:  [[9, 9, 'i'], [10, 9, 'i'], [9, 12, 'i'], [10, 12, 'i']],
  happy:      [[9, 9, 'o'], [9, 12, 'o']],
  shrine:     [[9, 9, 'k'], [10, 9, 'i'], [9, 12, 'k'], [10, 12, 'i'], [10, 8, 'r'], [10, 13, 'r']],
  visor:      [[9, 8, 'rrrrrrr'], [10, 8, 'rgggggr']],
  prism_eyes: [[9, 9, 'k'], [10, 9, 'i'], [9, 12, 'k'], [10, 12, 'r']],
  blink:      [[10, 9, 'o'], [10, 12, 'o']],
  sleep:      [[10, 8, 'oo'], [10, 12, 'oo']],
  stumble:    [[9, 9, 'w'], [10, 9, 'k'], [9, 12, 'w'], [10, 12, 'k']],
};

const BLUSH = {
  pink: [[9, 8, 'p'], [10, 8, 'p'], [9, 13, 'p'], [10, 13, 'p']],
  soft: [[10, 8, 'p'], [10, 13, 'p']],
  none: [],
};

const NATIVE_ACC = {
  leaf:          { slot: 'head', rows: [[2, 10, 'oo'], [3, 9, 'oggo'], [4, 10, 'rg'], [5, 10, 'r']] },
  ribbon:        { slot: 'head', rows: [[4, 11, 'o...o'], [5, 11, 'orgro'], [6, 11, 'o.r.o']] },
  scarf:         { slot: 'neck', rows: [[11, 6, 'orrrgrro'], [12, 6, 'orgrrrro'], [13, 6, 'oro.....'], [14, 6, 'oo......']] },
  bell_collar:   { slot: 'neck', rows: [[11, 7, 'orrrrrro'], [12, 10, 'gg'], [13, 10, 'oo']] },
  glasses:       { slot: 'head', rows: [[8, 8, 'rr..rr'], [9, 8, 'g.rr.g'], [10, 8, 'g....g'], [11, 8, 'rr..rr']] },
  antenna:       { slot: 'head', rows: [[2, 9, 'g..g'], [3, 9, 'o..o'], [4, 10, 'oo']] },
  bow:           { slot: 'neck', rows: [[11, 8, 'or.ro'], [12, 8, 'orgro'], [13, 8, 'or.ro']] },
  petal:         { slot: 'head', rows: [[3, 9, 'oo'], [4, 8, 'orro'], [5, 8, 'orgo'], [6, 9, 'oo']] },
  star_forehead: { slot: 'head', rows: [[6, 10, 'g'], [7, 9, 'gwg'], [8, 10, 'g']] },
  wizard_hat:    { slot: 'head', rows: [[0, 11, 'oo'], [1, 10, 'orro'], [2, 9, 'orrrro'], [3, 8, 'orgrrro'], [4, 7, 'oorgggroo'], [5, 6, 'oooooooooo']] },
  boba_straw:    { slot: 'head', rows: [[1, 12, 'oo'], [2, 12, 'ogo'], [3, 11, 'oxo'], [4, 11, 'oxo'], [5, 11, 'oo']] },
  headband:      { slot: 'head', rows: [[7, 6, 'owwwrwwwwo']] },
  crown:         { slot: 'head', rows: [[1, 8, 'o.oo.o'], [2, 8, 'oggggo'], [3, 8, 'ogrggo'], [4, 8, 'oooooo']] },
  halo:          { slot: 'head', rows: [[0, 8, 'aaggaa'], [1, 7, 'agw..wga'], [2, 8, 'aaggaa']] },
  sparkle:       { slot: 'head', rows: [[2, 4, 'g'], [3, 3, 'gwg'], [4, 4, 'g']] },
  flame_crest:   { slot: 'head', rows: [[1, 10, 'g'], [2, 9, 'rgw'], [3, 9, 'rrg'], [4, 10, 'r']] },
  prism_crystal: { slot: 'head', rows: [[0, 10, 'i'], [1, 9, 'iwr'], [2, 9, 'gwi'], [3, 10, 'r']] },
  santa_hat:     { slot: 'head', rows: [[1, 9, 'oooo'], [2, 8, 'orrrro'], [3, 6, 'oworrrro'], [4, 6, 'wworrrrrro'], [5, 7, 'owwwwwwwwo'], [6, 7, 'oooooooooo']] },
};

const BACK_ACC = {
  angel_wings: [[11, 5, 'oww'], [12, 4, 'owwo'], [13, 5, 'ooo']],
};

const WEARABLE_HATS = {
  beanie:       { pal: { o: '#331a12', r: '#d95d39', h: '#f08862', w: '#fff5e4' }, rows: [[1, 10, 'oo'], [2, 9, 'owwo'], [3, 7, 'oohhhhoo'], [4, 7, 'orrrrrro'], [5, 7, 'owwwwwwo'], [6, 7, 'oooooooo']] },
  beret:        { pal: { o: '#3b1522', r: '#8f2d56', h: '#c45683' },               rows: [[2, 10, 'o'], [3, 8, 'ooooo'], [4, 7, 'ohhhroo'], [5, 7, 'orrrrro'], [6, 7, 'ooooooo']] },
  straw_hat:    { pal: { o: '#4a3312', y: '#f2c94c', h: '#ffe58f', r: '#d94854' }, rows: [[2, 8, 'oooooo'], [3, 7, 'ohyyyyyo'], [4, 7, 'orrrrrro'], [5, 5, 'ooyyyyyyyyoo'], [6, 5, 'oooooooooooo']] },
  party_hat:    { pal: { o: '#1f2a44', b: '#5b9bd5', p: '#ff6b9d', g: '#ffd166' }, rows: [[0, 10, 'gg'], [1, 9, 'obbo'], [2, 9, 'oppo'], [3, 8, 'obbbbo'], [4, 8, 'oppppo'], [5, 7, 'obbbbbbo'], [6, 7, 'oooooooo']] },
  top_hat:      { pal: { o: '#111217', d: '#2c303d', h: '#4e5466', g: '#f5b82e' }, rows: [[0, 8, 'oooooo'], [1, 8, 'ohdddo'], [2, 8, 'ohdddo'], [3, 8, 'ohdddo'], [4, 8, 'oggggo'], [5, 6, 'ooddddddoo'], [6, 6, 'oooooooooo']] },
  witch_hat:    { pal: { o: '#1e1233', p: '#5b2c87', h: '#834cb8', g: '#ffd166' }, rows: [[0, 11, 'oo'], [1, 10, 'ohpo'], [2, 9, 'ohpppo'], [3, 8, 'ohpgppo'], [4, 7, 'oohggppoo'], [5, 5, 'ooppppppppoo'], [6, 5, 'oooooooooooo']] },
  chef_hat:     { pal: { o: '#3b2e26', w: '#ffffff', c: '#e6ddd1' },               rows: [[0, 8, 'oo.oo'], [1, 7, 'owwowwo'], [2, 7, 'owwwwwwo'], [3, 7, 'owwwwwwo'], [4, 8, 'occcco'], [5, 8, 'owwwwo'], [6, 8, 'oooooo']] },
  royal_crown:  { pal: { o: '#3b2609', g: '#f5b82e', h: '#ffe58f', r: '#e0483e' }, rows: [[1, 7, 'o..oo..o'], [2, 7, 'oh.hh.ho'], [3, 7, 'ohgggggo'], [4, 7, 'ogggrggo'], [5, 7, 'oooooooo']] },
  traveler_cap: { pal: { o: '#1e2b18', g: '#5c724a', d: '#3d4d31', y: '#f5b82e', l: '#bde0fe' }, rows: [[2, 8, 'oooooo'], [3, 7, 'oggggggo'], [4, 7, 'ogylyygo'], [5, 7, 'ogggggddoo'], [6, 7, 'oooooooooo']] },
  santa_hat:    { pal: { o: '#3b1d24', r: '#d93848', h: '#f25c6b', w: '#ffffff', c: '#e6ddd8' }, rows: [[1, 9, 'oooo'], [2, 8, 'ohhrro'], [3, 6, 'owohrrro'], [4, 6, 'wcorrrrrro'], [5, 7, 'owwwwwwwwo'], [6, 7, 'oooooooooo']] },
};

const WEARABLE_NECKS = {
  red_collar:     { pal: { o: '#241b18', r: '#d94854', s: '#e2e8f0' }, rows: [[11, 7, 'orrrsrrro'], [12, 7, 'ooooooooo']] },
  bell_collar:    { pal: { o: '#241b18', r: '#d94854', g: '#ffd166' }, rows: [[11, 7, 'orrrrrro'], [12, 10, 'gg'], [13, 10, 'oo']] },
  bowtie:         { pal: { o: '#241b18', r: '#e0483e', p: '#ff8fab' }, rows: [[11, 8, 'or.ro'], [12, 8, 'orpro'], [13, 8, 'or.ro']] },
  scarf_neck:     { pal: { o: '#2e1a10', r: '#c44536', w: '#fff5e4' }, rows: [[11, 6, 'orrwrrwo'], [12, 6, 'orwrrwro'], [13, 6, 'orwo....'], [14, 6, 'ooo.....']] },
  pearl_necklace: { pal: { o: '#52657a', w: '#ffffff', c: '#d8e6f2' }, rows: [[11, 7, 'owcwcwcwo'], [12, 9, 'owowo']] },
  star_pendant:   { pal: { o: '#1c1a3b', b: '#483d8b', g: '#ffd166', w: '#ffffff' }, rows: [[11, 7, 'obbbbbbo'], [12, 9, 'ogwgo'], [13, 10, 'ogo']] },
  santa_beard:    { pal: { o: '#4a5568', w: '#ffffff', c: '#dce6f2', s: '#b8c7db' }, rows: [[10, 7, 'ocwsswco'], [11, 6, 'owwwwwwwwo'], [12, 6, 'ocwwwwwwco'], [13, 7, 'occwwcco'], [14, 8, 'oooooo']] },
};

// =========================================================================
// 3. TAILS & BODIES (IDLE, 6-FRAME BOUND, SLEEPING WRAP, STUMBLE)
// =========================================================================
const TAILS_IDLE = {
  classic:       [[11, 3, 'oo'], [12, 2, 'ohfo'], [13, 2, 'ofdo'], [14, 3, 'ofo'], [15, 3, 'ofdo'], [16, 4, 'odo'], [17, 5, 'oo']],
  striped:       [[11, 3, 'oo'], [12, 2, 'ohso'], [13, 2, 'ofdo'], [14, 3, 'ofo'], [15, 3, 'osdo'], [16, 4, 'odo'], [17, 5, 'oo']],
  slim_whitetip: [[11, 2, 'oo'], [12, 2, 'obo'], [13, 2, 'ofo'], [14, 3, 'ofo'], [15, 3, 'odo'], [16, 4, 'odo'], [17, 5, 'oo']],
  slim_darktip:  [[11, 2, 'oo'], [12, 2, 'oxo'], [13, 2, 'oso'], [14, 3, 'ofo'], [15, 3, 'odo'], [16, 4, 'odo'], [17, 5, 'oo']],
  plume:         [[11, 2, 'ooo'], [12, 1, 'ohhho'], [13, 1, 'ohhfo'], [14, 1, 'ohffo'], [15, 2, 'ohfdo'], [16, 3, 'odho'], [17, 4, 'ooo']],
  bobtail:       [[12, 4, 'oo'], [13, 3, 'osho'], [14, 3, 'ohxo'], [15, 4, 'oxo'], [16, 5, 'oo']],
  twin_kitsune:  [[10, 2, 'oo'], [11, 1, 'osso'], [12, 1, 'ossho'], [13, 1, 'ohhhfo'], [14, 1, 'ohhhfo'], [15, 2, 'ohfdo'], [16, 3, 'oddo'], [17, 4, 'ooo']],
  star_tail:     [[10, 2, 'g'], [11, 1, 'gwg'], [12, 2, 'go'], [13, 2, 'ofdo'], [14, 3, 'ofo'], [15, 3, 'ofdo'], [16, 4, 'odo'], [17, 5, 'oo']],
  cyber_tail:    [[11, 2, 'oo'], [12, 1, 'oeeo'], [13, 2, 'ofdo'], [14, 3, 'ofo'], [15, 3, 'oeeo'], [16, 4, 'odo'], [17, 5, 'oo']],
  flame_tail:    [[10, 2, 'g'], [11, 1, 'ogo'], [12, 1, 'oggo'], [13, 1, 'osgo'], [14, 1, 'ofso'], [15, 2, 'ofso'], [16, 3, 'odo'], [17, 4, 'ooo']],
  prism_tail:    [[10, 2, 'oo'], [11, 1, 'oeeo'], [12, 1, 'oggo'], [13, 1, 'oiio'], [14, 2, 'ohfo'], [15, 2, 'ohdo'], [16, 3, 'odho'], [17, 4, 'ooo']],
};

const TAILS_RUN = {
  classic:       [[[9, 0, 'ooo'], [10, 0, 'ohfoo'], [11, 2, 'ofdoo'], [12, 4, 'oo']], [[11, 0, 'oo...'], [12, 0, 'offoo'], [13, 1, 'oofdoo'], [14, 3, 'oo']], [[11, 3, 'oooo'], [12, 1, 'oohfoo'], [13, 0, 'oofdo'], [14, 0, 'ooo']], [[10, 2, 'oooo'], [11, 0, 'oohffoo'], [12, 0, 'oofdoo']], [[10, 2, 'oooo'], [11, 0, 'oohffoo'], [12, 0, 'oo..oo']], [[9, 1, 'ooo'], [10, 0, 'ohfoo'], [11, 1, 'ooofdo'], [12, 4, 'oo']]],
  striped:       [[[9, 0, 'ooo'], [10, 0, 'ohsoo'], [11, 2, 'ofdoo'], [12, 4, 'oo']], [[11, 0, 'oo...'], [12, 0, 'osfoo'], [13, 1, 'oofdoo'], [14, 3, 'oo']], [[11, 3, 'oooo'], [12, 1, 'oohsoo'], [13, 0, 'oofdo'], [14, 0, 'ooo']], [[10, 2, 'oooo'], [11, 0, 'oohsfoo'], [12, 0, 'oofdoo']], [[10, 2, 'oooo'], [11, 0, 'oohsfoo'], [12, 0, 'oo..oo']], [[9, 1, 'ooo'], [10, 0, 'ohsoo'], [11, 1, 'ooofdo'], [12, 4, 'oo']]],
  slim_whitetip: [[[9, 0, 'oo'], [10, 0, 'obfoo'], [11, 2, 'ofdoo'], [12, 4, 'oo']], [[11, 0, 'oo...'], [12, 0, 'obfoo'], [13, 1, 'oofdoo'], [14, 3, 'oo']], [[11, 3, 'oooo'], [12, 1, 'oobfoo'], [13, 0, 'oofdo'], [14, 0, 'ooo']], [[10, 2, 'oooo'], [11, 0, 'oobffoo'], [12, 0, 'oofdoo']], [[10, 2, 'oooo'], [11, 0, 'oobffoo'], [12, 0, 'oo..oo']], [[9, 1, 'ooo'], [10, 0, 'obfoo'], [11, 1, 'ooofdo'], [12, 4, 'oo']]],
  slim_darktip:  [[[9, 0, 'oo'], [10, 0, 'oxsoo'], [11, 2, 'ofdoo'], [12, 4, 'oo']], [[11, 0, 'oo...'], [12, 0, 'oxsoo'], [13, 1, 'oofdoo'], [14, 3, 'oo']], [[11, 3, 'oooo'], [12, 1, 'ooxsoo'], [13, 0, 'oofdo'], [14, 0, 'ooo']], [[10, 2, 'oooo'], [11, 0, 'ooxsfoo'], [12, 0, 'oofdoo']], [[10, 2, 'oooo'], [11, 0, 'ooxsfoo'], [12, 0, 'oo..oo']], [[9, 1, 'ooo'], [10, 0, 'oxsoo'], [11, 1, 'ooofdo'], [12, 4, 'oo']]],
  plume:         [[[8, 0, 'oooo'], [9, 0, 'ohhhoo'], [10, 1, 'ohhfdo'], [11, 3, 'ooo']], [[11, 0, 'ooo..'], [12, 0, 'ohhhoo'], [13, 1, 'ohhfdo'], [14, 2, 'ooo']], [[10, 3, 'oooo'], [11, 1, 'oohhhoo'], [12, 0, 'ohhfdo'], [13, 0, 'oooo']], [[9, 2, 'oooo'], [10, 0, 'oohhhho'], [11, 0, 'oohfdoo'], [12, 2, 'ooo']], [[9, 2, 'oooo'], [10, 0, 'oohhhho'], [11, 0, 'oohfdo'], [12, 2, 'ooo']], [[8, 1, 'oooo'], [9, 0, 'ohhhho'], [10, 0, 'oohfdo'], [11, 2, 'oooo']]],
  bobtail:       [[[10, 3, 'oo'], [11, 2, 'oshxo'], [12, 3, 'ohxo']], [[11, 3, 'oo'], [12, 2, 'oshxo'], [13, 3, 'ohxo']], [[11, 4, 'oo'], [12, 3, 'oshxo'], [13, 4, 'ohxo']], [[10, 3, 'oo'], [11, 2, 'oshxo'], [12, 3, 'ohxo']], [[10, 3, 'oo'], [11, 2, 'oshxo'], [12, 3, 'ohxo']], [[10, 3, 'oo'], [11, 2, 'oshxo'], [12, 3, 'ohxo']]],
  twin_kitsune:  [[[8, 1, 'oo'], [9, 0, 'ossoo'], [10, 0, 'oshhfo'], [11, 1, 'oohfdo'], [12, 3, 'ooo']], [[10, 1, 'oo'], [11, 0, 'ossoo'], [12, 0, 'oshhfoo'], [13, 1, 'oohfdo'], [14, 3, 'oo']], [[10, 3, 'oooo'], [11, 1, 'oohhhfo'], [12, 0, 'osshfdo'], [13, 0, 'osoo'], [14, 1, 'oo']], [[9, 2, 'oooo'], [10, 0, 'osshhfo'], [11, 0, 'oshhfdoo'], [12, 1, 'oooo']], [[9, 2, 'oooo'], [10, 0, 'osshhfo'], [11, 0, 'oshhfdoo'], [12, 1, 'ooo']], [[8, 1, 'oo'], [9, 0, 'ossoo'], [10, 0, 'oshhfo'], [11, 1, 'oohhfoo'], [12, 3, 'oohfo'], [13, 4, 'oo']]],
  star_tail:     [[[8, 1, 'g'], [9, 0, 'gwg'], [10, 1, 'gooo'], [11, 2, 'ofdoo'], [12, 4, 'oo']], [[11, 1, 'g'], [12, 0, 'gwgoo'], [13, 1, 'gofdoo'], [14, 3, 'oo']], [[11, 3, 'oooo'], [12, 1, 'gogfoo'], [13, 0, 'gwgdo'], [14, 1, 'g.oo']], [[10, 2, 'oooo'], [11, 0, 'gwgffoo'], [12, 1, 'go.doo']], [[10, 2, 'oooo'], [11, 0, 'gwgffoo'], [12, 1, 'g...oo']], [[8, 1, 'g'], [9, 0, 'gwgo'], [10, 1, 'goooo'], [11, 2, 'ofdoo'], [12, 4, 'oo']]],
  cyber_tail:    [[[9, 0, 'ooo'], [10, 0, 'oeeoo'], [11, 2, 'ofdoo'], [12, 4, 'oo']], [[11, 0, 'oo...'], [12, 0, 'oeeoo'], [13, 1, 'oofdoo'], [14, 3, 'oo']], [[11, 3, 'oooo'], [12, 1, 'ooeeoo'], [13, 0, 'oofdo'], [14, 0, 'ooo']], [[10, 2, 'oooo'], [11, 0, 'ooeefoo'], [12, 0, 'oofdoo']], [[10, 2, 'oooo'], [11, 0, 'ooeefoo'], [12, 0, 'oo..oo']], [[9, 1, 'ooo'], [10, 0, 'oeeoo'], [11, 1, 'ooofdo'], [12, 4, 'oo']]],
  flame_tail:    [[[8, 0, 'ggo'], [9, 0, 'oggoo'], [10, 1, 'osgfoo'], [11, 3, 'ooo']], [[11, 0, 'gg...'], [12, 0, 'oggsoo'], [13, 1, 'oosfdo'], [14, 3, 'oo']], [[10, 3, 'oooo'], [11, 1, 'oogsfoo'], [12, 0, 'ogggo'], [13, 0, 'g.oo']], [[9, 2, 'oooo'], [10, 0, 'ggosfoo'], [11, 0, 'oogfdoo'], [12, 2, 'ooo']], [[9, 2, 'oooo'], [10, 0, 'ggosfoo'], [11, 0, 'oogfdo'], [12, 2, 'ooo']], [[8, 1, 'ggoo'], [9, 0, 'oggsoo'], [10, 1, 'oosfdo'], [11, 3, 'ooo']]],
  prism_tail:    [[[8, 0, 'oooo'], [9, 0, 'oeeggo'], [10, 1, 'oiihdo'], [11, 3, 'ooo']], [[11, 0, 'ooo..'], [12, 0, 'oeeggo'], [13, 1, 'oiihdo'], [14, 2, 'ooo']], [[10, 3, 'oooo'], [11, 1, 'ooeeggo'], [12, 0, 'oiihdo'], [13, 0, 'oooo']], [[9, 2, 'oooo'], [10, 0, 'ooeeggo'], [11, 0, 'ooiihdo'], [12, 2, 'ooo']], [[9, 2, 'oooo'], [10, 0, 'ooeeggo'], [11, 0, 'ooiihd'], [12, 2, 'ooo']], [[8, 1, 'oooo'], [9, 0, 'oeeggo'], [10, 0, 'ooiido'], [11, 2, 'oooo']]],
};

const TAILS_SLEEP = {
  classic:       [[15, 2, 'oo'], [16, 1, 'ohfo'], [17, 1, 'ofdo'], [18, 2, 'ooo']],
  striped:       [[15, 2, 'oo'], [16, 1, 'ohso'], [17, 1, 'ofdo'], [18, 2, 'ooo']],
  slim_whitetip: [[15, 2, 'oo'], [16, 1, 'obfo'], [17, 1, 'ofdo'], [18, 2, 'ooo']],
  slim_darktip:  [[15, 2, 'oo'], [16, 1, 'oxso'], [17, 1, 'ofdo'], [18, 2, 'ooo']],
  plume:         [[14, 2, 'ooo'], [15, 1, 'ohhho'], [16, 1, 'ohfdo'], [17, 1, 'ohdo'], [18, 2, 'ooo']],
  bobtail:       [[15, 2, 'oo'], [16, 2, 'osho'], [17, 2, 'ohxo'], [18, 3, 'oo']],
  twin_kitsune:  [[14, 2, 'ooo'], [15, 1, 'ossho'], [16, 1, 'ohhho'], [17, 1, 'ohhdo'], [18, 2, 'ooo']],
  star_tail:     [[14, 1, 'g'], [15, 0, 'gwg'], [16, 1, 'gofdo'], [17, 1, 'ofdo'], [18, 2, 'ooo']],
  cyber_tail:    [[15, 2, 'oo'], [16, 1, 'oeeo'], [17, 1, 'ofdo'], [18, 2, 'ooo']],
  flame_tail:    [[14, 1, 'gg'], [15, 1, 'oggo'], [16, 1, 'osfo'], [17, 1, 'ofdo'], [18, 2, 'ooo']],
  prism_tail:    [[14, 2, 'ooo'], [15, 1, 'oeego'], [16, 1, 'oiido'], [17, 1, 'ohdo'], [18, 2, 'ooo']],
};

const TAIL_STUMBLE = [[6, 3, 'ooo'], [7, 2, 'ohho'], [8, 2, 'ofso'], [9, 2, 'ohfo'], [10, 3, 'ofdo'], [11, 3, 'ofo'], [12, 4, 'oo']];

const BODY_IDLE = {
  standard: [[11, 8, 'offffffo'], [12, 8, 'ohfbbhfo'], [13, 7, 'oohfbbhfo'], [14, 7, 'offfbbhfo'], [15, 7, 'offfbbbdo'], [16, 7, 'odffbbddo'], [17, 7, 'ocobcbcbco'], [18, 7, 'oooooooooo']],
  striped:  [[11, 8, 'offffffo'], [12, 8, 'ohfbbhfo'], [13, 7, 'oohsbbhfo'], [14, 7, 'offfbbhfo'], [15, 7, 'osffbbbdo'], [16, 7, 'odffbbddo'], [17, 7, 'ocobcbcbco'], [18, 7, 'oooooooooo']],
  bee:      [[11, 8, 'offffffo'], [12, 8, 'ohsbbhfo'], [13, 7, 'oossbbhfo'], [14, 7, 'offfbbhfo'], [15, 7, 'ossfbbbdo'], [16, 7, 'odffbbddo'], [17, 7, 'ocobcbcbco'], [18, 7, 'oooooooooo']],
  siamese:  [[11, 8, 'offffffo'], [12, 8, 'ohfbbhfo'], [13, 7, 'oohfbbhfo'], [14, 7, 'offfbbhfo'], [15, 7, 'offfbbbdo'], [16, 7, 'odssbbddo'], [17, 7, 'oxoxsxsxso'], [18, 7, 'oooooooooo']],
  tuxedo:   [[11, 8, 'offbbffo'], [12, 8, 'ofhbbhfo'], [13, 7, 'ooffbbhfo'], [14, 7, 'offfbbhfo'], [15, 7, 'offbbbbdo'], [16, 7, 'odffbbddo'], [17, 7, 'ocobcbcbco'], [18, 7, 'oooooooooo']],
  fluffy:   [[11, 8, 'ohbbbbho'], [12, 7, 'oohhhhhho'], [13, 7, 'ohhhbbbho'], [14, 7, 'ohhhbbbho'], [15, 7, 'ohhhbbbdo'], [16, 7, 'odhhbbddo'], [17, 7, 'ocobcbcbco'], [18, 7, 'oooooooooo']],
  calico:   [[11, 8, 'offffffo'], [12, 8, 'ossbbbfo'], [13, 7, 'oossbbbfo'], [14, 7, 'ossbbbbxo'], [15, 7, 'offbbbbxo'], [16, 7, 'odffbbddo'], [17, 7, 'ocobcbcbco'], [18, 7, 'oooooooooo']],
  boba:     [[11, 8, 'offffffo'], [12, 8, 'ofhbbhfo'], [13, 7, 'ooffbbhfo'], [14, 7, 'offxbbxfo'], [15, 7, 'ofxbbxbdo'], [16, 7, 'odxbbxddo'], [17, 7, 'ocobcbcbco'], [18, 7, 'oooooooooo']],
  sushi:    [[11, 8, 'offffffo'], [12, 8, 'ohbbbbho'], [13, 7, 'oosssssso'], [14, 7, 'oosssssso'], [15, 7, 'ohbbbbddo'], [16, 7, 'odbbbbddo'], [17, 7, 'ocobcbcbco'], [18, 7, 'oooooooooo']],
  royal:    [[11, 7, 'obbbbbbbbo'], [12, 7, 'obbbbbbbo'], [13, 7, 'oohfbbhfo'], [14, 7, 'offfbbhfo'], [15, 7, 'offfbbbdo'], [16, 7, 'odffbbddo'], [17, 7, 'ocobcbcbco'], [18, 7, 'oooooooooo']],
  kitsune:  [[11, 8, 'ohhhhhho'], [12, 8, 'ohfbbhfo'], [13, 7, 'oohfbbhfo'], [14, 7, 'ohhfbbhfo'], [15, 7, 'ohhbbbbdo'], [16, 7, 'odhhbbddo'], [17, 7, 'ososcsbsco'], [18, 7, 'oooooooooo']],
  santa:    [[11, 7, 'obbbbbbbbo'], [12, 7, 'oobbbbbbo'], [13, 7, 'ooffbbffo'], [14, 7, 'oxxxggxxo'], [15, 7, 'offfggfdo'], [16, 7, 'obbbbbddo'], [17, 7, 'ocobcbcbco'], [18, 7, 'oooooooooo']],
};

const RUN_OFFSETS = [
  { hx: 2, hy:  0, nx: 2, ny:  0 },
  { hx: 3, hy:  0, nx: 3, ny:  0 },
  { hx: 4, hy: -1, nx: 4, ny: -1 },
  { hx: 4, hy: -1, nx: 4, ny: -1 },
  { hx: 3, hy:  1, nx: 3, ny:  1 },
  { hx: 3, hy:  1, nx: 3, ny:  1 },
];

const RUN_FRAMES = [
  [[10, 6, '.oooo.'], [11, 5, 'ooffhhffo'], [12, 5, 'offfhhfffoo'], [13, 5, 'offffffbbdo'], [14, 5, 'odfffbbbbdo'], [15, 6, 'offbooobbo'], [16, 6, 'obboc.cobbo'], [17, 7, 'obco.obco'], [18, 7, 'ooo...ooo']],
  [[11, 5, 'oooooffffo'], [12, 5, 'offffhhfffo'], [13, 5, 'offffffbbdo'], [14, 5, 'odfffbbbbdo'], [15, 5, 'offdoooobbo'], [16, 4, 'obbod...cobbo'], [17, 4, 'obco.c...oooo'], [18, 4, 'ooo..........']],
  [[10, 9, 'ooooffffo'], [11, 7, 'oooffhhfffo'], [12, 6, 'offfffffbbbdo'], [13, 5, 'offfffffbbbdo'], [14, 4, 'offdooooobbo'], [15, 3, 'obbod....cobbo'], [16, 2, 'obco.c....oooo'], [17, 2, 'obco..........'], [18, 2, 'ooo...........']],
  [[11, 6, 'ooooofffffo'], [12, 5, 'offfffhhfffo'], [13, 5, 'oofffffbbbboo'], [14, 3, 'obbboooooobbbbbo'], [15, 2, 'obco.c.....coobbbo'], [16, 2, 'ooo...........oooo']],
  [[11, 6, 'ooooffffo'], [12, 5, 'offffhhfffoo'], [13, 5, 'offfffffbbbdo'], [14, 5, 'odfffffbbbbboo'], [15, 5, 'obbodooooodobbo'], [16, 5, 'ooo.......cobbo'], [17, 17, 'obbo'], [18, 18, 'ooo']],
  [[12, 6, 'oooofffffo'], [13, 5, 'offffhhfffo'], [14, 5, 'offffffbbboo'], [15, 5, 'odfffbbbbbbdo'], [16, 5, 'obbodoooobbodc'], [17, 5, 'ooo.....obbocc'], [18, 13, 'oooo']],
];

const SLEEP_BODIES = [
  [[13, 5, 'oooooo'], [14, 4, 'ohhhhhffoo'], [15, 3, 'oohfffhhfffoo'], [16, 3, 'offfffffbbbbdo'], [17, 3, 'odffffobboobbo'], [18, 4, 'ooooooooooooo']],
  [[12, 5, 'oooooo'], [13, 4, 'ohhhhhffoo'], [14, 3, 'oohfffhhfffoo'], [15, 3, 'offfffffhhffdo'], [16, 3, 'offfffffbbbbdo'], [17, 3, 'odffffobboobbo'], [18, 4, 'ooooooooooooo']],
];

const SLEEP_ZZZ = [
  [[5, 16, 'zzz'], [6, 17, 'z'], [7, 16, 'zzz']],
  [[1, 17, 'zzzz'], [2, 19, 'z'], [3, 18, 'z'], [4, 17, 'zzzz'], [6, 15, 'zzz'], [7, 16, 'z'], [8, 15, 'zzz']],
];

const STUMBLE_BODY = [
  [10, 6, '.ooooo.'], [11, 5, 'ooffhhffo'], [12, 4, 'ooffffhhffo'], [13, 4, 'offfffffbbbdo'],
  [14, 4, 'odfffffbbbbdo'], [15, 4, 'offdooooobbbbo'], [16, 4, 'obbo......cobbo'],
  [17, 4, 'obco.......obbo'], [18, 4, 'ooo.........ooo'],
];

const POSE_FRAME_COUNTS = {
  idle: 2,
  run: 6,
  sprint: 6,
  sleep: 2,
  stumble: 1,
};

function paintLayer(ctx, rows, pal, dx, dy, cw = SPRITE_W, ch = SPRITE_H, clipFn = null) {
  if (!rows) return;
  for (const [y, x0, str] of rows) {
    const py = y + dy;
    if (py < 0 || py >= ch) continue;
    for (let i = 0; i < str.length; i++) {
      const chChar = str[i];
      if (chChar === '.') continue;
      const px = x0 + i + dx;
      if (px < 0 || px >= cw) continue;
      if (clipFn && clipFn(px, py)) continue;
      const col = pal[chChar];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(px, py, 1, 1);
    }
  }
}

function applyBodyPattern(rows, style, dy, isSleep = false) {
  return rows.map(([y, x0, str]) => {
    const chars = str.split('');
    const ry = isSleep ? y : (y - dy);
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const x = x0 + i;
      if (ch === 'o' || ch === 'q' || ch === '.') continue;
      if (style === 'striped') {
        if (isSleep) {
          if ((x === 6 || x === 9) && ry >= 13 && ry <= 16 && (ch === 'f' || ch === 'h')) chars[i] = 's';
        } else if ((ry === 11 || ry === 13) && (x === 7 || x === 10) && (ch === 'f' || ch === 'h' || ch === 'd')) chars[i] = 's';
      } else if (style === 'bee') {
        if ((x === 7 || x === 8 || x === 11) && ry >= 11 && ry <= 16 && (ch === 'f' || ch === 'h' || ch === 'd')) chars[i] = 's';
      } else if (style === 'siamese') {
        if (ry >= (isSleep ? 17 : 15) && ch === 'b') chars[i] = 'x';
        else if (ry >= (isSleep ? 17 : 15) && (ch === 'c' || ch === 'd')) chars[i] = 's';
      } else if (style === 'tuxedo') {
        if (ry >= 12 && ry <= 16 && x >= 11 && (ch === 'f' || ch === 'h' || ch === 'd')) chars[i] = 'b';
      } else if (style === 'fluffy') {
        if (ch === 'f') chars[i] = 'h';
      } else if (style === 'calico') {
        if (ry >= 11 && ry <= 15 && x >= 5 && x <= 8 && (ch === 'f' || ch === 'h' || ch === 'd')) chars[i] = 's';
        else if (ry >= 12 && ry <= 16 && x >= 10 && x <= 13 && (ch === 'f' || ch === 'h' || ch === 'd')) chars[i] = 'x';
      } else if (style === 'boba') {
        if (((ry % 2 === 0 && (x === 6 || x === 9)) || (ry % 2 === 1 && (x === 8 || x === 11))) && ry >= 12 && ry <= 16 && (ch === 'f' || ch === 'h' || ch === 'd' || ch === 'b')) chars[i] = 'x';
      } else if (style === 'sushi') {
        if (ry >= 11 && ry <= 16 && x >= 7 && x <= 10 && (ch === 'f' || ch === 'h' || ch === 'd' || ch === 'b')) chars[i] = 's';
        else if (ry >= 11 && ry <= 14 && (x === 5 || x === 6 || x === 11 || x === 12) && ch === 'f') chars[i] = 'b';
      } else if (style === 'royal') {
        if (ry >= 11 && ry <= 15 && x >= 10 && x <= 14 && (ch === 'f' || ch === 'h')) chars[i] = 'b';
      } else if (style === 'kitsune') {
        if (ch === 'f') chars[i] = 'h';
        if (ry >= (isSleep ? 17 : 14) && ch === 'b') chars[i] = 's';
        if (ry >= (isSleep ? 17 : 14) && ch === 'c') chars[i] = 'x';
      } else if (style === 'santa') {
        if (ry >= 11 && ry <= 14 && x >= 10 && x <= 14 && (ch === 'f' || ch === 'h')) chars[i] = 'b';
        else if (ry >= 13 && ry <= 16 && (x === 8 || x === 9) && (ch === 'f' || ch === 'd' || ch === 'b')) chars[i] = 'g';
        else if (ry >= 12 && ry <= 15 && x >= 7 && x <= 10 && (ch === 'f' || ch === 'd')) chars[i] = 'x';
      }
    }
    return [y, x0, chars.join('')];
  });
}

// =========================================================================
// 4. CACHE, CATALOG & OUTFIT HYDRATION
// =========================================================================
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

export function poseFrameCount(pose) {
  return POSE_FRAME_COUNTS[pose] ?? POSE_FRAME_COUNTS.idle;
}

export function renderAccessoryPreview(canvas, accessoryId) {
  canvas.width = 16;
  canvas.height = 12;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 16, 12);
  if (!accessoryId) return;
  const hat = WEARABLE_HATS[accessoryId];
  if (hat) {
    paintLayer(ctx, hat.rows, hat.pal, -3, 2, 16, 12);
    return;
  }
  const neck = WEARABLE_NECKS[accessoryId];
  if (neck) {
    paintLayer(ctx, neck.rows, neck.pal, -3, -7, 16, 12);
  }
}

function getOffscreenSprite(pose, frameIndex, cat, outfit = null, blink = false, showZzz = true) {
  const normalizedPose = POSE_FRAME_COUNTS[pose] ? pose : 'idle';
  const count = POSE_FRAME_COUNTS[normalizedPose];
  const idx = ((Math.floor(frameIndex) % count) + count) % count;
  const resolved = outfit ?? outfitMap.get(cat.id) ?? { hat_id: null, necklace_id: null };
  const hatId = resolved.hat_id || '';
  const neckId = resolved.necklace_id || '';
  const isCustom = !(cat?.id && CAT_TRAITS[cat.id === 'capu' ? 'sora' : cat.id]);
  const customTag = isCustom ? `:${cat?.palette?.f || ''}:${cat?.accessory || ''}` : '';
  const key = `${cat.id}:${normalizedPose}:${idx}:${hatId}:${neckId}:${blink ? 1 : 0}:${showZzz ? 1 : 0}${customTag}`;
  let off = spriteCache.get(key);
  if (off) return off;

  off = document.createElement('canvas');
  off.width = SPRITE_W;
  off.height = SPRITE_H;
  const octx = off.getContext('2d');
  const visual = resolveCatVisual(cat);
  const pal = visual.pal;

  let hx, hy, nx, ny;

  if (normalizedPose === 'idle') {
    const bob = idx === 1 ? 1 : 0;
    hx = 1; hy = Y0 + bob - 1;
    nx = 1; ny = Y0 + bob;
    paintLayer(octx, TAILS_IDLE[visual.tail] || TAILS_IDLE.classic, pal, 1, Y0 + bob);
    paintLayer(octx, BODY_IDLE[visual.body] || BODY_IDLE.standard, pal, 0, Y0);
    if (visual.back) paintLayer(octx, BACK_ACC[visual.back], pal, 1, Y0 + bob);
  } else if (normalizedPose === 'sleep') {
    hx = 3; hy = Y0 + 4;
    nx = 3; ny = Y0 + 5;
    paintLayer(octx, TAILS_SLEEP[visual.tail] || TAILS_SLEEP.classic, pal, 0, Y0 - idx);
    paintLayer(octx, applyBodyPattern(SLEEP_BODIES[idx], visual.body, 0, true), pal, 0, Y0);
    if (visual.back) paintLayer(octx, BACK_ACC[visual.back], pal, 0, Y0 + 2 - idx);
  } else if (normalizedPose === 'stumble') {
    hx = 2; hy = Y0 - 1;
    nx = 2; ny = Y0;
    paintLayer(octx, TAIL_STUMBLE, pal, 0, Y0);
    paintLayer(octx, applyBodyPattern(STUMBLE_BODY, visual.body, 0, false), pal, 0, Y0);
    if (visual.back) paintLayer(octx, BACK_ACC[visual.back], pal, 0, Y0);
  } else {
    const offFrame = RUN_OFFSETS[idx];
    hx = offFrame.hx; hy = Y0 + offFrame.hy - 1;
    nx = offFrame.nx; ny = Y0 + offFrame.ny;
    const runTails = TAILS_RUN[visual.tail] || TAILS_RUN.classic;
    paintLayer(octx, runTails[idx], pal, 0, Y0);
    paintLayer(octx, applyBodyPattern(RUN_FRAMES[idx], visual.body, offFrame.hy, false), pal, 0, Y0);
    if (visual.back) paintLayer(octx, BACK_ACC[visual.back], pal, 0, Y0 + offFrame.hy);
  }

  paintLayer(octx, EARS[normalizedPose === 'stumble' ? 'stumble' : visual.ears] || EARS.classic, pal, hx, hy);
  paintLayer(octx, HEADS[visual.head] || HEADS.classic, pal, hx, hy);
  paintLayer(octx, BLUSH[visual.blush] || BLUSH.none, pal, hx, hy);

  const eyeKey = normalizedPose === 'sleep'
    ? (visual.eyes === 'visor' ? 'visor' : 'sleep')
    : normalizedPose === 'stumble'
      ? 'stumble'
      : (blink && visual.eyes !== 'visor' && visual.eyes !== 'happy')
        ? 'blink'
        : visual.eyes;
  paintLayer(octx, EYES[eyeKey] || EYES.dark, pal, hx, hy);
  paintLayer(octx, WHISKERS, pal, hx, hy);

  const nativeDef = visual.acc ? NATIVE_ACC[visual.acc] : null;
  if (nativeDef) {
    if (nativeDef.slot === 'neck' && !neckId && normalizedPose !== 'sleep') {
      paintLayer(octx, nativeDef.rows, pal, nx, ny);
    }
    if (nativeDef.slot === 'head' && !hatId) {
      paintLayer(octx, nativeDef.rows, pal, hx, hy);
    }
  }
  if (neckId && WEARABLE_NECKS[neckId] && normalizedPose !== 'sleep') {
    paintLayer(octx, WEARABLE_NECKS[neckId].rows, WEARABLE_NECKS[neckId].pal, nx, ny);
  }
  if (hatId && WEARABLE_HATS[hatId]) {
    paintLayer(octx, WEARABLE_HATS[hatId].rows, WEARABLE_HATS[hatId].pal, hx, hy);
  }

  if (normalizedPose === 'sleep' && showZzz) {
    paintLayer(octx, SLEEP_ZZZ[idx], { z: '#7da8de' }, 0, 0);
  }

  spriteCache.set(key, off);
  return off;
}

// =========================================================================
// 5. AURAS & PUBLIC RENDERING API
// =========================================================================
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

export function drawCat(ctx, {
  pose = 'idle',
  frame = 0,
  cat = STARTER_CAT,
  x = 0,
  y = 0,
  flipX = false,
  outfit = null,
  glow = true,
  friendship = null,
  auraMode = undefined,
  blink = false,
  showZzz = true,
}) {
  const sprite = getOffscreenSprite(pose, frame, cat, outfit, blink, showZzz);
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
  drawCat(ctx, { pose: 'idle', frame: 0, cat, x: 0, y: 0, flipX: false, outfit, glow: false });
}

export function renderCatSilhouette(canvas) {
  canvas.width = SPRITE_W;
  canvas.height = SPRITE_H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, SPRITE_W, SPRITE_H);
  applyCatGlow(canvas, null);
  const solid = {};
  for (const k of ['o', 'q', 'v', 'h', 'f', 'd', 's', 'x', 'b', 'c', 'e', 'p', 'k', 'i', 'w']) {
    solid[k] = '#b9aa9a';
  }
  paintLayer(ctx, TAILS_IDLE.classic, solid, 1, Y0);
  paintLayer(ctx, BODY_IDLE.standard, solid, 0, Y0);
  paintLayer(ctx, EARS.classic, solid, 1, Y0 - 1);
  paintLayer(ctx, HEADS.classic, solid, 1, Y0 - 1);
  paintLayer(ctx, WHISKERS, solid, 1, Y0 - 1);
}

export function renderLegacyMochiPreview(canvas) {
  canvas.width = 16;
  canvas.height = 12;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 16, 12);
  const pal = STARTER_CAT.palette;
  for (let y = 0; y < LEGACY_MOCHI_GRID.length; y++) {
    const row = LEGACY_MOCHI_GRID[y];
    for (let x = 0; x < row.length; x++) {
      const color = pal[row[x]];
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
}

// =========================================================================
// 6. 38x24 PROCEDURAL PIXEL BONGO KEYBOARD CAT
//    Classic chunky squishy cat dome, 1:4 slanted desk, mechanical keyboard,
//    pink toe-bean paws & takeaway coffee cup using the active cat's palette.
// =========================================================================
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
    case 'santa_beard':
      ctx.fillStyle = '#4a5568';
      ctx.fillRect(12, 14, 10, 1);
      ctx.fillRect(14, 15, 6, 1);
      ctx.fillStyle = '#dce6f2';
      ctx.fillRect(12, 12, 10, 2);
      ctx.fillRect(14, 14, 6, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(13, 11, 8, 3);
      ctx.fillRect(15, 14, 4, 1);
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
