import { renderCatPreview, renderLegacyMochiPreview, STARTER_CAT } from './cat-sprites.js';

export const STORAGE_REDESIGN_NOTICE_SEEN = 'neko_cat_redesign_v1_seen';

export function isExistingPlayerForRedesign(profile, { hasSeenWelcome = false } = {}) {
  return Boolean(
    hasSeenWelcome
    || profile?.is_synced
    || (profile?.total_runs ?? 0) > 0
    || (profile?.cats?.length ?? 0) > 1,
  );
}

export function shouldShowRedesignPopup(profile, { hasSeenWelcome = false, seenFlag = null } = {}) {
  if (seenFlag === '1' || !profile) return false;
  return isExistingPlayerForRedesign(profile, { hasSeenWelcome });
}

export function createRedesignNoticeController({ isBlocked, hasSeenWelcome, onClosed } = {}) {
  const modalEl = document.getElementById('redesign-notice-modal');
  const oldCanvasEl = document.getElementById('redesign-old-mochi');
  const newCanvasEl = document.getElementById('redesign-new-mochi');
  const closeBtn = document.getElementById('btn-redesign-notice-close');

  let currentProfile = null;
  let seenMem = false;

  function readSeenFlag() {
    if (seenMem) return '1';
    try {
      const val = globalThis.localStorage?.getItem(STORAGE_REDESIGN_NOTICE_SEEN);
      if (val === '1') seenMem = true;
      return val;
    } catch {
      return null;
    }
  }

  function hasSeen() {
    return readSeenFlag() === '1';
  }

  function markSeen() {
    seenMem = true;
    try {
      globalThis.localStorage?.setItem(STORAGE_REDESIGN_NOTICE_SEEN, '1');
    } catch { /* ignore */ }
  }

  function renderComparison() {
    if (oldCanvasEl) renderLegacyMochiPreview(oldCanvasEl);
    if (newCanvasEl) {
      renderCatPreview(
        newCanvasEl,
        STARTER_CAT,
        { hat_id: null, necklace_id: null },
        { friendship: false },
      );
    }
  }

  function close() {
    markSeen();
    if (!modalEl) return;
    if (modalEl.open) {
      if (typeof modalEl.close === 'function') modalEl.close();
      else modalEl.removeAttribute('open');
    }
  }

  function setProfile(profile) {
    currentProfile = profile || null;
  }

  function maybeOpen(profile = currentProfile) {
    if (profile) currentProfile = profile;
    if (!modalEl || modalEl.open) return false;
    if (isBlocked?.()) return false;
    const allowed = shouldShowRedesignPopup(currentProfile, {
      hasSeenWelcome: Boolean(hasSeenWelcome?.()),
      seenFlag: readSeenFlag(),
    });
    if (!allowed) return false;

    renderComparison();
    markSeen();
    if (typeof modalEl.showModal === 'function') modalEl.showModal();
    else modalEl.setAttribute('open', '');
    return true;
  }

  closeBtn?.addEventListener('click', () => close());
  modalEl?.addEventListener('cancel', () => markSeen());
  modalEl?.addEventListener('close', () => {
    markSeen();
    onClosed?.();
  });

  return {
    setProfile,
    markSeen,
    hasSeen,
    isOpen: () => Boolean(modalEl?.open),
    maybeOpen,
    close,
  };
}
