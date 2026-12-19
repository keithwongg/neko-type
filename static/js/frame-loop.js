export function createFrameLoop(onFrame, shouldRun = () => true) {
  let running = false;
  let rafId = null;
  let lastMs = 0;

  const isHidden = () => typeof document !== 'undefined' && document.hidden;

  function tick(nowMs) {
    if (!running || isHidden() || !shouldRun()) {
      rafId = null;
      return;
    }
    const dt = lastMs ? Math.min(0.05, (nowMs - lastMs) / 1000) : 0.016;
    lastMs = nowMs;
    onFrame(dt, nowMs);
    rafId = requestAnimationFrame(tick);
  }

  function schedule() {
    if (running && rafId === null && !isHidden() && shouldRun() && typeof requestAnimationFrame === 'function') {
      lastMs = 0;
      rafId = requestAnimationFrame(tick);
    }
  }

  function start() {
    running = true;
    schedule();
  }

  function stop() {
    running = false;
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (running && !document.hidden) schedule();
    });
  }

  return { start, stop, isRunning: () => running };
}
