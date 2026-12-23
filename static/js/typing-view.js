import { createIcon } from './icons.js';

export function createTypingView(els) {
  const {
    stageEl,
    wordsInnerEl,
    caretEl,
    focusOverlayEl,
    timerEl,
    timerLabelEl,
    liveWpmEl,
    liveAccEl = null,
    liveMultEl = null,
    liveIdleEl = null,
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
  } = els;

  let words = [];
  let wordEls = [];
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

  function makeWordEl(w) {
    const wEl = document.createElement('span');
    wEl.className = 'word';
    for (let j = 0; j < w.length; j++) {
      const ch = document.createElement('span');
      ch.className = 'ch';
      ch.textContent = w[j];
      wEl.appendChild(ch);
    }
    return wEl;
  }

  function renderWords(wordList) {
    words = Array.from(wordList);
    wordEls = [];
    wordsInnerEl.style.transform = 'translate3d(0, 0, 0)';

    const frag = document.createDocumentFragment();
    for (let i = 0; i < words.length; i++) {
      const wEl = makeWordEl(words[i]);
      wordEls.push(wEl);
      frag.appendChild(wEl);
    }
    wordsInnerEl.replaceChildren(frag);

    measureLineHeight();
    currentActiveIndex = 0;
    currentTypedLen = 0;
    updateCaret(0, 0, false);
  }

  function appendWords(moreWords) {
    if (!Array.isArray(moreWords) || moreWords.length === 0) return;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < moreWords.length; i++) {
      const w = moreWords[i];
      words.push(w);
      const wEl = makeWordEl(w);
      wordEls.push(wEl);
      frag.appendChild(wEl);
    }
    wordsInnerEl.appendChild(frag);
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
    if (wordEls.length === 0) return;
    let wEl = wordEls[activeIndex];
    if (!wEl) {
      if (activeIndex < wordEls.length) return;
      wEl = wordEls[wordEls.length - 1];
      typedLen = wEl.children.length;
    }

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
      const vpH = wordsInnerEl.parentElement?.clientHeight || 0;
      const keepAbove = vpH > 0 && vpH < lineHeight * 2.5 ? 0 : 1;
      const shiftLines = lineIdx > keepAbove ? lineIdx - keepAbove : 0;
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
    updateHud(snap);
  }

  let lastHudLabel = null;
  let lastHudTimer = null;
  let lastHudWpm = null;
  let lastHudAcc = null;
  let lastHudAccBand = null;
  let lastHudMultTenths = 10;
  let lastHudTier = '0';
  let lastHudIdle = null;
  let lastHudTyping = null;

  function applyStreakTier(tierStr) {
    if (typingSectionEl?.dataset && tierStr !== lastHudTier) {
      typingSectionEl.dataset.streakTier = tierStr;
      lastHudTier = tierStr;
    }
  }

  function updateHud(snap) {
    const untimed = snap.durationSecs === 0;
    const label = snap.soulsLike ? 'survived' : untimed ? 'elapsed' : 'time';
    if (timerLabelEl && label !== lastHudLabel) {
      timerLabelEl.textContent = label;
      lastHudLabel = label;
    }
    const fmtElapsed = (secs) => (secs < 60
      ? `${secs}s`
      : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`);
    const timerText = untimed ? fmtElapsed(snap.elapsedSecs) : String(snap.remainingSecs);
    if (timerText !== lastHudTimer) {
      timerEl.textContent = timerText;
      lastHudTimer = timerText;
    }
    const isTyping = snap.status === 'running';
    const showWpm = isTyping && (snap.liveWpm > 0 || ((snap.elapsedMs ?? 0) >= 500 && (snap.totalKeystrokes ?? 0) > 0));
    const wpmText = showWpm ? `${snap.liveWpm} wpm` : '';
    if (wpmText !== lastHudWpm) {
      liveWpmEl.textContent = wpmText;
      lastHudWpm = wpmText;
    }

    if (liveAccEl) {
      const showAcc = isTyping && (snap.totalKeystrokes ?? 0) > 0;
      const acc = snap.liveAccuracy ?? 0;
      const accText = showAcc ? (acc >= 100 ? '100%' : `${acc.toFixed(1)}%`) : '';
      const accBand = !showAcc ? '' : acc >= 100 ? 'acc-perfect' : acc >= 70 ? 'acc-warn' : 'acc-low';
      if (accText !== lastHudAcc) {
        liveAccEl.textContent = accText;
        lastHudAcc = accText;
      }
      if (accBand !== lastHudAccBand) {
        liveAccEl.classList.remove('acc-perfect', 'acc-warn', 'acc-low');
        if (accBand) liveAccEl.classList.add(accBand);
        lastHudAccBand = accBand;
      }
    }

    const tenths = isTyping && snap.streakBonusEnabled ? (snap.streakMultTenths || 10) : 10;
    const tier = tenths >= 17 ? '3' : tenths >= 14 ? '2' : tenths >= 11 ? '1' : '0';
    if (liveMultEl) {
      if (tenths !== lastHudMultTenths) {
        if (tenths > 10) {
          liveMultEl.textContent = `×${(tenths / 10).toFixed(1)}`;
          liveMultEl.dataset.tier = tier;
          if (tenths > lastHudMultTenths) {
            liveMultEl.classList.remove('is-pop');
            // Restart subtle tier-up pop animation when available in browser DOM
            void liveMultEl.offsetWidth;
            liveMultEl.classList.add('is-pop');
          }
        } else {
          liveMultEl.textContent = '';
          delete liveMultEl.dataset.tier;
          liveMultEl.classList.remove('is-pop');
        }
        lastHudMultTenths = tenths;
      }
    }
    applyStreakTier(tier);

    if (liveIdleEl) {
      const showIdle = isTyping && Boolean(snap.soulsLike) && (snap.idleMs ?? 0) >= 2500;
      const secsLeft = Math.max(1, Math.ceil((snap.idleRemainingMs ?? 0) / 1000));
      const idleText = showIdle ? `idle ${secsLeft}s` : '';
      if (idleText !== lastHudIdle) {
        liveIdleEl.textContent = idleText;
        lastHudIdle = idleText;
      }
    }

    if (isTyping !== lastHudTyping) {
      document.body.classList.toggle('is-typing', isTyping);
      lastHudTyping = isTyping;
    }
  }

  function setFocused(focused) {
    stageEl.classList.toggle('is-blurred', !focused);
    focusOverlayEl.hidden = focused;
  }

  function showTypingView() {
    typingSectionEl.hidden = false;
    resultsEl.hidden = true;
    document.body.classList.remove('is-typing');
    applyStreakTier('0');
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
    applyStreakTier('0');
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
      const nodes = [];
      const pushPart = (...items) => {
        if (nodes.length > 0) nodes.push(' · ');
        nodes.push(...items);
      };
      if (result.streak_bonus_points > 0) pushPart(`+${result.streak_bonus_points} accuracy`);
      if (result.story?.bonus_points > 0) pushPart(`+${result.story.bonus_points} first clear`);
      if (result.house_bonus_points > 0) pushPart(`+${result.house_bonus_points} house (${result.house_bonus_pct}%)`);
      if (result.daily_bonus_points > 0) pushPart(createIcon('streak', { inline: true }), `+${result.daily_bonus_points} daily (${result.streak_days}d)`);
      if (nodes.length > 0) subEl.replaceChildren(...nodes);
      else subEl.textContent = 'saved to profile';
    }
    resNoteEl.textContent = fallbackNote;
    resNoteEl.hidden = !fallbackNote;
    renderWpmChart(samples);
  }

  function syncLayout() {
    measureLineHeight();
    updateCaret(currentActiveIndex, currentTypedLen, false);
  }

  window.addEventListener('resize', () => {
    if (stageEl.parentElement === typingSectionEl && typingSectionEl.hidden) return;
    syncLayout();
  });

  return {
    showError,
    renderWords,
    appendWords,
    syncSnapshot,
    updateHud,
    setFocused,
    showTypingView,
    showResults,
    syncLayout,
  };
}
