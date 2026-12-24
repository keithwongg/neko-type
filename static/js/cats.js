import {
  applyCatGlow,
  compareCatsByRarity,
  drawCat,
  getCat,
  poseFrameCount,
  renderAccessoryPreview,
  renderCatPreview,
  SPRITE_H,
  SPRITE_W,
} from './cat-sprites.js';
import { createFrameLoop } from './frame-loop.js';
import { fetchJson } from './http.js';
import { createIcon } from './icons.js';

export function createCatsController({ onProfileRefresh, onEquipCat }) {
  const rootEl = document.getElementById('cats-root');
  const errorEl = document.getElementById('cats-error');

  // Grid view
  const gridViewEl = document.getElementById('cats-grid-view');
  const ownedCountEl = document.getElementById('cats-owned-count');
  const ownedGridEl = document.getElementById('cats-owned-grid');

  // Detail / Dressing Room view
  const detailViewEl = document.getElementById('cats-detail-view');
  const backBtn = document.getElementById('btn-cats-back');
  const detailRarityEl = document.getElementById('cat-detail-rarity');
  const detailEquipBtn = document.getElementById('btn-cat-detail-equip');
  const detailCanvas = document.getElementById('cat-detail-canvas');
  const detailStageEl = detailCanvas.closest('.cat-detail-stage');
  const detailCtx = detailCanvas.getContext('2d');
  detailCanvas.width = SPRITE_W;
  detailCanvas.height = SPRITE_H;
  detailCtx.imageSmoothingEnabled = false;
  const poseToggleBtn = document.getElementById('btn-cat-pose-toggle');
  const detailNameEl = document.getElementById('cat-detail-name');
  const detailMetaEl = document.getElementById('cat-detail-meta');
  const kpiRunsEl = document.getElementById('cat-kpi-runs');
  const kpiAvgEl = document.getElementById('cat-kpi-avg');
  const kpiBestEl = document.getElementById('cat-kpi-best');
  const kpiAccEl = document.getElementById('cat-kpi-acc');
  const auraSectionEl = document.getElementById('cat-aura-section');
  const auraGridEl = document.getElementById('cat-aura-grid');
  const hatsGridEl = document.getElementById('cat-hats-grid');
  const necklacesGridEl = document.getElementById('cat-necklaces-grid');
  const eventAccSectionEl = document.getElementById('cat-event-acc-section');
  const eventAccBadgeEl = document.getElementById('cat-event-acc-badge');
  const eventAccGridEl = document.getElementById('cat-event-acc-grid');

  let catalog = null;
  let profile = null;
  let catStats = {};
  let selectedCatId = null;
  let previewPose = 'run'; // 'run' | 'idle' | 'sleep'
  let active = false;
  let animTime = 0;

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  }

  function ownedEntry(catId) {
    return profile?.cats?.find((c) => c.cat_id === catId) ?? null;
  }

  let catStatsReqSeq = 0;
  let wardrobeBusy = false;

  async function fetchCatStats() {
    const seq = ++catStatsReqSeq;
    const pid = profile?.player_id || '';
    try {
      const { res, data: next } = await fetchJson('/api/cats/stats');
      if (!res.ok || seq !== catStatsReqSeq || (profile?.player_id || '') !== pid) return;
      catStats = next;
      if (active) render();
    } catch { /* ignore */ }
  }

  function renderGrid() {
    if (!catalog || !profile) return;
    const regularCount = catalog.cats.filter((c) => c.rarity !== 'event').length;
    const ownedEvent = profile.cats.filter((c) => getCat(c.cat_id).rarity === 'event').length;
    const ownedRegular = profile.cats.length - ownedEvent;
    ownedCountEl.textContent = ownedEvent > 0
      ? `${ownedRegular} / ${regularCount} owned (+${ownedEvent} event)`
      : `${ownedRegular} / ${regularCount} owned`;
    ownedGridEl.replaceChildren();

    const sorted = [...profile.cats].sort((a, b) => {
      if (a.cat_id === profile.active_cat_id) return -1;
      if (b.cat_id === profile.active_cat_id) return 1;
      return compareCatsByRarity(getCat(a.cat_id), getCat(b.cat_id));
    });

    for (const owned of sorted) {
      const cat = getCat(owned.cat_id);
      const st = catStats[owned.cat_id];
      const isEquipped = profile.active_cat_id === owned.cat_id;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `dex-card cat-owned-card rarity-${cat.rarity}${isEquipped ? ' is-equipped' : ''}`;

      const top = document.createElement('div');
      top.className = 'dex-card-top';
      const rar = document.createElement('span');
      rar.className = `rarity-pill rarity-${cat.rarity}`;
      rar.textContent = cat.rarity;
      top.appendChild(rar);
      if (isEquipped) {
        const eq = document.createElement('span');
        eq.className = 'tag tag-you';
        eq.textContent = 'active';
        top.appendChild(eq);
      } else if (owned.in_house) {
        const hm = document.createElement('span');
        hm.className = 'tag tag-host';
        hm.textContent = 'house';
        top.appendChild(hm);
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
      const base = st
        ? `${st.runs} test${st.runs === 1 ? '' : 's'} · ${st.avg_wpm.toFixed(0)} avg wpm`
        : (friendPct > 0 ? `${owned.runs} tests` : '0 tests · dress up →');
      if (friendPct > 0) sub.replaceChildren(`${base} · +${friendPct}%`, createIcon('heart', { inline: true }));
      else sub.textContent = base;

      card.append(top, cv, name, sub);
      card.addEventListener('click', () => {
        selectedCatId = owned.cat_id;
        showError('');
        render();
        startPreviewLoop();
      });
      ownedGridEl.appendChild(card);
    }
  }

  async function saveOutfit(catId, hatId, necklaceId, _nested = false, auraMode = undefined) {
    if (!_nested && wardrobeBusy) return;
    if (!_nested) wardrobeBusy = true;
    showError('');
    try {
      const payload = { cat_id: catId, hat_id: hatId, necklace_id: necklaceId };
      if (auraMode) payload.aura_mode = auraMode;
      const { res, data } = await fetchJson('/api/cats/outfit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(data.error || 'could not update outfit');
      await onProfileRefresh();
    } catch (err) {
      showError(err.message);
    } finally {
      if (!_nested) wardrobeBusy = false;
    }
  }

  async function buyAndEquipAccessory(catId, acc) {
    if (wardrobeBusy) return;
    showError('');
    const owned = ownedEntry(catId);
    if (!owned) return;
    wardrobeBusy = true;
    try {
      const { res, data } = await fetchJson('/api/cats/buy-accessory', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ accessory_id: acc.id }),
      });
      if (!res.ok) throw new Error(data.error || 'purchase failed');
      const nextHat = acc.slot === 'hat' ? acc.id : owned.hat_id;
      const nextNeck = acc.slot === 'necklace' ? acc.id : owned.necklace_id;
      await saveOutfit(catId, nextHat, nextNeck, true);
    } catch (err) {
      showError(err.message);
    } finally {
      wardrobeBusy = false;
    }
  }

  function buildAccessoryCard(acc, ownedCat, ownedAccSet, showSlot = false) {
    const slot = acc.slot;
    const isOwned = ownedAccSet.has(acc.id);
    const currentId = slot === 'hat' ? ownedCat.hat_id : ownedCat.necklace_id;
    const isWorn = currentId === acc.id;

    const card = document.createElement('div');
    card.className = `acc-card${acc.event_id ? ' acc-card-event' : ''}${isWorn ? ' is-worn' : ''}`;

    const cv = document.createElement('canvas');
    cv.className = 'acc-preview-canvas';
    renderAccessoryPreview(cv, acc.id);

    const nm = document.createElement('span');
    nm.className = 'dex-name';
    nm.textContent = acc.name;

    const btn = document.createElement('button');
    btn.type = 'button';
    if (isWorn) {
      btn.className = 'btn-dex-equipped';
      btn.textContent = 'wearing';
      btn.disabled = true;
    } else if (isOwned) {
      btn.className = 'btn-dex-equip';
      btn.textContent = 'wear';
      btn.addEventListener('click', () => {
        const nextHat = slot === 'hat' ? acc.id : ownedCat.hat_id;
        const nextNeck = slot === 'necklace' ? acc.id : ownedCat.necklace_id;
        saveOutfit(ownedCat.cat_id, nextHat, nextNeck);
      });
    } else if (acc.exclusive) {
      btn.className = 'btn-dex-equip';
      btn.textContent = 'journey ch.8';
      btn.disabled = true;
    } else {
      btn.className = 'btn-dex-equip';
      btn.textContent = `buy · ${acc.cost} pts`;
      btn.disabled = profile.points < acc.cost;
      btn.addEventListener('click', () => buyAndEquipAccessory(ownedCat.cat_id, acc));
    }

    if (showSlot) {
      const sub = document.createElement('span');
      sub.className = 'dex-sub';
      sub.textContent = slot === 'necklace' ? 'neck & face' : slot;
      card.append(cv, nm, sub, btn);
    } else {
      card.append(cv, nm, btn);
    }
    return card;
  }

  function renderSlotGrid(container, slot, items, ownedCat) {
    container.replaceChildren();
    const ownedAccSet = new Set(profile.owned_accessories || []);
    const currentId = slot === 'hat' ? ownedCat.hat_id : ownedCat.necklace_id;

    // None / Default card
    const noneCard = document.createElement('div');
    noneCard.className = `acc-card${!currentId ? ' is-worn' : ''}`;
    const glyph = document.createElement('div');
    glyph.className = 'acc-none-glyph';
    glyph.textContent = '∅';
    const noneName = document.createElement('span');
    noneName.className = 'dex-name';
    noneName.textContent = slot === 'hat' ? 'Default' : 'None';
    const noneBtn = document.createElement('button');
    noneBtn.type = 'button';
    noneBtn.className = !currentId ? 'btn-dex-equipped' : 'btn-dex-equip';
    noneBtn.textContent = !currentId ? 'wearing' : 'remove';
    noneBtn.disabled = !currentId;
    noneBtn.addEventListener('click', () => {
      const nextHat = slot === 'hat' ? null : ownedCat.hat_id;
      const nextNeck = slot === 'necklace' ? null : ownedCat.necklace_id;
      saveOutfit(ownedCat.cat_id, nextHat, nextNeck);
    });
    noneCard.append(glyph, noneName, noneBtn);
    container.appendChild(noneCard);

    for (const acc of items) {
      container.appendChild(buildAccessoryCard(acc, ownedCat, ownedAccSet, false));
    }
  }

  function renderEventAccessories(items, ownedCat) {
    if (!eventAccSectionEl || !eventAccGridEl) return;
    eventAccGridEl.replaceChildren();
    const ownedAccSet = new Set(profile.owned_accessories || []);
    const activeEvents = new Map(
      (catalog.events || []).filter((e) => e.active).map((e) => [e.id, e]),
    );
    let eventLabel = '';
    let count = 0;

    for (const acc of items) {
      const ev = activeEvents.get(acc.event_id);
      const isOwned = ownedAccSet.has(acc.id);
      if (!ev && !isOwned) continue;
      if (ev && !eventLabel) eventLabel = ev.season_label || ev.title || '';
      count += 1;
      eventAccGridEl.appendChild(buildAccessoryCard(acc, ownedCat, ownedAccSet, true));
    }

    eventAccSectionEl.hidden = count === 0;
    if (eventAccBadgeEl) {
      eventAccBadgeEl.textContent = eventLabel;
      eventAccBadgeEl.hidden = !eventLabel;
    }
  }

  function renderAuraGrid(ownedCat, cat, runs) {
    if (!auraSectionEl || !auraGridEl) return;
    const hasFriendship = runs >= 100 || (ownedCat.friendship_bonus_pct || 0) >= 1;
    auraSectionEl.hidden = !hasFriendship;
    if (!hasFriendship) {
      auraGridEl.replaceChildren();
      return;
    }
    const hasRarityAura = cat.rarity === 'legendary' || cat.rarity === 'god' || cat.rarity === 'event';
    const activeMode = ownedCat.aura_mode || (hasRarityAura ? 'default' : 'friendship');
    const options = hasRarityAura
      ? [
        { id: 'default', label: 'Default', sub: cat.rarity === 'legendary' ? 'gold glow' : cat.rarity === 'god' ? 'rainbow glow' : 'chrome glow' },
        { id: 'friendship', label: 'Friendship', sub: 'pink aura' },
        { id: 'mixed', label: 'Mixed', sub: 'friendship + default' },
      ]
      : [
        { id: 'default', label: 'Default', sub: 'no aura' },
        { id: 'friendship', label: 'Friendship', sub: 'pink aura' },
      ];

    auraGridEl.replaceChildren();
    const outfit = { hat_id: ownedCat.hat_id || null, necklace_id: ownedCat.necklace_id || null };
    for (const opt of options) {
      const isActive = activeMode === opt.id;
      const card = document.createElement('div');
      card.className = `acc-card aura-option-card${isActive ? ' is-worn' : ''}`;
      card.dataset.auraOption = opt.id;

      const cv = document.createElement('canvas');
      cv.className = 'cat-preview-canvas aura-preview-canvas';
      renderCatPreview(cv, cat, outfit, { friendship: true, auraMode: opt.id });

      const nm = document.createElement('span');
      nm.className = 'dex-name';
      nm.textContent = opt.label;

      const sub = document.createElement('span');
      sub.className = 'dex-sub';
      sub.textContent = opt.sub;

      const btn = document.createElement('button');
      btn.type = 'button';
      if (isActive) {
        btn.className = 'btn-dex-equipped';
        btn.textContent = 'active';
        btn.disabled = true;
      } else {
        btn.className = 'btn-dex-equip';
        btn.textContent = 'use';
        btn.addEventListener('click', () => {
          saveOutfit(ownedCat.cat_id, ownedCat.hat_id, ownedCat.necklace_id, false, opt.id);
        });
      }

      card.append(cv, nm, sub, btn);
      auraGridEl.appendChild(card);
    }
  }

  function renderDetail() {
    if (!catalog || !profile || !selectedCatId) return;
    const owned = ownedEntry(selectedCatId);
    if (!owned) {
      selectedCatId = null;
      render();
      return;
    }
    const cat = getCat(owned.cat_id);
    const st = catStats[owned.cat_id] || { runs: 0, avg_wpm: 0, best_wpm: 0, avg_accuracy: 0 };
    const isActive = profile.active_cat_id === owned.cat_id;

    detailRarityEl.className = `rarity-pill rarity-${cat.rarity}`;
    detailRarityEl.textContent = cat.rarity;
    if (detailStageEl) detailStageEl.className = `cat-detail-stage rarity-${cat.rarity}`;
    const friendPct = owned.friendship_bonus_pct || 0;
    const runs = owned.runs ?? st.runs ?? 0;
    applyCatGlow(detailCanvas, cat, {
      friendship: runs >= 100 || friendPct >= 1,
      auraMode: owned.aura_mode ?? null,
    });
    detailEquipBtn.textContent = isActive ? '✓ active cat' : 'equip as active cat';
    detailEquipBtn.disabled = isActive;

    detailNameEl.textContent = cat.name;
    const totalBonus = cat.house_bonus_pct + friendPct;
    const toNext = 100 - (runs % 100);
    const friendMeta = friendPct > 0
      ? ` (+${friendPct}% friendship · ${toNext} to next)`
      : ` (${toNext} to +1% friendship)`;
    detailMetaEl.textContent = `+${totalBonus}% house bonus${friendMeta} · ×${owned.count} owned${owned.in_house ? ' · in house' : ''}`;
    poseToggleBtn.textContent = `pose: ${previewPose}`;

    kpiRunsEl.textContent = String(st.runs);
    kpiAvgEl.textContent = st.avg_wpm.toFixed(1);
    kpiBestEl.textContent = String(st.best_wpm);
    kpiAccEl.textContent = `${st.avg_accuracy.toFixed(1)}%`;

    renderAuraGrid(owned, cat, runs);
    const accs = catalog.accessories || [];
    renderSlotGrid(hatsGridEl, 'hat', accs.filter((a) => a.slot === 'hat' && !a.event_id), owned);
    renderSlotGrid(necklacesGridEl, 'necklace', accs.filter((a) => a.slot === 'necklace' && !a.event_id), owned);
    renderEventAccessories(accs.filter((a) => a.event_id), owned);
    drawPreviewFrame();
  }

  function drawPreviewFrame() {
    if (!selectedCatId || !profile) return;
    const owned = ownedEntry(selectedCatId);
    if (!owned) return;
    const cat = getCat(owned.cat_id);
    const fps = previewPose === 'run' ? 11 : previewPose === 'sleep' ? 1.5 : 2;
    const frame = Math.floor(animTime * fps) % poseFrameCount(previewPose);
    detailCtx.clearRect(0, 0, SPRITE_W, SPRITE_H);
    drawCat(detailCtx, {
      pose: previewPose,
      frame,
      cat,
      x: 0,
      y: 0,
      flipX: false,
      outfit: { hat_id: owned.hat_id, necklace_id: owned.necklace_id },
      glow: false,
    });
  }

  const previewLoop = createFrameLoop(
    (dt) => {
      animTime += dt;
      drawPreviewFrame();
    },
    () => active && Boolean(selectedCatId),
  );
  const startPreviewLoop = previewLoop.start;
  const stopPreviewLoop = previewLoop.stop;

  function render() {
    if (!catalog || !profile) return;
    const inDetail = Boolean(selectedCatId && ownedEntry(selectedCatId));
    gridViewEl.hidden = inDetail;
    detailViewEl.hidden = !inDetail;
    if (inDetail) {
      renderDetail();
      startPreviewLoop();
    } else {
      stopPreviewLoop();
      renderGrid();
    }
  }

  backBtn.addEventListener('click', () => {
    selectedCatId = null;
    showError('');
    render();
  });

  detailEquipBtn.addEventListener('click', () => {
    if (selectedCatId) onEquipCat(selectedCatId);
  });

  poseToggleBtn.addEventListener('click', () => {
    const order = ['run', 'idle', 'sleep'];
    previewPose = order[(order.indexOf(previewPose) + 1) % order.length];
    poseToggleBtn.textContent = `pose: ${previewPose}`;
    drawPreviewFrame();
  });

  function setData(catData, profData) {
    const prevId = profile?.player_id || '';
    const nextId = profData?.player_id || '';
    if (prevId !== nextId) {
      catStatsReqSeq += 1;
      catStats = {};
    }
    catalog = catData;
    profile = profData;
    if (active) render();
  }

  function show() {
    active = true;
    rootEl.hidden = false;
    showError('');
    render();
    fetchCatStats();
  }

  function hide() {
    active = false;
    rootEl.hidden = true;
    stopPreviewLoop();
  }

  return { setData, show, hide };
}
