function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

// Draws crisp pixel-art melee blades used by 1v1 Cat Duels ('sword') and Souls-like ('katana' / 'sword').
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
  const id = weaponId === 'katana' ? 'katana' : 'sword';

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x), Math.round(y));
  if (flipX || scale !== 1) {
    ctx.scale(flipX ? -scale : scale, scale);
  }
  if (angle && ctx.rotate) {
    ctx.rotate(angle);
  }

  if (id === 'katana') {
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
    // Armed Iai glint aura (Souls-like Iai slash)
    if (aura === 'iai') {
      const pulse = 0.65 + 0.35 * Math.sin(animTime * 12);
      ctx.globalAlpha = pulse;
      px(ctx, -1, -3, 5, 1, '#7cf7ff');
      px(ctx, 1, -5, 1, 5, '#ffffff');
      px(ctx, 12, -12, 5, 1, '#ffffff');
      px(ctx, 14, -14, 1, 5, '#7cf7ff');
    }
  } else {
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
  }

  ctx.restore();
}
