import { getCat, renderCatPreview } from './cat-sprites.js';

function formatRunDate(unixSecs) {
  const d = new Date(unixSecs * 1000);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortDate(unixSecs) {
  const d = new Date(unixSecs * 1000);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function createStatsController({ onProfileRefresh }) {
  const rootEl = document.getElementById('stats-root');
  const errorEl = document.getElementById('stats-error');

  // Profile, Display Name & Daily Streak
  const avatarCanvas = document.getElementById('profile-cat-canvas');
  const nameInput = document.getElementById('profile-name-input');
  const saveNameBtn = document.getElementById('btn-save-profile-name');
  const nameMsgEl = document.getElementById('profile-name-msg');
  const profileSubEl = document.getElementById('profile-summary-sub');
  const streakCountEl = document.getElementById('profile-streak-count');
  const streakSubEl = document.getElementById('profile-streak-sub');

  // Sync Code section inside Stats/Profile
  const syncedBadgeEl = document.getElementById('stats-synced-badge');
  const genSyncBtn = document.getElementById('stats-gen-sync');
  const logoutBtn = document.getElementById('stats-logout-btn');
  const syncCodeEl = document.getElementById('stats-sync-code');
  const copySyncBtn = document.getElementById('stats-copy-sync');
  const linkRowEl = document.getElementById('stats-link-row');
  const linkInput = document.getElementById('stats-link-input');
  const linkBtn = document.getElementById('stats-link-btn');
  const syncMsgEl = document.getElementById('stats-sync-msg');

  // Filters, KPIs, Chart & Log
  const durButtons = Array.from(document.querySelectorAll('[data-stats-dur]'));
  const srcButtons = Array.from(document.querySelectorAll('[data-stats-src]'));
  const kpiRunsEl = document.getElementById('kpi-total-runs');
  const kpiBestEl = document.getElementById('kpi-best-wpm');
  const kpiAvgEl = document.getElementById('kpi-avg-wpm');
  const kpiRecentEl = document.getElementById('kpi-recent-wpm');
  const kpiAccEl = document.getElementById('kpi-avg-acc');
  const chartBoxEl = document.getElementById('stats-progress-chart');
  const chartReadoutEl = document.getElementById('stats-chart-readout');
  const logBodyEl = document.getElementById('stats-log-body');
  const logEmptyEl = document.getElementById('stats-log-empty');

  let profile = null;
  let durFilter = 'all';
  let srcFilter = 'all';
  let latestStats = null;

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  }

  function nextDailyBonus(streakDays) {
    return Math.min(150, 30 + streakDays * 15);
  }

  function renderProfileHeader() {
    if (!profile) return;
    const cat = getCat(profile.active_cat_id);
    renderCatPreview(avatarCanvas, cat);
    if (document.activeElement !== nameInput) {
      nameInput.value = profile.nickname || 'Neko';
    }
    profileSubEl.textContent = `${cat.name} equipped · ${profile.cats.length} cats · ★ ${profile.points} pts`;

    streakCountEl.textContent = `🔥 ${profile.streak_days}d streak · best ${profile.best_streak}d`;
    if (profile.daily_claimed_today) {
      streakSubEl.textContent = `✓ Today's daily check-in claimed · come back tomorrow for +${nextDailyBonus(profile.streak_days)} bonus pts!`;
    } else {
      streakSubEl.textContent = `Complete 1 typing test today (Solo or Battle) for +${nextDailyBonus(profile.streak_days)} bonus Neko Points!`;
    }

    const synced = Boolean(profile.is_synced);
    syncedBadgeEl.hidden = !synced;
    syncedBadgeEl.textContent = '✓ synced';
    logoutBtn.hidden = !synced;
    linkRowEl.hidden = synced;
    genSyncBtn.textContent = synced ? 'new sync code' : 'generate sync code';
  }

  function renderFilterPills() {
    for (const btn of durButtons) {
      const on = btn.dataset.statsDur === durFilter;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    for (const btn of srcButtons) {
      const on = btn.dataset.statsSrc === srcFilter;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
  }

  function renderChart(runsNewestFirst) {
    const chrono = [...runsNewestFirst].reverse();
    if (chrono.length === 0) {
      chartBoxEl.innerHTML = '<p class="chart-empty">Complete a Solo or Battle test to plot your typing progress here.</p>';
      chartReadoutEl.textContent = '';
      return;
    }

    const w = 640;
    const h = 176;
    const padL = 36;
    const padR = 16;
    const padT = 18;
    const padB = 26;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;

    const maxWpm = Math.max(40, Math.ceil((Math.max(...chrono.map((r) => r.net_wpm)) + 10) / 10) * 10);
    const xAt = (i) => chrono.length === 1 ? padL + innerW / 2 : padL + (i / (chrono.length - 1)) * innerW;
    const yWpm = (v) => padT + innerH - (v / maxWpm) * innerH;
    const yAcc = (acc) => padT + innerH - (Math.max(0, Math.min(100, acc)) / 100) * innerH;

    const wpmPts = chrono.map((r, i) => `${xAt(i).toFixed(1)},${yWpm(r.net_wpm).toFixed(1)}`);
    const accPts = chrono.map((r, i) => `${xAt(i).toFixed(1)},${yAcc(r.accuracy).toFixed(1)}`);
    const areaPts = chrono.length > 1
      ? `${xAt(0).toFixed(1)},${(padT + innerH).toFixed(1)} ${wpmPts.join(' ')} ${xAt(chrono.length - 1).toFixed(1)},${(padT + innerH).toFixed(1)}`
      : '';

    const gridLines = [0, 0.5, 1].map((frac) => {
      const y = (padT + innerH * (1 - frac)).toFixed(1);
      const label = Math.round(maxWpm * frac);
      return `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" class="chart-grid" />
              <text x="${padL - 6}" y="${Number(y) + 3}" text-anchor="end" class="chart-label">${label}</text>`;
    }).join('');

    const firstDate = formatShortDate(chrono[0].created_at);
    const lastDate = formatShortDate(chrono[chrono.length - 1].created_at);

    const dots = chrono.map((r, i) => {
      const cx = xAt(i).toFixed(1);
      const cy = yWpm(r.net_wpm).toFixed(1);
      return `<circle cx="${cx}" cy="${cy}" r="4" class="chart-dot" data-run-idx="${i}" tabindex="0" />`;
    }).join('');

    chartBoxEl.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" class="progress-svg" aria-label="WPM and accuracy over time">
        ${gridLines}
        ${areaPts ? `<polygon points="${areaPts}" class="chart-area" />` : ''}
        ${chrono.length > 1 ? `<polyline points="${accPts.join(' ')}" class="chart-acc-line" />` : ''}
        ${chrono.length > 1 ? `<polyline points="${wpmPts.join(' ')}" class="chart-line" />` : ''}
        ${dots}
        <text x="${padL}" y="${h - 6}" text-anchor="start" class="chart-label">${firstDate}</text>
        <text x="${w - padR}" y="${h - 6}" text-anchor="end" class="chart-label">${lastDate}</text>
      </svg>`;

    const showReadout = (idx) => {
      const r = chrono[idx];
      if (!r) return;
      const cat = getCat(r.cat_id);
      const dur = r.duration_secs === 60 ? '1m' : '30s';
      chartReadoutEl.textContent = `${formatRunDate(r.created_at)} · ${r.net_wpm} wpm (raw ${r.raw_wpm}) · ${r.accuracy.toFixed(1)}% acc · ${r.source} ${dur} · ${cat.name}`;
    };

    showReadout(chrono.length - 1);
    for (const dot of chartBoxEl.querySelectorAll('.chart-dot')) {
      const idx = Number(dot.dataset.runIdx);
      dot.addEventListener('mouseenter', () => showReadout(idx));
      dot.addEventListener('focus', () => showReadout(idx));
      dot.addEventListener('click', () => showReadout(idx));
    }
  }

  function renderStats(data) {
    latestStats = data;
    const s = data.summary;
    kpiRunsEl.textContent = String(s.total_runs);
    kpiBestEl.textContent = String(s.best_wpm);
    kpiAvgEl.textContent = s.avg_wpm.toFixed(1);
    kpiRecentEl.textContent = s.recent_10_avg_wpm.toFixed(1);
    kpiAccEl.textContent = `${s.avg_accuracy.toFixed(1)}%`;

    renderChart(data.runs);

    logBodyEl.replaceChildren();
    logEmptyEl.hidden = data.runs.length > 0;
    for (const r of data.runs) {
      const tr = document.createElement('tr');
      const cat = getCat(r.cat_id);
      const dur = r.duration_secs === 60 ? '1m' : '30s';
      tr.innerHTML = `
        <td>${formatRunDate(r.created_at)}</td>
        <td><span class="tag ${r.source === 'battle' ? 'tag-you' : 'tag-bot'}">${r.source} ${dur}</span></td>
        <td class="col-wpm">${r.net_wpm}</td>
        <td>${r.raw_wpm}</td>
        <td>${r.accuracy.toFixed(1)}%</td>
        <td>${cat.name}</td>
        <td class="col-pts">+${r.points_awarded}</td>`;
      logBodyEl.appendChild(tr);
    }
  }

  async function fetchStats() {
    showError('');
    renderFilterPills();
    try {
      const qs = new URLSearchParams({ duration: durFilter, source: srcFilter });
      const res = await fetch(`/api/stats?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'could not load stats');
      renderStats(data);
    } catch (err) {
      showError(err.message);
    }
  }

  async function saveDisplayName() {
    const clean = nameInput.value.trim().slice(0, 16);
    if (!clean) {
      nameMsgEl.textContent = 'Enter a display name first.';
      return;
    }
    nameMsgEl.textContent = '';
    try {
      const res = await fetch('/api/profile/update', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nickname: clean }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'could not update name');
      nameMsgEl.textContent = `Saved as ${data.nickname}!`;
      await onProfileRefresh();
    } catch (err) {
      nameMsgEl.textContent = err.message;
    }
  }

  saveNameBtn.addEventListener('click', saveDisplayName);
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveDisplayName();
  });

  genSyncBtn.addEventListener('click', async () => {
    syncMsgEl.textContent = '';
    try {
      const res = await fetch('/api/profile/sync-code', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'failed');
      syncCodeEl.textContent = data.sync_code;
      syncCodeEl.hidden = false;
      copySyncBtn.hidden = false;
      syncMsgEl.textContent = 'Save this code — enter it on another device to sync your cats, house & stats.';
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
      syncCodeEl.hidden = true;
      copySyncBtn.hidden = true;
      await onProfileRefresh();
      await fetchStats();
      syncMsgEl.textContent = 'Logged out on this browser. Enter your Sync Code anytime to return.';
    } catch (err) {
      syncMsgEl.textContent = err.message;
    }
  });

  copySyncBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(syncCodeEl.textContent);
      copySyncBtn.textContent = 'copied!';
      setTimeout(() => { copySyncBtn.textContent = 'copy'; }, 1400);
    } catch { /* ignore */ }
  });

  linkBtn.addEventListener('click', async () => {
    const code = linkInput.value.trim().toUpperCase();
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
      linkInput.value = '';
      syncMsgEl.textContent = `Linked! Welcome back, ${data.nickname}.`;
      await onProfileRefresh();
      await fetchStats();
    } catch (err) {
      syncMsgEl.textContent = err.message;
    }
  });

  for (const btn of durButtons) {
    btn.addEventListener('click', () => {
      durFilter = btn.dataset.statsDur;
      fetchStats();
    });
  }
  for (const btn of srcButtons) {
    btn.addEventListener('click', () => {
      srcFilter = btn.dataset.statsSrc;
      fetchStats();
    });
  }

  function setProfile(prof) {
    profile = prof;
    if (!rootEl.hidden) renderProfileHeader();
  }

  function show() {
    rootEl.hidden = false;
    nameMsgEl.textContent = '';
    syncMsgEl.textContent = '';
    renderProfileHeader();
    fetchStats();
  }

  function hide() {
    rootEl.hidden = true;
  }

  return { setProfile, show, hide, getLatest: () => latestStats };
}
