import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  ONBOARDING_TOPICS,
  getUnseenTopics,
  createOnboardingController,
} from '../static/js/onboarding.js';

function makeFakeElement(tag = 'div', props = {}) {
  const listeners = new Map();
  const children = [];
  const el = {
    tagName: tag.toUpperCase(),
    className: props.className || '',
    type: props.type || '',
    textContent: props.textContent || '',
    hidden: Boolean(props.hidden),
    offsetParent: props.hidden ? null : {},
    parentNode: null,
    children,
    setAttribute(k, v) { this[k] = String(v); },
    appendChild(child) {
      child.parentNode = el;
      children.push(child);
      return child;
    },
    insertBefore(child, ref) {
      child.parentNode = el;
      const idx = ref ? children.indexOf(ref) : -1;
      if (idx >= 0) children.splice(idx, 0, child);
      else children.push(child);
      return child;
    },
    querySelector(sel) {
      if (sel.startsWith('.')) {
        const cls = sel.slice(1);
        for (const c of children) {
          if (c.className.split(/\s+/).includes(cls)) return c;
          const nested = c.querySelector?.(sel);
          if (nested) return nested;
        }
      }
      return null;
    },
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    click() {
      for (const fn of listeners.get('click') || []) {
        fn({ preventDefault() {}, stopPropagation() {}, target: el });
      }
    },
  };
  return el;
}

function makeMockDriverFactory() {
  const instances = [];
  const createDriver = (config) => {
    let activeIndex = -1;
    let destroyed = false;
    let active = false;
    let lastPopover = null;

    function renderPopover(idx) {
      const footer = makeFakeElement('div', { className: 'driver-popover-footer' });
      const progress = makeFakeElement('span', { className: 'driver-popover-progress-text' });
      const footerButtons = makeFakeElement('span', { className: 'driver-popover-navigation-btns' });
      const prevBtn = makeFakeElement('button', { className: 'driver-popover-prev-btn' });
      const nextBtn = makeFakeElement('button', { className: 'driver-popover-next-btn' });
      const closeBtn = makeFakeElement('button', { className: 'driver-popover-close-btn' });
      footerButtons.appendChild(prevBtn);
      footerButtons.appendChild(nextBtn);
      footer.appendChild(progress);
      footer.appendChild(footerButtons);
      const wrapper = makeFakeElement('div', { className: 'driver-popover' });
      wrapper.appendChild(footer);
      lastPopover = {
        wrapper,
        footer,
        progress,
        footerButtons,
        previousButton: prevBtn,
        nextButton: nextBtn,
        closeButton: closeBtn,
      };
      const step = config.steps[idx];
      const resolvedEl = typeof step.element === 'function' ? step.element() : step.element;
      inst.renderedSteps.push({ idx, resolvedEl, popover: lastPopover, step });
      config.onPopoverRender?.(lastPopover, { config, state: { activeIndex: idx }, driver: inst });
    }

    const inst = {
      config,
      renderedSteps: [],
      get lastPopover() { return lastPopover; },
      get destroyed() { return destroyed; },
      isActive: () => active,
      getActiveIndex: () => (active ? activeIndex : undefined),
      drive(startIndex = 0) {
        if (!config.steps.length) return;
        active = true;
        destroyed = false;
        activeIndex = startIndex;
        renderPopover(activeIndex);
      },
      moveNext() {
        if (!active || destroyed) return;
        if (activeIndex + 1 < config.steps.length) {
          activeIndex += 1;
          renderPopover(activeIndex);
        } else {
          inst.destroy();
        }
      },
      movePrevious() {
        if (!active || destroyed) return;
        if (activeIndex - 1 >= 0) {
          activeIndex -= 1;
          renderPopover(activeIndex);
        }
      },
      triggerNext() {
        if (!active || destroyed) return;
        const step = config.steps[activeIndex];
        if (config.onNextClick) {
          config.onNextClick(null, step, { config, state: { activeIndex }, driver: inst });
        } else {
          inst.moveNext();
        }
      },
      triggerPrev() {
        if (!active || destroyed) return;
        const step = config.steps[activeIndex];
        if (config.onPrevClick) {
          config.onPrevClick(null, step, { config, state: { activeIndex }, driver: inst });
        } else {
          inst.movePrevious();
        }
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        active = false;
        config.onDestroyed?.(null, config.steps[activeIndex], { config, state: { activeIndex }, driver: inst });
      },
    };
    instances.push(inst);
    return inst;
  };
  return { createDriver, instances };
}

function withFakeDoc(elementsBySelector, fn) {
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: (tag) => makeFakeElement(tag),
    querySelector: (sel) => elementsBySelector[sel] || null,
  };
  let result;
  try {
    result = fn();
  } catch (err) {
    globalThis.document = prevDoc;
    throw err;
  }
  if (result && typeof result.then === 'function') {
    return result.finally(() => {
      globalThis.document = prevDoc;
    });
  }
  globalThis.document = prevDoc;
  return result;
}

test('ONBOARDING_TOPICS defines all 8 required topics and 11 steps with titles, descriptions, and selectors', () => {
  assert.deepEqual(
    ONBOARDING_TOPICS.map((t) => t.id),
    ['play', 'profile', 'house', 'cats', 'social', 'gacha', 'cb', 'stealth'],
  );
  const totalSteps = ONBOARDING_TOPICS.reduce((sum, t) => sum + t.steps.length, 0);
  assert.equal(totalSteps, 11);
  for (const topic of ONBOARDING_TOPICS) {
    assert.ok(topic.label && topic.label.length > 0);
    assert.ok(topic.steps.length >= 1);
    for (const step of topic.steps) {
      assert.ok(step.element && step.element.length > 0);
      assert.ok(step.title && step.title.length > 0);
      assert.ok(step.description && step.description.length > 0);
    }
  }
  assert.equal(ONBOARDING_TOPICS[0].steps.length, 3, 'play topic covers Play button, Solo/Multiplayer, and Train');
  assert.equal(ONBOARDING_TOPICS[1].steps.length, 2, 'profile topic covers Display Name and Sync/Backup');
});

test('getUnseenTopics filters out seen IDs and surfaces newly added future topics only', () => {
  assert.equal(getUnseenTopics([]).length, 8);
  const all8 = ONBOARDING_TOPICS.map((t) => t.id);
  assert.equal(getUnseenTopics(all8).length, 0);

  const extended = [
    ...ONBOARDING_TOPICS,
    { id: 'guilds', label: 'Guilds', steps: [{ element: '#guilds', title: 'Guilds', description: 'Team up!' }] },
  ];
  const unseen = getUnseenTopics(all8, extended);
  assert.deepEqual(unseen.map((t) => t.id), ['guilds']);
});

test('maybeStartAutoTour runs all 8 topics for synced user with empty onboarding_seen, only new topic for existing user with 8 seen, and stays idle for guests or blocked states', () => {
  withFakeDoc({}, () => {
    const { createDriver, instances } = makeMockDriverFactory();
    let profile = { player_id: 'p1', is_synced: false, onboarding_seen: [] };
    let allowed = true;
    const navCalls = [];
    const ctrl = createOnboardingController({
      createDriver,
      navigateTo: (nav) => navCalls.push(nav),
      getProfile: () => profile,
      getCurrentNav: () => 'play',
      canAutoStart: () => allowed,
      persistSeen: async () => {},
      persistReset: async () => {},
      scheduleFrame: (cb) => { cb(); return 1; },
    });

    // Unsynced guest -> never auto-starts
    assert.equal(ctrl.maybeStartAutoTour(), false);
    assert.equal(instances.length, 0);

    // Synced but blocked (landing/stealth/typing/battle/dialog/revealed sync code) -> never auto-starts
    profile = { player_id: 'p1', is_synced: true, onboarding_seen: [] };
    allowed = false;
    assert.equal(ctrl.maybeStartAutoTour(), false);
    assert.equal(instances.length, 0);

    // Synced & allowed with empty seen -> starts full 11-step auto tour
    allowed = true;
    assert.equal(ctrl.maybeStartAutoTour(), true);
    assert.equal(instances.length, 1);
    assert.equal(instances[0].config.steps.length, 11);
    assert.equal(ctrl.isActive(), true);
    assert.equal(navCalls[0], 'play');

    // Already active -> does not double-start
    assert.equal(ctrl.maybeStartAutoTour(), false);
    assert.equal(instances.length, 1);
    instances[0].destroy();

    // All 8 seen -> stays idle
    profile = { player_id: 'p2', is_synced: true, onboarding_seen: ONBOARDING_TOPICS.map((t) => t.id) };
    ctrl.handleAccountSwitch('p2');
    assert.equal(ctrl.maybeStartAutoTour(), false);
    assert.equal(instances.length, 1);

    // Future 9th topic added -> existing user with 8 seen gets ONLY the 9th topic
    const extendedTopics = [
      ...ONBOARDING_TOPICS,
      { id: 'future_feature', label: 'Future', steps: [{ nav: 'house', element: '#future', title: 'New!', description: 'Fresh feature.' }] },
    ];
    const { createDriver: cd2, instances: inst2 } = makeMockDriverFactory();
    const ctrl2 = createOnboardingController({
      topics: extendedTopics,
      createDriver: cd2,
      navigateTo: () => {},
      getProfile: () => profile,
      getCurrentNav: () => 'house',
      canAutoStart: () => true,
      persistSeen: async () => {},
      persistReset: async () => {},
      scheduleFrame: (cb) => { cb(); return 1; },
    });
    assert.equal(ctrl2.maybeStartAutoTour(), true);
    assert.equal(inst2.length, 1);
    assert.equal(inst2[0].config.steps.length, 1);
    assert.equal(inst2[0].config.steps[0].popover.title, 'New!');
  });
});

test('Skip button is injected into every step popover and exits tour while persisting only active auto-tour topic IDs', async () => {
  const persisted = [];
  const localUpdates = [];
  let failPersist = false;
  let profile = { player_id: 'p1', is_synced: true, onboarding_seen: ['play', 'profile', 'house', 'cats', 'social', 'gacha'] };

  await withFakeDoc({}, async () => {
    const { createDriver, instances } = makeMockDriverFactory();
    const ctrl = createOnboardingController({
      createDriver,
      navigateTo: () => {},
      getProfile: () => profile,
      getCurrentNav: () => 'house',
      canAutoStart: () => true,
      persistSeen: async (ids) => {
        persisted.push(ids);
        if (failPersist) throw new Error('offline');
      },
      persistReset: async () => {},
      onLocalSeenChange: (seen) => {
        localUpdates.push(seen);
        profile = { ...profile, onboarding_seen: seen };
      },
      scheduleFrame: (cb) => { cb(); return 1; },
    });

    assert.equal(ctrl.maybeStartAutoTour(), true);
    const inst = instances[0];
    assert.equal(inst.config.steps.length, 2, 'only cb and stealth unseen');

    // Step 0 has Skip button without "driver-popover" in className (so Driver.js v1 does not swallow clicks)
    const skipBtn0 = inst.lastPopover.footer.querySelector('.neko-tour-skip-btn');
    assert.ok(skipBtn0, 'step 0 must have Skip button');
    assert.ok(!skipBtn0.className.includes('driver-popover'), 'skip button class must not include driver-popover');

    // Advance to final step -> Skip button still present on last step
    inst.triggerNext();
    const skipBtn1 = inst.lastPopover.footer.querySelector('.neko-tour-skip-btn');
    assert.ok(skipBtn1, 'final step must also have Skip button');

    // Simulate offline failure on Skip -> closes cleanly without unhandled rejection and stays suppressed in session
    failPersist = true;
    skipBtn1.click();
    await Promise.resolve();
    assert.equal(inst.destroyed, true);
    assert.equal(ctrl.isActive(), false);
    assert.deepEqual(persisted, [['cb', 'stealth']]);
    assert.ok(localUpdates.at(-1).includes('cb') && localUpdates.at(-1).includes('stealth'));
    assert.equal(ctrl.maybeStartAutoTour(), false, 'must not re-trigger in-session after offline skip');
  });
});

test('Next and Back navigate cross-screen before moving, cancel stale pending rAF on rapid clicks, and resolve fallbackElement when primary target is hidden', () => {
  const hiddenHub = makeFakeElement('div', { hidden: true });
  const visibleSocialRoot = makeFakeElement('section', { hidden: false });
  const visiblePlayBtn = makeFakeElement('button', { hidden: false });
  const visibleGrid = makeFakeElement('div', { hidden: false });
  const visibleTrain = makeFakeElement('button', { hidden: false });
  const visibleName = makeFakeElement('div', { hidden: false });

  withFakeDoc({
    '#btn-nav-play': visiblePlayBtn,
    '#play-hub .mode-hub-grid': visibleGrid,
    '#solo-mode-hub [data-solo-pick="train"]': visibleTrain,
    '#stats-root .profile-name-form': visibleName,
    '#social-hub-view': hiddenHub,
    '#social-root': visibleSocialRoot,
  }, () => {
    const { createDriver, instances } = makeMockDriverFactory();
    const navCalls = [];
    const pendingFrames = [];
    const ctrl = createOnboardingController({
      createDriver,
      navigateTo: (nav) => navCalls.push(nav),
      getProfile: () => ({ player_id: 'p1', is_synced: false, onboarding_seen: [] }),
      getCurrentNav: () => 'stats',
      canAutoStart: () => true,
      persistSeen: async () => {},
      persistReset: async () => {},
      scheduleFrame: (cb) => {
        pendingFrames.push(cb);
        return pendingFrames.length;
      },
    });

    // Launch full tour from Profile
    ctrl.startFullTour({ returnNav: 'stats' });
    assert.equal(navCalls.at(-1), 'play');
    // Flush initial step frame
    pendingFrames.shift()();
    const inst = instances[0];
    assert.equal(inst.getActiveIndex(), 0);

    // Rapid Next click twice before rAF flushes: stale frame must be ignored and only one moveNext happens cleanly
    inst.triggerNext();
    inst.triggerNext();
    assert.equal(pendingFrames.length, 2);
    pendingFrames.shift()(); // stale frame -> ignored
    assert.equal(inst.getActiveIndex(), 0);
    pendingFrames.shift()(); // latest frame -> advances to step 1
    assert.equal(inst.getActiveIndex(), 1);

    // Step 2 switches to solo-hub for Train card
    inst.triggerNext();
    assert.equal(navCalls.at(-1), 'solo-hub');
    pendingFrames.shift()();
    assert.equal(inst.getActiveIndex(), 2);

    // Step 3 switches to stats for Profile
    inst.triggerNext();
    assert.equal(navCalls.at(-1), 'stats');
    pendingFrames.shift()();
    assert.equal(inst.getActiveIndex(), 3);

    // Back from step 3 returns to solo-hub before moving previous
    inst.triggerPrev();
    assert.equal(navCalls.at(-1), 'solo-hub');
    pendingFrames.shift()();
    assert.equal(inst.getActiveIndex(), 2);

    inst.destroy();

    // Guest replaying social topic: #social-hub-view is hidden -> falls back to #social-root
    ctrl.startTopic('social', { returnNav: 'stats' });
    pendingFrames.shift()();
    const socialInst = instances[1];
    assert.equal(socialInst.renderedSteps[0].resolvedEl, visibleSocialRoot);
  });
});

test('startTopic and startFullTour skip redundant persist when already seen, persist unseen topics after reset, and restore stats view on exit', async () => {
  await withFakeDoc({}, async () => {
    const { createDriver, instances } = makeMockDriverFactory();
    const navCalls = [];
    const persisted = [];
    let currentNav = 'stats';
    let profile = { player_id: 'p1', is_synced: true, onboarding_seen: ONBOARDING_TOPICS.map((t) => t.id) };
    const ctrl = createOnboardingController({
      createDriver,
      navigateTo: (nav) => {
        currentNav = nav;
        navCalls.push(nav);
      },
      getProfile: () => profile,
      getCurrentNav: () => currentNav,
      canAutoStart: () => true,
      persistSeen: async (ids) => {
        persisted.push(ids);
        profile = { ...profile, onboarding_seen: [...new Set([...profile.onboarding_seen, ...ids])] };
      },
      persistReset: async () => {
        profile = { ...profile, onboarding_seen: [] };
      },
      onLocalSeenChange: (seen) => {
        profile = { ...profile, onboarding_seen: seen };
      },
      scheduleFrame: (cb) => { cb(); return 1; },
    });

    // Replaying an already-seen topic does NOT send a redundant persistSeen call
    assert.equal(ctrl.startTopic('house', { returnNav: 'stats' }), true);
    assert.equal(instances[0].config.steps.length, 1);
    assert.equal(instances[0].config.showProgress, false, '1-step replay hides progress text');
    assert.equal(navCalls.at(-1), 'house');
    instances[0].triggerNext(); // Done on last step
    assert.equal(instances[0].destroyed, true);
    assert.equal(persisted.length, 0, 'replaying an already-seen topic should not re-persist');
    assert.equal(navCalls.at(-1), 'stats', 'returns to Profile after manual replay');

    // Replaying full tour when all 8 already seen does NOT re-persist
    assert.equal(ctrl.startFullTour({ returnNav: 'stats' }), true);
    assert.equal(instances[1].config.steps.length, 11);
    assert.equal(instances[1].config.showProgress, true);
    instances[1].destroy();
    assert.equal(persisted.length, 0, 'replaying already-seen full tour should not re-persist');
    assert.equal(navCalls.at(-1), 'stats');

    // Reset onboarding -> Replay single unseen topic -> marks only that topic seen
    const reset1 = await ctrl.resetOnboarding();
    assert.equal(reset1.ok, true);
    assert.deepEqual(profile.onboarding_seen, []);
    assert.equal(ctrl.startTopic('house', { returnNav: 'stats' }), true);
    instances[2].triggerNext();
    assert.deepEqual(persisted, [['house']]);
    assert.deepEqual(profile.onboarding_seen, ['house']);

    // Reset onboarding -> Replay full tour -> step through & click Skip -> persists all 8 and prevents auto-restart
    const reset2 = await ctrl.resetOnboarding();
    assert.equal(reset2.ok, true);
    assert.deepEqual(profile.onboarding_seen, []);
    assert.equal(ctrl.startFullTour({ returnNav: 'stats' }), true);
    instances[3].triggerNext(); // step 1
    instances[3].triggerNext(); // step 2
    const skipBtn = instances[3].lastPopover.footer.querySelector('.neko-tour-skip-btn');
    assert.ok(skipBtn);
    skipBtn.click();
    assert.equal(persisted.length, 2, 'skipping replayed full tour after reset must persist unseen topics');
    assert.deepEqual(persisted[1], ONBOARDING_TOPICS.map((t) => t.id));
    assert.equal(profile.onboarding_seen.length, 8);
    currentNav = 'house';
    assert.equal(ctrl.maybeStartAutoTour(), false, 'must NOT restart from step 1 when clicking other tabs after reset->replay->skip');
  });
});

test('abortForStealth destroys active tour without persisting seen IDs; handleAccountSwitch destroys active tour and clears session suppression for new player', () => {
  withFakeDoc({}, () => {
    const { createDriver, instances } = makeMockDriverFactory();
    const persisted = [];
    const navCalls = [];
    let profile = { player_id: 'p1', is_synced: true, onboarding_seen: [] };
    const ctrl = createOnboardingController({
      createDriver,
      navigateTo: (nav) => navCalls.push(nav),
      getProfile: () => profile,
      getCurrentNav: () => 'house',
      canAutoStart: () => true,
      persistSeen: async (ids) => persisted.push(ids),
      persistReset: async () => {},
      scheduleFrame: (cb) => { cb(); return 1; },
    });

    assert.equal(ctrl.maybeStartAutoTour(), true);
    const navCountBeforeAbort = navCalls.length;
    ctrl.abortForStealth();
    assert.equal(instances[0].destroyed, true);
    assert.equal(ctrl.isActive(), false);
    assert.equal(persisted.length, 0, 'panic-stealth abort must not persist seen IDs');
    assert.equal(navCalls.length, navCountBeforeAbort, 'stealth abort must not navigate away from stealth');

    // Re-start for p1, then switch to p2 -> destroys p1 tour without persisting and lets p2 auto-start cleanly
    assert.equal(ctrl.maybeStartAutoTour(), true);
    profile = { player_id: 'p2', is_synced: true, onboarding_seen: [] };
    ctrl.handleAccountSwitch('p2');
    assert.equal(instances[1].destroyed, true);
    assert.equal(persisted.length, 0, 'account switch must not persist p1 tour onto p2');
    assert.equal(ctrl.maybeStartAutoTour(), true, 'new player p2 can auto-start cleanly');
  });
});

test('resetOnboarding clears local seen state on success and preserves state with error return on failure', async () => {
  let shouldFail = false;
  let profile = { player_id: 'p1', is_synced: true, onboarding_seen: ['play', 'house'] };
  const ctrl = createOnboardingController({
    createDriver: makeMockDriverFactory().createDriver,
    navigateTo: () => {},
    getProfile: () => profile,
    getCurrentNav: () => 'stats',
    canAutoStart: () => true,
    persistSeen: async () => {},
    persistReset: async () => {
      if (shouldFail) throw new Error('network down');
      profile = { ...profile, onboarding_seen: [] };
    },
    onLocalSeenChange: (seen) => { profile = { ...profile, onboarding_seen: seen }; },
    scheduleFrame: (cb) => { cb(); return 1; },
  });

  // Failure path: returns ok=false with error message and leaves profile.onboarding_seen intact
  shouldFail = true;
  const failRes = await ctrl.resetOnboarding();
  assert.equal(failRes.ok, false);
  assert.match(failRes.error, /network down/);
  assert.deepEqual(profile.onboarding_seen, ['play', 'house']);

  // Success path: clears onboarding_seen and allows auto-tour again
  shouldFail = false;
  const okRes = await ctrl.resetOnboarding();
  assert.equal(okRes.ok, true);
  assert.deepEqual(profile.onboarding_seen, []);
});

test('index.html loads vendored Driver.js assets and exposes Profile Tutorial & Onboarding panel', () => {
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  const driverCssPos = html.indexOf('/vendor/driver.css');
  const stylesCssPos = html.indexOf('/styles.css');
  assert.ok(driverCssPos > 0, 'index.html must load /vendor/driver.css');
  assert.ok(driverCssPos < stylesCssPos, '/vendor/driver.css must load before /styles.css');
  const driverJsPos = html.indexOf('/vendor/driver.js.iife.js');
  const appJsPos = html.indexOf('/js/app.js');
  assert.ok(driverJsPos > 0 && driverJsPos < appJsPos, 'index.html must load /vendor/driver.js.iife.js before /js/app.js');

  for (const id of [
    'id="onboarding-panel"',
    'id="btn-onboarding-replay-all"',
    'id="btn-onboarding-reset"',
    'id="onboarding-topic-pills"',
    'id="onboarding-msg"',
  ]) {
    assert.ok(html.includes(id), `index.html missing ${id}`);
  }
});

test('app.js and stats.js wire onboarding controller, stealth abort, account switch, keydown guard, and Profile replay controls', () => {
  const appSrc = fs.readFileSync(new URL('../static/js/app.js', import.meta.url), 'utf8');
  assert.ok(appSrc.includes("import { createOnboardingController } from './onboarding.js'"), 'app.js must import createOnboardingController');
  assert.ok(appSrc.includes('onboarding.isActive()'), 'app.js must guard input/keydown with onboarding.isActive()');
  assert.ok(appSrc.includes('onboarding.abortForStealth()'), 'app.js must abort tour on enterStealth');
  assert.ok(appSrc.includes('onboarding.handleAccountSwitch('), 'app.js must handle account switch/logout');
  assert.ok(appSrc.includes('onboarding.maybeStartAutoTour()'), 'app.js must trigger maybeStartAutoTour');
  assert.ok(appSrc.includes('special-event-modal'), 'app.js must re-check onboarding when special-event-modal closes');

  const statsSrc = fs.readFileSync(new URL('../static/js/stats.js', import.meta.url), 'utf8');
  assert.ok(statsSrc.includes('hasRevealedSyncCode'), 'stats.js must expose hasRevealedSyncCode');
  assert.ok(statsSrc.includes('onboarding-topic-pills'), 'stats.js must render dynamic onboarding topic pills');
  assert.ok(statsSrc.includes('btn-onboarding-replay-all'), 'stats.js must wire replay full tour button');
  assert.ok(statsSrc.includes('btn-onboarding-reset'), 'stats.js must wire reset onboarding button');
});

test('styles.css themes Driver.js popover and Profile tutorial panel using CSS variables and mobile rules', () => {
  const css = fs.readFileSync(new URL('../static/styles.css', import.meta.url), 'utf8');
  for (const sel of [
    '.driver-popover.neko-tour-popover',
    '.neko-tour-skip-btn',
    '.onboarding-panel',
    '.onboarding-topic-pills',
    '.onboarding-topic-pill',
  ]) {
    assert.ok(css.includes(sel), `styles.css missing ${sel}`);
  }
  assert.match(
    css,
    /\.driver-popover\.neko-tour-popover[\s\S]*?var\(--surface\)[\s\S]*?var\(--text\)[\s\S]*?var\(--border\)/,
    'neko-tour-popover must use --surface, --text, and --border variables for Light/Dark/CB theme parity',
  );
  assert.match(css, /\.neko-tour-popover[\s\S]*?var\(--accent\)/, 'neko-tour-popover buttons must use --accent');
  // Important #2: Next/Done and Skip button selectors must outrank `.driver-popover-footer button` (0,3,1)
  assert.ok(
    css.includes('.driver-popover.neko-tour-popover .driver-popover-footer button.driver-popover-next-btn'),
    'next/done button selector must outrank .driver-popover-footer button',
  );
  assert.ok(
    css.includes('.driver-popover.neko-tour-popover .driver-popover-footer button.neko-tour-skip-btn'),
    'skip button selector must outrank .driver-popover-footer button',
  );
});

test('review fix #1 & #3: persistSeen dispatches synchronously, resetOnboarding guards mid-flight account switch, and app.js guards player_id/epoch and stats/solo auto-start', async () => {
  // 1a) persistSeen must fire synchronously on destroy before a same-tick account switch
  let persistStartedSynchronously = false;
  let profile = { player_id: 'p1', is_synced: true, onboarding_seen: [] };
  withFakeDoc({}, () => {
    const { createDriver, instances } = makeMockDriverFactory();
    const ctrl = createOnboardingController({
      createDriver,
      navigateTo: () => {},
      getProfile: () => profile,
      getCurrentNav: () => 'house',
      canAutoStart: () => true,
      persistSeen: () => {
        persistStartedSynchronously = true;
        return Promise.resolve();
      },
      persistReset: async () => {},
      scheduleFrame: (cb) => { cb(); return 1; },
    });
    ctrl.maybeStartAutoTour();
    instances[0].destroy();
    assert.equal(persistStartedSynchronously, true, 'persistSeen must be invoked synchronously before microtask yield');
  });

  // 1b) Mid-flight account switch during resetOnboarding must not clear new account state
  let resolveReset;
  const resetDeferred = new Promise((res) => { resolveReset = res; });
  let p2Profile = { player_id: 'p2', is_synced: true, onboarding_seen: ['play', 'house'] };
  const localChanges = [];
  const ctrl2 = createOnboardingController({
    createDriver: makeMockDriverFactory().createDriver,
    navigateTo: () => {},
    getProfile: () => p2Profile,
    getCurrentNav: () => 'stats',
    canAutoStart: () => true,
    persistSeen: async () => {},
    persistReset: () => resetDeferred,
    onLocalSeenChange: (seen) => {
      localChanges.push(seen);
      p2Profile = { ...p2Profile, onboarding_seen: seen };
    },
    scheduleFrame: (cb) => { cb(); return 1; },
  });
  const resetPromise = ctrl2.resetOnboarding();
  ctrl2.handleAccountSwitch('p2');
  resolveReset();
  const res = await resetPromise;
  assert.equal(res.ok, false, 'stale reset completing after account switch must not report success for new account');
  assert.equal(localChanges.length, 0, 'stale reset must not clear new account local onboarding_seen');
  assert.deepEqual(p2Profile.onboarding_seen, ['play', 'house']);

  // 1c & 3) app.js guards expectedPlayerId + onboardingEpoch in persistSeen/persistReset and excludes stats/solo in canAutoStart
  const appSrc = fs.readFileSync(new URL('../static/js/app.js', import.meta.url), 'utf8');
  assert.ok(appSrc.includes('onboardingPersistEpoch'), 'app.js must track onboardingPersistEpoch against stale persistSeen/persistReset');
  assert.ok(appSrc.includes('expectedPlayerId'), 'app.js must guard persistSeen/persistReset by expectedPlayerId');
  const canAutoMatch = appSrc.match(/canAutoStart:\s*\(\)\s*=>[\s\S]*?hasRevealedSyncCode\(\)/);
  assert.ok(canAutoMatch, 'app.js must define canAutoStart');
  assert.ok(canAutoMatch[0].includes("navMode !== 'stats'"), 'canAutoStart must exclude Profile (stats) so exitStealth/modal-close never fires tour over Profile');
  assert.ok(canAutoMatch[0].includes("navMode !== 'solo'"), 'canAutoStart must exclude idle solo runs so exitStealth never clobbers a loaded run');
});

test('onboarding and app popups do not close on backdrop/outside clicks (button-only dismissal)', () => {
  // Driver.js config disables overlay click close
  withFakeDoc({}, () => {
    const { createDriver, instances } = makeMockDriverFactory();
    const ctrl = createOnboardingController({
      createDriver,
      navigateTo: () => {},
      getProfile: () => ({ player_id: 'p1', is_synced: true, onboarding_seen: [] }),
      getCurrentNav: () => 'play',
      canAutoStart: () => true,
      persistSeen: async () => {},
      persistReset: async () => {},
      scheduleFrame: (cb) => { cb(); return 1; },
    });
    ctrl.maybeStartAutoTour();
    assert.equal(instances[0].config.overlayClickBehavior, 'none', 'Driver.js must disable overlay click close');
  });

  // Modals in app.js, gacha.js, and redesign-notice.js must not close on backdrop clicks
  const appSrc = fs.readFileSync(new URL('../static/js/app.js', import.meta.url), 'utf8');
  assert.ok(!appSrc.includes('if (e.target === stealthHintModal)'), 'stealthHintModal must not close on outside backdrop click');
  const gachaSrc = fs.readFileSync(new URL('../static/js/gacha.js', import.meta.url), 'utf8');
  assert.ok(!gachaSrc.includes('if (e.target === raceModalEl)'), 'raceModalEl must not close on outside backdrop click');
  assert.ok(!gachaSrc.includes('if (e.target === syncModalEl)'), 'syncModalEl must not close on outside backdrop click');
  const redesignPath = new URL('../static/js/redesign-notice.js', import.meta.url);
  if (fs.existsSync(redesignPath)) {
    const redesignSrc = fs.readFileSync(redesignPath, 'utf8');
    assert.ok(!redesignSrc.includes('if (e.target === modalEl)'), 'redesign-notice modal must not close on outside backdrop click');
  }
});

