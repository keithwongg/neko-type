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
  } = els;

  let words = [];
  let wordEls = [];
  let lineHeight = 0;
  let caretIdleTimer = null;
  let currentActiveIndex = 0;
  let currentTypedLen = 0;

  function showError(msg) {
    errorBannerEl.textContent = msg;
    errorBannerEl.hidden = !msg;
  }

  function renderWords(wordList) {
    words = wordList;
    wordEls = [];
    wordsInnerEl.style.transform = 'translate3d(0, 0, 0)';

    const frag = document.createDocumentFragment();
    for (let i = 0; i < words.length; i++) {
      const wEl = document.createElement('span');
      wEl.className = 'word';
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
      wordsInnerEl.style.transform = `translate3d(0, -${shiftPx.toFixed(2)}px, 0)`;
    }

    if (!activelyTyping) {
      caretEl.classList.add('no-anim');
      caretEl.style.transform = `translate3d(${x.toFixed(2)}px, ${(y - shiftPx + 3).toFixed(2)}px, 0)`;
      // Force layout commit so subsequent keystrokes glide smoothly from this snapped origin
      void caretEl.offsetWidth;
      caretEl.classList.remove('no-anim');
      return;
    }

    caretEl.style.transform = `translate3d(${x.toFixed(2)}px, ${(y - shiftPx + 3).toFixed(2)}px, 0)`;
    caretEl.classList.add('typing');
    clearTimeout(caretIdleTimer);
    caretIdleTimer = setTimeout(() => caretEl.classList.remove('typing'), 500);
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
  };
}
