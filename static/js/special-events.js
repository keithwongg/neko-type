import { createFrameLoop } from './frame-loop.js';
import { drawFurniture } from './house.js';
import { fetchJson } from './http.js';
import { createIcon } from './icons.js';

const CANVAS_W = 48;
const CANVAS_H = 40;

// Crisp pixel-art present box for Boxing Day / future unboxable seasonal drops
export function drawPresentBox(ctx, opened, animTime = 0) {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  const cx = 24;
  const by = 34;

  // Soft warm golden glow behind the box
  const glow = 0.5 + 0.5 * Math.sin(animTime * 4.2);
  ctx.globalAlpha = opened ? 0.28 + glow * 0.2 : 0.14 + glow * 0.14;
  ctx.fillStyle = '#ffe156';
  ctx.fillRect(cx - 14, by - 25, 28, 22);
  ctx.globalAlpha = 1;

  // Ground shadow
  ctx.fillStyle = 'rgba(43, 30, 22, 0.22)';
  ctx.fillRect(cx - 11, by + 1, 22, 2);

  // Box base
  ctx.fillStyle = '#3b2416';
  ctx.fillRect(cx - 10, by - 14, 20, 15);
  ctx.fillStyle = '#d93848';
  ctx.fillRect(cx - 9, by - 13, 18, 13);
  ctx.fillStyle = '#b42636';
  ctx.fillRect(cx + 3, by - 13, 6, 13);
  ctx.fillStyle = '#ec5b68';
  ctx.fillRect(cx - 9, by - 13, 3, 13);

  // Vertical gold ribbon on base
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(cx - 2, by - 13, 4, 13);
  ctx.fillStyle = '#fff3b0';
  ctx.fillRect(cx - 1, by - 13, 1, 13);

  if (!opened) {
    // Closed overhanging lid + bow
    ctx.fillStyle = '#3b2416';
    ctx.fillRect(cx - 12, by - 19, 24, 6);
    ctx.fillStyle = '#e64555';
    ctx.fillRect(cx - 11, by - 18, 22, 4);
    ctx.fillStyle = '#ff7582';
    ctx.fillRect(cx - 11, by - 18, 22, 1);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(cx - 2, by - 18, 4, 4);
    ctx.fillStyle = '#fff3b0';
    ctx.fillRect(cx - 1, by - 18, 1, 4);

    // Ribbon bow loops
    ctx.fillStyle = '#3b2416';
    ctx.fillRect(cx - 8, by - 25, 7, 6);
    ctx.fillRect(cx + 1, by - 25, 7, 6);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(cx - 7, by - 24, 5, 4);
    ctx.fillRect(cx + 2, by - 24, 5, 4);
    ctx.fillStyle = '#fff3b0';
    ctx.fillRect(cx - 6, by - 24, 3, 2);
    ctx.fillRect(cx + 3, by - 24, 3, 2);
    ctx.fillStyle = '#f4a261';
    ctx.fillRect(cx - 2, by - 22, 4, 3);

    // Subtle twinkling corner sparkles inviting a click
    const sp = Math.floor(animTime * 4) % 2;
    ctx.fillStyle = '#fffbe6';
    ctx.fillRect(cx - 16, by - 22 - sp, 2, 2);
    ctx.fillRect(cx + 14, by - 18 + sp, 2, 2);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(cx + 12, by - 27, 2, 2);
  } else {
    // Glowing golden interior spill
    ctx.fillStyle = '#fff3b0';
    ctx.fillRect(cx - 9, by - 14, 18, 2);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(cx - 7, by - 16, 14, 2);

    // Popped-open lid floating slightly up-right
    const lift = Math.round(Math.sin(animTime * 4) * 1);
    const lx = cx + 4;
    const ly = by - 25 + lift;
    ctx.fillStyle = '#3b2416';
    ctx.fillRect(lx - 11, ly, 22, 5);
    ctx.fillStyle = '#e64555';
    ctx.fillRect(lx - 10, ly + 1, 20, 3);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(lx - 2, ly + 1, 4, 3);
    ctx.fillRect(lx - 5, ly - 3, 4, 3);
    ctx.fillRect(lx + 1, ly - 3, 4, 3);

    // Celebratory pixel confetti / golden stars
    const stars = [
      [-13, -24, '#ffd166'], [-8, -29, '#ff8fab'], [-1, -31, '#56cfe1'],
      [7, -30, '#ffe156'], [14, -22, '#80ed99'], [-15, -16, '#fff3b0'],
    ];
    for (let i = 0; i < stars.length; i++) {
      const [sx, sy, col] = stars[i];
      const bob = Math.round(Math.sin(animTime * 4.5 + i * 1.1) * 2);
      ctx.fillStyle = col;
      ctx.fillRect(cx + sx, by + sy + bob, 2, 2);
    }
  }
}

export function drawSpecialEventArt(ctx, ev, opened, animTime = 0) {
  if (!ctx || !ev) return;
  if (ev.presentation === 'unbox') {
    drawPresentBox(ctx, opened, animTime);
    return;
  }
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  if (ev.reward?.kind === 'decor') {
    const id = ev.reward.item_id;
    const cy = id === 'christmas_tree' ? 32 : id === 'reindeer' ? 28 : 26;
    drawFurniture(ctx, id, 24, cy, animTime);
  } else {
    drawPresentBox(ctx, true, animTime);
  }
}

export function createSpecialEventsController({ onClaimed, isBlocked } = {}) {
  const modalEl = document.getElementById('special-event-modal');
  const badgeEl = document.getElementById('special-event-badge');
  const titleEl = document.getElementById('special-event-title');
  const stageBtn = document.getElementById('special-event-stage-btn');
  const canvasEl = document.getElementById('special-event-canvas');
  const tapHintEl = document.getElementById('special-event-tap-hint');
  const rewardEl = document.getElementById('special-event-reward');
  const bodyEl = document.getElementById('special-event-body');
  const errorEl = document.getElementById('special-event-error');
  const actionBtn = document.getElementById('btn-special-event-action');

  if (canvasEl) {
    canvasEl.width = CANVAS_W;
    canvasEl.height = CANVAS_H;
  }
  const ctx = canvasEl?.getContext?.('2d') ?? null;
  if (ctx) ctx.imageSmoothingEnabled = false;

  let catalog = null;
  let queue = [];
  let current = null;
  let opened = false;
  let claimed = false;
  let claiming = false;
  let animTime = 0;
  const dismissedIds = new Set();

  const frameLoop = createFrameLoop((dt) => {
    animTime += dt;
    if (ctx && current) drawSpecialEventArt(ctx, current, opened, animTime);
  });

  function showError(msg) {
    if (!errorEl) return;
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  }

  function renderRewardPill(ev) {
    if (!rewardEl || !ev?.reward) return;
    if (ev.reward.kind === 'decor') {
      const def = catalog?.decor_items?.find((d) => d.id === ev.reward.item_id);
      const name = def?.name || ev.reward.item_id;
      const qty = ev.reward.count || 1;
      rewardEl.textContent = `+${qty} ${name}`;
    } else if (ev.reward.kind === 'points') {
      const amt = Number(ev.reward.amount || 0).toLocaleString();
      rewardEl.replaceChildren(`+${amt} `, createIcon('points', { inline: true }), ' added to your balance!');
    } else {
      rewardEl.textContent = 'Gift claimed!';
    }
  }

  function renderCurrent() {
    if (!current) return;
    const isUnbox = current.presentation === 'unbox';
    if (badgeEl) badgeEl.textContent = isUnbox ? 'SPECIAL EVENT' : 'SPECIAL GIFT';
    if (titleEl) titleEl.textContent = current.title || '';
    if (bodyEl) bodyEl.textContent = current.message || '';

    if (stageBtn) {
      const clickable = isUnbox && !opened && !claiming;
      stageBtn.disabled = !clickable;
      stageBtn.classList.toggle('is-shaking', isUnbox && !opened);
      stageBtn.classList.toggle('is-opened', isUnbox && opened);
      stageBtn.setAttribute('aria-label', clickable ? 'Click to unbox your present' : (current.title || 'Special gift'));
    }
    if (tapHintEl) {
      tapHintEl.hidden = !(isUnbox && !opened);
    }
    if (rewardEl) {
      renderRewardPill(current);
      rewardEl.hidden = isUnbox && !opened;
    }
    if (actionBtn) {
      actionBtn.disabled = claiming;
      if (isUnbox && !opened) {
        actionBtn.textContent = claiming ? 'unboxing…' : 'unbox present!';
      } else if (isUnbox) {
        actionBtn.textContent = 'woohoo, thanks!';
      } else {
        actionBtn.textContent = claiming ? 'claiming…' : 'accept gift!';
      }
    }
    if (ctx) drawSpecialEventArt(ctx, current, opened, animTime);
  }

  async function claimCurrent() {
    if (!current || claimed || claiming) return false;
    claiming = true;
    showError('');
    renderCurrent();
    const target = current;
    try {
      const { res, data } = await fetchJson(`/api/special-events/${encodeURIComponent(target.id)}/claim`, {
        method: 'POST',
      });
      if (res.status === 409) {
        claimed = true;
        opened = true;
        dismissedIds.add(target.id);
        return true;
      }
      if (!res.ok) {
        throw new Error(data?.error || 'Could not claim gift right now — please try again.');
      }
      claimed = true;
      opened = true;
      dismissedIds.add(target.id);
      if (data?.profile && onClaimed) onClaimed(data.profile);
      return true;
    } catch (err) {
      showError(err.message || 'Could not claim gift — please try again.');
      return false;
    } finally {
      claiming = false;
      if (current?.id === target.id) renderCurrent();
    }
  }

  function closeModal() {
    frameLoop.stop();
    if (current) {
      dismissedIds.add(current.id);
      current = null;
    }
    if (modalEl) {
      if (typeof modalEl.close === 'function' && modalEl.open) modalEl.close();
      else modalEl.removeAttribute('open');
    }
    maybeOpenNext();
  }

  function openEvent(ev) {
    current = ev;
    opened = ev.presentation !== 'unbox';
    claimed = false;
    claiming = false;
    animTime = 0;
    showError('');
    renderCurrent();
    if (modalEl) {
      if (typeof modalEl.showModal === 'function') {
        if (!modalEl.open) modalEl.showModal();
      } else {
        modalEl.setAttribute('open', '');
      }
    }
    frameLoop.start();
  }

  function maybeOpenNext() {
    if (!modalEl || current || queue.length === 0) return;
    if (isBlocked && isBlocked()) return;
    const next = queue.shift();
    if (!next || dismissedIds.has(next.id)) {
      maybeOpenNext();
      return;
    }
    openEvent(next);
  }

  stageBtn?.addEventListener('click', async () => {
    if (!current || current.presentation !== 'unbox' || opened || claiming) return;
    await claimCurrent();
  });

  actionBtn?.addEventListener('click', async () => {
    if (!current || claiming) return;
    if (current.presentation === 'unbox' && !opened) {
      await claimCurrent();
      return;
    }
    if (!claimed) {
      const ok = await claimCurrent();
      if (!ok) return;
    }
    closeModal();
  });

  modalEl?.addEventListener('close', () => {
    // Ignore stale async 'close' tasks if the modal was already reopened for the next queued gift.
    if (modalEl.open || modalEl.hasAttribute?.('open')) return;
    frameLoop.stop();
    if (current) {
      dismissedIds.add(current.id);
      current = null;
      maybeOpenNext();
    }
  });

  function setCatalog(cat) {
    catalog = cat;
    if (current) renderCurrent();
  }

  function syncPending(events) {
    const incoming = Array.isArray(events) ? events : [];
    queue = incoming.filter((e) => e && !dismissedIds.has(e.id) && e.id !== current?.id);
    maybeOpenNext();
  }

  function resetForAccount() {
    dismissedIds.clear();
    queue = [];
    if (current) closeModal();
  }

  function isOpen() {
    return Boolean(current || modalEl?.open || modalEl?.hasAttribute?.('open'));
  }

  return {
    setCatalog,
    syncPending,
    maybeOpenNext,
    resetForAccount,
    isOpen,
  };
}
