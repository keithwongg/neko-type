# Neko Type Cat Sprite Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the approved `22×21` Option D Cozy Chibi 30-cat sprite redesign (Sit, 6f Run/Sprint, 2f Sleep, Stumble), full frame-synced wardrobe, consistent Bongo Cat, MapleStory Sky-Airship Landing Hero, updated card tiles/scenes/CSS, consistent Mochi favicon/PWA icons, and one-time existing-user redesign popup, then start a local server seeded with a full test profile.

**Architecture:** All cat visuals stay cleanly centralized in `static/js/cat-sprites.js` using a modular per-cat trait registry (`CAT_TRAITS`) layered onto cached `22×21` offscreen canvases, keeping backend `src/catalog.rs` API contracts 100% backward-compatible while preserving `STARTER_CAT.palette` keys. Secondary surfaces (`landing-hero.js`, `training-track.js`, scenes, `styles.css`, `favicon.svg`, `static/icons/`) consume the unified `22×21` sprites and matching Mochi head geometry.

**Tech Stack:** Rust (Axum + SQLite), Vanilla ES Modules + HTML5 Canvas2D, CSS, Node `node:test`, Python Pillow (PWA icon regeneration & local DB seeding).

**Spec:** `docs/superpowers/specs/2026-12-24-cat-sprite-redesign-design.md`

## Global Constraints

- `SPRITE_W = 22`, `SPRITE_H = 21` (with `Y0 = 2`, 1px raised head + soft chin contour `oqqqqo`).
- Keep `STARTER_CAT.palette` keys (`o, f, s, b, e, k, w`) intact and `favicon.svg` strictly horizontally symmetrical on `18×18` containing all `STARTER_CAT.palette` hexes.
- Keep all existing `cat-sprites.js` exports (`SPRITE_W`, `SPRITE_H`, `FRIENDSHIP_AURA_MIN_RUNS`, `RARITY_RANK`, `compareCatsByRarity`, `STARTER_CAT`, `CAT_ROSTER`, `hydrateCatalogCats`, `isCatFriendshipBonded`, `hydrateProfileOutfits`, `getCat`, `poseFrameCount`, `resolveCatAura`, `getCatGlowColor`, `applyCatGlow`, `drawCat`, `renderCatPreview`, `renderCatSilhouette`, `renderAccessoryPreview`, `createBongoCat`) intact, plus add `renderLegacyMochiPreview`.
- Keep all existing Rust (`cargo test`) and Node (`node --test tests/*.test.mjs`) test suites passing.

## Review Focus

1. Custom/ad-hoc cat objects without a `CAT_TRAITS` entry (e.g., `BOSS_CAT` in `souls-scene.js` or `knightCat` in `landing-hero.js` or mock test cats) must render cleanly using their passed `palette` via fallback palette derivation.
2. Responsive Landing Hero presets (`mobile 220×420`, `tablet 360×420`, `desktop 480×270`) and `prefers-reduced-motion` must paint cleanly without clipping or scheduling rAF when reduced-motion is enabled.
3. All 30 cats × all poses (`idle`, `run`, `sprint`, `sleep`, `stumble`) × all 9 hats & 6 necklaces must stay within `22×21` bounds with zero clipping, and `bongo` must fit within `38×24` including Astral's halo and tall hats.
4. Existing-user redesign popup must appear once for returning users, never for brand-new users (including after they click Play from the landing page), never overlap stealth/active typing/special-event modal, and stay dismissed forever once shown.
5. Local seeded DB must not corrupt any backup or production data, and must provide immediate access to all 30 cats, all 15 decor items, all themes, all 15 accessories, Tier 3 house, and cats with 100+ runs friendship aura.

---

### Task 1: Rebuild `static/js/cat-sprites.js` with `22×21` Modular 30-Cat Engine, Sleep Pose, Wardrobe, Legacy Mochi Renderer & Consistent Bongo Cat

**Files:**
- Modify: `static/js/cat-sprites.js`
- Test: `tests/cat-redesign.test.mjs`

**Interfaces:**
- Produces: Updated `SPRITE_W = 22`, `SPRITE_H = 21`, `poseFrameCount('sleep') === 2`, `poseFrameCount('run') === 6`, `poseFrameCount('sprint') === 6`, `renderLegacyMochiPreview(canvas)`, plus all existing exports.

- [ ] **Step 1: Write unit tests in `tests/cat-redesign.test.mjs`** covering all 30 catalog cat IDs, bounds checks across all poses (`idle`, `run`, `sprint`, `sleep`, `stumble`) + all 9 hats + 6 necklaces, fallback custom cat object (`BOSS_CAT`), `renderLegacyMochiPreview`, `renderCatSilhouette`, `renderAccessoryPreview`, and `createBongoCat`.
- [ ] **Step 2: Implement the modular `22×21` engine & consistent `38×24` Bongo Cat in `static/js/cat-sprites.js`** preserving friendship/rarity aura resolution, outfit hydration, silhouette rendering, and `renderLegacyMochiPreview`.
- [ ] **Step 3: Run `node --test tests/cat-redesign.test.mjs tests/events-ui.test.mjs tests/audit-hardening.test.mjs` and verify PASS.**

### Task 2: Update Landing Hero (MapleStory Sky-Airship & Meadow), Mode Card Tiles, Gameplay Scenes & CSS

**Files:**
- Modify: `static/js/landing-hero.js` (responsive MapleStory hero for desktop/tablet/mobile; sitting Sora & Sakura on `gacha` card; sitting Mochi + sleeping Matcha on `house` card; updated `22×21` coordinates on all 12 card kinds)
- Modify: `static/js/training-track.js` (`renderStylePreview` + oval track `drawCat` alignment)
- Modify: `static/js/house.js` (wire `a.state === 'nap'` to `pose = 'sleep'`, remove duplicate manual Z, verify ground alignment)
- Modify: `static/js/cats.js` (cycle `run` → `idle` → `sleep` on pose toggle; update detail canvas `y` anchor)
- Modify: `static/js/coffee-scene.js`, `static/js/souls-scene.js`, `static/js/duel-arena.js`, `static/js/race-track.js`, `static/js/journey-scene.js` (align `22×21` scale/ground offsets & shadow placement)
- Modify: `static/styles.css` (update preview canvas aspect ratios for `22×21`, landing hero sky backdrop color, and redesign modal styles)

- [ ] **Step 1: Update `landing-hero.js`, `training-track.js`, `house.js`, `cats.js`, `coffee-scene.js`, `souls-scene.js`, `duel-arena.js`, `race-track.js`, `journey-scene.js`, and `styles.css`.**
- [ ] **Step 2: Run `node --test tests/landing-hero.test.mjs tests/cat-sorting-and-house.test.mjs tests/duel-weapons.test.mjs tests/badges-maps-polish.test.mjs` and verify PASS.**

### Task 3: Regenerate Consistent Mochi `favicon.svg` & PWA App Icons

**Files:**
- Modify: `static/favicon.svg`
- Modify: `static/icons/apple-touch-icon.png`, `static/icons/icon-192.png`, `static/icons/icon-512.png`, `static/icons/icon-maskable-512.png`, `static/icons/icon-paw-dark-192.png`, `static/icons/icon-paw-dark-512.png`, `static/icons/icon-paw-dark-maskable-512.png`

- [ ] **Step 1: Generate symmetrical `18×18` approved Mochi face `static/favicon.svg` (containing all 7 `STARTER_CAT.palette` colors) and crisp nearest-neighbor PNG icons for light & dark variants via Python Pillow.**
- [ ] **Step 2: Run `node --test tests/landing-hero.test.mjs tests/pwa.test.mjs` and visually verify PNG icon renders.**

### Task 4: Add One-Time `NEKO CAT REDESIGN` Pop-up for Existing Users

**Files:**
- Create: `static/js/redesign-notice.js` (pure `shouldShowRedesignPopup` + `createRedesignNoticeController`)
- Modify: `static/index.html` (`<dialog id="redesign-notice-modal">`)
- Modify: `static/js/app.js` (wire controller into boot/profile lifecycle; mark seen for brand-new users on landing start)
- Modify: `static/styles.css` (modal layout for old → new comparison stage & crisp readable letter copy)
- Test: `tests/cat-redesign.test.mjs` (existing-user vs new-user gating, once-only persistence, modal copy & link checks)

- [ ] **Step 1: Implement `static/js/redesign-notice.js`, add `<dialog id="redesign-notice-modal">` in `static/index.html`, style in `static/styles.css`, and wire in `static/js/app.js`.**
- [ ] **Step 2: Add unit tests for `shouldShowRedesignPopup` and modal controller lifecycle in `tests/cat-redesign.test.mjs` and verify PASS.**

### Task 5: Full Verification Suite, Local Server Startup & Seeded Test Account

- [ ] **Step 1: Run full test suites: `cargo test` and `node --test tests/*.test.mjs`.**
- [ ] **Step 2: Start local `neko-type` server cleanly against a dedicated local SQLite DB (or inspect `data/neko.db`), seed local test user(s) with all 30 cats, all 15 decor items, all 10 wall & 10 floor themes, all 9 hats & 6 necklaces, Tier 3 Grand Cat Mansion with cozy placements, high Neko Points, and multiple cats at 100+ runs with `friendship` / `mixed` / `default` auras + sync code (and provide instant login/sync code for the user!).**
- [ ] **Step 3: Smoke-test live HTTP endpoints (`/`, `/api/catalog`, `/api/profile`, `/favicon.svg`, `/icons/icon-192.png`) and report ready-to-test local URL + sync codes.**
