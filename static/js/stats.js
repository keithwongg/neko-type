import { BADGES, createBadgeMedallion, createBadgePill } from './badges.js';
import { getCat, renderCatPreview } from './cat-sprites.js';
import { fetchJson } from './http.js';
import { createIcon } from './icons.js';
import { wireSyncControls } from './sync-ui.js';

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

function formatIsoDateLabel(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function heatmapLevel(count) {
  if (!count) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  if (count <= 9) return 3;
  return 4;
}

export function createStatsController({ onProfileRefresh, onLogout, onboarding = null }) {
  const rootEl = document.getElementById('stats-root');
  const errorEl = document.getElementById('stats-error');

  // Profile, Display Name & Daily Streak
  const avatarCanvas = document.getElementById('profile-cat-canvas');
  const nameInput = document.getElementById('profile-name-input');
  const saveNameBtn = document.getElementById('btn-save-profile-name');
  const nameMsgEl = document.getElementById('profile-name-msg');
  const profileSubEl = document.getElementById('profile-summary-sub');
  const activeBadgeEl = document.getElementById('profile-active-badge');
  const badgesCountEl = document.getElementById('profile-badges-count');
  const badgesGridEl = document.getElementById('profile-badges-grid');
  const streakCountEl = document.getElementById('profile-streak-count');
  const streakSubEl = document.getElementById('profile-streak-sub');
  const heatmapEl = document.getElementById('streak-heatmap');
  const heatmapReadoutEl = document.getElementById('streak-heatmap-readout');

  // Sync Code section inside Profile
  const syncedBadgeEl = document.getElementById('stats-synced-badge');
  const codeRowEl = document.getElementById('stats-code-row');
  const genSyncBtn = document.getElementById('stats-gen-sync');
  const logoutBtn = document.getElementById('stats-logout-btn');
  const syncCodeEl = document.getElementById('stats-sync-code');
  const copySyncBtn = document.getElementById('stats-copy-sync');
  const linkRowEl = document.getElementById('stats-link-row');
  const linkInput = document.getElementById('stats-link-input');
  const linkBtn = document.getElementById('stats-link-btn');
  const restoreBackupBtn = document.getElementById('stats-restore-backup-btn');
  const restoreBackupInput = document.getElementById('stats-restore-backup-input');
  const syncMsgEl = document.getElementById('stats-sync-msg');

  // Tutorial & Onboarding panel inside Profile
  const onboardingReplayAllBtn = document.getElementById('btn-onboarding-replay-all');
  const onboardingResetBtn = document.getElementById('btn-onboarding-reset');
  const onboardingTopicPillsEl = document.getElementById('onboarding-topic-pills');
  const onboardingMsgEl = document.getElementById('onboarding-msg');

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
  let lastPlayerId = null;
  let revealedSyncCode = '';
  let durFilter = 'all';
  let srcFilter = 'all';
  let savingBadge = false;

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  }

  function setNameMsg(msg) {
    nameMsgEl.textContent = msg;
    nameMsgEl.hidden = !msg;
  }

  function nextDailyBonus(streakDays) {
    return Math.min(150, 30 + streakDays * 15);
  }

  async function toggleBadge(badgeId, isEquipped) {
    if (savingBadge || !profile) return;
    savingBadge = true;
    showError('');
    const startPlayerId = profile.player_id;
    const prevBadgeId = profile.active_badge_id ?? null;
    const nextBadgeId = isEquipped ? null : badgeId;
    profile = { ...profile, active_badge_id: nextBadgeId };
    renderBadges();
    try {
      const { res, data } = await fetchJson('/api/profile/update', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ active_badge_id: nextBadgeId }),
      });
      if (!res.ok) throw new Error(data.error || 'could not update badge');
      if (!data?.player_id || data.player_id === startPlayerId) {
        await onProfileRefresh(data);
      }
    } catch (err) {
      if (profile?.player_id === startPlayerId) {
        profile = { ...profile, active_badge_id: prevBadgeId };
        renderBadges();
      }
      showError(err.message);
    } finally {
      savingBadge = false;
    }
  }

  function renderBadges() {
    if (!profile || !badgesGridEl || !badgesCountEl) return;
    if (activeBadgeEl) {
      const pill = createBadgePill(profile.active_badge_id, { showLabel: true });
      activeBadgeEl.replaceChildren(...(pill ? [pill] : []));
      activeBadgeEl.hidden = !pill;
    }
    const progressById = new Map((profile.badges || []).map((b) => [b.id, b]));
    let unlockedCount = 0;
    badgesGridEl.replaceChildren();

    for (const def of BADGES) {
      const prog = progressById.get(def.id) || { unlocked: false, current: 0, target: 0 };
      if (prog.unlocked) unlockedCount += 1;
      const isEquipped = prog.unlocked && profile.active_badge_id === def.id;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `badge-card badge-${def.id}${prog.unlocked ? '' : ' is-locked'}${isEquipped ? ' is-equipped' : ''}`;
      btn.disabled = !prog.unlocked;
      btn.setAttribute('aria-pressed', String(isEquipped));

      const medal = createBadgeMedallion(def.id, 'badge-card-medallion');
      const body = document.createElement('span');
      body.className = 'badge-card-body';
      const top = document.createElement('span');
      top.className = 'badge-card-top';
      const title = document.createElement('span');
      title.className = 'badge-card-title';
      title.textContent = def.name;
      const state = document.createElement('span');
      state.className = `badge-card-state${isEquipped ? ' is-equipped' : ''}`;
      state.textContent = isEquipped ? 'equipped' : (prog.unlocked ? 'equip' : 'locked');
      top.append(title, state);

      const desc = document.createElement('span');
      desc.className = 'badge-card-desc';
      desc.textContent = def.description;

      const meta = document.createElement('span');
      meta.className = 'badge-card-progress';
      meta.textContent = `${Number(prog.current).toLocaleString()} / ${Number(prog.target).toLocaleString()}`;

      body.append(top, desc, meta);
      btn.append(medal, body);
      if (prog.unlocked) {
        btn.addEventListener('click', () => toggleBadge(def.id, isEquipped));
      }
      badgesGridEl.appendChild(btn);
    }

    badgesCountEl.textContent = `${unlockedCount} / ${BADGES.length} unlocked`;
  }

  function renderProfileHeader() {
    if (!profile) return;
    const cat = getCat(profile.active_cat_id);
    renderCatPreview(avatarCanvas, cat);
    if (document.activeElement !== nameInput) {
      nameInput.value = profile.nickname || 'Neko';
    }
    profileSubEl.replaceChildren(
      `${cat.name} equipped · ${profile.cats.length} cat${profile.cats.length === 1 ? '' : 's'} · `,
      createIcon('points', { inline: true }),
      `${profile.points} pts`,
    );
    renderBadges();

    streakCountEl.replaceChildren(
      createIcon('streak', { inline: true }),
      `${profile.streak_days}d streak · best ${profile.best_streak}d`,
    );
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

    const visibleCode = revealedSyncCode || profile.sync_code || '';
    if (visibleCode) {
      syncCodeEl.textContent = visibleCode;
      codeRowEl.hidden = false;
    } else {
      syncCodeEl.textContent = '';
      codeRowEl.hidden = true;
      if (synced && !syncMsgEl.textContent) {
        syncMsgEl.textContent = 'Account synced. Save your sync code when generated, or generate a new code to rotate it.';
      }
    }
    renderOnboardingPanel();
  }

  function setOnboardingMsg(msg) {
    if (!onboardingMsgEl) return;
    onboardingMsgEl.textContent = msg;
    onboardingMsgEl.hidden = !msg;
  }

  function renderOnboardingPanel() {
    if (!onboardingTopicPillsEl) return;
    const topics = onboarding?.getTopics?.() || [];
    const synced = Boolean(profile?.is_synced);
    const seen = new Set(Array.isArray(profile?.onboarding_seen) ? profile.onboarding_seen : []);
    if (onboardingResetBtn) onboardingResetBtn.hidden = !synced;
    const btns = [];
    for (const topic of topics) {
      const isSeen = synced && seen.has(topic.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mode-pill onboarding-topic-pill${isSeen ? ' is-seen' : ''}`;
      btn.dataset.onboardingTopic = topic.id;
      btn.textContent = isSeen ? `✓ ${topic.label}` : topic.label;
      btn.setAttribute('aria-label', `Replay ${topic.label} onboarding`);
      btns.push(btn);
    }
    onboardingTopicPillsEl.replaceChildren(...btns);
  }

  function renderHeatmap(dailyActivity, todayUtc) {
    const counts = dailyActivity || {};
    const endDate = todayUtc ? new Date(`${todayUtc}T00:00:00Z`) : new Date();
    const endDayOfWeek = endDate.getUTCDay(); // 0 = Sun .. 6 = Sat
    const weeks = 53;
    const totalDays = (weeks - 1) * 7 + endDayOfWeek + 1;
    const startMs = endDate.getTime() - (totalDays - 1) * 86_400_000;

    const cell = 9;
    const gap = 3;
    const pitch = cell + gap;
    const leftPad = 24;
    const topPad = 14;
    const svgW = leftPad + weeks * pitch;
    const svgH = topPad + 7 * pitch;

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    let lastMonth = -1;
    const monthLabels = [];
    const cells = [];

    for (let i = 0; i < totalDays; i++) {
      const dt = new Date(startMs + i * 86_400_000);
      const iso = dt.toISOString().slice(0, 10);
      const col = Math.floor(i / 7);
      const row = i % 7;
      const x = leftPad + col * pitch;
      const y = topPad + row * pitch;

      if (row === 0) {
        const m = dt.getUTCMonth();
        if (m !== lastMonth) {
          lastMonth = m;
          monthLabels.push(`<text x="${x}" y="9" class="hm-label">${monthNames[m]}</text>`);
        }
      }

      const cnt = counts[iso] || 0;
      const lvl = heatmapLevel(cnt);
      cells.push(
        `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" class="hm-cell hm-${lvl}" data-hm-date="${iso}" data-hm-count="${cnt}" />`,
      );
    }

    const dayLabels = [
      `<text x="0" y="${topPad + 1 * pitch + 7}" class="hm-label">Mon</text>`,
      `<text x="0" y="${topPad + 3 * pitch + 7}" class="hm-label">Wed</text>`,
      `<text x="0" y="${topPad + 5 * pitch + 7}" class="hm-label">Fri</text>`,
    ].join('');

    heatmapEl.innerHTML = `
      <div class="heatmap-scroll">
        <svg viewBox="0 0 ${svgW} ${svgH}" class="heatmap-svg" role="img" aria-label="Typing tests per day over the past year">
          ${monthLabels.join('')}
          ${dayLabels}
          ${cells.join('')}
        </svg>
      </div>
      <div class="heatmap-legend">
        <span>Less</span>
        <i class="hm-swatch hm-0" title="0 tests"></i>
        <i class="hm-swatch hm-1" title="1-2 tests"></i>
        <i class="hm-swatch hm-2" title="3-5 tests"></i>
        <i class="hm-swatch hm-3" title="6-9 tests"></i>
        <i class="hm-swatch hm-4" title="10+ tests"></i>
        <span>More</span>
      </div>`;

    const scrollWrap = heatmapEl.querySelector('.heatmap-scroll');
    if (scrollWrap) scrollWrap.scrollLeft = scrollWrap.scrollWidth;

    const todayCnt = counts[todayUtc] || 0;
    const showDay = (iso, cnt) => {
      heatmapReadoutEl.textContent = `${formatIsoDateLabel(iso)} · ${cnt} test${cnt === 1 ? '' : 's'}`;
    };
    if (todayUtc) showDay(todayUtc, todayCnt);

    const svg = heatmapEl.querySelector('.heatmap-svg');
    if (svg) {
      svg.addEventListener('pointermove', (evt) => {
        const target = evt.target;
        if (target?.dataset?.hmDate) {
          showDay(target.dataset.hmDate, Number(target.dataset.hmCount || 0));
        }
      });
    }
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
    const xAt = (i) => (chrono.length === 1 ? padL + innerW / 2 : padL + (i / (chrono.length - 1)) * innerW);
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
      return `<circle cx="${cx}" cy="${cy}" r="3.2" class="chart-dot" />`;
    }).join('');

    const initIdx = chrono.length - 1;
    const initX = xAt(initIdx).toFixed(1);
    const initY = yWpm(chrono[initIdx].net_wpm).toFixed(1);

    chartBoxEl.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" class="progress-svg" aria-label="WPM and accuracy over time">
        ${gridLines}
        ${areaPts ? `<polygon points="${areaPts}" class="chart-area" />` : ''}
        ${chrono.length > 1 ? `<polyline points="${accPts.join(' ')}" class="chart-acc-line" />` : ''}
        ${chrono.length > 1 ? `<polyline points="${wpmPts.join(' ')}" class="chart-line" />` : ''}
        <line x1="${initX}" y1="${padT}" x2="${initX}" y2="${padT + innerH}" class="chart-crosshair" />
        ${dots}
        <circle cx="${initX}" cy="${initY}" r="5.5" class="chart-dot-active" />
        <text x="${padL}" y="${h - 6}" text-anchor="start" class="chart-label">${firstDate}</text>
        <text x="${w - padR}" y="${h - 6}" text-anchor="end" class="chart-label">${lastDate}</text>
      </svg>`;

    const svg = chartBoxEl.querySelector('.progress-svg');
    const crosshair = chartBoxEl.querySelector('.chart-crosshair');
    const activeDot = chartBoxEl.querySelector('.chart-dot-active');

    const selectIndex = (idx) => {
      const r = chrono[idx];
      if (!r) return;
      const cx = xAt(idx).toFixed(1);
      const cy = yWpm(r.net_wpm).toFixed(1);
      crosshair.setAttribute('x1', cx);
      crosshair.setAttribute('x2', cx);
      activeDot.setAttribute('cx', cx);
      activeDot.setAttribute('cy', cy);

      const cat = getCat(r.cat_id);
      const fmtSouls = (s) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
      const dur = r.mode === 'souls_like'
        ? `souls ${fmtSouls(r.duration_secs)}`
        : r.duration_secs === 0
          ? (r.mode === 'duel' ? 'duel' : r.mode === 'train' ? 'train' : r.mode === 'infinite' ? '∞' : r.mode === 'quote_infinite' ? 'chat ∞' : r.mode === 'quote' ? 'chat' : 'story')
          : r.duration_secs === 60 ? '1m' : '30s';
      chartReadoutEl.textContent = `${formatRunDate(r.created_at)} · ${r.net_wpm} wpm (raw ${r.raw_wpm}) · ${r.accuracy.toFixed(1)}% acc · ${r.source} ${dur} · ${cat.name}`;
    };

    const scrubFromEvent = (evt) => {
      const rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      const svgX = ((evt.clientX - rect.left) / rect.width) * w;
      const frac = Math.max(0, Math.min(1, (svgX - padL) / innerW));
      const idx = chrono.length === 1 ? 0 : Math.round(frac * (chrono.length - 1));
      selectIndex(idx);
    };

    selectIndex(initIdx);
    svg.addEventListener('pointermove', scrubFromEvent);
    svg.addEventListener('pointerdown', (evt) => {
      svg.setPointerCapture?.(evt.pointerId);
      scrubFromEvent(evt);
    });
  }

  function renderStats(data) {
    const s = data.summary;
    kpiRunsEl.textContent = String(s.total_runs);
    kpiBestEl.textContent = String(s.best_wpm);
    kpiAvgEl.textContent = s.avg_wpm.toFixed(1);
    kpiRecentEl.textContent = s.recent_10_avg_wpm.toFixed(1);
    kpiAccEl.textContent = `${s.avg_accuracy.toFixed(1)}%`;

    renderHeatmap(data.daily_activity, data.today_utc);
    renderChart(data.runs);

    logBodyEl.replaceChildren();
    logEmptyEl.hidden = data.runs.length > 0;
    for (const r of data.runs) {
      const tr = document.createElement('tr');
      const cat = getCat(r.cat_id);
      const fmtSouls = (s) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
      const dur = r.mode === 'souls_like'
        ? `souls ${fmtSouls(r.duration_secs)}`
        : r.duration_secs === 0
          ? (r.mode === 'duel' ? 'duel' : r.mode === 'train' ? 'train' : r.mode === 'infinite' ? '∞' : r.mode === 'quote_infinite' ? 'chat ∞' : r.mode === 'quote' ? 'chat' : 'story')
          : r.duration_secs === 60 ? '1m' : '30s';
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

  let statsReqSeq = 0;
  let syncActionBusy = false;

  async function fetchStats() {
    const seq = ++statsReqSeq;
    showError('');
    renderFilterPills();
    try {
      const qs = new URLSearchParams({ duration: durFilter, source: srcFilter });
      const { res, data } = await fetchJson(`/api/stats?${qs.toString()}`);
      if (seq !== statsReqSeq) return;
      if (!res.ok) throw new Error(data.error || 'could not load stats');
      renderStats(data);
    } catch (err) {
      if (seq !== statsReqSeq) return;
      showError(err.message);
    }
  }

  async function saveDisplayName() {
    const clean = nameInput.value.trim().slice(0, 16);
    if (!clean) {
      setNameMsg('Enter a display name first.');
      return;
    }
    setNameMsg('');
    try {
      const { res, data } = await fetchJson('/api/profile/update', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nickname: clean }),
      });
      if (!res.ok) throw new Error(data.error || 'could not update name');
      setNameMsg(`Saved as ${data.nickname}!`);
      await onProfileRefresh();
    } catch (err) {
      setNameMsg(err.message);
    }
  }

  saveNameBtn.addEventListener('click', saveDisplayName);
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveDisplayName();
  });

  wireSyncControls({
    genBtn: genSyncBtn,
    copyBtn: copySyncBtn,
    codeEl: syncCodeEl,
    codeRowEl: codeRowEl,
    genMsgEl: syncMsgEl,
    linkInput,
    linkBtn,
    backupBtn: restoreBackupBtn,
    backupInput: restoreBackupInput,
    linkMsgEl: syncMsgEl,
    isBusy: () => syncActionBusy,
    setBusy: (v) => { syncActionBusy = v; },
    async onGenerated(data) {
      revealedSyncCode = data?.sync_code || '';
      await onProfileRefresh();
    },
    async onLinked(data) {
      revealedSyncCode = '';
      syncMsgEl.textContent = `Linked! Welcome back, ${data.nickname}.`;
      await onProfileRefresh();
      await fetchStats();
    },
    async onRestored(data) {
      revealedSyncCode = '';
      const nick = data.profile?.nickname || 'Neko';
      syncMsgEl.textContent = data.mode === 'relinked'
        ? `Linked back to ${nick}'s live account!`
        : `Restored ${nick}'s signed backup!`;
      await onProfileRefresh();
      await fetchStats();
    },
  });

  logoutBtn.addEventListener('click', async () => {
    if (syncActionBusy) return;
    syncActionBusy = true;
    logoutBtn.disabled = true;
    syncMsgEl.textContent = '';
    try {
      const res = await fetch('/api/profile/logout', { method: 'POST' });
      if (!res.ok) throw new Error('logout failed');
      statsReqSeq += 1;
      revealedSyncCode = '';
      codeRowEl.hidden = true;
      await onProfileRefresh();
      syncMsgEl.textContent = 'Logged out on this browser. Enter your Sync Code anytime to return.';
      if (onLogout) {
        onLogout();
      } else {
        await fetchStats();
      }
    } catch (err) {
      syncMsgEl.textContent = err.message;
    } finally {
      syncActionBusy = false;
      logoutBtn.disabled = false;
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
    const nextId = prof?.player_id || null;
    if (lastPlayerId && nextId !== lastPlayerId) {
      revealedSyncCode = '';
    }
    lastPlayerId = nextId;
    profile = prof;
    if (!rootEl.hidden) renderProfileHeader();
  }

  if (onboardingReplayAllBtn) {
    onboardingReplayAllBtn.addEventListener('click', () => {
      setOnboardingMsg('');
      onboarding?.onReplayAll?.();
    });
  }

  if (onboardingResetBtn) {
    onboardingResetBtn.addEventListener('click', async () => {
      if (!onboarding?.onResetOnboarding) return;
      onboardingResetBtn.disabled = true;
      setOnboardingMsg('');
      try {
        const res = await onboarding.onResetOnboarding();
        if (res?.ok) {
          setOnboardingMsg('Onboarding reset — the tour will show again when you leave Profile, or click Replay full tour now.');
          renderOnboardingPanel();
        } else {
          setOnboardingMsg(res?.error || 'Could not reset onboarding.');
        }
      } finally {
        onboardingResetBtn.disabled = false;
      }
    });
  }

  if (onboardingTopicPillsEl) {
    onboardingTopicPillsEl.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('[data-onboarding-topic]');
      if (!btn) return;
      setOnboardingMsg('');
      onboarding?.onReplayTopic?.(btn.dataset.onboardingTopic);
    });
  }

  function show() {
    rootEl.hidden = false;
    setNameMsg('');
    setOnboardingMsg('');
    syncMsgEl.textContent = '';
    renderProfileHeader();
    fetchStats();
  }

  function hide() {
    revealedSyncCode = '';
    rootEl.hidden = true;
  }

  return {
    setProfile,
    show,
    hide,
    hasRevealedSyncCode: () => Boolean(revealedSyncCode),
  };
}
