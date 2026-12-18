export const WEAPONS = [
  { id: 'sword', label: 'Sword', summary: '1 dmg · 2 dmg @ 100%' },
  { id: 'staff', label: 'Book', summary: 'F:+1 dmg · I:shield · E:+1 hp · A:+12% wpm · 4/4:3 dmg' },
  { id: 'katana', label: 'Katana', summary: '100% parry (Space QTE, ≥30 wpm) → 5 dmg Iai' },
  { id: 'hammer', label: 'Hammer', summary: '1→2→3 dmg win streak' },
];

const WEAPON_IDS = new Set(WEAPONS.map((w) => w.id));

export const ELEMENT_ORDER = ['fire', 'ice', 'earth', 'air'];

export const ELEMENTS = {
  fire: { id: 'fire', label: 'Fire', code: 'F', effect: '+1 dmg', color: '#ff5d3a', core: '#fff1b8', bg: 'rgba(255, 93, 58, 0.16)' },
  ice: { id: 'ice', label: 'Ice', code: 'I', effect: 'shield', color: '#2cb8ff', core: '#e6fbff', bg: 'rgba(44, 184, 255, 0.16)' },
  earth: { id: 'earth', label: 'Earth', code: 'E', effect: '+1 hp', color: '#45b854', core: '#e3ffda', bg: 'rgba(69, 184, 84, 0.16)' },
  air: { id: 'air', label: 'Air', code: 'A', effect: '+12% wpm', color: '#f0b429', core: '#fffbe0', bg: 'rgba(240, 180, 41, 0.18)' },
};

export function sanitizeWeapon(raw) {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  const mapped = s === 'book' ? 'staff' : s;
  return WEAPON_IDS.has(mapped) ? mapped : 'sword';
}

export function weaponLabel(raw) {
  const id = sanitizeWeapon(raw);
  return WEAPONS.find((w) => w.id === id)?.label || 'Sword';
}

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

export function drawWeapon(ctx, weaponId, opts = {}) {
  const {
    x = 0,
    y = 0,
    flipX = false,
    scale = 1,
    angle = 0,
    aura = null,
    element = null,
    animTime = 0,
  } = opts;
  const id = sanitizeWeapon(weaponId);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x), Math.round(y));
  if (flipX || scale !== 1) {
    ctx.scale(flipX ? -scale : scale, scale);
  }
  if (angle && ctx.rotate) {
    ctx.rotate(angle);
  }

  if (id === 'sword') {
    // Hilt & pommel
    px(ctx, -3, 2, 2, 2, '#d49b2a');
    px(ctx, -2, 0, 2, 2, '#5c341d');
    px(ctx, -1, -1, 2, 2, '#7a4526');
    // Crossguard
    px(ctx, -2, -4, 6, 2, '#f0be43');
    px(ctx, -2, -4, 6, 1, '#ffe694');
    // Diagonal steel blade up-right
    for (let i = 0; i < 10; i++) {
      px(ctx, 1 + i, -4 - i, 3, 2, '#2d3748');
      px(ctx, 1 + i, -5 - i, 2, 2, '#cbd5e1');
      if (i < 9) px(ctx, 1 + i, -5 - i, 1, 1, '#ffffff');
    }
    px(ctx, 11, -14, 2, 2, '#ffffff');
  } else if (id === 'staff') {
    // Floating open pixel-art spellbook
    const bob = Math.round(Math.sin(animTime * 4));
    // Surge shimmer halo when 4/4 armed
    if (aura === 'surge') {
      const prevAlpha = ctx.globalAlpha;
      ctx.globalAlpha = 0.65 + 0.35 * Math.sin(animTime * 10);
      px(ctx, -9, -7 + bob, 2, 1, '#ffe48f');
      px(ctx, 7, -7 + bob, 2, 1, '#ffffff');
      px(ctx, -8, 2 + bob, 1, 2, '#ffffff');
      px(ctx, 7, 2 + bob, 1, 2, '#ffe48f');
      px(ctx, -1, -13 + bob, 2, 1, '#ffe48f');
      ctx.globalAlpha = prevAlpha;
    }
    // Outer cover & outline
    px(ctx, -7, -6 + bob, 14, 9, '#2a164d');
    px(ctx, -6, -5 + bob, 12, 7, '#4c2a85');
    // Gold corner trim & spine
    px(ctx, -6, -5 + bob, 1, 1, '#ffe48f');
    px(ctx, 5, -5 + bob, 1, 1, '#ffe48f');
    px(ctx, -6, 1 + bob, 1, 1, '#e6b036');
    px(ctx, 5, 1 + bob, 1, 1, '#e6b036');
    px(ctx, -1, -4 + bob, 2, 7, '#e6b036');
    px(ctx, 0, -4 + bob, 1, 6, '#ffe48f');
    // Open cream pages (curved slightly higher outward)
    px(ctx, -5, -7 + bob, 4, 6, '#fff6e5');
    px(ctx, 1, -7 + bob, 4, 6, '#fff6e5');
    px(ctx, -5, -1 + bob, 4, 1, '#dfd2ba');
    px(ctx, 1, -1 + bob, 4, 1, '#dfd2ba');
    px(ctx, -1, -6 + bob, 2, 5, '#dfd2ba');
    // Subtle ink lines
    px(ctx, -4, -5 + bob, 2, 1, '#6b5b7b');
    px(ctx, -4, -3 + bob, 2, 1, '#6b5b7b');
    px(ctx, 2, -5 + bob, 2, 1, '#6b5b7b');
    px(ctx, 2, -3 + bob, 2, 1, '#6b5b7b');
    // Glowing hovering rune above the spine
    const el = element && ELEMENTS[element] ? ELEMENTS[element] : null;
    const runeColor = el ? el.color : '#a86bff';
    const runeCore = el ? el.core : '#f6ecff';
    const pulse = Math.sin(animTime * 6) > 0;
    if (pulse) {
      px(ctx, -2, -12 + bob, 4, 4, 'rgba(255, 255, 255, 0.28)');
    }
    px(ctx, -1, -11 + bob, 2, 2, runeColor);
    px(ctx, -1, -11 + bob, 1, 1, runeCore);
  } else if (id === 'katana') {
    // Crimson-wrapped tsuka & dark tsuba
    px(ctx, -4, 3, 4, 2, '#8b1e2d');
    px(ctx, -3, 3, 1, 1, '#e85d75');
    px(ctx, -1, 1, 2, 2, '#8b1e2d');
    px(ctx, -1, -2, 3, 4, '#242933');
    px(ctx, 0, -2, 1, 4, '#d4af37');
    // Slim slightly curved silver blade
    for (let i = 0; i < 13; i++) {
      const curve = i > 7 ? Math.floor((i - 7) * 0.45) : 0;
      const bx = 2 + i;
      const by = -2 - i + curve;
      px(ctx, bx, by + 1, 2, 1, '#475569');
      px(ctx, bx, by, 2, 1, '#f1f5f9');
    }
    px(ctx, 15, -11, 2, 1, '#ffffff');
    // Armed Iai glint aura
    if (aura === 'iai') {
      const pulse = 0.65 + 0.35 * Math.sin(animTime * 12);
      ctx.globalAlpha = pulse;
      px(ctx, -1, -3, 5, 1, '#7cf7ff');
      px(ctx, 1, -5, 1, 5, '#ffffff');
      px(ctx, 12, -12, 5, 1, '#ffffff');
      px(ctx, 14, -14, 1, 5, '#7cf7ff');
    }
  } else if (id === 'hammer') {
    // Wooden handle
    for (let i = 0; i < 11; i++) {
      const hx = Math.round(-2 + i * 0.65);
      const hy = 3 - i;
      px(ctx, hx, hy, 2, 2, '#754624');
    }
    // Heavy warhammer head
    px(ctx, 1, -13, 11, 8, '#1f2937');
    px(ctx, 2, -12, 9, 6, '#64748b');
    px(ctx, 2, -12, 9, 2, '#cbd5e1');
    // Bronze end caps
    px(ctx, 1, -13, 2, 8, '#c78c2e');
    px(ctx, 10, -13, 2, 8, '#c78c2e');
    px(ctx, 2, -12, 1, 6, '#f6cf71');
    if (aura === 'heat1' || aura === 'heat2') {
      const intense = aura === 'heat2';
      ctx.globalAlpha = intense ? 0.9 : 0.6;
      const c = intense ? '#ff6b2b' : '#ffb830';
      px(ctx, 0, -14, 13, 1, c);
      px(ctx, 0, -5, 13, 1, c);
      if (intense && Math.sin(animTime * 14) > -0.2) {
        px(ctx, 5, -16, 3, 2, '#fff3b0');
        px(ctx, 12, -10, 2, 2, '#ff9f1c');
      }
    }
  }

  ctx.restore();
}

export function renderWeaponPreview(canvas, weaponId) {
  if (!canvas) return;
  canvas.width = 24;
  canvas.height = 24;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 24, 24);
  const id = sanitizeWeapon(weaponId);
  const anchor = id === 'staff' ? { x: 12, y: 15 } : id === 'katana' ? { x: 7, y: 17 } : { x: 8, y: 18 };
  drawWeapon(ctx, id, { x: anchor.x, y: anchor.y, scale: 1, animTime: 0.4 });
}
