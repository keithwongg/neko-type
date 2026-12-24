export const QWERTY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const MAX_CUSTOM_PAIRS = 8;
const PAIR_MIN_ATTEMPTS = 5;

function bandRank(band) {
  if (band === 'weak') return 3;
  if (band === 'watch') return 2;
  if (band === 'strong') return 1;
  return 0;
}

function summarizeGroup(rows) {
  let hits = 0;
  let misses = 0;
  let weightedMs = 0;
  let worstWeakness = 0;
  let worstBand = 'untested';
  for (const r of rows) {
    const h = r.hits || 0;
    const m = r.misses || 0;
    hits += h;
    misses += m;
    weightedMs += (r.avg_ms || 0) * h;
    if ((r.weakness || 0) > worstWeakness) worstWeakness = r.weakness || 0;
    if (bandRank(r.band) > bandRank(worstBand)) worstBand = r.band;
  }
  const attempts = hits + misses;
  const accuracy = attempts > 0 ? Math.round((hits / attempts) * 1000) / 10 : 0;
  const avg_ms = hits > 0 ? Math.round(weightedMs / hits) : 0;
  return { band: worstBand, accuracy, avg_ms, attempts, weakness: worstWeakness };
}

// Derive single-key heatmap mastery directly from letter-pair stats (no redundant DB table).
// Uses pairs landing on `letter` (attempts >= 5), falling back to pairs starting with `letter`.
export function deriveKeyMastery(pairs = []) {
  const byLetter = new Map();
  for (const row of QWERTY_ROWS) {
    for (const ch of row) {
      byLetter.set(ch, {
        band: 'untested',
        accuracy: 0,
        avg_ms: 0,
        attempts: 0,
        weakness: 0,
        pairs: [],
      });
    }
  }
  const list = Array.isArray(pairs) ? pairs : [];
  for (const [ch, entry] of byLetter.entries()) {
    const related = list.filter((p) => typeof p?.pair === 'string' && p.pair.length === 2 && (p.pair[0] === ch || p.pair[1] === ch));
    entry.pairs = related;
    const landing = related.filter((p) => p.pair[1] === ch && ((p.hits || 0) + (p.misses || 0)) >= PAIR_MIN_ATTEMPTS);
    const starting = related.filter((p) => p.pair[0] === ch && ((p.hits || 0) + (p.misses || 0)) >= PAIR_MIN_ATTEMPTS);
    const source = landing.length > 0 ? landing : starting;
    if (source.length > 0) {
      Object.assign(entry, summarizeGroup(source));
    }
  }
  return byLetter;
}

export function renderDrillResults(container, pairSummary = []) {
  if (!container) return;
  const list = Array.isArray(pairSummary) ? pairSummary : [];
  if (list.length === 0) {
    container.replaceChildren();
    container.hidden = true;
    return;
  }
  container.hidden = false;
  container.replaceChildren();

  const label = document.createElement('span');
  label.className = 'metric-label train-res-label';
  label.textContent = 'target pair results';
  container.appendChild(label);

  const row = document.createElement('div');
  row.className = 'train-res-chips';
  for (const item of list) {
    const chip = document.createElement('span');
    const band = item.accuracy < 90 ? 'weak' : item.accuracy < 96 ? 'watch' : 'strong';
    chip.className = `train-pair-chip is-${band}`;

    const code = document.createElement('strong');
    code.textContent = String(item.pair || '').toUpperCase();
    const meta = document.createElement('span');
    meta.textContent = ` ${Math.round(item.accuracy)}% · ${item.avg_ms}ms`;

    chip.append(code, meta);
    row.appendChild(chip);
  }
  container.appendChild(row);
}

export function createTrainController({ container, onStartDrill, fetchImpl = fetch } = {}) {
  let mastery = { total_attempts: 0, tracked_pairs: 0, median_ms: 0, pairs: [], top_weak: [] };
  let mode = 'auto'; // 'auto' | 'custom'
  let selectedPairs = [];
  let wordCount = 25;
  let activeKey = null;
  let resetArmed = false;
  let starting = false;
  let resetting = false;
  let loadError = '';
  let fetchSeq = 0;

  const FOCUS_ATTRS = [
    'data-train-action',
    'data-train-key',
    'data-train-weak-pair',
    'data-train-tray-pair',
    'data-train-mode',
    'data-train-words',
  ];

  function captureFocusedSelector() {
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    if (!active || !container || !container.contains?.(active)) return null;
    for (const attr of FOCUS_ATTRS) {
      const val = active.getAttribute?.(attr);
      if (val !== null && val !== undefined && val !== '') {
        return `[${attr}="${val}"]`;
      }
    }
    return null;
  }

  function resetConfirmState() {
    if (!resetArmed) return;
    resetArmed = false;
    render();
  }

  function toggleCustomPair(pair) {
    const clean = String(pair || '').toLowerCase();
    if (!/^[a-z]{2}$/.test(clean)) return;
    resetArmed = false;
    const idx = selectedPairs.indexOf(clean);
    if (idx >= 0) {
      selectedPairs.splice(idx, 1);
      if (selectedPairs.length === 0) mode = 'auto';
    } else if (selectedPairs.length < MAX_CUSTOM_PAIRS) {
      selectedPairs.push(clean);
      mode = 'custom';
    }
    render();
  }

  async function fetchMastery() {
    const seq = ++fetchSeq;
    loadError = '';
    try {
      const res = await fetchImpl('/api/train/mastery', { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const data = await res.json();
      if (seq !== fetchSeq) return;
      mastery = {
        total_attempts: data?.total_attempts || 0,
        tracked_pairs: data?.tracked_pairs || 0,
        median_ms: data?.median_ms || 0,
        pairs: Array.isArray(data?.pairs) ? data.pairs : [],
        top_weak: Array.isArray(data?.top_weak) ? data.top_weak : [],
      };
    } catch {
      if (seq !== fetchSeq) return;
      loadError = 'Could not load mastery stats — try again shortly.';
    }
    render();
  }

  async function triggerStart() {
    if (starting || !onStartDrill) return;
    resetArmed = false;
    starting = true;
    render();
    try {
      const useCustom = mode === 'custom' && selectedPairs.length > 0;
      await onStartDrill({
        mode: useCustom ? 'custom' : 'auto',
        pairs: useCustom ? [...selectedPairs] : [],
        words: wordCount,
      });
    } finally {
      starting = false;
      render();
    }
  }

  async function triggerReset() {
    if (resetting) return;
    if (!resetArmed) {
      resetArmed = true;
      render();
      return;
    }
    resetArmed = false;
    resetting = true;
    fetchSeq += 1;
    render();
    try {
      const res = await fetchImpl('/api/train/reset', {
        method: 'POST',
        credentials: 'same-origin',
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      selectedPairs = [];
      mode = 'auto';
      activeKey = null;
      resetting = false;
      await fetchMastery();
    } catch {
      resetting = false;
      loadError = 'Could not reset mastery stats.';
      render();
    }
  }

  function render() {
    if (!container) return;
    const focusSel = captureFocusedSelector();
    container.replaceChildren();

    const isCalibration = mastery.tracked_pairs < 5;
    const keyMap = deriveKeyMastery(mastery.pairs);

    // 1. Header
    const head = document.createElement('div');
    head.className = 'waiting-header train-header';
    const headInfo = document.createElement('div');
    const badge = document.createElement('span');
    badge.className = 'room-badge';
    badge.textContent = 'SKILL MASTERY · WEAK-PAIR TRAINING';
    const sub = document.createElement('p');
    sub.className = 'room-status';
    if (isCalibration) {
      sub.textContent = 'Run a quick 25-word calibration drill (or any solo test) to map your weakest transitions.';
    } else {
      sub.textContent = `${mastery.tracked_pairs} pairs tracked · median ${mastery.median_ms}ms · passive telemetry from all Solo & Battle runs`;
    }
    headInfo.append(badge, sub);
    head.appendChild(headInfo);
    container.appendChild(head);

    if (loadError) {
      const err = document.createElement('p');
      err.className = 'error-banner';
      err.textContent = loadError;
      container.appendChild(err);
    }

    // 2. Top Weak Pairs Strip
    const weakSec = document.createElement('div');
    weakSec.className = 'train-section';
    const weakLabel = document.createElement('span');
    weakLabel.className = 'field-label';
    weakLabel.textContent = isCalibration ? 'calibration starter pairs' : 'top weak pairs (click to toggle custom drill)';
    weakSec.appendChild(weakLabel);

    const chipGrid = document.createElement('div');
    chipGrid.className = 'train-weak-strip';
    if (mastery.top_weak.length > 0) {
      for (const item of mastery.top_weak.slice(0, 8)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isSel = selectedPairs.includes(item.pair);
        btn.className = `train-pair-chip is-${item.band}${isSel ? ' is-selected' : ''}`;
        btn.setAttribute('data-train-weak-pair', item.pair);
        btn.setAttribute('aria-pressed', String(isSel));
        const code = document.createElement('strong');
        code.textContent = item.pair.toUpperCase();
        const stats = document.createElement('span');
        stats.textContent = ` · ${Math.round(item.accuracy)}% · ${item.avg_ms}ms`;
        btn.append(code, stats);
        btn.addEventListener('click', () => toggleCustomPair(item.pair));
        chipGrid.appendChild(btn);
      }
    } else {
      const note = document.createElement('span');
      note.className = 'train-empty-note';
      note.textContent = 'No pairs with 5+ samples yet — start a calibration drill or type any test to build your heatmap.';
      chipGrid.appendChild(note);
    }
    weakSec.appendChild(chipGrid);
    container.appendChild(weakSec);

    // 3. Derived Interactive QWERTY Keyboard Explorer
    const kbSec = document.createElement('div');
    kbSec.className = 'train-section';
    const kbHead = document.createElement('div');
    kbHead.className = 'train-kb-head';
    const kbLabel = document.createElement('span');
    kbLabel.className = 'field-label';
    kbLabel.textContent = 'keyboard mastery explorer (click a key to inspect its pairs)';
    const legend = document.createElement('div');
    legend.className = 'train-legend';
    for (const [cls, txt] of [['weak', 'weak'], ['watch', 'watch'], ['strong', 'strong'], ['untested', 'untested']]) {
      const dot = document.createElement('span');
      dot.className = `train-legend-item is-${cls}`;
      dot.textContent = txt;
      legend.appendChild(dot);
    }
    kbHead.append(kbLabel, legend);
    kbSec.appendChild(kbHead);

    const kbGrid = document.createElement('div');
    kbGrid.className = 'train-qwerty';
    for (let r = 0; r < QWERTY_ROWS.length; r += 1) {
      const rowEl = document.createElement('div');
      rowEl.className = `train-qwerty-row train-qwerty-row-${r}`;
      for (const ch of QWERTY_ROWS[r]) {
        const info = keyMap.get(ch);
        const btn = document.createElement('button');
        btn.type = 'button';
        const isActive = activeKey === ch;
        btn.className = `train-key is-${info.band}${isActive ? ' is-active' : ''}`;
        btn.setAttribute('data-train-key', ch);
        btn.setAttribute('aria-pressed', String(isActive));
        btn.textContent = ch.toUpperCase();
        if (info.attempts > 0) {
          btn.setAttribute('title', `${ch.toUpperCase()} · ${Math.round(info.accuracy)}% · ${info.avg_ms}ms`);
        }
        btn.addEventListener('click', () => {
          resetArmed = false;
          activeKey = activeKey === ch ? null : ch;
          render();
        });
        rowEl.appendChild(btn);
      }
      kbGrid.appendChild(rowEl);
    }
    kbSec.appendChild(kbGrid);

    if (activeKey && keyMap.has(activeKey)) {
      const info = keyMap.get(activeKey);
      const tray = document.createElement('div');
      tray.className = 'train-key-tray';
      const trayHead = document.createElement('div');
      trayHead.className = 'train-tray-head';
      const trayTitle = document.createElement('span');
      trayTitle.className = 'field-label';
      trayTitle.textContent = `Pairs with ${activeKey.toUpperCase()}`;
      trayHead.appendChild(trayTitle);
      tray.appendChild(trayHead);

      const trayChips = document.createElement('div');
      trayChips.className = 'train-weak-strip';
      if (info.pairs.length > 0) {
        for (const p of info.pairs.slice(0, 14)) {
          const btn = document.createElement('button');
          btn.type = 'button';
          const isSel = selectedPairs.includes(p.pair);
          btn.className = `train-pair-chip is-${p.band}${isSel ? ' is-selected' : ''}`;
          btn.setAttribute('data-train-tray-pair', p.pair);
          btn.setAttribute('aria-pressed', String(isSel));
          const code = document.createElement('strong');
          code.textContent = p.pair.toUpperCase();
          const meta = document.createElement('span');
          const att = (p.hits || 0) + (p.misses || 0);
          meta.textContent = p.band === 'untested'
            ? ` · ${att}/5`
            : ` · ${Math.round(p.accuracy)}% · ${p.avg_ms}ms`;
          btn.append(code, meta);
          btn.addEventListener('click', () => toggleCustomPair(p.pair));
          trayChips.appendChild(btn);
        }
      } else {
        const none = document.createElement('span');
        none.className = 'train-empty-note';
        none.textContent = `No tracked pairs involving "${activeKey.toUpperCase()}" yet.`;
        trayChips.appendChild(none);
      }
      tray.appendChild(trayChips);
      kbSec.appendChild(tray);
    }
    container.appendChild(kbSec);

    // 4. Drill Controls Row
    const controls = document.createElement('div');
    controls.className = 'train-controls';

    const modeGroup = document.createElement('div');
    modeGroup.className = 'mode-toggle';
    modeGroup.setAttribute('role', 'group');
    modeGroup.setAttribute('aria-label', 'Target pair mode');
    for (const [m, label] of [['auto', 'Auto Weakest'], ['custom', `Custom Pairs${selectedPairs.length ? ` (${selectedPairs.length})` : ''}`]]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isAct = mode === m;
      btn.className = `mode-pill${isAct ? ' active' : ''}`;
      btn.setAttribute('data-train-mode', m);
      btn.setAttribute('aria-pressed', String(isAct));
      btn.textContent = label;
      btn.addEventListener('click', () => {
        resetArmed = false;
        mode = m;
        render();
      });
      modeGroup.appendChild(btn);
    }

    const lenGroup = document.createElement('div');
    lenGroup.className = 'mode-toggle';
    lenGroup.setAttribute('role', 'group');
    lenGroup.setAttribute('aria-label', 'Drill length');
    for (const n of [25, 50]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isAct = wordCount === n;
      btn.className = `mode-pill${isAct ? ' active' : ''}`;
      btn.setAttribute('data-train-words', String(n));
      btn.setAttribute('aria-pressed', String(isAct));
      btn.textContent = `${n} words`;
      btn.addEventListener('click', () => {
        resetArmed = false;
        wordCount = n;
        render();
      });
      lenGroup.appendChild(btn);
    }
    controls.append(modeGroup, lenGroup);
    container.appendChild(controls);

    if (mode === 'custom') {
      const selBar = document.createElement('div');
      selBar.className = 'train-custom-bar';
      if (selectedPairs.length > 0) {
        for (const p of selectedPairs) {
          const pill = document.createElement('button');
          pill.type = 'button';
          pill.className = 'train-pair-chip is-selected';
          pill.textContent = `${p.toUpperCase()} ×`;
          pill.addEventListener('click', () => toggleCustomPair(p));
          selBar.appendChild(pill);
        }
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'btn-ghost btn-sm';
        clearBtn.textContent = 'clear';
        clearBtn.addEventListener('click', () => {
          resetArmed = false;
          selectedPairs = [];
          mode = 'auto';
          render();
        });
        selBar.appendChild(clearBtn);
      } else {
        const hint = document.createElement('span');
        hint.className = 'train-empty-note';
        hint.textContent = 'Click up to 8 pair chips above or inspect any key on the keyboard to build a custom drill (empty falls back to Auto Weakest).';
        selBar.appendChild(hint);
      }
      container.appendChild(selBar);
    }

    const actions = document.createElement('div');
    actions.className = 'train-actions';

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'btn-primary';
    startBtn.setAttribute('data-train-action', 'start');
    startBtn.disabled = starting;
    startBtn.textContent = starting
      ? 'loading drill…'
      : (isCalibration && (mode === 'auto' || selectedPairs.length === 0) ? 'Start Calibration' : 'Start Drill');
    startBtn.addEventListener('click', triggerStart);

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = `btn-ghost train-reset-btn${resetArmed ? ' is-armed' : ''}`;
    resetBtn.setAttribute('data-train-action', 'reset');
    resetBtn.disabled = resetting;
    resetBtn.textContent = resetting ? 'resetting…' : (resetArmed ? 'confirm reset?' : 'reset stats');
    resetBtn.addEventListener('click', triggerReset);

    actions.append(startBtn, resetBtn);
    container.appendChild(actions);

    if (focusSel) {
      container.querySelector?.(focusSel)?.focus?.();
    }
  }

  return {
    open: fetchMastery,
    refresh: fetchMastery,
    getSelection: () => ({
      mode: mode === 'custom' && selectedPairs.length > 0 ? 'custom' : 'auto',
      pairs: [...selectedPairs],
      words: wordCount,
    }),
    renderDrillResults,
    resetConfirmState,
  };
}
