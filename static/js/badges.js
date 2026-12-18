// Mirrors BADGES in src/catalog.rs (parity checked by tests/badges-maps-polish.test.mjs).
export const BADGES = [
  {
    id: 'cat_master',
    name: 'Cat Master',
    description: 'Collect all non-event cats',
    icon: '🐾',
  },
  {
    id: 'architect',
    name: 'Architect',
    description: 'Own every decor, wall, floor & max house',
    icon: '🏠',
  },
  {
    id: 'completionist',
    name: 'Completionist',
    description: 'Cat Master, Architect & all shop accessories',
    icon: '👑',
  },
  {
    id: 'big_spender',
    name: 'Big Spender',
    description: 'Spend 100,000 Neko Points',
    icon: '💎',
  },
];

const BADGE_BY_ID = new Map(BADGES.map((b) => [b.id, b]));

export function getBadge(id) {
  return typeof id === 'string' ? (BADGE_BY_ID.get(id) || null) : null;
}

export function createBadgePill(badgeId, { showLabel = false } = {}) {
  const badge = getBadge(badgeId);
  if (!badge) return null;
  const el = document.createElement('span');
  el.className = `badge-pill badge-${badge.id}${showLabel ? ' has-label' : ''}`;
  el.title = `${badge.name} — ${badge.description}`;
  if (showLabel) {
    el.textContent = `${badge.icon} ${badge.name}`;
  } else {
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', `${badge.name} badge`);
    el.textContent = badge.icon;
  }
  return el;
}
