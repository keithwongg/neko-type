import { createIcon } from './icons.js';

// Mirrors BADGES in src/catalog.rs (parity checked by tests/badges-maps-polish.test.mjs).
export const BADGES = [
  {
    id: 'cat_master',
    name: 'Cat Master',
    description: 'Collect all non-event cats',
    icon: 'paw',
  },
  {
    id: 'architect',
    name: 'Architect',
    description: 'Own every decor, wall, floor & max house',
    icon: 'house',
  },
  {
    id: 'completionist',
    name: 'Completionist',
    description: 'Cat Master, Architect & all shop accessories',
    icon: 'crown',
  },
  {
    id: 'big_spender',
    name: 'Big Spender',
    description: 'Spend 100,000 Neko Points',
    icon: 'gem',
  },
];

const BADGE_BY_ID = new Map(BADGES.map((b) => [b.id, b]));

export function getBadge(id) {
  return typeof id === 'string' ? (BADGE_BY_ID.get(id) || null) : null;
}

export function createBadgeMedallion(badgeId, extraClass = '') {
  const badge = getBadge(badgeId);
  if (!badge) return null;
  const el = document.createElement('span');
  el.className = extraClass
    ? `badge-medallion badge-${badge.id} ${extraClass}`
    : `badge-medallion badge-${badge.id}`;
  el.setAttribute('aria-hidden', 'true');
  el.appendChild(createIcon(badge.icon));
  return el;
}

export function createBadgePill(badgeId, { showLabel = false } = {}) {
  const badge = getBadge(badgeId);
  if (!badge) return null;
  const el = document.createElement('span');
  el.title = `${badge.name} — ${badge.description}`;
  if (showLabel) {
    el.className = `badge-pill badge-${badge.id} has-label`;
    el.append(createBadgeMedallion(badge.id), badge.name);
  } else {
    el.className = `badge-pill badge-${badge.id} badge-medallion`;
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', `${badge.name} badge`);
    el.appendChild(createIcon(badge.icon));
  }
  return el;
}
