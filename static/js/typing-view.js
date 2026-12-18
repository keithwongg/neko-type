import { ELEMENT_ORDER, ELEMENTS } from './weapons.js';

export function createTypingView(els) {
  const {
    stageEl,
    wordsInnerEl,
    caretEl,
    focusOverlayEl,
    timerEl,
    timerLabelEl,
    liveWpmEl,
    resultsEl,
    typingSectionEl,
    resWpmEl,
    resAccEl,
    resRawEl,
    resCharsEl,
    resLapsEl,
    resPointsEl,
    resNoteEl,
    resChartEl,
    errorBannerEl,
    spellOrbStripEl,
  } = els;

  let words = [];
  let wordEls = [];
  let spellTags = [];
  let bankedOrbSet = new Set();
  let currentLitOrbs = [];
  let spellOrbEls = new Map();
  let spellSummaryEl = null;
  let lineHeight = 0;
  let caretIdleTimer = null;
  let currentActiveIndex = 0;
  let currentTypedLen = 0;

  // Frame-rate-independent rAF exponential glide (matches Monkeytype 60/120Hz smooth caret + line scroll)
  let curX = 0;
  let curY = 0;
  let curScrollY = 0;
  let targetX = 0;
  let targetY = 0;
  let targetScrollY = 0;
  let caretRafId = null;
  let caretLastMs = 0;

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function applyCaretTransforms() {
    wordsInnerEl.style.transform = `translate3d(0, -${curScrollY.toFixed(2)}px, 0)`;
    caretEl.style.transform = `translate3d(${curX.toFixed(2)}px, ${(curY - curScrollY + 3).toFixed(2)}px, 0)`;
  }

  function stopCaretRaf() {
    if (caretRafId !== null) {
      cancelAnimationFrame(caretRafId);
      caretRafId = null;
    }
    caretLastMs = 0;
  }

  function stepCaret(nowMs) {
    const dt = caretLastMs ? Math.min(0.05, (nowMs - caretLastMs) / 1000) : 0.016;
    caretLastMs = nowMs;

    const alphaX = 1 - Math.exp(-28 * dt);
    const alphaY = 1 - Math.exp(-24 * dt);
    const alphaScroll = 1 - Math.exp(-18 * dt);

    curX += (targetX - curX) * alphaX;
    curY += (targetY - curY) * alphaY;
    curScrollY += (targetScrollY - curScrollY) * alphaScroll;

    const settled =
      Math.abs(targetX - curX) < 0.08
      && Math.abs(targetY - curY) < 0.08
      && Math.abs(targetScrollY - curScrollY) < 0.08;

    if (settled) {
      curX = targetX;
      curY = targetY;
      curScrollY = targetScrollY;
      applyCaretTransforms();
      caretRafId = null;
      caretLastMs = 0;
      return;
    }

    applyCaretTransforms();
    caretRafId = requestAnimationFrame(stepCaret);
  }

  function showError(msg) {
    errorBannerEl.textContent = msg;
    errorBannerEl.hidden = !msg;
  }

  function clearSpellOrbs() {
    spellTags = [];
    bankedOrbSet = new Set();
    currentLitOrbs = [];
    spellOrbEls = new Map();
    spellSummaryEl = null;
    if (spellOrbStripEl) {
      spellOrbStripEl.replaceChildren();
      spellOrbStripEl.hidden = true;
    }
  }

  function updateSpellOrbs(typed, activeIndex) {
    if (spellTags.length === 0) {
      currentLitOrbs = [];
      return;
    }
    const litSet = new Set();
    for (const tag of spellTags) {
      const target = words[tag.index];
      const matched = target !== undefined
        && tag.index <= activeIndex
        && (typed[tag.index] ?? '') === target;
      if (matched) litSet.add(tag.element);
    }
    currentLitOrbs = ELEMENT_ORDER.filter((id) => litSet.has(id));
    if (!spellOrbStripEl) return;
    let total = 0;
    for (const id of ELEMENT_ORDER) {
      const isBanked = bankedOrbSet.has(id);
      const isLit = isBanked || litSet.has(id);
      if (isLit) total += 1;
      const orbEl = spellOrbEls.get(id);
      if (orbEl) {
        orbEl.classList.toggle('is-banked', isBanked);
        orbEl.classList.toggle('is-lit', isLit);
      }
    }
    if (spellSummaryEl) {
      const hasFire = bankedOrbSet.has('fire') || litSet.has('fire');
      spellSummaryEl.textContent = total >= 4
        ? '4/4 SURGE READY!'
        : `${total}/4 · ${hasFire ? '2 dmg' : '1 dmg'}`;
    }
  }

  function renderWords(wordList, spellElements = null, bankedOrbs = null) {
    words = wordList;
    wordEls = [];
    wordsInnerEl.style.transform = 'translate3d(0, 0, 0)';

    const tagMap = new Map();
    const validTags = Array.isArray(spellElements)
      ? spellElements.filter((t) => t && ELEMENTS[t.element] && Number.isInteger(t.index))
      : [];
    for (const t of validTags) tagMap.set(t.index, t.element);

    const frag = document.createDocumentFragment();
    for (let i = 0; i < words.length; i++) {
      const wEl = document.createElement('span');
      wEl.className = 'word';
      const elKey = tagMap.get(i);
      if (elKey) {
        const meta = ELEMENTS[elKey];
        wEl.classList.add('word-el', `word-el-${elKey}`);
        wEl.dataset.el = meta.code;
        wEl.setAttribute('data-el', meta.code);
      }
      const w = words[i];
      for (let j = 0; j < w.length; j++) {
        const ch = document.createElement('span');
        ch.className = 'ch';
        ch.textContent = w[j];
        wEl.appendChild(ch);
      }
      wordEls.push(wEl);
      frag.appendChild(wEl);
    }
    wordsInnerEl.replaceChildren(frag);

    if (validTags.length > 0) {
      spellTags = validTags;
      bankedOrbSet = new Set(
        Array.isArray(bankedOrbs) ? bankedOrbs.filter((id) => typeof id === 'string' && ELEMENTS[id]) : [],
      );
      spellOrbEls = new Map();
      if (spellOrbStripEl) {
        spellOrbStripEl.replaceChildren();
        for (const id of ELEMENT_ORDER) {
          const meta = ELEMENTS[id];
          const orb = document.createElement('span');
          orb.className = `spell-orb spell-orb-${id}`;
          orb.textContent = `${meta.code} ${meta.effect}`;
          spellOrbEls.set(id, orb);
          spellOrbStripEl.appendChild(orb);
        }
        const sum = document.createElement('span');
        sum.className = 'spell-orb-summary';
        spellSummaryEl = sum;
        spellOrbStripEl.appendChild(sum);
        spellOrbStripEl.hidden = false;
      }
      updateSpellOrbs([], 0);
    } else {
      clearSpellOrbs();
    }

    measureLineHeight();
    currentActiveIndex = 0;
    currentTypedLen = 0;
    updateCaret(0, 0, false);
  }

  function measureLineHeight() {
    if (wordEls.length === 0) return;
    const firstTop = wordEls[0].offsetTop;
    for (let i = 1; i < wordEls.length; i++) {
      if (wordEls[i].offsetTop > firstTop) {
        lineHeight = wordEls[i].offsetTop - firstTop;
        return;
      }
    }
    lineHeight = parseFloat(getComputedStyle(wordsInnerEl).lineHeight) || 40;
  }

  function renderWordState(wordIndex, typedStr, isCompleted) {
    const wEl = wordEls[wordIndex];
    if (!wEl) return;
    const target = words[wordIndex];

    // Remove previous extra spans cleanly
    while (wEl.children.length > target.length) {
      wEl.lastElementChild.remove();
    }

    let hasError = false;
    for (let j = 0; j < target.length; j++) {
      const span = wEl.children[j];
      if (j < typedStr.length) {
        if (typedStr[j] === target[j]) {
          span.className = 'ch correct';
        } else {
          span.className = 'ch incorrect';
          hasError = true;
        }
      } else {
        span.className = isCompleted ? 'ch missed' : 'ch';
      }
    }

    for (let j = target.length; j < typedStr.length; j++) {
      const extra = document.createElement('span');
      extra.className = 'ch extra';
      extra.textContent = typedStr[j];
      wEl.appendChild(extra);
      hasError = true;
    }

    const missed = isCompleted && typedStr.length < target.length;
    wEl.classList.toggle('word-error', isCompleted && (hasError || missed));
  }

  function updateCaret(activeIndex, typedLen, activelyTyping = true) {
    currentActiveIndex = activeIndex;
    currentTypedLen = typedLen;
    const wEl = wordEls[activeIndex];
    if (!wEl) return;

    const baseRect = wordsInnerEl.getBoundingClientRect();
    let x;
    let y;
    if (baseRect.width > 0) {
      const wRect = wEl.getBoundingClientRect();
      y = wRect.top - baseRect.top;
      if (typedLen < wEl.children.length) {
        x = wEl.children[typedLen].getBoundingClientRect().left - baseRect.left;
      } else if (wEl.children.length > 0) {
        const last = wEl.children[wEl.children.length - 1];
        x = last.getBoundingClientRect().right - baseRect.left;
      } else {
        x = wRect.left - baseRect.left;
      }
    } else {
      y = wEl.offsetTop;
      if (typedLen < wEl.children.length) {
        x = wEl.offsetLeft + wEl.children[typedLen].offsetLeft;
      } else if (wEl.children.length > 0) {
        const last = wEl.children[wEl.children.length - 1];
        x = wEl.offsetLeft + last.offsetLeft + last.offsetWidth;
      } else {
        x = wEl.offsetLeft;
      }
    }

    let shiftPx = 0;
    if (lineHeight > 0) {
      const lineIdx = Math.round(y / lineHeight);
      const shiftLines = lineIdx >= 2 ? lineIdx - 1 : 0;
      shiftPx = shiftLines * lineHeight;
    }

    targetX = x;
    targetY = y;
    targetScrollY = shiftPx;

    if (!activelyTyping || prefersReducedMotion()) {
      stopCaretRaf();
      curX = targetX;
      curY = targetY;
      curScrollY = targetScrollY;
      applyCaretTransforms();
      return;
    }

    caretEl.classList.add('typing');
    clearTimeout(caretIdleTimer);
    caretIdleTimer = setTimeout(() => caretEl.classList.remove('typing'), 500);
    if (caretRafId === null) {
      caretLastMs = 0;
      caretRafId = requestAnimationFrame(stepCaret);
    }
  }

  function syncSnapshot(snap, touchedIndices) {
    for (const idx of touchedIndices) {
      if (idx >= 0 && idx < words.length) {
        renderWordState(idx, snap.typed[idx] ?? '', idx < snap.activeIndex);
      }
    }
    const activeTyped = snap.typed[snap.activeIndex] ?? '';
    updateCaret(snap.activeIndex, activeTyped.length, snap.status === 'running');
    updateSpellOrbs(snap.typed, snap.activeIndex);
    updateHud(snap);
  }

  function updateHud(snap) {
    const untimed = snap.durationSecs === 0;
    if (timerLabelEl) timerLabelEl.textContent = untimed ? 'elapsed' : 'time';
    timerEl.textContent = untimed ? `${snap.elapsedSecs}s` : String(snap.remainingSecs);
    liveWpmEl.textContent = snap.status === 'running' && snap.liveWpm > 0 ? `${snap.liveWpm} wpm` : '';
    document.body.classList.toggle('is-typing', snap.status === 'running');
  }

  function setFocused(focused) {
    stageEl.classList.toggle('is-blurred', !focused);
    focusOverlayEl.hidden = focused;
  }

  function showTypingView() {
    typingSectionEl.hidden = false;
    resultsEl.hidden = true;
    document.body.classList.remove('is-typing');
  }

  function renderWpmChart(samples) {
    if (!samples || samples.length < 2) {
      resChartEl.innerHTML = '';
      return;
    }
    const w = 360;
    const h = 84;
    const padX = 8;
    const padY = 12;
    const peak = Math.max(20, ...samples);
    const stepX = (w - padX * 2) / (samples.length - 1);

    const pts = samples.map((v, i) => {
      const x = (padX + i * stepX).toFixed(1);
      const y = (h - padY - (v / peak) * (h - padY * 2)).toFixed(1);
      return `${x},${y}`;
    });
    const areaPts = `${padX},${h - padY} ${pts.join(' ')} ${(w - padX).toFixed(1)},${h - padY}`;

    resChartEl.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" class="wpm-svg" aria-label="WPM over time">
        <line x1="${padX}" y1="${padY}" x2="${w - padX}" y2="${padY}" class="chart-grid" />
        <line x1="${padX}" y1="${h / 2}" x2="${w - padX}" y2="${h / 2}" class="chart-grid" />
        <line x1="${padX}" y1="${h - padY}" x2="${w - padX}" y2="${h - padY}" class="chart-grid" />
        <polygon points="${areaPts}" class="chart-area" />
        <polyline points="${pts.join(' ')}" class="chart-line" />
        <text x="${w - padX}" y="${padY - 2}" text-anchor="end" class="chart-label">peak ${peak} wpm</text>
      </svg>`;
  }

  function showResults(result, samples, fallbackNote = '') {
    stopCaretRaf();
    document.body.classList.remove('is-typing');
    typingSectionEl.hidden = true;
    resultsEl.hidden = false;

    resWpmEl.textContent = String(result.net_wpm);
    resAccEl.textContent = `${result.accuracy.toFixed(1)}%`;
    resRawEl.textContent = String(result.raw_wpm);
    const c = result.chars;
    resCharsEl.textContent = `${c.correct} / ${c.incorrect} / ${c.extra} / ${c.missed}`;
    resLapsEl.textContent = result.laps.toFixed(2);
    const awarded = result.points_awarded ?? result.points_preview ?? 0;
    resPointsEl.textContent = `+${awarded}`;
    const subEl = document.getElementById('res-points-sub');
    if (subEl) {
      const parts = [];
      if (result.story?.bonus_points > 0) parts.push(`+${result.story.bonus_points} first clear`);
      if (result.house_bonus_points > 0) parts.push(`+${result.house_bonus_points} house (${result.house_bonus_pct}%)`);
      if (result.daily_bonus_points > 0) parts.push(`🔥 +${result.daily_bonus_points} daily (${result.streak_days}d)`);
      subEl.textContent = parts.length > 0 ? parts.join(' · ') : 'saved to profile';
    }
    resNoteEl.textContent = fallbackNote;
    resNoteEl.hidden = !fallbackNote;
    renderWpmChart(samples);
  }

  window.addEventListener('resize', () => {
    if (typingSectionEl.hidden) return;
    measureLineHeight();
    updateCaret(currentActiveIndex, currentTypedLen, false);
  });

  return {
    showError,
    renderWords,
    syncSnapshot,
    updateHud,
    setFocused,
    showTypingView,
    showResults,
    clearSpellOrbs,
    getLitSpellElements: () => [...currentLitOrbs],
  };
}
