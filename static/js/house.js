import { compareCatsByRarity, drawCat, getCat, poseFrameCount, renderCatPreview, SPRITE_H, SPRITE_W } from './cat-sprites.js';
import { createFrameLoop } from './frame-loop.js';
import { fetchJson } from './http.js';
import { createIcon } from './icons.js';

const W = 360;
const H = 160;
const WALL_Y_END = 78;
const FLOOR_X_MIN = 18;
const FLOOR_X_MAX = 342;
const FLOOR_Y_MIN = 84;
const FLOOR_Y_MAX = 152;
const WALL_Y_MIN = 18;
const WALL_Y_MAX = 60;

// Procedural crisp pixel furniture drawings anchored at cell center (cx, cy)
export function drawFurniture(ctx, itemId, cx, cy, animTime) {
  const x = Math.round(cx);
  const y = Math.round(cy);
  switch (itemId) {
    case 'rug':
      ctx.fillStyle = '#5c4033';
      ctx.fillRect(x - 15, y - 5, 30, 11);
      ctx.fillStyle = '#e07a5f';
      ctx.fillRect(x - 14, y - 4, 28, 9);
      ctx.fillStyle = '#f2cc8f';
      ctx.fillRect(x - 11, y - 2, 22, 5);
      ctx.fillStyle = '#e07a5f';
      ctx.fillRect(x - 3, y - 1, 6, 3);
      break;
    case 'cushion':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 9, y - 3, 18, 8);
      ctx.fillStyle = '#d96b75';
      ctx.fillRect(x - 8, y - 2, 16, 6);
      ctx.fillStyle = '#f29ea6';
      ctx.fillRect(x - 6, y - 1, 12, 2);
      ctx.fillStyle = '#fff5e4';
      ctx.fillRect(x - 1, y, 2, 2);
      break;
    case 'bowl':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 6, y, 12, 5);
      ctx.fillStyle = '#fffaf2';
      ctx.fillRect(x - 5, y + 1, 10, 3);
      ctx.fillStyle = '#a8643e';
      ctx.fillRect(x - 4, y, 8, 2);
      break;
    case 'plant':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 5, y - 2, 10, 8);
      ctx.fillStyle = '#c9714d';
      ctx.fillRect(x - 4, y - 1, 8, 6);
      ctx.fillStyle = '#3d7a47';
      ctx.fillRect(x - 7, y - 9, 14, 7);
      ctx.fillStyle = '#6db36b';
      ctx.fillRect(x - 6, y - 11, 5, 6);
      ctx.fillRect(x + 1, y - 10, 5, 5);
      ctx.fillRect(x - 2, y - 13, 4, 5);
      break;
    case 'scratcher':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 7, y + 2, 14, 4);
      ctx.fillStyle = '#c69460';
      ctx.fillRect(x - 6, y + 3, 12, 2);
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 3, y - 13, 6, 16);
      ctx.fillStyle = '#e6c79c';
      ctx.fillRect(x - 2, y - 12, 4, 14);
      ctx.fillStyle = '#c9a675';
      for (let r = -10; r < 1; r += 3) ctx.fillRect(x - 2, y + r, 4, 1);
      ctx.fillStyle = '#d96b75';
      ctx.fillRect(x + 3, y - 10, 3, 3);
      break;
    case 'bookshelf':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 10, y - 14, 20, 20);
      ctx.fillStyle = '#a66f46';
      ctx.fillRect(x - 9, y - 13, 18, 18);
      ctx.fillStyle = '#6e472b';
      ctx.fillRect(x - 8, y - 12, 16, 7);
      ctx.fillRect(x - 8, y - 3, 16, 7);
      // Colorful tiny book spines
      for (const [bx, c] of [[-7, '#e06c75'], [-4, '#e5a95c'], [-1, '#77b28c'], [3, '#7289da'], [6, '#f2a7bb']]) {
        ctx.fillStyle = c;
        ctx.fillRect(x + bx, y - 11, 2, 6);
        ctx.fillRect(x + bx, y - 2, 2, 6);
      }
      break;
    case 'cat_tree':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 11, y + 2, 22, 4);
      ctx.fillRect(x - 3, y - 17, 6, 20);
      ctx.fillRect(x - 10, y - 10, 12, 4);
      ctx.fillRect(x - 2, y - 20, 13, 4);
      ctx.fillStyle = '#e6c79c';
      ctx.fillRect(x - 2, y - 16, 4, 18);
      ctx.fillStyle = '#f4d9b5';
      ctx.fillRect(x - 10, y + 3, 20, 2);
      ctx.fillRect(x - 9, y - 9, 10, 2);
      ctx.fillRect(x - 1, y - 19, 11, 2);
      break;
    case 'fish_tank': {
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 11, y - 12, 22, 18);
      ctx.fillStyle = '#8d5d3c';
      ctx.fillRect(x - 10, y - 1, 20, 6);
      ctx.fillStyle = '#5bb7d4';
      ctx.fillRect(x - 9, y - 10, 18, 9);
      ctx.fillStyle = '#87d8ee';
      ctx.fillRect(x - 8, y - 9, 16, 2);
      // Animated swimming pixel goldfish
      const fx = x + Math.round(Math.sin(animTime * 1.6) * 5);
      ctx.fillStyle = '#ff7b3a';
      ctx.fillRect(fx - 1, y - 6, 3, 2);
      ctx.fillStyle = '#ffe156';
      ctx.fillRect(fx + (Math.cos(animTime * 1.6) > 0 ? -2 : 2), y - 6, 1, 2);
      break;
    }
    case 'window':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 12, y - 11, 24, 22);
      ctx.fillStyle = '#9fd3f2';
      ctx.fillRect(x - 10, y - 9, 20, 18);
      ctx.fillStyle = '#fffaf2';
      ctx.fillRect(x - 7, y - 6, 6, 3);
      ctx.fillRect(x + 2, y - 3, 5, 2);
      // Window mullions & sill
      ctx.fillStyle = '#fff5e4';
      ctx.fillRect(x - 1, y - 9, 2, 18);
      ctx.fillRect(x - 10, y - 1, 20, 2);
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 13, y + 10, 26, 3);
      ctx.fillStyle = '#e6c79c';
      ctx.fillRect(x - 12, y + 11, 24, 1);
      break;
    case 'cat_poster':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 8, y - 9, 16, 18);
      ctx.fillStyle = '#fffaf2';
      ctx.fillRect(x - 7, y - 8, 14, 16);
      ctx.fillStyle = '#e5a95c';
      ctx.fillRect(x - 3, y, 6, 4);
      ctx.fillRect(x - 4, y - 3, 2, 2);
      ctx.fillRect(x - 1, y - 4, 2, 2);
      ctx.fillRect(x + 2, y - 3, 2, 2);
      break;
    case 'shelf':
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 12, y + 2, 24, 4);
      ctx.fillStyle = '#b87d4b';
      ctx.fillRect(x - 11, y + 3, 22, 2);
      // Tiny succulent + mini books on shelf
      ctx.fillStyle = '#c9714d';
      ctx.fillRect(x - 8, y - 2, 4, 4);
      ctx.fillStyle = '#6db36b';
      ctx.fillRect(x - 8, y - 5, 4, 3);
      ctx.fillStyle = '#7289da';
      ctx.fillRect(x + 2, y - 4, 3, 6);
      ctx.fillStyle = '#e06c75';
      ctx.fillRect(x + 5, y - 3, 3, 5);
      break;
    case 'fairy_lights': {
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 14, y - 4, 28, 1);
      const colors = ['#ffe156', '#ff9a3c', '#ff8fab', '#80ed99'];
      const phase = Math.floor(animTime * 3);
      for (let i = 0; i < 6; i++) {
        const lx = x - 12 + i * 5;
        const ly = y - 3 + (i === 0 || i === 5 ? 0 : i === 1 || i === 4 ? 1 : 2);
        const lit = ((i + phase) % 2) === 0;
        ctx.fillStyle = lit ? colors[i % colors.length] : '#7a685b';
        ctx.fillRect(lx, ly, 2, 2);
      }
      break;
    }
    case 'snowman': {
      // Soft ground shadow
      ctx.fillStyle = 'rgba(43, 30, 22, 0.22)';
      ctx.fillRect(x - 8, y + 4, 16, 2);
      // Twig arms
      ctx.fillStyle = '#5c4033';
      ctx.fillRect(x - 10, y - 5, 4, 1);
      ctx.fillRect(x - 11, y - 6, 2, 1);
      ctx.fillRect(x - 9, y - 7, 1, 2);
      ctx.fillRect(x + 6, y - 5, 4, 1);
      ctx.fillRect(x + 9, y - 6, 2, 1);
      ctx.fillRect(x + 8, y - 7, 1, 2);
      // Bottom snowball
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 7, y - 3, 14, 7);
      ctx.fillRect(x - 6, y - 4, 12, 9);
      ctx.fillStyle = '#f7faff';
      ctx.fillRect(x - 6, y - 3, 12, 7);
      ctx.fillRect(x - 5, y - 4, 10, 8);
      ctx.fillStyle = '#d7e5f5';
      ctx.fillRect(x - 5, y + 2, 10, 2);
      ctx.fillRect(x + 3, y - 2, 3, 5);
      // Head snowball
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 5, y - 12, 10, 7);
      ctx.fillRect(x - 4, y - 13, 8, 9);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 4, y - 12, 8, 7);
      ctx.fillStyle = '#d7e5f5';
      ctx.fillRect(x + 2, y - 11, 2, 5);
      // Cozy red scarf with gold fringe
      ctx.fillStyle = '#d93848';
      ctx.fillRect(x - 5, y - 5, 10, 2);
      ctx.fillRect(x + 2, y - 3, 3, 4);
      ctx.fillStyle = '#f26b7a';
      ctx.fillRect(x - 4, y - 5, 6, 1);
      ctx.fillStyle = '#ffe156';
      ctx.fillRect(x + 2, y + 1, 3, 1);
      // Coal buttons, eyes, cheeks & carrot nose
      ctx.fillStyle = '#2b1e16';
      ctx.fillRect(x - 1, y - 1, 2, 2);
      ctx.fillRect(x - 1, y + 2, 2, 1);
      ctx.fillRect(x - 3, y - 10, 1, 2);
      ctx.fillRect(x + 1, y - 10, 1, 2);
      ctx.fillStyle = '#f4a6b8';
      ctx.fillRect(x - 4, y - 8, 1, 1);
      ctx.fillRect(x + 2, y - 8, 1, 1);
      ctx.fillStyle = '#f07d2b';
      ctx.fillRect(x - 1, y - 9, 4, 2);
      ctx.fillStyle = '#ff9f43';
      ctx.fillRect(x + 2, y - 9, 2, 1);
      // Top hat with festive band
      ctx.fillStyle = '#2c2f36';
      ctx.fillRect(x - 6, y - 14, 12, 2);
      ctx.fillRect(x - 4, y - 19, 8, 5);
      ctx.fillStyle = '#4a505c';
      ctx.fillRect(x - 3, y - 18, 2, 2);
      ctx.fillStyle = '#d93848';
      ctx.fillRect(x - 4, y - 15, 8, 1);
      break;
    }
    case 'christmas_tree': {
      // Soft ground shadow
      ctx.fillStyle = 'rgba(43, 30, 22, 0.22)';
      ctx.fillRect(x - 9, y + 3, 18, 2);
      // Wooden tree pot & trunk
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 4, y, 8, 4);
      ctx.fillStyle = '#a65a38';
      ctx.fillRect(x - 3, y + 1, 6, 2);
      ctx.fillStyle = '#c9714d';
      ctx.fillRect(x - 4, y, 8, 1);
      ctx.fillStyle = '#6e472b';
      ctx.fillRect(x - 2, y - 2, 4, 2);
      // Bottom pine tier
      ctx.fillStyle = '#20462a';
      ctx.fillRect(x - 10, y - 4, 20, 3);
      ctx.fillRect(x - 8, y - 7, 16, 4);
      ctx.fillRect(x - 6, y - 9, 12, 3);
      ctx.fillStyle = '#2d6a3e';
      ctx.fillRect(x - 9, y - 4, 18, 2);
      ctx.fillRect(x - 7, y - 7, 14, 4);
      ctx.fillRect(x - 5, y - 9, 10, 3);
      ctx.fillStyle = '#499b56';
      ctx.fillRect(x - 7, y - 6, 5, 2);
      ctx.fillRect(x - 1, y - 5, 5, 2);
      // Middle pine tier
      ctx.fillStyle = '#20462a';
      ctx.fillRect(x - 8, y - 10, 16, 3);
      ctx.fillRect(x - 6, y - 13, 12, 4);
      ctx.fillRect(x - 4, y - 15, 8, 3);
      ctx.fillStyle = '#2d6a3e';
      ctx.fillRect(x - 7, y - 10, 14, 2);
      ctx.fillRect(x - 5, y - 13, 10, 4);
      ctx.fillRect(x - 3, y - 15, 6, 3);
      ctx.fillStyle = '#499b56';
      ctx.fillRect(x - 5, y - 12, 4, 2);
      ctx.fillRect(x, y - 11, 3, 2);
      // Top pine tier
      ctx.fillStyle = '#20462a';
      ctx.fillRect(x - 5, y - 16, 10, 3);
      ctx.fillRect(x - 3, y - 18, 6, 3);
      ctx.fillRect(x - 1, y - 19, 2, 2);
      ctx.fillStyle = '#2d6a3e';
      ctx.fillRect(x - 4, y - 16, 8, 2);
      ctx.fillRect(x - 2, y - 18, 4, 3);
      ctx.fillStyle = '#499b56';
      ctx.fillRect(x - 2, y - 17, 2, 2);
      // Gold garland hints
      ctx.fillStyle = '#e8ba4e';
      ctx.fillRect(x - 4, y - 14, 2, 1);
      ctx.fillRect(x - 1, y - 13, 2, 1);
      ctx.fillRect(x + 2, y - 12, 2, 1);
      ctx.fillRect(x - 6, y - 7, 2, 1);
      ctx.fillRect(x - 2, y - 6, 3, 1);
      ctx.fillRect(x + 3, y - 5, 2, 1);
      // Tiny gift boxes at base
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x - 9, y, 5, 4);
      ctx.fillStyle = '#d93848';
      ctx.fillRect(x - 8, y + 1, 3, 2);
      ctx.fillStyle = '#ffe156';
      ctx.fillRect(x - 7, y + 1, 1, 2);
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(x + 5, y + 1, 4, 3);
      ctx.fillStyle = '#56cfe1';
      ctx.fillRect(x + 6, y + 2, 2, 1);
      // Animated twinkling lights
      const bulbs = [
        [-6, -4, '#ff4d6d'], [-1, -3, '#ffe156'], [4, -4, '#56cfe1'], [7, -3, '#ff9f1c'],
        [-5, -10, '#56cfe1'], [0, -9, '#ff4d6d'], [4, -10, '#ffe156'],
        [-2, -15, '#ff9f1c'], [2, -15, '#ff4d6d'],
      ];
      for (let i = 0; i < bulbs.length; i++) {
        const [bx, by, col] = bulbs[i];
        const pulse = 0.5 + 0.5 * Math.sin(animTime * 3.6 + i * 1.45);
        if (pulse > 0.42) {
          ctx.globalAlpha = 0.25 + pulse * 0.25;
          ctx.fillStyle = col;
          ctx.fillRect(x + bx - 1, y + by - 1, 3, 3);
          ctx.globalAlpha = 1;
          ctx.fillStyle = col;
          ctx.fillRect(x + bx, y + by, 2, 2);
          ctx.fillStyle = '#fffbe6';
          ctx.fillRect(x + bx, y + by, 1, 1);
        } else {
          ctx.fillStyle = '#4a6b52';
          ctx.fillRect(x + bx, y + by, 2, 2);
        }
      }
      // Glowing golden star on top
      const starGlow = 0.5 + 0.5 * Math.sin(animTime * 4.2);
      ctx.globalAlpha = 0.16 + starGlow * 0.2;
      ctx.fillStyle = '#ffe156';
      ctx.fillRect(x - 4, y - 23, 8, 7);
      ctx.globalAlpha = 0.3 + starGlow * 0.28;
      ctx.fillStyle = '#fff3b0';
      ctx.fillRect(x - 3, y - 22, 6, 5);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(x - 1, y - 22, 2, 5);
      ctx.fillRect(x - 3, y - 20, 6, 1);
      ctx.fillRect(x - 2, y - 21, 4, 3);
      ctx.fillStyle = '#fffbe6';
      ctx.fillRect(x - 1, y - 20, 2, 1);
      if (starGlow > 0.5) {
        ctx.fillStyle = '#fffbe6';
        ctx.fillRect(x - 3, y - 22, 1, 1);
        ctx.fillRect(x + 2, y - 22, 1, 1);
        ctx.fillRect(x - 3, y - 18, 1, 1);
        ctx.fillRect(x + 2, y - 18, 1, 1);
      }
      break;
    }
    case 'reindeer': {
      // Wide 2-square pixel reindeer facing right with cozy saddle back for cats
      ctx.fillStyle = 'rgba(43, 30, 22, 0.22)';
      ctx.fillRect(x - 15, y + 4, 30, 2);
      // Far-side legs (shaded)
      ctx.fillStyle = '#3b2416';
      ctx.fillRect(x - 12, y - 1, 4, 6);
      ctx.fillRect(x + 3, y - 1, 4, 6);
      ctx.fillStyle = '#7a4826';
      ctx.fillRect(x - 11, y - 1, 2, 4);
      ctx.fillRect(x + 4, y - 1, 2, 4);
      ctx.fillStyle = '#2b1e16';
      ctx.fillRect(x - 12, y + 3, 4, 2);
      ctx.fillRect(x + 3, y + 3, 4, 2);
      // Near-side legs
      ctx.fillStyle = '#3b2416';
      ctx.fillRect(x - 9, y - 1, 4, 6);
      ctx.fillRect(x + 6, y - 1, 4, 6);
      ctx.fillStyle = '#a36438';
      ctx.fillRect(x - 8, y - 1, 2, 4);
      ctx.fillRect(x + 7, y - 1, 2, 4);
      ctx.fillStyle = '#2b1e16';
      ctx.fillRect(x - 9, y + 3, 4, 2);
      ctx.fillRect(x + 6, y + 3, 4, 2);
      // Fluffy white tail
      ctx.fillStyle = '#3b2416';
      ctx.fillRect(x - 16, y - 9, 4, 4);
      ctx.fillStyle = '#fffaf2';
      ctx.fillRect(x - 15, y - 8, 3, 2);
      // Main torso
      ctx.fillStyle = '#3b2416';
      ctx.fillRect(x - 13, y - 9, 23, 9);
      ctx.fillStyle = '#b06d3e';
      ctx.fillRect(x - 12, y - 8, 21, 7);
      ctx.fillStyle = '#c48352';
      ctx.fillRect(x - 12, y - 8, 20, 2);
      ctx.fillStyle = '#edd6b8';
      ctx.fillRect(x - 9, y - 2, 14, 1);
      // Festive red & gold saddle blanket (cat perch)
      ctx.fillStyle = '#c93242';
      ctx.fillRect(x - 9, y - 9, 13, 5);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(x - 9, y - 9, 13, 1);
      ctx.fillRect(x - 9, y - 5, 13, 1);
      ctx.fillStyle = '#38a169';
      ctx.fillRect(x - 4, y - 7, 3, 2);
      ctx.fillStyle = '#ffe156';
      ctx.fillRect(x - 3, y - 7, 1, 1);
      // Neck, festive collar & jingle bell
      ctx.fillStyle = '#3b2416';
      ctx.fillRect(x + 5, y - 13, 7, 7);
      ctx.fillStyle = '#b06d3e';
      ctx.fillRect(x + 6, y - 12, 5, 6);
      ctx.fillStyle = '#d93848';
      ctx.fillRect(x + 5, y - 8, 7, 2);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(x + 11, y - 7, 2, 2);
      // Head, ear, eye & snout
      ctx.fillStyle = '#3b2416';
      ctx.fillRect(x + 6, y - 15, 10, 6);
      ctx.fillStyle = '#b87645';
      ctx.fillRect(x + 7, y - 14, 8, 4);
      ctx.fillStyle = '#d9a06e';
      ctx.fillRect(x + 12, y - 13, 3, 3);
      ctx.fillStyle = '#3b2416';
      ctx.fillRect(x + 5, y - 16, 3, 2);
      ctx.fillStyle = '#e89598';
      ctx.fillRect(x + 6, y - 15, 1, 1);
      ctx.fillStyle = '#1b1918';
      ctx.fillRect(x + 10, y - 13, 2, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 10, y - 13, 1, 1);
      // Glowing red Rudolph nose
      const noseGlow = 0.5 + 0.5 * Math.sin(animTime * 3.8);
      ctx.globalAlpha = 0.22 + noseGlow * 0.22;
      ctx.fillStyle = '#ff4d6d';
      ctx.fillRect(x + 14, y - 13, 4, 4);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#e63946';
      ctx.fillRect(x + 15, y - 12, 2, 2);
      ctx.fillStyle = '#ff9eb5';
      ctx.fillRect(x + 15, y - 12, 1, 1);
      // Branching pixel antlers
      ctx.fillStyle = '#6e472b';
      ctx.fillRect(x + 7, y - 19, 2, 4);
      ctx.fillRect(x + 5, y - 18, 2, 1);
      ctx.fillRect(x + 5, y - 19, 1, 1);
      ctx.fillRect(x + 10, y - 19, 2, 4);
      ctx.fillRect(x + 12, y - 18, 2, 1);
      ctx.fillRect(x + 13, y - 19, 1, 1);
      ctx.fillStyle = '#8b5e3c';
      ctx.fillRect(x + 8, y - 19, 1, 3);
      ctx.fillRect(x + 11, y - 19, 1, 3);
      break;
    }
  }
}

export function drawThemePattern(c, kind, theme, x, y, w, h, animTime = 0) {
  const t = theme || { id: '', primary: '#e6dfd3', secondary: '#c8bfb0' };
  const small = w < 60;
  c.save();
  c.beginPath?.();
  c.rect?.(x, y, w, h);
  c.clip?.();
  c.translate(x, y);

  c.fillStyle = t.primary;
  c.fillRect(0, 0, w, h);
  c.fillStyle = t.secondary;

  if (kind === 'wall') {
    if (t.id === 'sakura') {
      const step = small ? 8 : 14;
      for (let px = 0; px < w; px += step) c.fillRect(px, 0, step >> 1, h);
    } else if (t.id === 'matcha') {
      const rail = Math.round(h * (52 / WALL_Y_END));
      c.fillRect(0, rail, w, h - rail);
      c.fillStyle = '#9bb58e';
      c.fillRect(0, rail - 1, w, small ? 1 : 2);
    } else if (t.id === 'midnight') {
      c.fillStyle = '#ffe97d';
      const count = small ? 6 : 18;
      for (let i = 0; i < count; i++) {
        const sx = small ? (i * 11 + 3) % w : (i * 43 + 11) % w;
        const sy = small ? 2 + ((i * 7) % Math.max(1, h - 4)) : 6 + ((i * 19) % Math.max(1, h - 20));
        if (small || Math.sin(animTime * 2.4 + i) > -0.2) c.fillRect(sx, sy, 1, 1);
      }
    } else if (t.id === 'brick') {
      const rh = 6;
      const bw = 12;
      for (let py = 0, r = 0; py < h; py += rh, r++) {
        const shift = r & 1 ? bw >> 1 : 0;
        for (let px = -shift, col = 0; px < w; px += bw, col++) {
          if ((r * 3 + col) % 5 === 0) {
            c.fillStyle = '#9f563f';
            c.fillRect(px + 1, py + 1, bw - 1, rh - 1);
          }
          c.fillStyle = t.secondary;
          c.fillRect(px, py, 1, rh);
        }
        c.fillStyle = t.secondary;
        c.fillRect(0, py, w, 1);
      }
    } else if (t.id === 'sky') {
      const spacing = small ? 18 : 56;
      for (let px = small ? 2 : 12, i = 0; px < w; px += spacing, i++) {
        const py = Math.round(h * (i & 1 ? 0.58 : 0.28));
        c.fillRect(px, py, 10, 3);
        c.fillRect(px + 2, py - 2, 5, 2);
        c.fillRect(px + 5, py - 1, 4, 2);
      }
    } else if (t.id === 'lavender') {
      const sx = small ? 8 : 12;
      const sy = small ? 6 : 10;
      for (let py = 2, r = 0; py < h; py += sy, r++) {
        for (let px = (r & 1 ? sx >> 1 : 0) + 1; px < w; px += sx) c.fillRect(px, py, 2, 2);
      }
    } else if (t.id === 'bamboo') {
      const step = small ? 7 : 18;
      for (let px = 3, i = 0; px < w; px += step, i++) {
        c.fillStyle = t.secondary;
        c.fillRect(px, 0, 2, h);
        c.fillStyle = '#a4c496';
        c.fillRect(px, 0, 1, h);
        c.fillStyle = '#55784b';
        for (let py = 5 + (i & 1) * 4; py < h; py += 11) c.fillRect(px - 1, py, 4, 1);
      }
    } else if (t.id === 'sunset') {
      const bands = ['#5e548e', '#9f6ba0', '#e07a8a', t.secondary, t.primary, '#fcd5a5'];
      for (let i = 0; i < bands.length; i++) {
        const y0 = Math.floor((i * h) / bands.length);
        const y1 = Math.floor(((i + 1) * h) / bands.length);
        c.fillStyle = bands[i];
        c.fillRect(0, y0, w, Math.max(1, y1 - y0));
      }
      c.fillStyle = '#fff3b0';
      const stars = small ? 3 : 10;
      const skyH = Math.max(2, Math.floor(h * 0.34));
      for (let i = 0; i < stars; i++) {
        const sx = small ? (i * 7 + 3) % w : (i * 37 + 12) % w;
        const sy = 1 + ((i * (small ? 3 : 7)) % skyH);
        c.fillRect(sx, sy, 1, 1);
      }
    } else if (t.id === 'library') {
      const pw = small ? 12 : 28;
      const pad = small ? 2 : 4;
      const rail = Math.round(h * 0.62);
      const topH = Math.max(2, rail - pad * 2);
      const botH = Math.max(2, h - rail - pad * 2);
      c.fillRect(0, rail, w, small ? 1 : 2);
      for (let px = 0; px < w; px += pw) {
        c.fillStyle = t.secondary;
        c.fillRect(px, 0, 1, h);
        const iw = pw - pad * 2;
        if (iw > 2) {
          c.fillStyle = '#5c3d2b';
          c.fillRect(px + pad, pad, iw, topH);
          c.fillStyle = '#825b42';
          c.fillRect(px + pad, pad, iw, 1);
          c.fillRect(px + pad, pad, 1, topH);
          c.fillStyle = t.secondary;
          c.fillRect(px + pad, rail + pad, iw, botH);
        }
      }
    } else if (t.id === 'snowfall') {
      const bands = ['#162d4c', '#1e3a5f', '#2b527f', '#4474a5'];
      for (let i = 0; i < bands.length; i++) {
        const y0 = Math.floor((i * h) / bands.length);
        const y1 = Math.floor(((i + 1) * h) / bands.length);
        c.fillStyle = bands[i];
        c.fillRect(0, y0, w, Math.max(1, y1 - y0));
      }
      // Twinkling winter stars near top
      const starCount = small ? 3 : 12;
      const starH = Math.max(2, Math.floor(h * 0.38));
      for (let i = 0; i < starCount; i++) {
        const sx = small ? (i * 8 + 3) % w : (i * 31 + 9) % w;
        const sy = 1 + ((i * (small ? 3 : 7)) % starH);
        if (small || Math.sin(animTime * 2.2 + i * 1.7) > -0.25) {
          c.fillStyle = i % 3 === 0 ? '#fff5b8' : '#d9f0ff';
          c.fillRect(sx, sy, 1, 1);
        }
      }
      // Distant snowy pine ridge along the lower wall
      const treeStep = small ? 9 : 22;
      for (let tx = small ? 3 : 8, idx = 0; tx < w + treeStep; tx += treeStep, idx++) {
        const th = small ? 5 + (idx % 2) * 2 : 14 + (idx % 3) * 5;
        const tiers = small ? 2 : 3;
        for (let k = 0; k < tiers; k++) {
          const ty = h - Math.round((th * (tiers - k)) / tiers);
          const tw = (small ? 2 : 4) + k * (small ? 2 : 4);
          const bh = Math.max(2, Math.ceil(th / tiers));
          c.fillStyle = '#16324a';
          c.fillRect(tx - (tw >> 1), ty, tw, bh);
          c.fillStyle = t.secondary;
          c.fillRect(tx - (tw >> 1), ty, tw, 1);
        }
      }
      // Gently falling animated pixel snowflakes
      const flakeCount = small ? 7 : 34;
      for (let i = 0; i < flakeCount; i++) {
        const speed = 7 + (i % 4) * 3;
        const sway = small ? 0 : Math.round(Math.sin(animTime * 1.4 + i) * 3);
        const fx = (((i * (small ? 5 : 19) + 5 + sway) % w) + w) % w;
        const baseY = (i * (small ? 4 : 13) + 2) % Math.max(1, h);
        const fy = small ? baseY : Math.floor((baseY + animTime * speed) % Math.max(1, h));
        c.fillStyle = i % 3 === 0 ? '#ffffff' : t.secondary;
        c.fillRect(fx, fy, 1, 1);
        if (!small && i % 5 === 0) {
          c.fillRect(fx - 1, fy, 3, 1);
          c.fillRect(fx, fy - 1, 1, 3);
        }
      }
    } else if (t.id === 'gingerbread') {
      // Warm spiced-biscuit brick seams
      const rh = small ? 5 : 10;
      const bw = small ? 9 : 18;
      for (let py = 0, r = 0; py < h; py += rh, r++) {
        const shift = r & 1 ? bw >> 1 : 0;
        for (let px = -shift, col = 0; px < w; px += bw, col++) {
          if ((r + col) % 3 === 0) {
            c.fillStyle = '#c97f4a';
            c.fillRect(px + 1, py + 1, bw - 2, rh - 2);
          }
          c.fillStyle = '#915023';
          c.fillRect(px, py, 1, rh);
        }
        c.fillStyle = '#915023';
        c.fillRect(0, py, w, 1);
      }
      // Scalloped royal-icing ceiling trim + colorful gumdrops
      const sw = small ? 6 : 12;
      const gumdrops = ['#d64545', '#2f855a', '#f6c945'];
      c.fillStyle = t.secondary;
      c.fillRect(0, 0, w, small ? 2 : 4);
      for (let px = 0, i = 0; px < w; px += sw, i++) {
        const mid = px + (sw >> 1);
        c.fillStyle = '#e3d0ba';
        c.fillRect(px + 1, small ? 2 : 5, sw - 2, small ? 2 : 3);
        c.fillStyle = t.secondary;
        c.fillRect(px + 1, small ? 1 : 4, sw - 2, small ? 2 : 3);
        c.fillRect(mid - 1, small ? 3 : 6, 2, small ? 1 : 2);
        c.fillStyle = gumdrops[i % gumdrops.length];
        c.fillRect(mid - (small ? 0 : 1), small ? 1 : 2, small ? 1 : 2, small ? 1 : 2);
      }
      // Dark-cocoa biscuit baseboard with icing dots
      const baseH = small ? 2 : 5;
      c.fillStyle = '#7a411c';
      c.fillRect(0, h - baseH, w, baseH);
      c.fillStyle = t.secondary;
      for (let px = small ? 2 : 6; px < w; px += small ? 5 : 14) {
        c.fillRect(px, h - Math.max(1, baseH - 1), small ? 1 : 2, 1);
      }
    } else {
      const step = small ? 10 : 60;
      const start = small ? 5 : 20;
      const inset = small ? 2 : 8;
      for (let px = start; px < w; px += step) c.fillRect(px, inset, small ? 1 : 2, Math.max(1, h - inset - 4));
    }
  } else if (t.id === 'checkered') {
    const sz = small ? 6 : 16;
    for (let py = 0; py < h; py += sz) {
      for (let px = 0; px < w; px += sz) {
        if (((Math.floor(py / sz) + Math.floor(px / sz)) & 1) === 0) c.fillRect(px, py, sz, sz);
      }
    }
  } else if (t.id === 'tatami') {
    const ry = small ? 9 : 26;
    const rx = small ? 12 : 60;
    const bw = small ? 1 : 2;
    for (let py = 0; py < h; py += ry) c.fillRect(0, py, w, bw);
    for (let px = 0; px < w; px += rx) c.fillRect(px, 0, bw, h);
  } else if (t.id === 'plush') {
    const ry = small ? 5 : 8;
    const rx = small ? 6 : 10;
    for (let py = small ? 2 : 4; py < h; py += ry) {
      for (let px = small ? 2 : 4; px < w; px += rx) c.fillRect(px, py, 2, 1);
    }
  } else if (t.id === 'pine' || t.id === 'walnut') {
    const rh = small ? 5 : 10;
    const pw = small ? 12 : 34;
    for (let py = 0, r = 0; py < h; py += rh, r++) {
      c.fillRect(0, py, w, 1);
      for (let px = r & 1 ? pw >> 1 : 0; px < w; px += pw) c.fillRect(px, py, 1, rh);
    }
  } else if (t.id === 'herringbone') {
    const u = small ? 2 : 4;
    for (let py = 0; py < h + u; py += u * 2) {
      for (let px = 0; px < w; px += u * 4) {
        c.fillRect(px, py, u, u);
        c.fillRect(px + u, py - u, u, u);
        c.fillRect(px + u * 2, py, u, u);
        c.fillRect(px + u * 3, py + u, u, u);
      }
    }
  } else if (t.id === 'terracotta') {
    const sz = small ? 6 : 14;
    for (let py = 0, r = 0; py < h; py += sz, r++) {
      for (let px = 0, col = 0; px < w; px += sz, col++) {
        if (((r + col) & 1) === 1) {
          c.fillStyle = '#bd6948';
          c.fillRect(px, py, sz, sz);
        }
      }
      c.fillStyle = t.secondary;
      c.fillRect(0, py, w, 1);
    }
    c.fillStyle = t.secondary;
    for (let px = 0; px < w; px += sz) c.fillRect(px, 0, 1, h);
  } else if (t.id === 'stone') {
    const rh = small ? 6 : 12;
    const bw = small ? 10 : 22;
    for (let py = 0, r = 0; py < h; py += rh, r++) {
      const shift = r & 1 ? bw >> 1 : 0;
      for (let px = -shift, col = 0; px < w; px += bw, col++) {
        if ((r + col) % 3 === 0) {
          c.fillStyle = '#a7afb6';
          c.fillRect(px + 1, py + 1, bw - 1, rh - 1);
        }
        c.fillStyle = t.secondary;
        c.fillRect(px, py, 1, rh);
        if ((r * 3 + col) % 4 === 0) {
          c.fillStyle = '#7ea36b';
          c.fillRect(px + 1, py, 2, 1);
        }
      }
      c.fillStyle = t.secondary;
      c.fillRect(0, py, w, 1);
    }
  } else if (t.id === 'marble') {
    const sz = small ? 10 : 20;
    for (let py = 0; py < h; py += sz) c.fillRect(0, py, w, 1);
    for (let px = 0; px < w; px += sz) c.fillRect(px, 0, 1, h);
    c.fillStyle = '#e0dbd1';
    for (let py = 0, r = 0; py < h; py += sz, r++) {
      for (let px = 0, col = 0; px < w; px += sz, col++) {
        const vx = px + 2 + ((r + col) & 1) * 3;
        c.fillRect(vx, py + 3, 3, 1);
        c.fillRect(vx + 2, py + 4, 3, 1);
        c.fillRect(vx + 4, py + 5, 2, 1);
        if (sz >= 20) {
          c.fillRect(px + 10, py + 12, 4, 1);
          c.fillRect(px + 13, py + 13, 3, 1);
        }
      }
    }
  } else if (t.id === 'snowdrift') {
    // Soft undulating snowdrift ribbons + bright white crests
    const band = small ? 5 : 13;
    for (let py = band, r = 0; py < h; py += band, r++) {
      c.fillStyle = r & 1 ? '#d7ebf8' : t.secondary;
      c.fillRect(0, py, w, small ? 2 : 4);
      c.fillStyle = '#ffffff';
      for (let px = (r & 1 ? 4 : 0); px < w; px += small ? 8 : 26) {
        c.fillRect(px, py - 1, small ? 4 : 14, 1);
      }
    }
    // Shimmering snow sparkles
    const glints = small ? 4 : 18;
    for (let i = 0; i < glints; i++) {
      const gx = (i * (small ? 6 : 23) + 4) % w;
      const gy = (i * (small ? 5 : 17) + 3) % h;
      if (small || Math.sin(animTime * 2.8 + i * 1.9) > 0.05) {
        c.fillStyle = i % 2 === 0 ? '#ffffff' : '#9edbff';
        c.fillRect(gx, gy, 1, 1);
      }
    }
    // Tiny cute cat pawprints pressed into the snow
    if (!small) {
      c.fillStyle = '#a0c4de';
      const paws = [[34, 14], [48, 22], [116, 42], [134, 48], [238, 18], [254, 28], [308, 46]];
      for (const [px, py] of paws) {
        if (px < w - 4 && py < h - 4) {
          c.fillRect(px, py + 1, 2, 2);
          c.fillRect(px - 1, py, 1, 1);
          c.fillRect(px + 1, py - 1, 1, 1);
          c.fillRect(px + 2, py, 1, 1);
        }
      }
    }
  } else if (t.id === 'peppermint') {
    const sz = small ? 6 : 16;
    for (let py = 0, r = 0; py < h; py += sz, r++) {
      for (let px = 0, col = 0; px < w; px += sz, col++) {
        const odd = ((r + col) & 1) === 1;
        c.fillStyle = odd ? '#ebd3bc' : t.primary;
        c.fillRect(px, py, sz, sz);
        // Festive candy-cane red & evergreen-mint tile accents
        const cx = px + (sz >> 1);
        const cy = py + (sz >> 1);
        if (odd) {
          c.fillStyle = ((r + col) % 4 === 1) ? t.secondary : '#3b9467';
          const d = small ? 1 : 3;
          c.fillRect(cx - d, cy, d * 2 + 1, 1);
          c.fillRect(cx, cy - d, 1, d * 2 + 1);
          if (!small) {
            c.fillRect(cx - 1, cy - 1, 3, 3);
            c.fillStyle = '#ffffff';
            c.fillRect(cx - 1, cy - 1, 1, 1);
          }
        }
      }
    }
    c.fillStyle = '#c99c74';
    for (let py = 0; py < h; py += sz) c.fillRect(0, py, w, 1);
    for (let px = 0; px < w; px += sz) c.fillRect(px, 0, 1, h);
  } else {
    const step = small ? 5 : 12;
    const start = small ? 4 : 10;
    for (let py = start; py < h; py += step) c.fillRect(0, py, w, 1);
  }

  c.restore();
}

export function createDecorPreview(itemId, className = 'decor-preview-canvas') {
  const cv = document.createElement('canvas');
  cv.width = 36;
  cv.height = 30;
  cv.className = className;
  cv.setAttribute('aria-hidden', 'true');
  const sctx = cv.getContext('2d');
  if (sctx) {
    sctx.imageSmoothingEnabled = false;
    const cx = itemId === 'reindeer' ? 17 : 18;
    const cy = itemId === 'christmas_tree' ? 25 : itemId === 'reindeer' ? 23 : itemId === 'snowman' ? 22 : 18;
    drawFurniture(sctx, itemId, cx, cy, 0);
  }
  return cv;
}

function itemSpanX(catalog, itemId) {
  const def = catalog?.decor_items?.find((d) => d.id === itemId);
  return Math.max(1, def?.span_x || 1);
}

function placementCoversCell(p, cell, catalog) {
  if (p.zone !== cell.zone || p.gy !== cell.gy) return false;
  const span = itemSpanX(catalog, p.item_id);
  return cell.gx >= p.gx && cell.gx < p.gx + span;
}

export function createThemeSwatch(kind, theme, className = 'theme-swatch', w = 24, h = 18) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  cv.className = className;
  cv.setAttribute('aria-hidden', 'true');
  const sctx = cv.getContext('2d');
  if (sctx) {
    sctx.imageSmoothingEnabled = false;
    drawThemePattern(sctx, kind, theme, 0, 0, w, h, 0);
  }
  return cv;
}

export function buildVisitActors(friendCats, visitorCat) {
  const list = (friendCats || []).map((c) => ({
    key: `host:${c.cat_id}`,
    catId: c.cat_id,
    outfit: { hat_id: c.hat_id || null, necklace_id: c.necklace_id || null },
    friendship: (c.runs || 0) >= 100,
    auraMode: c.aura_mode ?? null,
    isVisitor: false,
  }));
  if (visitorCat && visitorCat.cat_id) {
    list.push({
      key: `visitor:${visitorCat.cat_id}`,
      catId: visitorCat.cat_id,
      outfit: { hat_id: visitorCat.hat_id || null, necklace_id: visitorCat.necklace_id || null },
      friendship: visitorCat.runs != null ? visitorCat.runs >= 100 : null,
      auraMode: visitorCat.aura_mode !== undefined ? visitorCat.aura_mode : undefined,
      isVisitor: true,
    });
  }
  return list;
}

export function createHouseStage(canvas, { drawOverlay = null, onClick = null } = {}) {
  const ctx = canvas.getContext('2d');
  canvas.width = W;
  canvas.height = H;
  ctx.imageSmoothingEnabled = false;

  let scene = null;
  let animTime = 0;
  let actors = [];
  let hearts = [];

  function currentTierDef() {
    if (!scene || !scene.catalog) {
      return { tier: 0, name: 'Cozy Studio', capacity: 4, floor_cols: 6, floor_rows: 3, wall_slots: 4, cost: 0 };
    }
    return scene.catalog.house_tiers.find((t) => t.tier === scene.house_tier) ?? scene.catalog.house_tiers[0];
  }

  function cellRect(zone, gx, gy, tierDef, spanX = 1) {
    if (zone === 'wall') {
      const cw = (FLOOR_X_MAX - FLOOR_X_MIN) / tierDef.wall_slots;
      return {
        x: FLOOR_X_MIN + gx * cw,
        y: WALL_Y_MIN,
        w: cw * spanX,
        h: WALL_Y_MAX - WALL_Y_MIN,
      };
    }
    const cw = (FLOOR_X_MAX - FLOOR_X_MIN) / tierDef.floor_cols;
    const ch = (FLOOR_Y_MAX - FLOOR_Y_MIN) / tierDef.floor_rows;
    return {
      x: FLOOR_X_MIN + gx * cw,
      y: FLOOR_Y_MIN + gy * ch,
      w: cw * spanX,
      h: ch,
    };
  }

  function getReindeerSpots(tierDef) {
    return (scene?.placements || [])
      .filter((p) => p.zone === 'floor' && p.item_id === 'reindeer')
      .map((p) => {
        const r = cellRect('floor', p.gx, p.gy, tierDef, itemSpanX(scene.catalog, p.item_id));
        const baseX = r.x + r.w / 2;
        const baseY = r.y + r.h / 2;
        return {
          key: `reindeer:${p.gx},${p.gy}`,
          baseX,
          baseY,
          seatX: baseX - 3,
          seatY: baseY - 9,
          approachX: baseX - 3,
          approachY: baseY + 2,
        };
      });
  }

  function syncActors() {
    if (!scene) {
      actors = [];
      hearts = [];
      return;
    }
    const tierDef = currentTierDef();
    const reindeerSpots = getReindeerSpots(tierDef);
    const prevMap = new Map(actors.map((a) => [a.key, a]));
    const takenReindeers = new Set(
      actors.filter((a) => a.rideKey).map((a) => a.rideKey),
    );
    actors = (scene.cats || []).map((spec, i) => {
      const existing = prevMap.get(spec.key);
      if (existing) {
        existing.catId = spec.catId;
        existing.outfit = spec.outfit ?? null;
        existing.friendship = spec.friendship ?? null;
        existing.auraMode = spec.auraMode;
        existing.isVisitor = Boolean(spec.isVisitor);
        return existing;
      }
      const openReindeer = i === 0 ? reindeerSpots.find((s) => !takenReindeers.has(s.key)) : null;
      if (openReindeer) {
        takenReindeers.add(openReindeer.key);
        const startX = Math.max(FLOOR_X_MIN + 10, openReindeer.approachX - 24);
        return {
          key: spec.key,
          catId: spec.catId,
          outfit: spec.outfit ?? null,
          friendship: spec.friendship ?? null,
          auraMode: spec.auraMode,
          isVisitor: Boolean(spec.isVisitor),
          x: startX,
          y: openReindeer.approachY,
          targetX: openReindeer.approachX,
          targetY: openReindeer.approachY,
          state: 'walk',
          timer: 4,
          flipX: false,
          rideKey: openReindeer.key,
          rideT: 0,
          rideBaseY: openReindeer.baseY,
          startX,
          startY: openReindeer.approachY,
        };
      }
      return {
        key: spec.key,
        catId: spec.catId,
        outfit: spec.outfit ?? null,
        friendship: spec.friendship ?? null,
        auraMode: spec.auraMode,
        isVisitor: Boolean(spec.isVisitor),
        x: 50 + ((i * 57) % 260),
        y: 96 + ((i * 23) % 48),
        targetX: 60 + ((i * 83) % 240),
        targetY: 96 + ((i * 31) % 48),
        state: i % 2 === 0 ? 'walk' : 'sit',
        timer: 1.5 + (i % 4),
        flipX: i % 2 === 1,
        rideKey: null,
        rideT: 0,
        rideBaseY: 0,
        startX: 0,
        startY: 0,
      };
    });
  }

  function drawRoomBackdrop(c, tierDef) {
    const wallTheme = scene.catalog.wall_themes.find((t) => t.id === scene.wall_theme) ?? scene.catalog.wall_themes[0];
    const floorTheme = scene.catalog.floor_themes.find((t) => t.id === scene.floor_theme) ?? scene.catalog.floor_themes[0];

    drawThemePattern(c, 'wall', wallTheme, 0, 0, W, WALL_Y_END, animTime);

    if (tierDef.tier >= 1) {
      c.fillStyle = '#8b5e3c';
      c.fillRect(0, 0, W, 5);
      c.fillRect(0, 0, 5, WALL_Y_END);
      c.fillRect(W - 5, 0, 5, WALL_Y_END);
    }
    if (tierDef.tier >= 2) {
      c.fillStyle = '#6e472b';
      c.fillRect(0, 12, W, 3);
    }
    if (tierDef.tier >= 3) {
      c.fillStyle = '#e5a95c';
      c.fillRect(0, 5, W, 2);
      c.fillStyle = '#4a3728';
      c.fillRect(179, 5, 2, 7);
      c.fillRect(171, 11, 18, 2);
      c.fillStyle = '#ffe156';
      c.fillRect(171, 9, 2, 2);
      c.fillRect(179, 9, 2, 2);
      c.fillRect(187, 9, 2, 2);
    }

    c.fillStyle = '#5c4033';
    c.fillRect(0, WALL_Y_END - 2, W, 2);
    c.fillStyle = '#e6d3b8';
    c.fillRect(0, WALL_Y_END, W, 4);
    c.fillStyle = '#4a3728';
    c.fillRect(0, WALL_Y_END + 4, W, 1);

    const fy = WALL_Y_END + 5;
    drawThemePattern(c, 'floor', floorTheme, 0, fy, W, H - fy, animTime);
  }

  function updateActors(dt, tierDef) {
    const cozySpots = (scene.placements || [])
      .filter((p) => ['cushion', 'rug', 'cat_tree'].includes(p.item_id))
      .map((p) => {
        const r = cellRect('floor', p.gx, p.gy, tierDef, itemSpanX(scene.catalog, p.item_id));
        return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
      });
    const reindeerSpots = getReindeerSpots(tierDef);
    const reindeerByKey = new Map(reindeerSpots.map((s) => [s.key, s]));
    const claimedReindeers = new Set(
      actors.filter((a) => a.rideKey && reindeerByKey.has(a.rideKey)).map((a) => a.rideKey),
    );

    for (const a of actors) {
      // If the reindeer a cat was riding/approaching was picked up, land safely on the floor.
      if (a.rideKey && !reindeerByKey.has(a.rideKey)) {
        const fallbackY = a.rideBaseY || Math.max(FLOOR_Y_MIN + 8, Math.min(FLOOR_Y_MAX - 6, a.y));
        a.rideKey = null;
        a.rideT = 0;
        if (a.state === 'ride' || a.state === 'climb_up' || a.state === 'climb_down') {
          a.y = fallbackY;
          a.state = 'sit';
          a.timer = 1.2;
        }
      }

      if (a.state === 'climb_up') {
        const spot = reindeerByKey.get(a.rideKey);
        if (!spot) { a.state = 'sit'; a.rideKey = null; continue; }
        a.rideBaseY = spot.baseY;
        a.rideT = Math.min(1, a.rideT + dt / 0.45);
        const t = a.rideT;
        a.x = a.startX + (spot.seatX - a.startX) * t;
        a.y = a.startY + (spot.seatY - a.startY) * t - Math.sin(t * Math.PI) * 6;
        a.flipX = false;
        if (t >= 1) {
          a.x = spot.seatX;
          a.y = spot.seatY;
          a.state = 'ride';
          a.timer = 4.5 + Math.random() * 4.5;
          addHearts(spot.seatX, spot.seatY - 10);
        }
        continue;
      }

      if (a.state === 'ride') {
        const spot = reindeerByKey.get(a.rideKey);
        if (!spot) { a.state = 'sit'; a.rideKey = null; continue; }
        a.rideBaseY = spot.baseY;
        a.x = spot.seatX;
        a.y = spot.seatY;
        a.flipX = false;
        a.timer -= dt;
        if (a.timer <= 0) {
          a.state = 'climb_down';
          a.rideT = 0;
          a.startX = a.x;
          a.startY = a.y;
        }
        continue;
      }

      if (a.state === 'climb_down') {
        const spot = reindeerByKey.get(a.rideKey);
        if (!spot) { a.state = 'sit'; a.rideKey = null; continue; }
        a.rideBaseY = spot.baseY;
        a.rideT = Math.min(1, a.rideT + dt / 0.4);
        const t = a.rideT;
        a.x = a.startX + (spot.approachX - a.startX) * t;
        a.y = a.startY + (spot.approachY - a.startY) * t - Math.sin(t * Math.PI) * 5;
        if (t >= 1) {
          a.x = spot.approachX;
          a.y = spot.approachY;
          claimedReindeers.delete(a.rideKey);
          a.rideKey = null;
          a.rideT = 0;
          a.state = 'walk';
          a.timer = 3 + Math.random() * 3;
          a.targetX = FLOOR_X_MIN + 14 + Math.random() * (FLOOR_X_MAX - FLOOR_X_MIN - 28);
          a.targetY = FLOOR_Y_MIN + 8 + Math.random() * (FLOOR_Y_MAX - FLOOR_Y_MIN - 12);
        }
        continue;
      }

      a.timer -= dt;
      if (a.state === 'walk') {
        const dx = a.targetX - a.x;
        const dy = a.targetY - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 2 || a.timer <= 0) {
          if (a.rideKey) {
            const spot = reindeerByKey.get(a.rideKey);
            if (spot && Math.hypot(spot.approachX - a.x, spot.approachY - a.y) < 12) {
              a.state = 'climb_up';
              a.rideT = 0;
              a.rideBaseY = spot.baseY;
              a.startX = a.x;
              a.startY = a.y;
              a.flipX = false;
              continue;
            }
            claimedReindeers.delete(a.rideKey);
            a.rideKey = null;
          }
          const nearCozy = cozySpots.some((s) => Math.hypot(s.x - a.x, s.y - a.y) < 16);
          a.state = nearCozy || Math.random() < 0.35 ? 'nap' : 'sit';
          a.timer = 2.5 + Math.random() * 3.5;
        } else {
          const spd = 22;
          a.x += (dx / dist) * spd * dt;
          a.y += (dy / dist) * spd * dt;
          a.flipX = dx < 0;
        }
      } else if (a.timer <= 0) {
        a.state = 'walk';
        a.timer = 3 + Math.random() * 4;
        const freeReindeers = reindeerSpots.filter((s) => !claimedReindeers.has(s.key));
        if (freeReindeers.length > 0 && Math.random() < 0.55) {
          const spot = freeReindeers[Math.floor(Math.random() * freeReindeers.length)];
          claimedReindeers.add(spot.key);
          a.rideKey = spot.key;
          a.rideBaseY = spot.baseY;
          a.targetX = spot.approachX;
          a.targetY = spot.approachY;
          a.timer = 6 + Math.random() * 3;
        } else if (cozySpots.length > 0 && Math.random() < 0.45) {
          const spot = cozySpots[Math.floor(Math.random() * cozySpots.length)];
          a.targetX = spot.x + (Math.random() - 0.5) * 10;
          a.targetY = spot.y + (Math.random() - 0.5) * 6;
        } else {
          a.targetX = FLOOR_X_MIN + 14 + Math.random() * (FLOOR_X_MAX - FLOOR_X_MIN - 28);
          a.targetY = FLOOR_Y_MIN + 8 + Math.random() * (FLOOR_Y_MAX - FLOOR_Y_MIN - 12);
        }
      }
    }
  }

  function renderFrame(dt, { targetCtx = ctx, showOverlay = true, advance = true } = {}) {
    if (!scene || !scene.catalog) return;
    if (advance) animTime += dt;
    const tierDef = currentTierDef();
    const placements = scene.placements || [];

    drawRoomBackdrop(targetCtx, tierDef);

    for (const p of placements) {
      if (p.zone !== 'wall') continue;
      const r = cellRect('wall', p.gx, p.gy, tierDef, itemSpanX(scene.catalog, p.item_id));
      drawFurniture(targetCtx, p.item_id, r.x + r.w / 2, r.y + r.h / 2, animTime);
    }

    for (const p of placements) {
      if (p.zone === 'floor' && p.item_id === 'rug') {
        const r = cellRect('floor', p.gx, p.gy, tierDef, itemSpanX(scene.catalog, p.item_id));
        drawFurniture(targetCtx, p.item_id, r.x + r.w / 2, r.y + r.h / 2, animTime);
      }
    }

    if (showOverlay && drawOverlay) {
      drawOverlay(targetCtx, tierDef, cellRect);
    }

    if (advance) updateActors(dt, tierDef);
    const drawables = [];
    for (const p of placements) {
      if (p.zone === 'floor' && p.item_id !== 'rug') {
        const r = cellRect('floor', p.gx, p.gy, tierDef, itemSpanX(scene.catalog, p.item_id));
        drawables.push({ kind: 'furn', y: r.y + r.h / 2, cx: r.x + r.w / 2, itemId: p.item_id });
      }
    }
    for (const a of actors) {
      const sortY = (a.state === 'ride' || a.state === 'climb_up' || a.state === 'climb_down') && a.rideBaseY
        ? a.rideBaseY + 0.5
        : a.y;
      drawables.push({ kind: 'cat', y: sortY, actor: a });
    }
    drawables.sort((a, b) => a.y - b.y);

    for (const d of drawables) {
      if (d.kind === 'furn') {
        drawFurniture(targetCtx, d.itemId, d.cx, d.y, animTime);
      } else {
        const a = d.actor;
        const cat = getCat(a.catId);
        const pose = a.state === 'nap'
          ? 'sleep'
          : (a.state === 'walk' || a.state === 'climb_up' || a.state === 'climb_down')
            ? 'run'
            : 'idle';
        const fps = pose === 'run' ? 8 : pose === 'sleep' ? 1.4 : 1.8;
        const frame = Math.floor(animTime * fps) % poseFrameCount(pose);

        if (a.state !== 'ride') {
          targetCtx.fillStyle = 'rgba(43, 30, 22, 0.22)';
          const sw = pose === 'sleep' ? 14 : 12;
          targetCtx.fillRect(Math.round(a.x - sw / 2), Math.round(a.y + 1), sw, 2);
        }

        drawCat(targetCtx, {
          pose,
          frame,
          cat,
          x: a.x - SPRITE_W / 2,
          y: a.y - SPRITE_H + 3,
          flipX: a.flipX,
          outfit: a.outfit,
          friendship: a.friendship ?? null,
          auraMode: a.auraMode,
        });

        if (a.isVisitor) {
          const vx = Math.round(a.x);
          const vy = Math.round(a.y - SPRITE_H - 1);
          targetCtx.fillStyle = '#2b1e16';
          targetCtx.fillRect(vx - 3, vy - 2, 7, 2);
          targetCtx.fillRect(vx - 2, vy, 5, 1);
          targetCtx.fillRect(vx - 1, vy + 1, 3, 1);
          targetCtx.fillRect(vx, vy + 2, 1, 1);
          targetCtx.fillStyle = '#d97736';
          targetCtx.fillRect(vx - 2, vy - 1, 5, 1);
          targetCtx.fillRect(vx - 1, vy, 3, 1);
          targetCtx.fillRect(vx, vy + 1, 1, 1);
        }
      }
    }

    if (advance) {
      hearts = hearts.filter((h) => {
        h.life -= dt;
        if (h.life <= 0) return false;
        h.y -= 16 * dt;
        targetCtx.globalAlpha = Math.max(0, h.life / h.maxLife);
        targetCtx.fillStyle = '#e04f7b';
        const hx = Math.round(h.x);
        const hy = Math.round(h.y);
        targetCtx.fillRect(hx - 1, hy, 1, 1);
        targetCtx.fillRect(hx + 1, hy, 1, 1);
        targetCtx.fillRect(hx - 1, hy + 1, 3, 1);
        targetCtx.fillRect(hx, hy + 2, 1, 1);
        targetCtx.globalAlpha = 1;
        return true;
      });
    }
  }

  const frameLoop = createFrameLoop(renderFrame);

  function addHearts(x, y) {
    hearts.push({ x, y, life: 0.75, maxLife: 0.75 });
    hearts.push({ x: x + 4, y: y + 2, life: 0.65, maxLife: 0.65 });
  }

  function canvasCoords(evt) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((evt.clientX - rect.left) / rect.width) * W,
      y: ((evt.clientY - rect.top) / rect.height) * H,
    };
  }

  function hitTestGrid(pt) {
    const tierDef = currentTierDef();
    if (pt.x < FLOOR_X_MIN || pt.x >= FLOOR_X_MAX) return null;
    if (pt.y >= WALL_Y_MIN && pt.y < WALL_Y_MAX) {
      const gx = Math.floor(((pt.x - FLOOR_X_MIN) / (FLOOR_X_MAX - FLOOR_X_MIN)) * tierDef.wall_slots);
      if (gx >= 0 && gx < tierDef.wall_slots) return { zone: 'wall', gx, gy: 0 };
    }
    if (pt.y >= FLOOR_Y_MIN && pt.y < FLOOR_Y_MAX) {
      const gx = Math.floor(((pt.x - FLOOR_X_MIN) / (FLOOR_X_MAX - FLOOR_X_MIN)) * tierDef.floor_cols);
      const gy = Math.floor(((pt.y - FLOOR_Y_MIN) / (FLOOR_Y_MAX - FLOOR_Y_MIN)) * tierDef.floor_rows);
      if (gx >= 0 && gx < tierDef.floor_cols && gy >= 0 && gy < tierDef.floor_rows) {
        return { zone: 'floor', gx, gy };
      }
    }
    return null;
  }

  canvas.addEventListener?.('click', (evt) => {
    if (!scene || !scene.catalog) return;
    const pt = canvasCoords(evt);
    if (onClick && onClick(pt)) return;
    for (const a of actors) {
      if (Math.hypot(pt.x - a.x, pt.y - (a.y - 4)) <= 14) {
        addHearts(a.x, a.y - 12);
        break;
      }
    }
  });

  function setScene(nextScene) {
    scene = nextScene;
    syncActors();
  }

  return {
    setScene,
    start: frameLoop.start,
    stop: frameLoop.stop,
    renderFrame,
    getActors: () => actors,
    canvasCoords,
    hitTestGrid,
  };
}

export function createHouseController({ onProfileRefresh }) {
  const rootEl = document.getElementById('house-root');
  const errorEl = document.getElementById('house-error');
  const canvas = document.getElementById('house-canvas');

  const tierNameEl = document.getElementById('house-tier-name');
  const tierMetaEl = document.getElementById('house-tier-meta');
  const shareToggleBtn = document.getElementById('btn-house-share');
  const shareBarEl = document.getElementById('house-share-bar');
  const copyPngBtn = document.getElementById('btn-house-copy-png');
  const downloadPngBtn = document.getElementById('btn-house-download-png');
  const shareMsgEl = document.getElementById('house-share-msg');
  const upgradeBtn = document.getElementById('btn-house-upgrade');
  const editToggleBtn = document.getElementById('btn-house-edit');
  const editHintEl = document.getElementById('house-edit-hint');

  const subTabBtns = Array.from(document.querySelectorAll('[data-house-tab]'));
  const catsPanelEl = document.getElementById('house-panel-cats');
  const decorPanelEl = document.getElementById('house-panel-decor');
  const shopPanelEl = document.getElementById('house-panel-shop');

  const houseCatsGridEl = document.getElementById('house-cats-grid');
  const decorTrayEl = document.getElementById('house-decor-tray');
  const eventDecorBlockEl = document.getElementById('house-event-decor-block');
  const eventDecorBadgeEl = document.getElementById('house-event-decor-badge');
  const eventDecorTrayEl = document.getElementById('house-event-decor-tray');
  const wallThemeRowEl = document.getElementById('house-wall-themes');
  const floorThemeRowEl = document.getElementById('house-floor-themes');
  const shopGridEl = document.getElementById('house-shop-grid');
  const shopWallsEl = document.getElementById('house-shop-walls');
  const shopFloorsEl = document.getElementById('house-shop-floors');
  const eventShopBlockEl = document.getElementById('house-event-shop-block');
  const eventShopBadgeEl = document.getElementById('house-event-shop-badge');
  const eventShopGridEl = document.getElementById('house-event-shop-grid');

  let catalog = null;
  let profile = null;
  let active = false;
  let editMode = false;
  let subTab = 'cats';
  let selectedItemId = null;
  let hoverCell = null; // { zone, gx, gy }

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  }

  function currentTierDef() {
    if (!catalog || !profile) return { tier: 0, name: 'Cozy Studio', capacity: 4, floor_cols: 6, floor_rows: 3, wall_slots: 4, cost: 0 };
    return catalog.house_tiers.find((t) => t.tier === profile.house_tier) ?? catalog.house_tiers[0];
  }

  function canPlaceAt(def, cell, tierDef) {
    if (!def || !cell || def.zone !== cell.zone) return false;
    const span = Math.max(1, def.span_x || 1);
    const cols = cell.zone === 'wall' ? tierDef.wall_slots : tierDef.floor_cols;
    if (cell.gx + span > cols) return false;
    for (let dx = 0; dx < span; dx++) {
      const check = { zone: cell.zone, gx: cell.gx + dx, gy: cell.gy };
      if ((profile?.placements || []).some((p) => placementCoversCell(p, check, catalog))) {
        return false;
      }
    }
    return true;
  }

  function drawEditOverlay(targetCtx, tierDef, cellRect) {
    if (!editMode || !catalog) return;
    const selDef = selectedItemId ? catalog.decor_items.find((d) => d.id === selectedItemId) : null;
    const hoveredPlacement = hoverCell
      ? (profile?.placements || []).find((p) => placementCoversCell(p, hoverCell, catalog))
      : null;
    const hoverValid = hoveredPlacement
      ? true
      : (hoverCell && selDef ? canPlaceAt(selDef, hoverCell, tierDef) : true);

    const isHoverHighlight = (zone, gx, gy) => {
      if (!hoverCell || hoverCell.zone !== zone || hoverCell.gy !== gy) return false;
      if (hoveredPlacement) return placementCoversCell(hoveredPlacement, { zone, gx, gy }, catalog);
      const span = selDef && selDef.zone === zone ? Math.max(1, selDef.span_x || 1) : 1;
      return gx >= hoverCell.gx && gx < hoverCell.gx + span;
    };

    const drawGrid = (zone, cols, rows) => {
      for (let gy = 0; gy < rows; gy++) {
        for (let gx = 0; gx < cols; gx++) {
          const r = cellRect(zone, gx, gy, tierDef);
          const isHover = isHoverHighlight(zone, gx, gy);
          const matchZone = !selDef || selDef.zone === zone;
          targetCtx.strokeStyle = isHover
            ? (hoverValid ? '#d97736' : '#c84b31')
            : matchZone
              ? 'rgba(74, 55, 40, 0.35)'
              : 'rgba(74, 55, 40, 0.12)';
          targetCtx.lineWidth = 1;
          targetCtx.strokeRect(Math.round(r.x) + 1.5, Math.round(r.y) + 1.5, Math.round(r.w) - 3, Math.round(r.h) - 3);
          if (isHover) {
            targetCtx.fillStyle = hoverValid ? 'rgba(217, 119, 54, 0.18)' : 'rgba(200, 75, 49, 0.24)';
            targetCtx.fillRect(Math.round(r.x) + 2, Math.round(r.y) + 2, Math.round(r.w) - 4, Math.round(r.h) - 4);
          }
        }
      }
    };
    drawGrid('wall', tierDef.wall_slots, 1);
    drawGrid('floor', tierDef.floor_cols, tierDef.floor_rows);
  }

  function handleCanvasClick(pt) {
    if (!editMode || !profile || !catalog) return false;
    const cell = stage.hitTestGrid(pt);
    if (!cell) return true;

    const existingIdx = profile.placements.findIndex((p) => placementCoversCell(p, cell, catalog));
    if (existingIdx !== -1) {
      const next = profile.placements.filter((_, i) => i !== existingIdx);
      saveLayout(profile.wall_theme, profile.floor_theme, next);
      return true;
    }

    if (!selectedItemId) {
      showError('Select an owned furniture item below, then click an empty highlighted spot.');
      return true;
    }
    const def = catalog.decor_items.find((d) => d.id === selectedItemId);
    if (!def || def.zone !== cell.zone) {
      showError(`${def ? def.name : 'That item'} goes on the ${def ? def.zone : ''} zone.`);
      return true;
    }
    const span = Math.max(1, def.span_x || 1);
    if (!canPlaceAt(def, cell, currentTierDef())) {
      showError(`${def.name} needs ${span} open squares side by side.`);
      return true;
    }
    const owned = profile.owned_decor[selectedItemId] || 0;
    const placed = profile.placements.filter((p) => p.item_id === selectedItemId).length;
    if (placed >= owned) {
      showError(`All owned ${def.name} items are already placed — buy another in Shop or click one to pick it up.`);
      return true;
    }

    const next = [...profile.placements, { item_id: selectedItemId, zone: cell.zone, gx: cell.gx, gy: cell.gy }];
    saveLayout(profile.wall_theme, profile.floor_theme, next);
    return true;
  }

  const stage = createHouseStage(canvas, { drawOverlay: drawEditOverlay, onClick: handleCanvasClick });

  function syncScene() {
    if (!catalog || !profile) {
      stage.setScene(null);
      return;
    }
    stage.setScene({
      catalog,
      house_tier: profile.house_tier,
      wall_theme: profile.wall_theme,
      floor_theme: profile.floor_theme,
      placements: profile.placements,
      cats: profile.cats
        .filter((c) => c.in_house)
        .map((c) => ({
          key: c.cat_id,
          catId: c.cat_id,
          outfit: { hat_id: c.hat_id || null, necklace_id: c.necklace_id || null },
          friendship: (c.runs || 0) >= 100 || (c.friendship_bonus_pct || 0) >= 1,
          auraMode: c.aura_mode ?? null,
          isVisitor: false,
        })),
    });
  }

  function buildHouseSnapshotCanvas() {
    const raw = document.createElement('canvas');
    raw.width = W;
    raw.height = H;
    const rctx = raw.getContext('2d');
    rctx.imageSmoothingEnabled = false;
    stage.renderFrame(0, { targetCtx: rctx, showOverlay: false, advance: false });

    const scale = 4;
    const footerH = 64;
    const out = document.createElement('canvas');
    out.width = W * scale;
    out.height = H * scale + footerH;
    const octx = out.getContext('2d');
    octx.imageSmoothingEnabled = false;
    octx.drawImage(raw, 0, 0, W * scale, H * scale);

    // Crisp cozy postcard footer strip
    const fy = H * scale;
    octx.fillStyle = '#fffaf2';
    octx.fillRect(0, fy, out.width, footerH);
    octx.fillStyle = '#4a3728';
    octx.fillRect(0, fy, out.width, 4);

    const tierDef = currentTierDef();
    const catCount = stage.getActors().length;
    const nick = profile?.nickname || 'Neko';
    octx.textBaseline = 'middle';
    octx.font = '700 24px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    octx.fillStyle = '#2b1e16';
    octx.textAlign = 'left';
    octx.fillText(`=^._.^=  ${nick}'s ${tierDef.name} · ${catCount} cat${catCount === 1 ? '' : 's'}`, 28, fy + footerH / 2 + 2);

    octx.fillStyle = '#d97736';
    octx.textAlign = 'right';
    octx.fillText('neko type', out.width - 28, fy + footerH / 2 + 2);
    return out;
  }

  function snapshotBlobPromise() {
    const snap = buildHouseSnapshotCanvas();
    return new Promise((resolve, reject) => {
      snap.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not export PNG.'))), 'image/png');
    });
  }

  let houseBusy = false;

  async function saveLayout(wallTheme, floorTheme, placements) {
    if (houseBusy) return;
    houseBusy = true;
    showError('');
    try {
      const { res, data } = await fetchJson('/api/house/layout', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          wall_theme: wallTheme,
          floor_theme: floorTheme,
          placements,
        }),
      });
      if (!res.ok) throw new Error(data.error || 'could not save layout');
      await onProfileRefresh();
    } catch (err) {
      showError(err.message);
    } finally {
      houseBusy = false;
    }
  }

  canvas.addEventListener('mousemove', (evt) => {
    if (!editMode || !profile) {
      hoverCell = null;
      return;
    }
    hoverCell = stage.hitTestGrid(stage.canvasCoords(evt));
  });

  canvas.addEventListener('mouseleave', () => { hoverCell = null; });

  function renderUI() {
    if (!catalog || !profile) return;
    const tierDef = currentTierDef();
    const inHouseCount = profile.cats.filter((c) => c.in_house).length;

    tierNameEl.textContent = tierDef.name;
    tierMetaEl.textContent = `${inHouseCount}/${tierDef.capacity} cats · +${profile.house_bonus_pct}% typing pts bonus`;

    const nextTier = catalog.house_tiers.find((t) => t.tier === tierDef.tier + 1);
    if (nextTier) {
      upgradeBtn.hidden = false;
      upgradeBtn.textContent = `upgrade → ${nextTier.name} (${nextTier.capacity} cats · ${nextTier.cost} pts)`;
      upgradeBtn.disabled = profile.points < nextTier.cost;
    } else {
      upgradeBtn.hidden = true;
    }

    editToggleBtn.classList.toggle('active', editMode);
    if (editMode) editToggleBtn.textContent = '✓ done decorating';
    else editToggleBtn.replaceChildren(createIcon('pencil', { inline: true }), 'decorate');
    editHintEl.hidden = !editMode;
    canvas.classList.toggle('is-editing', editMode);

    for (const btn of subTabBtns) {
      const on = btn.dataset.houseTab === subTab;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    catsPanelEl.hidden = subTab !== 'cats';
    decorPanelEl.hidden = subTab !== 'decor';
    shopPanelEl.hidden = subTab !== 'shop';

    if (subTab === 'cats') renderCatsPanel(tierDef);
    else if (subTab === 'decor') renderDecorPanel();
    else renderShopPanel();
  }

  function renderCatsPanel(tierDef) {
    houseCatsGridEl.replaceChildren();
    const inHouseIds = new Set(profile.cats.filter((c) => c.in_house).map((c) => c.cat_id));
    const isFull = inHouseIds.size >= tierDef.capacity;
    const sorted = [...profile.cats].sort((a, b) => compareCatsByRarity(getCat(a.cat_id), getCat(b.cat_id)));

    for (const owned of sorted) {
      const cat = getCat(owned.cat_id);
      const isIn = inHouseIds.has(owned.cat_id);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `dex-card house-cat-card rarity-${cat.rarity}${isIn ? ' is-in-house' : ''}`;
      card.disabled = !isIn && isFull;
      card.setAttribute('aria-pressed', String(isIn));

      const top = document.createElement('div');
      top.className = 'dex-card-top';
      const rar = document.createElement('span');
      rar.className = `rarity-pill rarity-${cat.rarity}`;
      rar.textContent = cat.rarity;
      top.appendChild(rar);
      if (isIn) {
        const badge = document.createElement('span');
        badge.className = 'tag tag-host';
        badge.textContent = 'inside';
        top.appendChild(badge);
      }

      const cv = document.createElement('canvas');
      cv.className = 'cat-preview-canvas';
      renderCatPreview(cv, cat, { hat_id: owned.hat_id, necklace_id: owned.necklace_id });

      const name = document.createElement('span');
      name.className = 'dex-name';
      name.textContent = cat.name;

      const sub = document.createElement('span');
      sub.className = 'dex-sub';
      const friendPct = owned.friendship_bonus_pct || 0;
      const totalBonus = cat.house_bonus_pct + friendPct;
      if (friendPct > 0) {
        sub.replaceChildren(`+${totalBonus}% house (+${friendPct}%`, createIcon('heart', { inline: true }), ')');
      } else {
        sub.textContent = `+${totalBonus}% house`;
      }

      const pill = document.createElement('span');
      pill.className = `house-cat-action ${isIn ? 'btn-dex-equipped' : 'btn-dex-equip'}`;
      pill.textContent = isIn ? 'remove' : (isFull ? 'full' : 'place');

      card.addEventListener('click', async () => {
        if (houseBusy || !profile) return;
        houseBusy = true;
        showError('');
        const currentInHouse = new Set(profile.cats.filter((c) => c.in_house).map((c) => c.cat_id));
        if (currentInHouse.has(owned.cat_id)) currentInHouse.delete(owned.cat_id);
        else currentInHouse.add(owned.cat_id);
        try {
          const { res, data } = await fetchJson('/api/house/cats', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ cat_ids: Array.from(currentInHouse) }),
          });
          if (!res.ok) throw new Error(data.error || 'failed');
          await onProfileRefresh();
        } catch (err) {
          showError(err.message);
        } finally {
          houseBusy = false;
        }
      });

      card.append(top, cv, name, sub, pill);
      houseCatsGridEl.appendChild(card);
    }
  }

  function activeEventsMap() {
    return new Map((catalog?.events || []).filter((e) => e.active).map((e) => [e.id, e]));
  }

  function syncSelectedDecorChips() {
    for (const tray of [decorTrayEl, eventDecorTrayEl]) {
      if (!tray) continue;
      for (const chip of tray.children) {
        const isSel = chip.dataset.decorId === selectedItemId;
        chip.classList.toggle('selected', isSel);
        const pill = chip.querySelector?.('.house-decor-action');
        if (pill) {
          pill.className = `house-decor-action ${isSel ? 'btn-dex-equipped' : 'btn-dex-equip'}`;
          pill.textContent = isSel ? 'placing…' : (chip.dataset.decorFree === '0' ? 'all placed' : 'place');
        }
      }
    }
  }

  function buildDecorChip(def, owned) {
    const placed = profile.placements.filter((p) => p.item_id === def.id).length;
    const left = Math.max(0, owned - placed);
    const spanTag = (def.span_x || 1) > 1 ? ` · ${def.span_x} sq` : '';
    const isSel = selectedItemId === def.id;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `shop-card decor-chip${def.event_id ? ' shop-card-event' : ''}${isSel ? ' selected' : ''}`;
    const title = document.createElement('strong');
    title.className = 'dex-name';
    title.textContent = def.name;
    const meta = document.createElement('small');
    meta.className = 'dex-sub';
    meta.textContent = `${def.zone}${spanTag} · ${left}/${owned} free`;
    const pill = document.createElement('span');
    pill.className = `house-decor-action ${isSel ? 'btn-dex-equipped' : 'btn-dex-equip'}`;
    pill.textContent = isSel ? 'placing…' : (left === 0 ? 'all placed' : 'place');
    btn.append(createDecorPreview(def.id, 'decor-preview-canvas'), title, meta, pill);
    btn.dataset.decorId = def.id;
    btn.dataset.decorFree = String(left);
    btn.addEventListener('click', () => {
      selectedItemId = selectedItemId === def.id ? null : def.id;
      if (selectedItemId && !editMode) {
        editMode = true;
        editToggleBtn.classList.add('active');
        editToggleBtn.textContent = '✓ done decorating';
        editHintEl.hidden = false;
        canvas.classList.add('is-editing');
      }
      syncSelectedDecorChips();
    });
    return btn;
  }

  function renderDecorPanel() {
    decorTrayEl.replaceChildren();
    eventDecorTrayEl?.replaceChildren();
    let anyRegularOwned = false;
    let anyEventOwned = false;
    const activeEvents = activeEventsMap();
    const hasActiveEventDecor = catalog.decor_items.some((d) => d.event_id && activeEvents.has(d.event_id));

    for (const def of catalog.decor_items) {
      const owned = profile.owned_decor[def.id] || 0;
      if (owned <= 0) continue;
      const chip = buildDecorChip(def, owned);
      if (def.event_id && eventDecorTrayEl) {
        anyEventOwned = true;
        eventDecorTrayEl.appendChild(chip);
      } else {
        anyRegularOwned = true;
        decorTrayEl.appendChild(chip);
      }
    }
    if (!anyRegularOwned) {
      decorTrayEl.innerHTML = '<span class="room-status shop-grid-empty">Buy furniture in the Shop tab to decorate!</span>';
    }
    if (eventDecorBlockEl && eventDecorTrayEl) {
      const showEventBlock = anyEventOwned || hasActiveEventDecor;
      eventDecorBlockEl.hidden = !showEventBlock;
      if (eventDecorBadgeEl) {
        const activeEv = catalog.decor_items
          .map((d) => (d.event_id ? activeEvents.get(d.event_id) : null))
          .find(Boolean);
        eventDecorBadgeEl.textContent = activeEv?.season_label || '';
        eventDecorBadgeEl.hidden = !activeEv;
      }
      if (showEventBlock && !anyEventOwned) {
        eventDecorTrayEl.innerHTML = '<span class="room-status shop-grid-empty">Buy seasonal event decor in the Decor Shop!</span>';
      }
    }

    // Owned Wall & Floor themes only (unowned themes are purchased in Decor Shop)
    const renderThemes = (el, list, ownedArr, activeId, kind) => {
      el.replaceChildren();
      for (const th of list) {
        if (!ownedArr.includes(th.id)) continue;
        const isAct = activeId === th.id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `shop-card theme-chip${th.event_id ? ' shop-card-event' : ''}${isAct ? ' selected' : ''}`;
        const sw = createThemeSwatch(kind, th, 'theme-swatch', 24, 18);
        const name = document.createElement('span');
        name.className = 'dex-name';
        name.textContent = th.name;
        const meta = document.createElement('span');
        meta.className = 'dex-sub';
        meta.textContent = isAct ? 'currently applied' : 'owned';
        const pill = document.createElement('span');
        pill.className = `house-decor-action ${isAct ? 'btn-dex-equipped' : 'btn-dex-equip'}`;
        pill.textContent = isAct ? 'active' : 'apply';
        btn.append(sw, name, meta, pill);
        btn.addEventListener('click', async () => {
          showError('');
          const wall = kind === 'wall' ? th.id : profile.wall_theme;
          const floor = kind === 'floor' ? th.id : profile.floor_theme;
          await saveLayout(wall, floor, profile.placements);
        });
        el.appendChild(btn);
      }
    };
    renderThemes(wallThemeRowEl, catalog.wall_themes, profile.owned_walls, profile.wall_theme, 'wall');
    renderThemes(floorThemeRowEl, catalog.floor_themes, profile.owned_floors, profile.floor_theme, 'floor');
  }

  async function buyItem(kind, id) {
    if (houseBusy) return;
    houseBusy = true;
    showError('');
    try {
      const { res, data } = await fetchJson('/api/house/buy-decor', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, id }),
      });
      if (!res.ok) throw new Error(data.error || 'purchase failed');
      await onProfileRefresh();
    } catch (err) {
      showError(err.message);
    } finally {
      houseBusy = false;
    }
  }

  function buildShopCard(def, isEvent) {
    const owned = profile.owned_decor[def.id] || 0;
    const spanTag = (def.span_x || 1) > 1 ? ` · ${def.span_x} sq` : '';
    const card = document.createElement('div');
    card.className = isEvent ? 'shop-card shop-card-event' : 'shop-card';

    const cv = createDecorPreview(def.id, 'shop-preview-canvas');

    const name = document.createElement('span');
    name.className = 'dex-name';
    name.textContent = def.name;

    const meta = document.createElement('span');
    meta.className = 'dex-sub';
    meta.textContent = `${def.zone}${spanTag} · owned ${owned}`;

    const buyBtn = document.createElement('button');
    buyBtn.type = 'button';
    buyBtn.className = 'btn-dex-equip';
    buyBtn.textContent = `buy · ${def.cost} pts`;
    buyBtn.disabled = profile.points < def.cost;
    buyBtn.addEventListener('click', () => buyItem('item', def.id));

    card.append(cv, name, meta, buyBtn);
    return card;
  }

  function buildShopThemeCard(th, kind, isEvent = false) {
    const ownedArr = kind === 'wall' ? profile.owned_walls : profile.owned_floors;
    const isOwned = ownedArr.includes(th.id);
    const card = document.createElement('div');
    card.className = isEvent ? 'shop-card shop-card-event' : 'shop-card';

    const sw = createThemeSwatch(kind, th, 'shop-preview-canvas', 36, 26);

    const name = document.createElement('span');
    name.className = 'dex-name';
    name.textContent = th.name;

    const meta = document.createElement('span');
    meta.className = 'dex-sub';
    const label = kind === 'wall' ? 'wallpaper' : 'flooring';
    meta.textContent = isOwned ? `${label} · owned` : (isEvent ? `${label} · event` : label);

    const buyBtn = document.createElement('button');
    buyBtn.type = 'button';
    buyBtn.className = isOwned ? 'btn-dex-equipped' : 'btn-dex-equip';
    buyBtn.textContent = isOwned ? 'owned' : `buy · ${th.cost} pts`;
    buyBtn.disabled = isOwned || profile.points < th.cost;
    buyBtn.addEventListener('click', () => buyItem(kind, th.id));

    card.append(sw, name, meta, buyBtn);
    return card;
  }

  function renderShopPanel() {
    shopGridEl.replaceChildren();
    shopWallsEl?.replaceChildren();
    shopFloorsEl?.replaceChildren();
    eventShopGridEl?.replaceChildren();
    const activeEvents = activeEventsMap();
    let eventLabel = '';
    let eventCount = 0;

    for (const def of catalog.decor_items) {
      if (def.event_id) {
        const ev = activeEvents.get(def.event_id);
        if (!ev || !eventShopGridEl) continue;
        if (!eventLabel) eventLabel = ev.season_label || ev.title || '';
        eventCount += 1;
        eventShopGridEl.appendChild(buildShopCard(def, true));
      } else {
        shopGridEl.appendChild(buildShopCard(def, false));
      }
    }

    for (const [kind, list, targetEl] of [
      ['wall', catalog.wall_themes || [], shopWallsEl],
      ['floor', catalog.floor_themes || [], shopFloorsEl],
    ]) {
      for (const th of list) {
        if (th.event_id) {
          const ev = activeEvents.get(th.event_id);
          if (!ev || !eventShopGridEl) continue;
          if (!eventLabel) eventLabel = ev.season_label || ev.title || '';
          eventCount += 1;
          eventShopGridEl.appendChild(buildShopThemeCard(th, kind, true));
        } else if ((th.cost || 0) > 0 && targetEl) {
          targetEl.appendChild(buildShopThemeCard(th, kind, false));
        }
      }
    }

    if (eventShopBlockEl) {
      eventShopBlockEl.hidden = eventCount === 0;
      if (eventShopBadgeEl) {
        eventShopBadgeEl.textContent = eventLabel;
        eventShopBadgeEl.hidden = !eventLabel;
      }
    }
  }

  upgradeBtn.addEventListener('click', async () => {
    if (houseBusy) return;
    houseBusy = true;
    upgradeBtn.disabled = true;
    showError('');
    try {
      const { res, data } = await fetchJson('/api/house/upgrade', { method: 'POST' });
      if (!res.ok) throw new Error(data.error || 'upgrade failed');
      await onProfileRefresh();
    } catch (err) {
      showError(err.message);
    } finally {
      houseBusy = false;
      if (active) renderUI();
    }
  });

  shareToggleBtn.addEventListener('click', () => {
    const nextOpen = shareBarEl.hidden;
    shareBarEl.hidden = !nextOpen;
    shareToggleBtn.classList.toggle('active', nextOpen);
    shareMsgEl.textContent = '';
  });

  copyPngBtn.addEventListener('click', async () => {
    if (!catalog || !profile) return;
    shareMsgEl.textContent = '';
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
      shareMsgEl.textContent = 'Clipboard image copy requires localhost or HTTPS — use download png instead.';
      return;
    }
    try {
      const blobPromise = snapshotBlobPromise();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]);
      copyPngBtn.textContent = 'copied!';
      shareMsgEl.textContent = 'Copied crisp house PNG to clipboard!';
      setTimeout(() => { copyPngBtn.textContent = 'copy image'; }, 1500);
    } catch {
      shareMsgEl.textContent = 'Could not copy image to clipboard — use download png instead.';
    }
  });

  downloadPngBtn.addEventListener('click', async () => {
    if (!catalog || !profile) return;
    shareMsgEl.textContent = '';
    try {
      const blob = await snapshotBlobPromise();
      const slug = (profile.nickname || 'neko').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'neko';
      const filename = `neko-house-${slug}.png`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      shareMsgEl.textContent = `Downloaded ${filename}!`;
    } catch (err) {
      shareMsgEl.textContent = err.message || 'PNG download failed.';
    }
  });

  editToggleBtn.addEventListener('click', () => {
    editMode = !editMode;
    if (editMode) subTab = 'decor';
    renderUI();
  });

  for (const btn of subTabBtns) {
    btn.addEventListener('click', () => {
      subTab = btn.dataset.houseTab;
      renderUI();
    });
  }

  let lastPlayerId = '';

  function setData(catData, profData) {
    const nextPlayerId = profData?.player_id || '';
    if (lastPlayerId && nextPlayerId !== lastPlayerId) {
      selectedItemId = null;
      editMode = false;
    }
    lastPlayerId = nextPlayerId;
    catalog = catData;
    profile = profData;
    syncScene();
    if (active) renderUI();
  }

  function show() {
    active = true;
    rootEl.hidden = false;
    showError('');
    syncScene();
    renderUI();
    stage.start();
  }

  function hide() {
    active = false;
    editMode = false;
    shareBarEl.hidden = true;
    shareToggleBtn.classList.remove('active');
    rootEl.hidden = true;
    stage.stop();
  }

  return { setData, show, hide };
}
