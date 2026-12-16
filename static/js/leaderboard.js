import { renderCatPreview } from './cat-sprites.js';

function formatRankBadge(rank) {
  if (rank === 1) return '🥇 #1';
  if (rank === 2) return '🥈 #2';
  if (rank === 3) return '🥉 #3';
  return `#${rank}`;
}

function formatMetricValue(metric, value) {
  if (metric === 'wpm') return `${value} wpm`;
  if (metric === 'tests') return `${value} test${value === 1 ? '' : 's'}`;
  return `${value.toLocaleString()} pts`;
}

export function createLeaderboardController() {
  const rootEl = document.getElementById('leaderboard-root');
  const errorEl = document.getElementById('leaderboard-error');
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
    rankEl.textContent = formatRankBadge(entry.rank);

    const whoEl = document.createElement('div');
    whoEl.className = 'lb-who';
    const canvas = document.createElement('canvas');
    canvas.className = 'standing-cat-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    renderCatPreview(canvas, entry.active_cat_id, {
      hat_id: entry.hat_id || null,
      necklace_id: entry.necklace_id || null,
    });
    const nameWrap = document.createElement('div');
    nameWrap.className = 'lb-name-wrap';
    const nameEl = document.createElement('span');
    nameEl.className = 'standing-name';
    nameEl.textContent = entry.nickname;
    nameWrap.appendChild(nameEl);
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

  function renderBoard(data) {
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

  async function refresh() {
    showError('');
    renderPills();
    try {
      const qs = new URLSearchParams({ metric, period });
      const res = await fetch(`/api/leaderboard?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'could not load leaderboard');
      renderBoard(data);
    } catch (err) {
      showError(err.message);
    }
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

  return { show, hide, refresh };
}
