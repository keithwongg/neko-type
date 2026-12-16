import { getCat, renderCatPreview, renderCatSilhouette } from './cat-sprites.js';

export function createGachaController({ onProfileRefresh, onEquipCat }) {
  const rootEl = document.getElementById('gacha-root');
  const errorEl = document.getElementById('gacha-error');

  // Daily streak + sync strip
  const streakCountEl = document.getElementById('gacha-streak-count');
  const streakSubEl = document.getElementById('gacha-streak-sub');
  const openSyncBtn = document.getElementById('btn-open-sync');
  const syncPanelEl = document.getElementById('sync-panel');
  const syncedRowEl = document.getElementById('gacha-synced-row');
  const syncedBadgeEl = document.getElementById('gacha-synced-badge');
  const logoutBtn = document.getElementById('btn-gacha-logout');
  const genSyncBtn = document.getElementById('btn-gen-sync');
  const syncCodeDisplayEl = document.getElementById('sync-code-display');
  const copySyncBtn = document.getElementById('btn-copy-sync');
  const linkRowEl = document.getElementById('gacha-link-row');
  const linkInputEl = document.getElementById('sync-link-input');
  const linkBtn = document.getElementById('btn-link-sync');
  const syncMsgEl = document.getElementById('sync-msg');

  // Gacha machine
  const machineEl = document.getElementById('gacha-machine');
  const pull1Btn = document.getElementById('btn-pull-1');
  const pull5Btn = document.getElementById('btn-pull-5');
  const revealEl = document.getElementById('gacha-reveal');

  // Cat Dex
  const dexCountEl = document.getElementById('dex-count');
  const dexGridEl = document.getElementById('cat-dex-grid');

  let catalog = null;
  let profile = null;
  let rolling = false;

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  }

  function nextDailyBonus(streakDays) {
    return Math.min(150, 30 + streakDays * 15);
  }

  function render() {
    if (!catalog || !profile) return;

    // Daily streak bar & sync status
    const synced = Boolean(profile.is_synced);
    const devCount = profile.linked_devices || 1;
    openSyncBtn.textContent = synced ? '✓ synced' : 'sync device';
    syncedRowEl.hidden = !synced;
    syncedBadgeEl.textContent = `✓ synced · ${devCount} device${devCount === 1 ? '' : 's'}`;
    linkRowEl.hidden = synced;
    genSyncBtn.textContent = synced ? 'new sync code' : 'generate sync code';

    streakCountEl.textContent = `🔥 ${profile.streak_days}d streak · best ${profile.best_streak}d`;
    if (profile.daily_claimed_today) {
      streakSubEl.textContent = `✓ Today's daily check-in claimed · come back tomorrow for +${nextDailyBonus(profile.streak_days)} bonus pts!`;
    } else {
      const nextBonus = nextDailyBonus(profile.streak_days);
      streakSubEl.textContent = `Complete 1 typing test today (Solo or Battle) for +${nextBonus} bonus Neko Points!`;
    }

    // Pull buttons
    const c1 = catalog.gacha.cost_single;
    const c5 = catalog.gacha.cost_five;
    pull1Btn.textContent = `roll 1× (${c1} pts)`;
    pull5Btn.textContent = `roll 5× (${c5} pts · rare+ guaranteed)`;
    pull1Btn.disabled = rolling || profile.points < c1;
    pull5Btn.disabled = rolling || profile.points < c5;

    // Cat Discovery Dex
    const ownedMap = new Map(profile.cats.map((c) => [c.cat_id, c]));
    dexCountEl.textContent = `${ownedMap.size} / ${catalog.cats.length} discovered`;
    dexGridEl.replaceChildren();

    for (const cat of catalog.cats) {
      const owned = ownedMap.get(cat.id);
      const card = document.createElement('div');
      card.className = `dex-card rarity-${cat.rarity}${owned ? '' : ' is-locked'}${profile.active_cat_id === cat.id ? ' is-equipped' : ''}`;

      const top = document.createElement('div');
      top.className = 'dex-card-top';
      const rar = document.createElement('span');
      rar.className = `rarity-pill rarity-${cat.rarity}`;
      rar.textContent = cat.rarity;
      top.appendChild(rar);
      if (owned && owned.in_house) {
        const home = document.createElement('span');
        home.className = 'tag tag-host';
        home.textContent = 'house';
        top.appendChild(home);
      }

      const cv = document.createElement('canvas');
      cv.className = 'cat-preview-canvas';
      if (owned) renderCatPreview(cv, cat);
      else renderCatSilhouette(cv);

      const name = document.createElement('span');
      name.className = 'dex-name';
      name.textContent = owned ? cat.name : '???';

      const sub = document.createElement('span');
      sub.className = 'dex-sub';
      sub.textContent = owned
        ? `+${cat.house_bonus_pct}% house · ×${owned.count}`
        : `+${cat.house_bonus_pct}% house`;

      card.append(top, cv, name, sub);

      if (owned) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isActive = profile.active_cat_id === cat.id;
        btn.className = isActive ? 'btn-dex-equipped' : 'btn-dex-equip';
        btn.textContent = isActive ? 'equipped' : 'equip';
        btn.disabled = isActive;
        btn.addEventListener('click', () => onEquipCat(cat.id));
        card.appendChild(btn);
      }

      dexGridEl.appendChild(card);
    }
  }

  async function doPull(count) {
    if (rolling) return;
    rolling = true;
    showError('');
    revealEl.hidden = true;
    machineEl.classList.add('shaking');
    render();

    try {
      const [res] = await Promise.all([
        fetch('/api/gacha/pull', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ count }),
        }),
        new Promise((r) => setTimeout(r, 480)),
      ]);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'pull failed');

      await onProfileRefresh();
      renderReveal(data);
    } catch (err) {
      showError(err.message || 'Gacha pull failed.');
    } finally {
      machineEl.classList.remove('shaking');
      rolling = false;
      render();
    }
  }

  function renderReveal(data) {
    revealEl.replaceChildren();
    for (const item of data.pulls) {
      const cat = getCat(item.cat_id);
      const card = document.createElement('div');
      card.className = `reveal-card rarity-${item.rarity}`;

      const badge = document.createElement('span');
      badge.className = item.is_new ? 'tag tag-you' : 'tag tag-bot';
      badge.textContent = item.is_new ? 'NEW!' : `DUPE +${item.refund_points}`;

      const cv = document.createElement('canvas');
      cv.className = 'cat-preview-canvas';
      renderCatPreview(cv, cat);

      const nm = document.createElement('span');
      nm.className = 'dex-name';
      nm.textContent = cat.name;

      const rar = document.createElement('span');
      rar.className = `rarity-pill rarity-${item.rarity}`;
      rar.textContent = item.rarity;

      const equipBtn = document.createElement('button');
      equipBtn.type = 'button';
      equipBtn.className = 'btn-dex-equip';
      equipBtn.textContent = 'equip';
      equipBtn.addEventListener('click', () => onEquipCat(cat.id));

      card.append(badge, cv, nm, rar, equipBtn);
      revealEl.appendChild(card);
    }
    revealEl.hidden = false;
  }

  pull1Btn.addEventListener('click', () => doPull(1));
  pull5Btn.addEventListener('click', () => doPull(5));

  openSyncBtn.addEventListener('click', () => {
    syncPanelEl.hidden = !syncPanelEl.hidden;
    syncMsgEl.textContent = '';
  });

  genSyncBtn.addEventListener('click', async () => {
    syncMsgEl.textContent = '';
    try {
      const res = await fetch('/api/profile/sync-code', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'failed');
      syncCodeDisplayEl.textContent = data.sync_code;
      syncCodeDisplayEl.hidden = false;
      copySyncBtn.hidden = false;
      syncMsgEl.textContent = 'Save or copy this code — entering it on another device links it to your cats & house.';
      await onProfileRefresh();
    } catch (err) {
      syncMsgEl.textContent = err.message;
    }
  });

  logoutBtn.addEventListener('click', async () => {
    syncMsgEl.textContent = '';
    try {
      const res = await fetch('/api/profile/logout', { method: 'POST' });
      if (!res.ok) throw new Error('logout failed');
      syncCodeDisplayEl.hidden = true;
      copySyncBtn.hidden = true;
      await onProfileRefresh();
      syncMsgEl.textContent = 'Logged out on this browser. Enter your Sync Code anytime to return.';
    } catch (err) {
      syncMsgEl.textContent = err.message;
    }
  });

  copySyncBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(syncCodeDisplayEl.textContent);
      copySyncBtn.textContent = 'copied!';
      setTimeout(() => { copySyncBtn.textContent = 'copy'; }, 1400);
    } catch { /* ignore */ }
  });

  linkBtn.addEventListener('click', async () => {
    const code = linkInputEl.value.trim().toUpperCase();
    if (!code) return;
    syncMsgEl.textContent = '';
    try {
      const res = await fetch('/api/profile/link', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sync_code: code }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'invalid sync code');
      linkInputEl.value = '';
      syncMsgEl.textContent = `Linked! Welcome back, ${data.nickname}.`;
      await onProfileRefresh();
    } catch (err) {
      syncMsgEl.textContent = err.message;
    }
  });

  function setData(catData, profData) {
    catalog = catData;
    profile = profData;
    if (!rootEl.hidden) render();
  }

  function show() {
    rootEl.hidden = false;
    showError('');
    render();
  }

  function hide() {
    rootEl.hidden = true;
  }

  return { setData, show, hide };
}
