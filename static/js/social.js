import { renderAccessoryPreview, renderCatPreview } from './cat-sprites.js';
import { buildVisitActors, createDecorPreview, createHouseStage, createThemeSwatch } from './house.js';
import { fetchJson } from './http.js';
import { createIcon } from './icons.js';

export function formatMailExpiry(expiresAt, nowSecs) {
  const rem = Math.max(0, Number(expiresAt) - Number(nowSecs));
  if (rem >= 86_400) {
    const d = Math.ceil(rem / 86_400);
    return `auto-delete: ${d} ${d === 1 ? 'day' : 'days'}`;
  }
  if (rem >= 3_600) {
    return `auto-delete: ${Math.floor(rem / 3_600)}h`;
  }
  return 'auto-delete: <1h';
}

function formatRelativeAge(createdAt, nowSecs) {
  const age = Math.max(0, Number(nowSecs) - Number(createdAt));
  if (age < 60) return 'just now';
  if (age < 3_600) return `${Math.floor(age / 60)}m ago`;
  if (age < 86_400) return `${Math.floor(age / 3_600)}h ago`;
  return `${Math.floor(age / 86_400)}d ago`;
}

export function createSocialController({ onProfileRefresh, onUnreadChange, onOpenSync }) {
  const rootEl = document.getElementById('social-root');
  const errorEl = document.getElementById('social-error');
  const statusEl = document.getElementById('social-status');
  const guestGateEl = document.getElementById('social-guest-gate');
  const openSyncBtn = document.getElementById('btn-social-open-sync');
  const hubViewEl = document.getElementById('social-hub-view');
  const visitViewEl = document.getElementById('social-visit-view');

  const subTabBtns = Array.from(document.querySelectorAll('[data-social-tab]'));
  const mailTabBtn = document.getElementById('btn-social-tab-mail');
  const friendsPanelEl = document.getElementById('social-panel-friends');
  const mailPanelEl = document.getElementById('social-panel-mail');

  const incomingWrapEl = document.getElementById('social-incoming-wrap');
  const incomingCountEl = document.getElementById('social-incoming-count');
  const incomingListEl = document.getElementById('social-incoming-list');
  const friendsCountEl = document.getElementById('social-friends-count');
  const friendsListEl = document.getElementById('social-friends-list');
  const friendsEmptyEl = document.getElementById('social-friends-empty');
  const outgoingWrapEl = document.getElementById('social-outgoing-wrap');
  const outgoingCountEl = document.getElementById('social-outgoing-count');
  const outgoingListEl = document.getElementById('social-outgoing-list');

  const discoverSubEl = document.getElementById('social-discover-sub');
  const discoverInputEl = document.getElementById('social-discover-input');
  const searchClearBtn = document.getElementById('btn-social-search-clear');
  const discoverListEl = document.getElementById('social-discover-list');
  const discoverEmptyEl = document.getElementById('social-discover-empty');

  const mailBoxBtns = Array.from(document.querySelectorAll('[data-mail-box]'));
  const mailBodyEl = document.getElementById('social-mail-body');
  const mailListEl = document.getElementById('social-mail-list');
  const mailEmptyEl = document.getElementById('social-mail-empty');

  const visitBackBtn = document.getElementById('btn-visit-back');
  const visitHostCatEl = document.getElementById('visit-host-cat');
  const visitTitleEl = document.getElementById('visit-title');
  const visitMetaEl = document.getElementById('visit-meta');
  const visitCanvas = document.getElementById('visit-house-canvas');
  const visitStage = createHouseStage(visitCanvas);

  const noteInputEl = document.getElementById('visit-note-input');
  const noteCountEl = document.getElementById('visit-note-count');
  const sendNoteBtn = document.getElementById('btn-visit-send-note');

  const senderPointsEl = document.getElementById('visit-sender-points');
  const giftLockedEl = document.getElementById('visit-gift-locked');
  const giftTabBtns = Array.from(document.querySelectorAll('[data-gift-cat]'));
  const giftCatalogWrapEl = document.getElementById('visit-gift-catalog-wrap');
  const giftGridEl = document.getElementById('visit-gift-grid');
  const giftEmptyEl = document.getElementById('visit-gift-empty');
  const giftBarEl = document.getElementById('visit-gift-bar');
  const giftBarNameEl = document.getElementById('visit-gift-bar-name');
  const giftBarCostEl = document.getElementById('visit-gift-bar-cost');
  const giftNoteEl = document.getElementById('visit-gift-note');
  const giftCancelBtn = document.getElementById('btn-visit-gift-cancel');
  const giftSendBtn = document.getElementById('btn-visit-gift-send');

  const pointsBoxEl = document.getElementById('visit-points-box');
  const pointsRemainingEl = document.getElementById('visit-points-remaining');
  const pointsChips = Array.from(document.querySelectorAll('[data-gift-pts]'));
  const pointsMaxChip = document.getElementById('btn-gift-pts-max');
  const pointsInputEl = document.getElementById('visit-points-input');
  const pointsNoteEl = document.getElementById('visit-points-note');
  const pointsSendBtn = document.getElementById('btn-visit-points-send');

  let catalog = null;
  let profile = null;
  let active = false;
  let view = 'hub'; // 'hub' | 'visit'
  let subTab = 'friends'; // 'friends' | 'mail'
  let mailBox = 'inbox'; // 'inbox' | 'sent'
  let giftCat = 'decor'; // 'decor' | 'walls' | 'floors' | 'accessories' | 'points'
  let selectedGift = null; // { kind, id, name, cost }
  let sending = false;
  let unreadMail = 0;

  let overview = null;
  let discoverPlayers = [];
  let searchQuery = '';
  let mailData = null;
  let visitData = null;

  let searchTimer = null;
  let mailHeightTimer = null;
  let confirmRemoveId = null;
  let confirmRemoveBtn = null;
  let confirmTimer = null;
  let confirmDeleteMailId = null;
  let confirmDeleteMailBtn = null;
  let confirmDeleteMailTimer = null;
  const busyFriendIds = new Set();
  const busyMailIds = new Set();
  let overviewSeq = 0;
  let searchSeq = 0;
  let mailSeq = 0;
  let visitSeq = 0;
  let sendSeq = 0;
  let unreadEpoch = 0;

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  }

  function showStatus(...parts) {
    const has = parts.length > 0 && !(parts.length === 1 && !parts[0]);
    statusEl.replaceChildren(...(has ? parts : []));
    statusEl.hidden = !has;
  }

  function clearMessages() {
    showError('');
    showStatus('');
  }

  function clearConfirm() {
    if (confirmRemoveBtn) {
      confirmRemoveBtn.textContent = 'remove';
      confirmRemoveBtn.className = 'btn-ghost btn-sm';
      confirmRemoveBtn = null;
    }
    confirmRemoveId = null;
    if (confirmTimer !== null) {
      clearTimeout(confirmTimer);
      confirmTimer = null;
    }
  }

  function clearMailConfirm() {
    if (confirmDeleteMailBtn) {
      confirmDeleteMailBtn.textContent = 'delete now';
      confirmDeleteMailBtn.className = 'btn-ghost btn-sm mail-delete-btn';
      confirmDeleteMailBtn = null;
    }
    confirmDeleteMailId = null;
    if (confirmDeleteMailTimer !== null) {
      clearTimeout(confirmDeleteMailTimer);
      confirmDeleteMailTimer = null;
    }
  }

  function resetMailHeight() {
    clearMailConfirm();
    if (mailHeightTimer !== null) {
      clearTimeout(mailHeightTimer);
      mailHeightTimer = null;
    }
    if (!mailBodyEl) return;
    mailBodyEl.style.height = '';
    mailBodyEl.classList.remove('is-switching', 'is-animating', 'is-entering');
  }

  function lockMailHeight(fade = true) {
    if (!mailBodyEl) return;
    if (mailHeightTimer !== null) {
      clearTimeout(mailHeightTimer);
      mailHeightTimer = null;
    }
    const rectH = mailBodyEl.getBoundingClientRect?.().height ?? 0;
    const h = Math.round(rectH || mailBodyEl.offsetHeight || 0);
    mailBodyEl.style.height = `${h}px`;
    mailBodyEl.classList.remove('is-entering', 'is-animating');
    mailBodyEl.classList.toggle('is-switching', fade);
    if (!fade) mailBodyEl.classList.add('is-animating');
  }

  function settleMailHeight(animateIn = true) {
    if (!mailBodyEl) return;
    const wasLocked = Boolean(mailBodyEl.style.height);
    mailBodyEl.classList.remove('is-switching');
    if (wasLocked) {
      const prev = mailBodyEl.style.height;
      mailBodyEl.classList.add('is-animating');
      mailBodyEl.style.height = 'auto';
      const nextH = Math.round(mailBodyEl.offsetHeight || 0);
      mailBodyEl.style.height = prev;
      void mailBodyEl.offsetHeight;
      mailBodyEl.style.height = `${nextH}px`;
      if (mailHeightTimer !== null) clearTimeout(mailHeightTimer);
      mailHeightTimer = setTimeout(() => {
        mailHeightTimer = null;
        mailBodyEl.style.height = '';
        mailBodyEl.classList.remove('is-animating', 'is-entering');
      }, 240);
    }
    if (animateIn && wasLocked) {
      mailBodyEl.classList.remove('is-entering');
      void mailBodyEl.offsetHeight;
      mailBodyEl.classList.add('is-entering');
    }
  }

  function resetAccountState() {
    overviewSeq += 1;
    searchSeq += 1;
    mailSeq += 1;
    visitSeq += 1;
    sendSeq += 1;
    unreadEpoch += 1;
    if (searchTimer !== null) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
    resetMailHeight();
    busyFriendIds.clear();
    busyMailIds.clear();
    overview = null;
    discoverPlayers = [];
    searchQuery = '';
    if (discoverInputEl) discoverInputEl.value = '';
    if (searchClearBtn) searchClearBtn.hidden = true;
    mailData = null;
    visitData = null;
    selectedGift = null;
    unreadMail = 0;
    view = 'hub';
    subTab = 'friends';
    mailBox = 'inbox';
    giftCat = 'decor';
    sending = false;
    if (noteInputEl) noteInputEl.value = '';
    if (giftNoteEl) giftNoteEl.value = '';
    if (pointsInputEl) pointsInputEl.value = '';
    if (pointsNoteEl) pointsNoteEl.value = '';
    if (noteCountEl && noteInputEl) updateNoteCounter();
    clearConfirm();
    visitStage.stop();
    visitStage.setScene(null);
  }

  function updateMailTabLabel() {
    mailTabBtn.textContent = unreadMail > 0 ? `paw mail (${unreadMail})` : 'paw mail';
  }

  function updateNoteCounter() {
    noteCountEl.textContent = `${noteInputEl.value.length} / 240`;
  }

  function isSynced() {
    return Boolean(profile?.is_synced);
  }

  function makeWhoBlock(catId, hatId, necklaceId, nickname, tag, subText) {
    const who = document.createElement('div');
    who.className = 'lb-who social-who';
    const cv = document.createElement('canvas');
    cv.className = 'standing-cat-canvas';
    cv.setAttribute('aria-hidden', 'true');
    renderCatPreview(cv, catId, { hat_id: hatId || null, necklace_id: necklaceId || null }, { friendship: false });

    const textWrap = document.createElement('div');
    textWrap.className = 'social-name-col';
    const nameRow = document.createElement('div');
    nameRow.className = 'social-name-row';
    const nameEl = document.createElement('span');
    nameEl.className = 'standing-name';
    nameEl.textContent = nickname;
    const tagEl = document.createElement('span');
    tagEl.className = 'social-tag';
    tagEl.textContent = `#${tag}`;
    nameRow.append(nameEl, tagEl);

    textWrap.appendChild(nameRow);
    if (subText) {
      const subEl = document.createElement('span');
      subEl.className = 'social-sub';
      subEl.textContent = subText;
      textWrap.appendChild(subEl);
    }
    who.append(cv, textWrap);
    return who;
  }

  function makeButton(label, cls, onClick, disabled = false) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = cls;
    btn.textContent = label;
    btn.disabled = disabled;
    btn.addEventListener('click', onClick);
    return btn;
  }

  function makePlayerRow(player, mode) {
    const row = document.createElement('div');
    row.className = 'social-row';
    const sub = `${player.best_wpm} best wpm`;
    row.appendChild(
      makeWhoBlock(player.active_cat_id, player.hat_id, player.necklace_id, player.nickname, player.tag, sub),
    );
    const actions = document.createElement('div');
    actions.className = 'social-row-actions';
    const isBusy = busyFriendIds.has(player.player_id);

    if (mode === 'incoming' || (mode === 'discover' && player.relation === 'incoming')) {
      actions.append(
        makeButton('accept', 'btn-primary btn-sm', () => actFriend('accept', player.player_id, `You and ${player.nickname} are now friends!`), isBusy),
        makeButton('decline', 'btn-ghost btn-sm', () => actFriend('remove', player.player_id, ''), isBusy),
      );
    } else if (mode === 'outgoing' || (mode === 'discover' && player.relation === 'outgoing')) {
      const pill = document.createElement('span');
      pill.className = 'field-label social-pending-label';
      pill.textContent = 'pending';
      actions.append(
        pill,
        makeButton('cancel', 'btn-ghost btn-sm', () => actFriend('remove', player.player_id, ''), isBusy),
      );
    } else if (mode === 'friend') {
      actions.appendChild(makeButton('visit', 'btn-primary btn-sm', () => openVisit(player.player_id), isBusy));
      const confirming = confirmRemoveId === player.player_id;
      const removeBtn = makeButton(
        confirming ? 'confirm?' : 'remove',
        confirming ? 'btn-secondary btn-sm social-confirm-remove' : 'btn-ghost btn-sm',
        () => {
          if (confirmRemoveId === player.player_id) {
            clearConfirm();
            actFriend('remove', player.player_id, '');
          } else {
            clearConfirm();
            confirmRemoveId = player.player_id;
            confirmRemoveBtn = removeBtn;
            removeBtn.textContent = 'confirm?';
            removeBtn.className = 'btn-secondary btn-sm social-confirm-remove';
            confirmTimer = setTimeout(() => clearConfirm(), 4000);
          }
        },
        isBusy,
      );
      if (confirming) confirmRemoveBtn = removeBtn;
      actions.appendChild(removeBtn);
    } else if (player.relation === 'friend') {
      actions.appendChild(makeButton('visit', 'btn-primary btn-sm', () => openVisit(player.player_id), isBusy));
    } else {
      actions.appendChild(
        makeButton('add friend', 'btn-secondary btn-sm', () => actFriend('request', player.player_id, null, player.nickname), isBusy),
      );
    }

    row.appendChild(actions);
    return row;
  }

  function renderFriendsPanel() {
    if (!active || view !== 'hub' || subTab !== 'friends') return;
    const friends = overview?.friends || [];
    const incoming = overview?.incoming || [];
    const outgoing = overview?.outgoing || [];

    incomingWrapEl.hidden = incoming.length === 0;
    incomingCountEl.textContent = `${incoming.length} pending`;
    incomingListEl.replaceChildren(...incoming.map((p) => makePlayerRow(p, 'incoming')));

    friendsCountEl.textContent = `${friends.length} friend${friends.length === 1 ? '' : 's'}`;
    friendsListEl.replaceChildren(...friends.map((p) => makePlayerRow(p, 'friend')));
    friendsEmptyEl.hidden = friends.length > 0;

    outgoingWrapEl.hidden = outgoing.length === 0;
    outgoingCountEl.textContent = `${outgoing.length} sent`;
    outgoingListEl.replaceChildren(...outgoing.map((p) => makePlayerRow(p, 'outgoing')));

    const trimmed = searchQuery.trim();
    discoverSubEl.textContent = trimmed
      ? `Search results for "${trimmed}" (up to 20 synced players).`
      : 'Latest 10 recently active synced players.';
    discoverListEl.replaceChildren(...discoverPlayers.map((p) => makePlayerRow(p, 'discover')));
    discoverEmptyEl.hidden = discoverPlayers.length > 0;
  }

  function makeGiftBadge(item, isSent) {
    if (!item.gift_kind) return null;
    const badge = document.createElement('span');
    badge.className = 'mail-gift-badge';
    const text = document.createElement('span');
    text.className = 'mail-gift-text';
    const verb = isSent ? 'Sent' : 'Received';
    if (item.gift_kind === 'points') {
      const coin = document.createElement('span');
      coin.className = 'mail-gift-coin';
      coin.setAttribute('aria-hidden', 'true');
      coin.appendChild(createIcon('points'));
      text.append(
        createIcon('gift', { inline: true }),
        `${verb} `,
        createIcon('points', { inline: true }),
        `${Number(item.gift_points).toLocaleString()} pts`,
      );
      badge.append(coin, text);
      return badge;
    }
    let name = item.gift_id || 'gift';
    let preview = null;
    if (item.gift_kind === 'item') {
      name = catalog?.decor_items?.find((d) => d.id === item.gift_id)?.name ?? name;
      preview = createDecorPreview(item.gift_id, 'mail-gift-preview');
    } else if (item.gift_kind === 'wall' || item.gift_kind === 'floor') {
      const list = item.gift_kind === 'wall' ? catalog?.wall_themes : catalog?.floor_themes;
      const theme = list?.find((t) => t.id === item.gift_id);
      name = theme?.name ?? name;
      preview = createThemeSwatch(item.gift_kind, theme, 'mail-gift-swatch', 32, 24);
    } else if (item.gift_kind === 'accessory') {
      name = catalog?.accessories?.find((a) => a.id === item.gift_id)?.name ?? name;
      const cv = document.createElement('canvas');
      cv.className = 'mail-gift-preview mail-gift-acc';
      cv.setAttribute('aria-hidden', 'true');
      renderAccessoryPreview(cv, item.gift_id);
      preview = cv;
    }
    text.append(createIcon('gift', { inline: true }), `${verb} ${name}`);
    if (preview) badge.appendChild(preview);
    badge.appendChild(text);
    return badge;
  }

  function renderMailPanel() {
    for (const btn of mailBoxBtns) {
      const on = btn.dataset.mailBox === mailBox;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    mailListEl.replaceChildren();
    if (!mailData || mailData.box !== mailBox) {
      mailEmptyEl.hidden = true;
      return;
    }
    const items = mailData.items || [];
    const nowSecs = mailData.now ?? Math.floor(Date.now() / 1000);
    const isSent = mailBox === 'sent';
    mailEmptyEl.hidden = items.length > 0;

    for (const item of items) {
      const card = document.createElement('article');
      const isUnread = !isSent && item.read_at === null;
      card.className = `mail-card${isUnread ? ' is-unread' : ''}`;

      const head = document.createElement('div');
      head.className = 'mail-card-head';
      const prefix = isSent ? 'To' : 'From';
      const left = document.createElement('div');
      left.className = 'mail-card-left';
      left.appendChild(
        makeWhoBlock(
          item.other_cat_id,
          item.other_hat_id,
          item.other_necklace_id,
          item.other_nickname,
          item.other_tag,
          `${prefix} · ${formatRelativeAge(item.created_at, nowSecs)}`,
        ),
      );
      if (!isSent && item.is_friend) {
        left.appendChild(makeButton('visit', 'btn-secondary btn-sm', () => openVisit(item.other_player_id)));
      }

      const meta = document.createElement('div');
      meta.className = 'mail-card-meta';
      const exp = document.createElement('span');
      exp.className = 'mail-expiry-pill';
      exp.textContent = formatMailExpiry(item.expires_at, nowSecs);
      const isBusy = busyMailIds.has(item.id);
      const confirming = confirmDeleteMailId === item.id;
      const delBtn = makeButton(
        confirming ? 'confirm?' : 'delete now',
        confirming ? 'btn-secondary btn-sm mail-delete-btn social-confirm-remove' : 'btn-ghost btn-sm mail-delete-btn',
        () => {
          if (confirmDeleteMailId === item.id) {
            clearMailConfirm();
            deleteMail(item.id);
          } else {
            clearMailConfirm();
            confirmDeleteMailId = item.id;
            confirmDeleteMailBtn = delBtn;
            delBtn.textContent = 'confirm?';
            delBtn.className = 'btn-secondary btn-sm mail-delete-btn social-confirm-remove';
            confirmDeleteMailTimer = setTimeout(() => clearMailConfirm(), 4000);
          }
        },
        isBusy,
      );
      if (confirming) confirmDeleteMailBtn = delBtn;
      meta.append(exp, delBtn);
      head.append(left, meta);
      card.appendChild(head);

      const giftEl = makeGiftBadge(item, isSent);
      if (giftEl) card.appendChild(giftEl);
      if (item.message) {
        const body = document.createElement('p');
        body.className = 'mail-card-body';
        body.textContent = item.message;
        card.appendChild(body);
      }
      mailListEl.appendChild(card);
    }
  }

  function syncVisitStage() {
    if (!visitData || !catalog || !profile) return;
    const activeOwned = (profile.cats || []).find((c) => c.cat_id === profile.active_cat_id) || {
      cat_id: profile.active_cat_id,
      hat_id: null,
      necklace_id: null,
    };
    visitStage.setScene({
      catalog,
      house_tier: visitData.house_tier,
      wall_theme: visitData.wall_theme,
      floor_theme: visitData.floor_theme,
      placements: visitData.placements,
      cats: buildVisitActors(visitData.cats, activeOwned),
    });
  }

  function currentCatalogSections() {
    if (!visitData || !catalog) return { unowned: [], owned: [], event: [], eventLabel: '' };
    const activeEvMap = new Map(
      (catalog.events || []).filter((e) => e.active).map((e) => [e.id, e]),
    );
    const unowned = [];
    const owned = [];
    const eventUnowned = [];
    const eventOwned = [];
    let eventLabel = '';
    const pushItem = (entry, eventId) => {
      if (eventId) {
        const ev = activeEvMap.get(eventId);
        if (!ev) return;
        if (!eventLabel) eventLabel = ev.season_label || ev.title || '';
        entry.isEvent = true;
        (entry.owned ? eventOwned : eventUnowned).push(entry);
      } else {
        (entry.owned ? owned : unowned).push(entry);
      }
    };

    if (giftCat === 'decor') {
      const unownedSet = new Set(visitData.unowned_decor || []);
      const ownedMap = visitData.owned_decor || null;
      for (const d of catalog.decor_items || []) {
        if ((d.cost || 0) <= 0) continue;
        if (unownedSet.has(d.id)) {
          pushItem({ kind: 'item', id: d.id, name: d.name, cost: d.cost, sub: d.zone, owned: false, ownedCount: 0, canSend: true }, d.event_id);
        } else if (ownedMap ? (ownedMap[d.id] || 0) > 0 : true) {
          const cnt = ownedMap ? (ownedMap[d.id] || 1) : 1;
          pushItem({
            kind: 'item',
            id: d.id,
            name: d.name,
            cost: d.cost,
            sub: ownedMap ? `${d.zone} · owns ×${cnt}` : `${d.zone} · owned`,
            owned: true,
            ownedCount: cnt,
            canSend: true,
          }, d.event_id);
        }
      }
    } else if (giftCat === 'walls') {
      const unownedSet = new Set(visitData.unowned_walls || []);
      for (const w of catalog.wall_themes || []) {
        if ((w.cost || 0) <= 0) continue;
        if (unownedSet.has(w.id)) {
          pushItem({ kind: 'wall', id: w.id, name: w.name, cost: w.cost, sub: 'wallpaper', theme: w, owned: false, canSend: true }, w.event_id);
        } else {
          pushItem({ kind: 'wall', id: w.id, name: w.name, cost: w.cost, sub: 'already owned', theme: w, owned: true, canSend: false }, w.event_id);
        }
      }
    } else if (giftCat === 'floors') {
      const unownedSet = new Set(visitData.unowned_floors || []);
      for (const f of catalog.floor_themes || []) {
        if ((f.cost || 0) <= 0) continue;
        if (unownedSet.has(f.id)) {
          pushItem({ kind: 'floor', id: f.id, name: f.name, cost: f.cost, sub: 'flooring', theme: f, owned: false, canSend: true }, f.event_id);
        } else {
          pushItem({ kind: 'floor', id: f.id, name: f.name, cost: f.cost, sub: 'already owned', theme: f, owned: true, canSend: false }, f.event_id);
        }
      }
    } else if (giftCat === 'accessories') {
      const unownedSet = new Set(visitData.unowned_accessories || []);
      for (const a of catalog.accessories || []) {
        if (a.exclusive) continue;
        if (unownedSet.has(a.id)) {
          pushItem({
            kind: 'accessory',
            id: a.id,
            name: a.name,
            cost: a.cost,
            sub: a.slot === 'necklace' ? 'neck & face' : a.slot,
            owned: false,
            canSend: true,
          }, a.event_id);
        } else {
          pushItem({ kind: 'accessory', id: a.id, name: a.name, cost: a.cost, sub: 'already owned', owned: true, canSend: false }, a.event_id);
        }
      }
    }
    return { unowned, owned, event: [...eventUnowned, ...eventOwned], eventLabel };
  }

  function renderGiftBar() {
    if (!selectedGift || giftCat === 'points' || !visitData) {
      giftBarEl.hidden = true;
      return;
    }
    const pts = profile?.points ?? 0;
    giftBarEl.hidden = false;
    giftBarNameEl.textContent = selectedGift.owned
      ? `${selectedGift.name} (send another)`
      : selectedGift.name;
    giftBarCostEl.replaceChildren(createIcon('points', { inline: true }), `${selectedGift.cost} pts`);
    giftSendBtn.textContent = sending ? 'sending…' : `send gift (${selectedGift.cost} pts)`;
    giftSendBtn.disabled = sending || !visitData.can_gift || pts < selectedGift.cost;
    giftCancelBtn.disabled = sending;
  }

  function renderGiftPanel() {
    if (!visitData) return;
    const myPts = profile?.points ?? 0;
    senderPointsEl.replaceChildren('Your balance: ', createIcon('points', { inline: true }), `${myPts.toLocaleString()} pts`);

    if (!visitData.can_gift) {
      const need = Math.max(1, visitData.gift_min_runs - visitData.sender_runs);
      giftLockedEl.textContent = `Complete ${need} more typing test${need === 1 ? '' : 's'} to unlock gifting — you can still leave a note above!`;
      giftLockedEl.hidden = false;
    } else {
      giftLockedEl.hidden = true;
    }

    for (const btn of giftTabBtns) {
      const on = btn.dataset.giftCat === giftCat;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }

    const isPoints = giftCat === 'points';
    giftCatalogWrapEl.hidden = isPoints;
    pointsBoxEl.hidden = !isPoints;

    if (isPoints) {
      const rem = visitData.points_remaining_today;
      const lim = visitData.points_daily_limit;
      const cap = Math.min(rem, myPts);
      pointsRemainingEl.textContent = `Remaining today: ${rem} / ${lim} pts (resets 00:00 UTC)`;
      pointsInputEl.max = String(Math.max(1, rem));
      pointsMaxChip.textContent = cap > 0 && myPts < rem ? `${cap} max` : `${rem} max`;
      for (const chip of pointsChips) {
        const raw = chip.dataset.giftPts;
        const val = raw === 'max' ? cap : Number(raw);
        chip.disabled = sending || !visitData.can_gift || val <= 0 || val > cap;
      }
      pointsSendBtn.textContent = sending ? 'sending…' : 'send points';
      pointsSendBtn.disabled = sending || !visitData.can_gift || rem <= 0 || myPts <= 0;
      return;
    }

    const { unowned, owned, event, eventLabel } = currentCatalogSections();
    const selectable = [...unowned, ...owned, ...event].filter((it) => it.canSend);
    if (selectedGift && !selectable.some((it) => it.kind === selectedGift.kind && it.id === selectedGift.id)) {
      selectedGift = null;
      giftNoteEl.value = '';
    }

    giftGridEl.replaceChildren();
    const hasRegular = unowned.length > 0 || owned.length > 0;
    const hasAny = hasRegular || event.length > 0;
    giftEmptyEl.textContent = `No ${giftCat} available to gift right now.`;
    giftEmptyEl.hidden = hasAny;

    const appendSectionHeader = (titleText, count, hintText = '', isSecond = false, badgeText = '') => {
      const head = document.createElement('div');
      head.className = `visit-gift-section-head${isSecond ? ' is-owned-section' : ''}`;
      const label = document.createElement('span');
      label.className = 'field-label';
      label.textContent = `${titleText} (${count})`;
      if (badgeText) {
        const left = document.createElement('div');
        left.className = 'house-section-head';
        const pill = document.createElement('span');
        pill.className = 'rarity-pill rarity-event';
        pill.textContent = badgeText;
        left.append(label, pill);
        head.appendChild(left);
      } else {
        head.appendChild(label);
      }
      if (hintText) {
        const hint = document.createElement('span');
        hint.className = 'visit-gift-section-hint';
        hint.textContent = hintText;
        head.appendChild(hint);
      }
      giftGridEl.appendChild(head);
    };

    const appendGiftCard = (item) => {
      const isSel = item.canSend && selectedGift && selectedGift.kind === item.kind && selectedGift.id === item.id;
      const cardKey = `${item.kind}:${item.id}`;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `shop-card social-gift-card${item.isEvent ? ' shop-card-event' : ''}${isSel ? ' is-selected' : ''}${item.owned ? (item.canSend ? ' is-owned-giftable' : ' is-owned-locked') : ''}`;
      card.dataset.giftKey = cardKey;
      card.setAttribute('aria-pressed', String(Boolean(isSel)));
      if (!item.canSend) card.disabled = true;

      if (item.kind === 'item') {
        card.appendChild(createDecorPreview(item.id, 'shop-preview-canvas'));
      } else if (item.theme) {
        card.appendChild(createThemeSwatch(item.kind, item.theme, 'social-theme-swatch', 36, 28));
      } else {
        const cv = document.createElement('canvas');
        cv.className = 'acc-preview-canvas';
        cv.setAttribute('aria-hidden', 'true');
        renderAccessoryPreview(cv, item.id);
        card.appendChild(cv);
      }

      const nameEl = document.createElement('span');
      nameEl.className = 'dex-name';
      nameEl.textContent = item.name;
      const subEl = document.createElement('span');
      subEl.className = 'dex-sub';
      subEl.textContent = item.sub;
      card.append(nameEl, subEl);

      if (item.canSend) {
        const costEl = document.createElement('span');
        costEl.className = `social-gift-price${myPts < item.cost ? ' is-short' : ''}`;
        costEl.replaceChildren(createIcon('points', { inline: true }), `${item.cost} pts`);
        card.appendChild(costEl);

        card.addEventListener('click', () => {
          const wasSel = selectedGift && selectedGift.kind === item.kind && selectedGift.id === item.id;
          selectedGift = wasSel
            ? null
            : { kind: item.kind, id: item.id, name: item.name, cost: item.cost, owned: item.owned };
          const nextKey = selectedGift ? `${selectedGift.kind}:${selectedGift.id}` : '';
          for (const el of giftGridEl.children) {
            if (!el.dataset?.giftKey) continue;
            const on = el.dataset.giftKey === nextKey;
            el.classList.toggle('is-selected', on);
            el.setAttribute('aria-pressed', String(on));
          }
          renderGiftBar();
        });
      } else {
        const ownedBadge = document.createElement('span');
        ownedBadge.className = 'social-gift-owned-tag';
        ownedBadge.textContent = 'owned';
        card.appendChild(ownedBadge);
      }

      giftGridEl.appendChild(card);
    };

    if (hasAny) {
      if (hasRegular) {
        appendSectionHeader('not-yet owned', unowned.length);
        if (unowned.length === 0) {
          const emptyRow = document.createElement('p');
          emptyRow.className = 'room-status visit-gift-section-empty';
          const hasEventGiftable = event.some((it) => it.canSend);
          emptyRow.textContent = giftCat === 'decor'
            ? 'Already owns at least one of every decor — you can still send extras below!'
            : hasEventGiftable
              ? `Already owns all standard ${giftCat} — event items available below!`
              : `Already owns all ${giftCat}!`;
          giftGridEl.appendChild(emptyRow);
        } else {
          for (const item of unowned) appendGiftCard(item);
        }

        if (owned.length > 0) {
          const ownedHint = giftCat === 'decor'
            ? 'already owns — can send again'
            : 'already unlocked (1-time item)';
          appendSectionHeader('owned', owned.length, ownedHint, true);
          for (const item of owned) appendGiftCard(item);
        }
      }

      if (event.length > 0) {
        appendSectionHeader(`event ${giftCat}`, event.length, '', hasRegular, eventLabel);
        for (const item of event) appendGiftCard(item);
      }
    }

    renderGiftBar();
  }

  function renderVisitView() {
    if (!visitData) return;
    const tierDef = catalog?.house_tiers?.find((t) => t.tier === visitData.house_tier) ?? { name: 'Cozy Studio' };
    const f = visitData.friend;
    const activeHostCat = (visitData.cats || []).find((c) => c.cat_id === f.active_cat_id);
    renderCatPreview(
      visitHostCatEl,
      f.active_cat_id,
      { hat_id: f.hat_id || null, necklace_id: f.necklace_id || null },
      { friendship: (activeHostCat?.runs || 0) >= 100, auraMode: activeHostCat?.aura_mode ?? null },
    );
    visitTitleEl.textContent = `${f.nickname}'s ${tierDef.name}`;
    const cnt = visitData.cats.length;
    visitMetaEl.textContent = `#${f.tag} · ${cnt} cat${cnt === 1 ? '' : 's'} inside · your cat has the orange arrow`;
    sendNoteBtn.disabled = sending;
    syncVisitStage();
    renderGiftPanel();
  }

  function renderShell() {
    if (!active) return;
    const synced = isSynced();
    guestGateEl.hidden = synced;
    hubViewEl.hidden = !synced || view !== 'hub';
    visitViewEl.hidden = !synced || view !== 'visit';
    if (!synced) {
      visitStage.stop();
      return;
    }
    updateMailTabLabel();
    if (view === 'hub') {
      visitStage.stop();
      for (const btn of subTabBtns) {
        const on = btn.dataset.socialTab === subTab;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', String(on));
      }
      friendsPanelEl.hidden = subTab !== 'friends';
      mailPanelEl.hidden = subTab !== 'mail';
      if (subTab === 'friends') renderFriendsPanel();
      else renderMailPanel();
    } else {
      renderVisitView();
      visitStage.start();
    }
  }

  async function loadOverview() {
    if (!isSynced()) return;
    const seq = ++overviewSeq;
    const epoch = unreadEpoch;
    try {
      const { res, data } = await fetchJson('/api/social/overview');
      if (seq !== overviewSeq || !active || !isSynced()) return;
      if (!res.ok) throw new Error(data.error || 'could not load social overview');
      overview = data;
      if (epoch === unreadEpoch) {
        unreadMail = data.unread_mail || 0;
        onUnreadChange?.(data.social_unread || 0);
      } else {
        overview.unread_mail = unreadMail;
        onUnreadChange?.((data.incoming?.length || 0) + unreadMail);
      }
      updateMailTabLabel();
      renderFriendsPanel();
    } catch (err) {
      if (seq === overviewSeq && active && isSynced()) showError(err.message);
    }
  }

  async function loadDiscover(query = searchQuery) {
    if (!isSynced()) return;
    const seq = ++searchSeq;
    try {
      const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
      const { res, data } = await fetchJson(`/api/social/players${qs}`);
      if (seq !== searchSeq || !active || !isSynced()) return;
      if (!res.ok) throw new Error(data.error || 'could not search players');
      discoverPlayers = data.players || [];
      renderFriendsPanel();
    } catch (err) {
      if (seq === searchSeq && active && isSynced()) showError(err.message);
    }
  }

  async function loadMail() {
    if (!isSynced()) return;
    const seq = ++mailSeq;
    const box = mailBox;
    const epoch = unreadEpoch;
    const senderId = profile?.player_id || '';
    try {
      const { res, data } = await fetchJson(`/api/social/mail?box=${box}`);
      if (seq !== mailSeq || !active || !isSynced() || mailBox !== box) return;
      if (!res.ok) throw new Error(data.error || 'could not load Paw Mail');
      mailData = data;
      if (epoch === unreadEpoch) {
        unreadMail = data.unread_mail || 0;
      }
      renderMailPanel();
      settleMailHeight(true);
      if (box === 'inbox' && (data.unread_mail || 0) > 0) {
        const mark = await fetchJson('/api/social/mail/read', { method: 'POST' });
        if (mark.res.ok && (profile?.player_id || '') === senderId && isSynced()) {
          unreadEpoch += 1;
          unreadMail = 0;
          if (overview) overview.unread_mail = 0;
          updateMailTabLabel();
          onUnreadChange?.(mark.data.social_unread || 0);
        }
      } else {
        updateMailTabLabel();
        if (epoch === unreadEpoch && overview) {
          onUnreadChange?.((overview.incoming?.length || 0) + unreadMail);
        }
      }
    } catch (err) {
      if (seq === mailSeq && active && isSynced()) {
        settleMailHeight(false);
        showError(err.message);
      }
    }
  }

  async function loadVisit(playerId, { keepStatus = false, keepError = false } = {}) {
    if (!isSynced()) return;
    const seq = ++visitSeq;
    if (!keepError) showError('');
    if (!keepStatus) showStatus('');
    try {
      const { res, data } = await fetchJson(`/api/social/visit/${encodeURIComponent(playerId)}`);
      if (seq !== visitSeq || !active || !isSynced()) return;
      if (res.status === 403) {
        exitVisitToHub(data.error || 'you can only visit accepted friends');
        return;
      }
      if (!res.ok) throw new Error(data.error || 'could not load house');
      const switching = visitData?.friend?.player_id !== data.friend.player_id;
      visitData = data;
      if (switching) {
        selectedGift = null;
        giftNoteEl.value = '';
        noteInputEl.value = '';
        pointsInputEl.value = '';
        pointsNoteEl.value = '';
        updateNoteCounter();
        visitStage.setScene(null);
      }
      view = 'visit';
      renderShell();
    } catch (err) {
      if (seq === visitSeq && active && isSynced()) showError(err.message);
    }
  }

  function exitVisitToHub(errorMsg = '') {
    visitSeq += 1;
    visitData = null;
    selectedGift = null;
    view = 'hub';
    subTab = 'friends';
    visitStage.stop();
    visitStage.setScene(null);
    clearMessages();
    if (errorMsg) showError(errorMsg);
    renderShell();
    loadOverview();
    loadDiscover();
  }

  async function openVisit(playerId) {
    clearConfirm();
    await loadVisit(playerId);
  }

  async function actFriend(action, playerId, successMsg, targetNick = '') {
    if (busyFriendIds.has(playerId) || !isSynced()) return;
    const senderId = profile?.player_id || '';
    const stillHere = () => active && isSynced() && (profile?.player_id || '') === senderId;
    busyFriendIds.add(playerId);
    renderFriendsPanel();
    clearMessages();
    try {
      const { res, data } = await fetchJson(`/api/social/friends/${action}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ player_id: playerId }),
      });
      if (!stillHere()) return;
      if (!res.ok) throw new Error(data.error || 'action failed');
      if (action === 'request') {
        showStatus(
          data.status === 'accepted'
            ? `You and ${targetNick} are now friends!`
            : `Friend request sent to ${targetNick}.`,
        );
      } else if (successMsg) {
        showStatus(successMsg);
      }
      await Promise.all([loadOverview(), loadDiscover()]);
    } catch (err) {
      if (!stillHere()) return;
      showError(err.message);
      await Promise.all([loadOverview(), loadDiscover()]);
    } finally {
      if ((profile?.player_id || '') === senderId) {
        busyFriendIds.delete(playerId);
        if (stillHere() && view === 'hub' && subTab === 'friends') renderFriendsPanel();
      }
    }
  }

  async function sendVisitPayload(payload, onSuccess) {
    if (sending || !visitData || !isSynced()) return;
    const friendId = visitData.friend.player_id;
    const friendNick = visitData.friend.nickname;
    const senderId = profile?.player_id || '';
    const reqVisitSeq = visitSeq;
    const reqSendSeq = ++sendSeq;
    const sameAccount = () => isSynced() && (profile?.player_id || '') === senderId;
    const sameVisit = () => sameAccount() && active && view === 'visit' && visitSeq === reqVisitSeq;

    clearMessages();
    sending = true;
    sendNoteBtn.disabled = true;
    renderGiftPanel();
    try {
      const { res, data } = await fetchJson(`/api/social/visit/${encodeURIComponent(friendId)}/send`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!sameAccount()) return;
      if (!res.ok) {
        const msg = data.error || 'could not send';
        if (res.status === 403 && !msg.includes('5 typing tests')) {
          if (sameVisit()) {
            sending = false;
            exitVisitToHub(msg);
          }
          return;
        }
        if (sameVisit()) showError(msg);
        if (res.status === 409) {
          await onProfileRefresh();
          if (sameVisit()) await loadVisit(friendId, { keepError: true });
        }
        return;
      }
      const inVisit = sameVisit();
      const msgParts = onSuccess(data, friendNick, inVisit);
      if (msgParts && active && sameAccount()) {
        showStatus(...(Array.isArray(msgParts) ? msgParts : [msgParts]));
      }
      await onProfileRefresh();
      if (sameVisit()) await loadVisit(friendId, { keepStatus: true });
    } catch (err) {
      if (sameVisit()) showError(err.message || 'network error');
    } finally {
      if (sendSeq === reqSendSeq) {
        sending = false;
        if (sameVisit() && visitData) {
          sendNoteBtn.disabled = false;
          renderGiftPanel();
        }
      }
    }
  }

  openSyncBtn.addEventListener('click', () => onOpenSync?.());

  for (const btn of subTabBtns) {
    btn.addEventListener('click', () => {
      if (subTab === btn.dataset.socialTab) return;
      subTab = btn.dataset.socialTab;
      if (subTab !== 'mail') resetMailHeight();
      clearConfirm();
      clearMessages();
      renderShell();
      if (subTab === 'mail') loadMail();
      else {
        loadOverview();
        loadDiscover();
      }
    });
  }

  async function deleteMail(mailId) {
    if (busyMailIds.has(mailId) || !isSynced()) return;
    const senderId = profile?.player_id || '';
    const sameAccount = () => isSynced() && (profile?.player_id || '') === senderId;
    busyMailIds.add(mailId);
    renderMailPanel();
    clearMessages();
    try {
      const { res, data } = await fetchJson('/api/social/mail/delete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: mailId }),
      });
      if (!sameAccount()) return;
      if (!res.ok) throw new Error(data.error || 'could not delete message');
      unreadEpoch += 1;
      onUnreadChange?.(data.social_unread || 0);
      if (mailData && Array.isArray(mailData.items) && mailData.items.some((m) => m.id === mailId)) {
        lockMailHeight(false);
        mailData = { ...mailData, items: mailData.items.filter((m) => m.id !== mailId) };
        renderMailPanel();
        settleMailHeight(false);
      }
    } catch (err) {
      if (sameAccount() && active) showError(err.message);
    } finally {
      if (sameAccount()) {
        busyMailIds.delete(mailId);
        if (active && view === 'hub' && subTab === 'mail' && mailData?.items?.some((m) => m.id === mailId)) {
          renderMailPanel();
        }
      }
    }
  }

  for (const btn of mailBoxBtns) {
    btn.addEventListener('click', () => {
      if (mailBox === btn.dataset.mailBox) return;
      mailBox = btn.dataset.mailBox;
      clearMailConfirm();
      lockMailHeight();
      mailData = null;
      clearMessages();
      renderMailPanel();
      loadMail();
    });
  }

  discoverInputEl.addEventListener('input', () => {
    searchQuery = discoverInputEl.value;
    searchClearBtn.hidden = searchQuery.length === 0;
    if (searchTimer !== null) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchTimer = null;
      loadDiscover(searchQuery);
    }, 200);
  });

  searchClearBtn.addEventListener('click', () => {
    searchQuery = '';
    discoverInputEl.value = '';
    searchClearBtn.hidden = true;
    if (searchTimer !== null) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
    loadDiscover('');
    discoverInputEl.focus();
  });

  visitBackBtn.addEventListener('click', () => exitVisitToHub());

  noteInputEl.addEventListener('input', updateNoteCounter);

  sendNoteBtn.addEventListener('click', () => {
    const msg = noteInputEl.value.trim();
    if (!msg) {
      showError('Write a note before sending.');
      noteInputEl.focus();
      return;
    }
    sendVisitPayload({ message: msg }, (_data, friendNick, inVisit) => {
      if (inVisit) {
        noteInputEl.value = '';
        updateNoteCounter();
      }
      return `Note delivered to ${friendNick}'s Paw Mail!`;
    });
  });

  for (const btn of giftTabBtns) {
    btn.addEventListener('click', () => {
      giftCat = btn.dataset.giftCat;
      clearMessages();
      renderGiftPanel();
    });
  }

  giftCancelBtn.addEventListener('click', () => {
    selectedGift = null;
    giftNoteEl.value = '';
    for (const el of giftGridEl.children) {
      el.classList.remove('is-selected');
      el.setAttribute('aria-pressed', 'false');
    }
    renderGiftBar();
  });

  giftSendBtn.addEventListener('click', () => {
    if (!selectedGift || !visitData) return;
    const chosen = selectedGift;
    const msg = giftNoteEl.value.trim();
    const payload = { gift_kind: chosen.kind, gift_id: chosen.id };
    if (msg) payload.message = msg;
    sendVisitPayload(payload, (_data, friendNick, inVisit) => {
      if (inVisit) {
        selectedGift = null;
        giftNoteEl.value = '';
      }
      return `Sent ${chosen.name} to ${friendNick}!`;
    });
  });

  for (const chip of pointsChips) {
    chip.addEventListener('click', () => {
      if (!visitData) return;
      const cap = Math.min(visitData.points_remaining_today, profile?.points ?? 0);
      const val = chip.dataset.giftPts === 'max' ? cap : Math.min(Number(chip.dataset.giftPts), cap);
      if (val > 0) pointsInputEl.value = String(val);
    });
  }

  pointsSendBtn.addEventListener('click', () => {
    if (!visitData) return;
    const raw = pointsInputEl.value.trim();
    const amt = Number(raw);
    if (!raw || !Number.isInteger(amt) || amt < 1 || amt > visitData.points_daily_limit) {
      showError(`Enter a whole number between 1 and ${visitData.points_daily_limit}.`);
      pointsInputEl.focus();
      return;
    }
    const msg = pointsNoteEl.value.trim();
    const payload = { gift_kind: 'points', gift_points: amt };
    if (msg) payload.message = msg;
    sendVisitPayload(payload, (_data, friendNick, inVisit) => {
      if (inVisit) {
        pointsInputEl.value = '';
        pointsNoteEl.value = '';
      }
      return ['Gifted ', createIcon('points', { inline: true }), `${amt.toLocaleString()} pts to ${friendNick}!`];
    });
  });

  function setData(catData, profData) {
    const prevId = profile?.player_id || '';
    const prevSynced = Boolean(profile?.is_synced);
    catalog = catData;
    profile = profData;
    const nextId = profile?.player_id || '';
    const nextSynced = Boolean(profile?.is_synced);
    if (prevId !== nextId || prevSynced !== nextSynced) {
      resetAccountState();
      if (active) {
        clearMessages();
        renderShell();
        if (nextSynced) {
          loadOverview();
          if (subTab === 'friends') loadDiscover();
        }
      }
      return;
    }
    if (active) {
      if (view === 'visit' && visitData) {
        renderVisitView();
      } else if (subTab === 'mail' && mailData) {
        renderMailPanel();
      }
    }
  }

  function show() {
    active = true;
    rootEl.hidden = false;
    clearMessages();
    clearConfirm();
    renderShell();
    if (isSynced()) {
      if (view === 'visit' && visitData) {
        loadVisit(visitData.friend.player_id, { keepStatus: true });
      } else {
        loadOverview();
        if (subTab === 'friends') loadDiscover();
        if (subTab === 'mail') loadMail();
      }
    }
  }

  function hide() {
    active = false;
    rootEl.hidden = true;
    clearConfirm();
    resetMailHeight();
    if (searchTimer !== null) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
    visitStage.stop();
  }

  return { setData, show, hide };
}
