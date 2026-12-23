import { createBadgePill } from './badges.js';
import { getCat, renderCatPreview } from './cat-sprites.js';
import { fetchJson } from './http.js';
import { createIcon } from './icons.js';

function formatDurationSecs(secs) {
  const s = Math.max(0, Math.floor(secs));
  if (s < 60) return `${s}s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
    : `${m}:${String(rem).padStart(2, '0')}`;
}

function formatMetricValue(metric, value) {
  if (metric === 'wpm') return `${value} wpm`;
  if (metric === 'souls_like') return formatDurationSecs(value);
  if (metric === 'tests') return `${value} test${value === 1 ? '' : 's'}`;
  return `${value.toLocaleString()} pts`;
}

export function createLeaderboardController() {
  const rootEl = document.getElementById('leaderboard-root');
  const errorEl = document.getElementById('leaderboard-error');
  const winnerEl = document.getElementById('leaderboard-event-winner');
  const meCardEl = document.getElementById('leaderboard-me');
  const listEl = document.getElementById('leaderboard-list');
  const emptyEl = document.getElementById('leaderboard-empty');
  const metricButtons = Array.from(document.querySelectorAll('[data-lb-metric]'));
  const periodButtons = Array.from(document.querySelectorAll('[data-lb-period]'));

  let metric = 'wpm';
  let period = 'all';

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  }

  function renderPills() {
    for (const btn of metricButtons) {
      const on = btn.dataset.lbMetric === metric;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    for (const btn of periodButtons) {
      const on = btn.dataset.lbPeriod === period;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
  }

  function makeEntryRow(entry, activeMetric, isPinnedMe = false) {
    const row = document.createElement('div');
    row.className = `lb-row${entry.is_you ? ' is-you' : ''}${isPinnedMe ? ' is-me-summary' : ''}`;

    const rankEl = document.createElement('span');
    rankEl.className = `lb-rank${entry.rank <= 3 ? ' top-' + entry.rank : ''}`;
    if (entry.rank >= 1 && entry.rank <= 3) {
      rankEl.replaceChildren(createIcon(`medal_${entry.rank}`), `#${entry.rank}`);
    } else {
      rankEl.textContent = `#${entry.rank}`;
    }

    const whoEl = document.createElement('div');
    whoEl.className = 'lb-who';
    const canvas = document.createElement('canvas');
    canvas.className = 'standing-cat-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    renderCatPreview(canvas, entry.active_cat_id, {
      hat_id: entry.hat_id || null,
      necklace_id: entry.necklace_id || null,
    }, { friendship: entry.is_you ? null : false });
    const nameWrap = document.createElement('div');
    nameWrap.className = 'lb-name-wrap';
    const nameEl = document.createElement('span');
    nameEl.className = 'standing-name';
    nameEl.textContent = entry.nickname;
    nameWrap.appendChild(nameEl);
    const badgePill = createBadgePill(entry.active_badge_id);
    if (badgePill) nameWrap.appendChild(badgePill);
    if (entry.is_you) {
      const tag = document.createElement('span');
      tag.className = 'tag tag-you';
      tag.textContent = 'you';
      nameWrap.appendChild(tag);
    }
    whoEl.append(canvas, nameWrap);

    const secEl = document.createElement('span');
    secEl.className = 'lb-secondary';
    secEl.textContent = entry.secondary;

    const valEl = document.createElement('span');
    valEl.className = `lb-value${activeMetric === 'spent' ? ' is-points' : ''}`;
    valEl.textContent = formatMetricValue(activeMetric, entry.value);

    row.append(rankEl, whoEl, secEl, valEl);
    return row;
  }

  function renderEventWinner(activeEvent) {
    if (!winnerEl) return;
    if (!activeEvent || !activeEvent.claimed_by) {
      winnerEl.hidden = true;
      winnerEl.className = 'battle-panel event-winner-panel rarity-event';
      winnerEl.replaceChildren();
      return;
    }
    const cat = getCat(activeEvent.cat_id);
    const { nickname, claimed_at: claimedAt, active_badge_id: activeBadgeId, is_you: isYou } = activeEvent.claimed_by;
    const dateStr = new Date(claimedAt * 1000).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });

    winnerEl.className = `battle-panel event-winner-panel rarity-event theme-${activeEvent.theme}`;
    winnerEl.replaceChildren();
    const cv = document.createElement('canvas');
    cv.className = 'event-winner-cat';
    cv.setAttribute('aria-hidden', 'true');
    renderCatPreview(cv, cat, null, { friendship: isYou ? null : false });

    const info = document.createElement('div');
    info.className = 'event-winner-info';
    const badge = document.createElement('span');
    badge.className = 'room-badge';
    badge.textContent = `SEASON EVENT WINNER · ${activeEvent.season_label.toUpperCase()}`;
    const nameRow = document.createElement('div');
    nameRow.className = 'event-winner-name-row';
    const nameEl = document.createElement('h3');
    nameEl.className = 'event-winner-name';
    nameEl.textContent = nickname;
    nameRow.appendChild(nameEl);
    const winnerBadge = createBadgePill(activeBadgeId);
    if (winnerBadge) nameRow.appendChild(winnerBadge);
    if (isYou) {
      const tag = document.createElement('span');
      tag.className = 'tag tag-you';
      tag.textContent = 'you';
      nameRow.appendChild(tag);
    }
    const sub = document.createElement('p');
    sub.className = 'room-status';
    sub.textContent = `Claimed ${cat.name} (1 of 1) · ${dateStr}`;
    info.append(badge, nameRow, sub);

    winnerEl.append(cv, info);
    winnerEl.hidden = false;
  }

  function renderBoard(data) {
    renderEventWinner(data.active_event);
    meCardEl.replaceChildren();
    if (data.me) {
      const lbl = document.createElement('span');
      lbl.className = 'field-label';
      lbl.textContent = 'your current standing';
      meCardEl.append(lbl, makeEntryRow(data.me, data.metric, true));
      meCardEl.hidden = false;
    } else {
      const hint = document.createElement('p');
      hint.className = 'room-status lb-me-empty';
      hint.textContent = data.metric === 'spent'
        ? 'You have no recorded Neko Point purchases in this timeframe yet — roll Gacha or visit Cats / House to rank!'
        : data.metric === 'souls_like'
          ? 'Survive 15s+ (≥ 20 WPM) with 100% accuracy in Solo → Souls-like to appear on this leaderboard!'
          : 'Complete a typing test in this timeframe to appear on the leaderboard!';
      meCardEl.appendChild(hint);
      meCardEl.hidden = false;
    }

    listEl.replaceChildren();
    emptyEl.hidden = data.entries.length > 0;
    for (const entry of data.entries) {
      listEl.appendChild(makeEntryRow(entry, data.metric, false));
    }
  }

  let cacheEpoch = 0;
  const syncedEpoch = new Map();
  let reqSeq = 0;

  async function refresh() {
    const seq = ++reqSeq;
    showError('');
    renderPills();
    const key = `${metric}:${period}`;
    const targetEpoch = cacheEpoch;
    const force = targetEpoch > 0 && syncedEpoch.get(key) !== targetEpoch;
    try {
      const qs = new URLSearchParams({ metric, period });
      const { res, data } = await fetchJson(
        `/api/leaderboard?${qs.toString()}`,
        force ? { cache: 'reload' } : undefined,
      );
      if (seq !== reqSeq) return;
      if (!res.ok) throw new Error(data.error || 'could not load leaderboard');
      if (force) syncedEpoch.set(key, targetEpoch);
      renderBoard(data);
    } catch (err) {
      if (seq !== reqSeq) return;
      showError(err.message);
    }
  }

  function invalidate() {
    cacheEpoch += 1;
    if (!rootEl.hidden) refresh();
  }

  for (const btn of metricButtons) {
    btn.addEventListener('click', () => {
      metric = btn.dataset.lbMetric;
      refresh();
    });
  }
  for (const btn of periodButtons) {
    btn.addEventListener('click', () => {
      period = btn.dataset.lbPeriod;
      refresh();
    });
  }

  function show() {
    rootEl.hidden = false;
    refresh();
  }

  function hide() {
    rootEl.hidden = true;
  }

  return { show, hide, invalidate };
}
