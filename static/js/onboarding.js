export const ONBOARDING_TOPICS = [
  {
    id: 'play',
    label: 'Play',
    steps: [
      {
        nav: 'play',
        element: '#btn-nav-play',
        title: 'Play Anytime',
        description: 'Jump into typing tests anytime to earn Neko Points and keep your daily streak alive.',
        side: 'bottom',
        align: 'start',
      },
      {
        nav: 'play',
        element: '#play-hub .mode-hub-grid',
        title: 'Solo & Multiplayer',
        description: 'Play Solo for Speed sprints, Chat quotes, Story Journey, or Souls-like survival — or jump into Multiplayer for 1v1 5 HP Sword Duels and 6-map races.',
        side: 'bottom',
        align: 'center',
      },
      {
        nav: 'solo-hub',
        element: '#solo-mode-hub [data-solo-pick="train"]',
        title: 'Skill Mastery Train Mode',
        description: 'Train tracks your weakest letter pairs on a live mastery heatmap and generates focused 25- or 50-word drills to sharpen accuracy and speed.',
        side: 'top',
        align: 'center',
      },
    ],
  },
  {
    id: 'profile',
    label: 'Profile',
    steps: [
      {
        nav: 'stats',
        element: '#stats-root .profile-name-form',
        title: 'Player Name & Profile',
        description: 'Change your display name, check your typing progress, and equip unlocked awards & badges here.',
        side: 'bottom',
        align: 'start',
      },
      {
        nav: 'stats',
        element: '#stats-root .sync-panel',
        title: 'Sync Code & Backups',
        description: 'Generate a new sync code to link another device, and download or restore signed .neko.json backups anytime.',
        side: 'top',
        align: 'center',
      },
    ],
  },
  {
    id: 'house',
    label: 'House',
    steps: [
      {
        nav: 'house',
        element: '#house-root .house-stage-wrap',
        title: 'Cat House Bonus',
        description: 'Add cats to your house to boost the Neko Points you earn on every typing run, upgrade rooms for more slots, and decorate walls and floors.',
        side: 'bottom',
        align: 'center',
      },
    ],
  },
  {
    id: 'cats',
    label: 'Cats',
    steps: [
      {
        nav: 'cats',
        element: '#cats-grid-view',
        title: 'Cats & Friendship',
        description: 'Customize each cat’s outfits and auras. Running more tests with a cat builds friendship, giving even more bonus points when placed in your house.',
        side: 'top',
        align: 'center',
      },
    ],
  },
  {
    id: 'social',
    label: 'Social',
    steps: [
      {
        nav: 'social',
        element: '#social-hub-view',
        fallbackElement: '#social-root',
        title: 'Social & Paw Mail',
        description: 'Add synced friends, visit their cat houses, and leave Paw Mail messages or send gifts.',
        side: 'top',
        align: 'center',
      },
    ],
  },
  {
    id: 'gacha',
    label: 'Gacha',
    steps: [
      {
        nav: 'gacha',
        element: '#gacha-machine',
        title: 'Gacha Machine',
        description: 'Spend Neko Points to roll for rare new cats — 5× rolls guarantee Rare or better, and duplicates refund points.',
        side: 'top',
        align: 'center',
      },
    ],
  },
  {
    id: 'cb',
    label: 'Color-blind',
    steps: [
      {
        element: '#btn-toggle-cb',
        title: 'Color-Blind Mode',
        description: 'Toggle high-contrast, color-blind friendly palettes across typing tests, heatmaps, and UI.',
        side: 'bottom',
        align: 'end',
      },
    ],
  },
  {
    id: 'stealth',
    label: 'Stealth',
    steps: [
      {
        element: '#btn-stealth-menu',
        title: 'Stealth / Work Mode',
        description: 'Disguise Neko Type as VS Code, Excel, ChatGPT, Claude, or Obsidian anytime from this menu or with Alt+Shift+S.',
        side: 'bottom',
        align: 'end',
      },
    ],
  },
];

export function getUnseenTopics(seenIds = [], topics = ONBOARDING_TOPICS) {
  const seen = new Set(Array.isArray(seenIds) ? seenIds : []);
  return topics.filter((topic) => !seen.has(topic.id));
}

function isElementVisible(el) {
  if (!el || el.hidden) return false;
  if ('offsetParent' in el && el.offsetParent === null) {
    // Fixed-position elements have offsetParent === null; check computed style if available.
    const pos = typeof globalThis.getComputedStyle === 'function'
      ? globalThis.getComputedStyle(el)?.position
      : null;
    if (pos !== 'fixed') return false;
  }
  return true;
}

function resolveStepElement(step) {
  if (typeof document === 'undefined' || !document.querySelector) return step.element;
  const primary = document.querySelector(step.element);
  if (isElementVisible(primary)) return primary;
  if (step.fallbackElement) {
    const fallback = document.querySelector(step.fallbackElement);
    if (isElementVisible(fallback)) return fallback;
    if (fallback) return fallback;
  }
  return primary || step.element;
}

function defaultScheduleFrame(cb) {
  if (typeof globalThis.requestAnimationFrame === 'function') {
    return globalThis.requestAnimationFrame(cb);
  }
  return setTimeout(cb, 0);
}

export function createOnboardingController({
  topics = ONBOARDING_TOPICS,
  createDriver = () => globalThis.driver?.js?.driver,
  navigateTo = () => {},
  prepareStepView = null,
  getProfile = () => null,
  getCurrentNav = () => null,
  canAutoStart = () => true,
  persistSeen = async () => {},
  persistReset = async () => {},
  onLocalSeenChange = null,
  onTourClosed = null,
  scheduleFrame = defaultScheduleFrame,
} = {}) {
  let activeSession = null;
  let sessionSeq = 0;
  let stepSeq = 0;
  let accountEpoch = 0;
  let trackedPlayerId = null;
  const sessionDismissedIds = new Set();

  function getDriverFactory() {
    if (typeof createDriver !== 'function') return null;
    // Allow either a direct factory `(cfg) => driverInst` or lazy getter `() => window.driver.js.driver`.
    if (createDriver.length >= 1) return createDriver;
    const resolved = createDriver();
    return typeof resolved === 'function' ? resolved : null;
  }

  function effectiveSeenIds(profile) {
    const base = Array.isArray(profile?.onboarding_seen) ? profile.onboarding_seen : [];
    const merged = new Set(base);
    for (const id of sessionDismissedIds) merged.add(id);
    return [...merged];
  }

  function applyStepNavigation(step) {
    if (!step) return;
    if (step.nav) navigateTo(step.nav);
    if (prepareStepView) prepareStepView(step);
  }

  function startTour(selectedTopics, { mode, returnNav = null } = {}) {
    if (!selectedTopics.length) return false;
    const factory = getDriverFactory();
    if (!factory) return false;

    // Tear down any prior session cleanly without persisting its state.
    if (activeSession) {
      destroyActive({ persist: false, restoreNav: false });
    }

    const flatSteps = [];
    for (const topic of selectedTopics) {
      for (const s of topic.steps) {
        flatSteps.push({ ...s, topicId: topic.id });
      }
    }
    if (!flatSteps.length) return false;

    const mySessionId = ++sessionSeq;
    const topicIds = selectedTopics.map((t) => t.id);
    const session = {
      id: mySessionId,
      mode,
      topicIds,
      returnNav,
      driver: null,
      persistOnDestroy: true,
      restoreOnDestroy: true,
      finalized: false,
    };
    activeSession = session;

    const finalizeSession = () => {
      if (session.finalized) return;
      session.finalized = true;
      if (activeSession === session) {
        activeSession = null;
      }
      stepSeq += 1;

      if (session.persistOnDestroy && session.topicIds.length > 0) {
        const prof = getProfile();
        if (prof?.is_synced) {
          const existing = new Set(effectiveSeenIds(prof));
          const newlySeen = session.topicIds.filter((id) => !existing.has(id));
          if (newlySeen.length > 0) {
            for (const id of newlySeen) sessionDismissedIds.add(id);
            const nextSeen = effectiveSeenIds(prof);
            if (onLocalSeenChange) onLocalSeenChange(nextSeen);
            try {
              Promise.resolve(persistSeen(newlySeen)).catch(() => {});
            } catch { /* ignore sync persist errors */ }
          }
        }
      }

      if (session.restoreOnDestroy && session.returnNav && getCurrentNav() !== session.returnNav) {
        navigateTo(session.returnNav);
      }
      if (onTourClosed) onTourClosed({ mode: session.mode, topicIds: session.topicIds });
    };

    const moveToDelta = (delta) => {
      if (activeSession !== session || !session.driver || !session.driver.isActive()) return;
      const curIdx = session.driver.getActiveIndex() ?? 0;
      const targetIdx = curIdx + delta;
      if (targetIdx < 0) return;
      if (targetIdx >= flatSteps.length) {
        session.driver.destroy();
        return;
      }
      const myStep = ++stepSeq;
      applyStepNavigation(flatSteps[targetIdx]);
      scheduleFrame(() => {
        if (activeSession !== session || myStep !== stepSeq || !session.driver?.isActive()) return;
        if (delta > 0) session.driver.moveNext();
        else session.driver.movePrevious();
      });
    };

    const driverSteps = flatSteps.map((step) => ({
      element: () => resolveStepElement(step),
      popover: {
        title: step.title,
        description: step.description,
        side: step.side || 'bottom',
        align: step.align || 'center',
      },
    }));

    const driverObj = factory({
      animate: true,
      allowClose: true,
      overlayClickBehavior: 'none',
      allowKeyboardControl: true,
      smoothScroll: true,
      showProgress: flatSteps.length > 1,
      progressText: '{{current}} of {{total}}',
      popoverClass: 'neko-tour-popover',
      nextBtnText: 'Next →',
      prevBtnText: '← Back',
      doneBtnText: 'Done',
      steps: driverSteps,
      onPopoverRender(popover) {
        const container = popover?.footerButtons || popover?.footer;
        if (!container || container.querySelector?.('.neko-tour-skip-btn')) return;
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        // Avoid "driver-popover" in className so Driver.js v1 capture listener does not swallow clicks.
        skipBtn.className = 'neko-tour-skip-btn';
        skipBtn.textContent = 'Skip';
        skipBtn.addEventListener('click', () => {
          if (activeSession === session && session.driver) {
            session.driver.destroy();
          }
        });
        if (popover?.footerButtons && popover.previousButton) {
          popover.footerButtons.insertBefore(skipBtn, popover.previousButton);
        } else {
          container.appendChild(skipBtn);
        }
      },
      onNextClick() {
        moveToDelta(1);
      },
      onPrevClick() {
        moveToDelta(-1);
      },
      onCloseClick() {
        if (activeSession === session && session.driver) {
          session.driver.destroy();
        }
      },
      onDestroyed() {
        finalizeSession();
      },
    });

    session.driver = driverObj;
    const initStep = ++stepSeq;
    applyStepNavigation(flatSteps[0]);
    scheduleFrame(() => {
      if (activeSession !== session || initStep !== stepSeq) return;
      driverObj.drive(0);
    });
    return true;
  }

  function destroyActive({ persist = false, restoreNav = false } = {}) {
    const session = activeSession;
    if (!session) return;
    session.persistOnDestroy = persist;
    session.restoreOnDestroy = restoreNav;
    sessionSeq += 1;
    stepSeq += 1;
    if (session.driver && session.driver.isActive()) {
      session.driver.destroy();
    } else {
      activeSession = null;
      session.finalized = true;
    }
  }

  function maybeStartAutoTour() {
    if (activeSession) return false;
    const profile = getProfile();
    if (!profile?.is_synced) return false;
    if (!canAutoStart()) return false;
    if (profile.player_id && profile.player_id !== trackedPlayerId) {
      trackedPlayerId = profile.player_id;
      sessionDismissedIds.clear();
    }
    const unseen = getUnseenTopics(effectiveSeenIds(profile), topics);
    if (!unseen.length) return false;
    const startNav = getCurrentNav();
    const returnNav = startNav && startNav !== 'guide' ? startNav : 'play';
    return startTour(unseen, { mode: 'auto', returnNav });
  }

  function startFullTour({ returnNav = 'stats' } = {}) {
    return startTour(topics, { mode: 'replay', returnNav });
  }

  function startTopic(topicId, { returnNav = 'stats' } = {}) {
    const found = topics.find((t) => t.id === topicId);
    if (!found) return false;
    return startTour([found], { mode: 'replay', returnNav });
  }

  async function resetOnboarding() {
    const startEpoch = accountEpoch;
    try {
      await persistReset();
      if (accountEpoch !== startEpoch) {
        return { ok: false, error: 'Account changed.' };
      }
      sessionDismissedIds.clear();
      if (onLocalSeenChange) onLocalSeenChange([]);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || 'Could not reset onboarding.' };
    }
  }

  function abortForStealth() {
    destroyActive({ persist: false, restoreNav: false });
  }

  function handleAccountSwitch(nextPlayerId = null) {
    accountEpoch += 1;
    destroyActive({ persist: false, restoreNav: false });
    trackedPlayerId = nextPlayerId || null;
    sessionDismissedIds.clear();
  }

  return {
    isActive: () => Boolean(activeSession),
    maybeStartAutoTour,
    startFullTour,
    startTopic,
    resetOnboarding,
    abortForStealth,
    handleAccountSwitch,
    getTopics: () => topics,
  };
}
