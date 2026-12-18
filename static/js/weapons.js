export const WEAPONS = [
  {
    id: 'sword',
    label: 'Sword',
    summary: '1 dmg · 2 dmg @ 100%',
    description: 'Reliable precision blade. Win a round to deal 1 dmg, or hit 100% accuracy on a winning round for a 2 dmg CRIT. Best for consistent typists who stay clean under pressure.',
  },
  {
    id: 'bow',
    label: 'Bow',
    summary: '1 dmg + Mark · 2–3 next',
    description: 'Setup-and-punish ranged weapon. A normal winning hit deals 1 dmg and Marks your opponent for the very next round only. Win again while they\'re Marked to consume Mark for 2 dmg — or 3 dmg at 100% accuracy. Mark expires if you lose, clash, or get parried.',
  },
  {
    id: 'katana',
    label: 'Katana',
    summary: '2× Parry QTE → 5 dmg Iai',
    description: 'High-risk counter blade. Normal wins deal 1 dmg. If you lose a round with 100% accuracy (finishing the prompt, or typing ≥30 WPM and ≥75% of your opponent\'s WPM), press Space during the brief parry window to block all damage and arm Iai — up to 2 successful parries per duel (missed parries do not spend a charge). Iai lasts for the very next round only, and you cannot parry while armed: win that round at 100% accuracy for a 5 dmg one-shot (99% or less deals 1 dmg); otherwise Iai expires if you get hit or clash.',
  },
  {
    id: 'hammer',
    label: 'Hammer',
    summary: '1→2→3 dmg win streak',
    description: 'Pure momentum brawler. Consecutive round wins ramp your damage from 1 to 2 to 3 dmg (capped at 3) regardless of accuracy — no 100% crit required. Losing a round or getting parried resets your streak back to 0.',
  },
];

const WEAPON_IDS = new Set(WEAPONS.map((w) => w.id));

export function sanitizeWeapon(raw) {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  const mapped = s === 'staff' || s === 'book' ? 'bow' : s;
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
  } else if (id === 'bow') {
    // Curved wooden recurve bow facing right (x around -3..10, y around -13..2)
    // Bowstring
    px(ctx, -2, -11, 1, 12, '#e2e8f0');
    // Dark outline behind curved limbs
    px(ctx, -2, -13, 3, 2, '#2d1a10');
    px(ctx, 1, -12, 3, 2, '#2d1a10');
    px(ctx, 3, -10, 3, 3, '#2d1a10');
    px(ctx, 4, -7, 3, 4, '#2d1a10');
    px(ctx, 3, -3, 3, 3, '#2d1a10');
    px(ctx, 1, -1, 3, 2, '#2d1a10');
    px(ctx, -2, 0, 3, 2, '#2d1a10');
    // Wooden limbs + highlight
    px(ctx, -1, -12, 2, 1, '#9c6234');
    px(ctx, 1, -11, 2, 1, '#754624');
    px(ctx, 3, -10, 2, 3, '#754624');
    px(ctx, 4, -10, 1, 2, '#9c6234');
    px(ctx, 4, -3, 1, 2, '#9c6234');
    px(ctx, 3, -3, 2, 3, '#754624');
    px(ctx, 1, 0, 2, 1, '#754624');
    px(ctx, -1, 1, 2, 1, '#9c6234');
    // Gold grip wrap
    px(ctx, 5, -7, 2, 4, '#e6b036');
    px(ctx, 5, -7, 1, 4, '#ffe48f');
    // Nocked arrow: crimson fletching, wooden shaft, steel tip
    px(ctx, -4, -6, 2, 1, '#ff5d5d');
    px(ctx, -4, -4, 2, 1, '#ff5d5d');
    px(ctx, -3, -5, 11, 1, '#85522d');
    px(ctx, 8, -6, 2, 3, '#2d3748');
    px(ctx, 8, -6, 2, 2, '#f1f5f9');
    px(ctx, 10, -5, 2, 1, '#ffffff');
    // Aim glint aura when opponent is Marked
    if (aura === 'aim') {
      const prevAlpha = ctx.globalAlpha;
      ctx.globalAlpha = 0.68 + 0.32 * Math.sin(animTime * 12);
      px(ctx, 9, -8, 1, 7, '#ffe48f');
      px(ctx, 7, -5, 6, 1, '#ff5d5d');
      px(ctx, 9, -5, 2, 1, '#ffffff');
      ctx.globalAlpha = prevAlpha;
    }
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
  const anchor = id === 'bow' ? { x: 10, y: 16 } : id === 'katana' ? { x: 7, y: 17 } : { x: 8, y: 18 };
  drawWeapon(ctx, id, { x: anchor.x, y: anchor.y, scale: 1, animTime: 0.4 });
}
