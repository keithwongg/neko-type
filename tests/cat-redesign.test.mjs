import test from 'node:test';
import assert from 'node:assert/strict';

function makeRecordingCanvas(w = 22, h = 21) {
  const classes = new Set();
  const rects = [];
  const draws = [];
  const ctx = {
    imageSmoothingEnabled: false,
    fillStyle: '',
    shadowColor: '',
    shadowBlur: 0,
    save() {},
    restore() { this.shadowColor = ''; this.shadowBlur = 0; },
    translate() {},
    scale() {},
    clearRect() { rects.length = 0; draws.length = 0; },
    fillRect(x, y, rw, rh) { rects.push({ x, y, w: rw, h: rh, color: this.fillStyle }); },
    drawImage(src, x, y) { draws.push({ src, x, y, shadowColor: this.shadowColor, shadowBlur: this.shadowBlur }); },
  };
  return {
    width: w,
    height: h,
    ctx,
    classes,
    rects,
    draws,
    classList: {
      toggle(k, v) { v ? classes.add(k) : classes.delete(k); },
      contains(k) { return classes.has(k); },
    },
    getContext: () => ctx,
  };
}

const ALL_30_CAT_IDS = [
  'mochi', 'sesame', 'cream', 'cocoa', 'snowball', 'marmalade', 'tofu', 'ash', 'cinnamon', 'tux',
  'matcha', 'sakura', 'blueberry', 'calico', 'latte', 'honey', 'mint', 'peach',
  'midnight', 'wizard', 'cyber', 'boba', 'kitsune', 'sushi',
  'royal', 'celestial', 'sora', 'phoenix',
  'prismatic', 'santa',
];

const ALL_10_HATS = [
  'beanie', 'beret', 'straw_hat', 'party_hat', 'top_hat',
  'witch_hat', 'chef_hat', 'royal_crown', 'traveler_cap', 'santa_hat',
];

const ALL_7_NECKS = [
  'red_collar', 'bell_collar', 'bowtie', 'scarf_neck', 'pearl_necklace', 'star_pendant', 'santa_beard',
];

test('22x21 cat-sprites engine renders all 30 cats across all 5 poses with strict bounds and distinct visuals', async () => {
  const created = [];
  globalThis.document = {
    createElement: () => {
      const c = makeRecordingCanvas();
      created.push(c);
      return c;
    },
  };
  globalThis.window = { matchMedia: () => ({ matches: false }) };

  const sprites = await import(`../static/js/cat-sprites.js?redesign=${Date.now()}`);
  assert.equal(sprites.SPRITE_W, 22);
  assert.equal(sprites.SPRITE_H, 21);
  assert.equal(sprites.poseFrameCount('idle'), 2);
  assert.equal(sprites.poseFrameCount('run'), 6);
  assert.equal(sprites.poseFrameCount('sprint'), 6);
  assert.equal(sprites.poseFrameCount('sleep'), 2);
  assert.equal(sprites.poseFrameCount('stumble'), 1);

  const poses = ['idle', 'run', 'sprint', 'sleep', 'stumble'];
  const idleSigs = new Set();

  for (const id of ALL_30_CAT_IDS) {
    const cat = { id, name: id, rarity: 'common', palette: sprites.STARTER_CAT.palette, trail: [] };
    for (const pose of poses) {
      const n = sprites.poseFrameCount(pose);
      for (let f = 0; f < n; f++) {
        const scene = makeRecordingCanvas(60, 60);
        sprites.drawCat(scene.ctx, { pose, frame: f, cat, x: 0, y: 0, glow: false });
        assert.equal(scene.draws.length, 1, `${id}:${pose}:${f} should draw offscreen sprite`);
        const off = scene.draws[0].src;
        assert.equal(off.width, 22);
        assert.equal(off.height, 21);
        assert.ok(off.rects.length >= 40, `${id}:${pose}:${f} should paint detailed pixels`);
        for (const r of off.rects) {
          assert.ok(r.x >= 0 && r.x + r.w <= 22 && r.y >= 0 && r.y + r.h <= 21,
            `out of 22x21 bounds on ${id}:${pose}:${f} at (${r.x},${r.y})`);
        }
        if (pose === 'idle' && f === 0) {
          idleSigs.add(off.rects.map((r) => `${r.x},${r.y},${r.color}`).join(';'));
        }
      }
    }
  }
  assert.equal(idleSigs.size, 30, 'every single one of the 30 cats must have a visually distinct idle sprite');

  // Astral halo must use the upgraded burnished amber-gold rim + bright gold core
  const astralScene = makeRecordingCanvas(40, 40);
  sprites.drawCat(astralScene.ctx, {
    pose: 'idle',
    frame: 0,
    cat: { id: 'celestial', name: 'Astral', rarity: 'legendary', palette: sprites.STARTER_CAT.palette, trail: [] },
    glow: false,
  });
  const astralColors = new Set(astralScene.draws[0].src.rects.map((r) => r.color));
  assert.ok(astralColors.has('#b86d04'), 'Astral halo must include burnished amber-gold rim #b86d04');
  assert.ok(astralColors.has('#ffe24a'), 'Astral halo must include radiant gold core #ffe24a');

  // Kitsune's fox-plume tail stays solidly connected on run frame 5 (no detached tail gap) and has no hollow notch on idle
  const kit = { id: 'kitsune', name: 'Kitsune', rarity: 'epic', palette: sprites.STARTER_CAT.palette, trail: [] };
  const kitRun5 = makeRecordingCanvas(40, 40);
  sprites.drawCat(kitRun5.ctx, { pose: 'run', frame: 5, cat: kit, glow: false });
  const run5Coords = new Set(kitRun5.draws[0].src.rects.map((r) => `${r.x},${r.y}`));
  assert.ok(run5Coords.has('5,14') && run5Coords.has('4,14'), 'Kitsune run frame 5 tail must connect seamlessly to hip');
  const kitIdle0 = makeRecordingCanvas(40, 40);
  sprites.drawCat(kitIdle0.ctx, { pose: 'idle', frame: 0, cat: kit, glow: false });
  const idle0Coords = new Set(kitIdle0.draws[0].src.rects.map((r) => `${r.x},${r.y}`));
  assert.ok(idle0Coords.has('4,16'), 'Kitsune idle tail must have a solid plush contour with no hollow notch');
});

test('all 10 hats, 7 necklaces, custom fallback cats, legacy mochi, silhouette, and Bongo Cat render cleanly', async () => {
  globalThis.document = { createElement: () => makeRecordingCanvas() };
  globalThis.window = { matchMedia: () => ({ matches: false }) };

  const sprites = await import(`../static/js/cat-sprites.js?redesign2=${Date.now()}`);
  const mochi = sprites.STARTER_CAT;

  for (const hatId of ALL_10_HATS) {
    for (const pose of ['idle', 'run', 'sleep', 'stumble']) {
      const sc = makeRecordingCanvas(30, 30);
      sprites.drawCat(sc.ctx, { pose, frame: 2, cat: mochi, outfit: { hat_id: hatId, necklace_id: null }, glow: false });
      const off = sc.draws[0].src;
      for (const r of off.rects) {
        assert.ok(r.x >= 0 && r.x < 22 && r.y >= 0 && r.y < 21, `hat ${hatId} clipped on ${pose}`);
      }
    }
    const prev = makeRecordingCanvas();
    sprites.renderAccessoryPreview(prev, hatId);
    assert.ok(prev.rects.length >= 10, `accessory preview for ${hatId} should paint pixels`);
  }

  for (const neckId of ALL_7_NECKS) {
    for (const pose of ['idle', 'run', 'sprint', 'sleep', 'stumble']) {
      const sc = makeRecordingCanvas(30, 30);
      sprites.drawCat(sc.ctx, { pose, frame: 3, cat: mochi, outfit: { hat_id: null, necklace_id: neckId }, glow: false });
      const off = sc.draws[0].src;
      for (const r of off.rects) {
        assert.ok(r.x >= 0 && r.x < 22 && r.y >= 0 && r.y < 21, `necklace ${neckId} clipped on ${pose}`);
      }
    }
    const prev = makeRecordingCanvas();
    sprites.renderAccessoryPreview(prev, neckId);
    assert.ok(prev.rects.length >= 6, `accessory preview for ${neckId} should paint pixels`);
  }

  // Santa Hat + Santa Beard worn together stay in bounds and alter both 22x21 and 38x24 Bongo Cat sprites
  const bareIdle = makeRecordingCanvas(30, 30);
  sprites.drawCat(bareIdle.ctx, { pose: 'idle', frame: 0, cat: mochi, outfit: { hat_id: null, necklace_id: null }, glow: false });
  const santaCombo = makeRecordingCanvas(30, 30);
  sprites.drawCat(santaCombo.ctx, { pose: 'idle', frame: 0, cat: mochi, outfit: { hat_id: 'santa_hat', necklace_id: 'santa_beard' }, glow: false });
  assert.ok(santaCombo.draws[0].src.rects.length > bareIdle.draws[0].src.rects.length + 30, 'santa_hat + santa_beard must paint onto cat sprite');
  for (const r of santaCombo.draws[0].src.rects) {
    assert.ok(r.x >= 0 && r.x < 22 && r.y >= 0 && r.y < 21, `santa combo clipped at (${r.x},${r.y})`);
  }

  sprites.hydrateProfileOutfits([{ cat_id: 'mochi', hat_id: null, necklace_id: null }]);
  const bareBongoCv = makeRecordingCanvas();
  const bareBongo = sprites.createBongoCat(bareBongoCv, mochi);
  const bareBongoRects = bareBongoCv.draws.at(-1).src.rects.length;
  bareBongo.reset();

  sprites.hydrateProfileOutfits([{ cat_id: 'mochi', hat_id: 'santa_hat', necklace_id: 'santa_beard' }]);
  const santaBongoCv = makeRecordingCanvas();
  const santaBongo = sprites.createBongoCat(santaBongoCv, mochi);
  const santaBongoOff = santaBongoCv.draws.at(-1).src;
  assert.ok(santaBongoOff.rects.length >= bareBongoRects + 10, 'bongo cat must render both santa_hat and santa_beard');
  for (const r of santaBongoOff.rects) {
    assert.ok(r.x >= 0 && r.x + r.w <= 38 && r.y >= 0 && r.y + r.h <= 24, `santa bongo out of bounds at (${r.x},${r.y})`);
  }
  santaBongo.reset();
  sprites.hydrateProfileOutfits([]);

  // Custom / ad-hoc cat (e.g. Cinder Knight boss) renders cleanly via fallback palette derivation
  const bossCat = {
    id: '__cinder_knight__',
    name: 'Cinder Knight',
    rarity: 'epic',
    accessory: 'crown',
    palette: { o: '#161014', f: '#4a4552', s: '#2f2b36', b: '#787285', e: '#ff6b4a', k: '#ff7043', w: '#ffd166' },
    trail: ['#ff6b4a'],
  };
  const bossScene = makeRecordingCanvas(40, 40);
  sprites.drawCat(bossScene.ctx, { pose: 'idle', frame: 0, cat: bossCat, glow: false });
  const bossColors = new Set(bossScene.draws[0].src.rects.map((r) => r.color));
  assert.ok(bossColors.has('#4a4552'), 'custom fallback cat must use its own fur color');
  assert.ok(bossColors.has('#161014'), 'custom fallback cat must use its own outline color');

  // Legacy 16x12 Mochi renderer for the redesign announcement popup
  const legacyCv = makeRecordingCanvas();
  sprites.renderLegacyMochiPreview(legacyCv);
  assert.equal(legacyCv.width, 16);
  assert.equal(legacyCv.height, 12);
  assert.ok(legacyCv.rects.length >= 40, 'legacy Mochi should draw original 16x12 pixel grid');
  const legacyColors = new Set(legacyCv.rects.map((r) => r.color));
  assert.ok(legacyColors.has(sprites.STARTER_CAT.palette.f), 'legacy Mochi uses original Mochi fur color');

  // Silhouette renders solid #b9aa9a on 22x21
  const silCv = makeRecordingCanvas();
  sprites.renderCatSilhouette(silCv);
  assert.equal(silCv.width, 22);
  assert.equal(silCv.height, 21);
  assert.ok(silCv.rects.length >= 40);
  assert.ok(silCv.rects.every((r) => r.color === '#b9aa9a'));

  // Bongo Cat uses 38x24, stays inside bounds for Astral halo & Santa hat, and has transparent background
  for (const id of ['mochi', 'latte', 'celestial', 'santa']) {
    const bongoCv = makeRecordingCanvas();
    const bongo = sprites.createBongoCat(bongoCv, { id, name: id, rarity: 'common', palette: sprites.STARTER_CAT.palette, trail: [] });
    assert.equal(bongoCv.width, 38);
    assert.equal(bongoCv.height, 24);
    bongo.hit();
    const off = bongoCv.draws.at(-1).src;
    assert.ok(off.rects.length >= 80, `bongo ${id} should render rich pixel layers`);
    assert.ok(!off.rects.some((r) => r.x === 0 && r.y === 0 && r.w === 38 && r.h === 24),
      'bongo sprite must keep transparent background for themes and aura glow');
    for (const r of off.rects) {
      assert.ok(r.x >= 0 && r.x + r.w <= 38 && r.y >= 0 && r.y + r.h <= 24,
        `bongo ${id} out of 38x24 bounds at (${r.x},${r.y})`);
    }
    bongo.reset();
  }
});

test('redesign-notice popup shows once for existing users only, never for brand-new users, and renders old -> new Mochi', async () => {
  const fs = await import('node:fs');
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => { storage.set(k, String(v)); },
    removeItem: (k) => { storage.delete(k); },
  };

  const listeners = new Map();
  const modal = {
    open: false,
    showModal() { this.open = true; },
    close() {
      this.open = false;
      for (const fn of listeners.get('close') || []) fn();
    },
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
  };
  const closeBtnListeners = [];
  const closeBtn = {
    addEventListener(ev, fn) { if (ev === 'click') closeBtnListeners.push(fn); },
    click() { closeBtnListeners.forEach((fn) => fn()); },
  };
  const oldCv = makeRecordingCanvas(16, 12);
  const newCv = makeRecordingCanvas(22, 21);

  globalThis.document = {
    createElement: () => makeRecordingCanvas(),
    getElementById(id) {
      if (id === 'redesign-notice-modal') return modal;
      if (id === 'redesign-old-mochi') return oldCv;
      if (id === 'redesign-new-mochi') return newCv;
      if (id === 'btn-redesign-notice-close') return closeBtn;
      return null;
    },
  };
  globalThis.window = { matchMedia: () => ({ matches: false }) };

  const notice = await import(`../static/js/redesign-notice.js?t=${Date.now()}`);

  const brandNew = { player_id: 'new1', is_synced: false, total_runs: 0, cats: [{ cat_id: 'mochi' }] };
  const returningRuns = { player_id: 'old1', is_synced: false, total_runs: 3, cats: [{ cat_id: 'mochi' }] };
  const returningSynced = { player_id: 'old2', is_synced: true, total_runs: 0, cats: [{ cat_id: 'mochi' }] };
  const returningCollector = { player_id: 'old3', is_synced: false, total_runs: 0, cats: [{ cat_id: 'mochi' }, { cat_id: 'matcha' }] };

  // Pure gating logic
  assert.equal(notice.shouldShowRedesignPopup(brandNew, { hasSeenWelcome: false, seenFlag: null }), false);
  assert.equal(notice.shouldShowRedesignPopup(brandNew, { hasSeenWelcome: true, seenFlag: null }), true);
  assert.equal(notice.shouldShowRedesignPopup(returningRuns, { hasSeenWelcome: false, seenFlag: null }), true);
  assert.equal(notice.shouldShowRedesignPopup(returningSynced, { hasSeenWelcome: false, seenFlag: null }), true);
  assert.equal(notice.shouldShowRedesignPopup(returningCollector, { hasSeenWelcome: false, seenFlag: null }), true);
  assert.equal(notice.shouldShowRedesignPopup(returningSynced, { hasSeenWelcome: true, seenFlag: '1' }), false);

  let blocked = true;
  let closedCount = 0;
  const ctrl = notice.createRedesignNoticeController({
    isBlocked: () => blocked,
    hasSeenWelcome: () => false,
    onClosed: () => { closedCount += 1; },
  });

  // Does not open for brand-new user
  blocked = false;
  assert.equal(ctrl.maybeOpen(brandNew), false);
  assert.equal(modal.open, false);

  // Respects isBlocked (e.g. landing page, stealth, active typing, or another open dialog)
  blocked = true;
  assert.equal(ctrl.maybeOpen(returningSynced), false);
  assert.equal(modal.open, false);

  // Opens once for existing user, paints old 16x12 and new 22x21 Mochi, and persists seen forever
  blocked = false;
  assert.equal(ctrl.maybeOpen(returningSynced), true);
  assert.equal(modal.open, true);
  assert.equal(storage.get(notice.STORAGE_REDESIGN_NOTICE_SEEN), '1');
  assert.equal(oldCv.width, 16);
  assert.equal(oldCv.height, 12);
  assert.ok(oldCv.rects.length >= 40, 'old Mochi canvas should render legacy 16x12 grid');
  assert.equal(newCv.width, 22);
  assert.equal(newCv.height, 21);
  assert.equal(newCv.draws.length, 1, 'new Mochi canvas should render redesigned 22x21 sprite');

  // Dismissing fires onClosed and never opens again even with a fresh controller instance
  closeBtn.click();
  assert.equal(modal.open, false);
  assert.equal(closedCount, 1);

  const ctrl2 = notice.createRedesignNoticeController({ isBlocked: () => false, hasSeenWelcome: () => true });
  assert.equal(ctrl2.maybeOpen(returningSynced), false, 'popup must stay dismissed forever after first load');

  // Verify index.html modal markup & exact announcement copy + GitHub issues link
  const html = fs.readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="redesign-notice-modal"'));
  assert.ok(html.includes('NEKO CAT REDESIGN'));
  assert.ok(html.includes('id="redesign-old-mochi"') && html.includes('id="redesign-new-mochi"'));
  assert.ok(html.includes('https://github.com/keithwongg/neko-type/issues'));
  assert.ok(html.includes('Thanks for playing Neko Type. Enjoy!'));
  assert.ok(html.includes('NekoMaster'));

  // Verify every 22x21 cat preview canvas class in styles.css preserves the 22:21 ratio (not stale 4:3)
  const css = fs.readFileSync(new URL('../static/styles.css', import.meta.url), 'utf8');
  const expectedDims = [
    ['.cat-preview-canvas', 66, 63],
    ['.aura-preview-canvas', 66, 63],
    ['.profile-cat-canvas', 66, 63],
    ['.cat-detail-canvas', 88, 84],
    ['.trail-cat-canvas', 44, 42],
    ['.event-banner-cat', 66, 63],
    ['.event-winner-cat', 66, 63],
    ['.event-race-modal-canvas', 88, 84],
    ['.visit-host-who .standing-cat-canvas', 66, 63],
    ['.redesign-mochi-new', 88, 84],
  ];
  for (const [sel, w, h] of expectedDims) {
    const escaped = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rule = css.match(new RegExp(`${escaped}\\s*\\{[^}]*\\}`))?.[0] || '';
    assert.ok(rule.includes(`width: ${w}px;`) && rule.includes(`height: ${h}px;`),
      `${sel} should be ${w}x${h}px for crisp 22:21 rendering, got: ${rule}`);
  }
});

