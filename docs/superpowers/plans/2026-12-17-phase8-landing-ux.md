# Phase 8: Full-Viewport Landing Page & Play/House UX Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a full-viewport animated pixel-art Landing Page with 6 front-facing jumping cats and restructure navigation around House as the returning home page plus a `Play → Solo / Multiplayer → 1v1 / Many` hub.

**Architecture:** Zero-backend-change SPA update. A single new module (`static/js/landing-hero.js`) renders the `480×270` procedural pixel-art hero and `160×64` card banners reusing existing `cat-sprites.js` and `training-track.js` helpers. `app.js` gains a `'play'` mode and `body.is-landing` full-bleed framing, `battle.js` gains a `'mode'` (`1v1` / `Many`) sub-view, and `stats.js` fires an optional `onLogout` callback to reset welcome state.

**Tech Stack:** Zero-build vanilla ES modules (`static/js/*.js`), HTML5 Canvas 2D, inline SVG UI icons, plain CSS (`static/styles.css`), Node `node:test` + `node --check`, existing Rust/Axum server (`cargo test` untouched).

**Spec:** `docs/superpowers/specs/2026-12-17-neko-type-phase8-landing-ux-design.md`

## Global Constraints

- **Local-only:** Do **not** run `git push` or deploy to Fly.io until the user manually tests on `http://127.0.0.1:3123` and explicitly approves.
- **Zero backend changes:** Do not modify any file under `src/`, `Cargo.toml`, or `Dockerfile`.
- **Zero new dependencies / no build step:** All code stays plain HTML, CSS, and browser-native ES modules.
- **Exact copy & naming:**
  - Tab order & labels: `house`, `cats`, `gacha`, `profile`, `leaderboard` (replacing `ranks`; `solo` and `battle` removed from the tab bar), plus highlighted `▶ play` CTA on the nav row.
  - Hero scroll cue label: `scroll down`.
  - Tagline: `Type fast, race cats, build a cozy cat house.`
  - 3 landing card titles: `Train and Battle`, `Gacha New Cats` (spelled **Gacha**, not Gatcha), `Decorate and Visit Houses` with pill badge `Visit Coming soon` (landing card only — do not modify House UI).
  - Multiplayer card labels: `1v1` and `Many`.
- **Accessibility & hygiene:** `html.cb-mode` synced across both `CB` buttons; `prefers-reduced-motion: reduce` freezes jumping cats in a static fan frame and disables CSS bounce; hero `rAF` stops when `navMode !== 'guide'` or `document.hidden === true`.

## Review Focus

1. **Stale palettes on first paint:** Before `/api/catalog` resolves, `getCat()` falls back to `STARTER_CAT` (Mochi); calling `landingHero.refresh()` and `refreshCardArt()` after `hydrateCatalogCats()` is pinned in Task 1 & Task 3 so Sora/Matcha/Sakura/Midnight/Latte render in their real colors.
2. **Runtime `ReferenceError` inside `rAF`:** A typo inside `renderFrame()` leaves the hero canvas blank without failing `node --check`; pinned in Task 1 via a Node `rAF` execution smoke test covering normal, reduced-motion, `refresh()`, `stop()`, and all 7 `renderCardArt` kinds.
3. **Orphaned DOM IDs after replacing `#landing-root` and removing the in-entry mode pill:** Any leftover `getElementById('landing-cat-canvas')` or missing new ID crashes startup; pinned in Task 3 via the automated DOM ID audit script across all `static/js/*.js`.
4. **Invite link & logout entry edge cases:** `/room/CODE` must bypass both Landing and `#battle-mode-hub`, exiting a room returns to `'mode'`, and logout must clear `neko_seen_welcome` before switching to `'guide'`; pinned in Task 3 verification checks.
5. **Solo submode reset when entering from `Play`:** Clicking **Solo** from `#play-hub` after previously leaving on Journey/Quotes must open `free` with `free | quotes | journey` tabs visible (and clicking `▶ play` from Solo/Battle returns cleanly to `#play-hub`); pinned in Task 3.

---

### Task 1: Build `static/js/landing-hero.js` (Animated Hero & Card Art)

**Files:**
- Create: `static/js/landing-hero.js`
- Scratch check (not committed): `/Users/keithwong/.gemini/antigravity/brain/9a477afa-658c-42d8-b5dd-12c45fcc8e2f/scratch/preview-phase8.mjs`

**Interfaces:**
- Consumes: `drawCat(ctx, opts)`, `getCat(id)`, `SPRITE_H`, `SPRITE_W` from `./cat-sprites.js`; `renderStylePreview(canvas, style, catId)` from `./training-track.js`; `drawRaceBackdrop(ctx, theme, scrollDist, animTime)` from `./race-track.js` (only if helpful).
- Produces:
  - `export function drawLandingHeroFrame(ctx, animTime, reducedMotion = false)` — draws `480×270` pixel-art backdrop (warm sunrise/milk-tea sky, drifting clouds, distant rolling meadow & tiny cozy cat-house silhouettes, rotating centered radial sunburst, floating sparkles + mini keycaps `N`/`E`/`K`/`O`, and 6 palette-driven `18×18` front-facing jumping cats: `mochi`, `sora`, `matcha`, `sakura`, `midnight`, `latte` leaping radially outward from center with stretched pink toe-bean paws).
  - `export function createLandingHero(canvas)` → `{ start(), stop(), refresh() }` — sets `canvas.width = 480; canvas.height = 270;`, reads `window.matchMedia?.('(prefers-reduced-motion: reduce)')`, runs `rAF` only while `active && !document.hidden && !reducedMotion`, pauses on `visibilitychange`, and re-renders immediately on `start()` / `refresh()`.
  - `export function renderCardArt(canvas, kind, catId = 'mochi')` — renders crisp `160×64` banner for `kind` in `'battle' | 'gacha' | 'house' | 'solo' | 'multi' | '1v1' | 'many'`.

- [ ] **Step 1: Create `static/js/landing-hero.js`**
  Implement `FRONT_CAT_GRID` (`18×18` original front-facing jumping cat with ears, shiny eyes, whiskers, `:3` mouth, blush cheeks, raised paws with pink toe beans using the existing palette keys `o/f/s/b/e/k/w`), `drawLandingHeroFrame`, `createLandingHero`, and `renderCardArt` (reusing `renderStylePreview` scaled into `160×64` for `solo`/`1v1`/`many`/`battle` compositions plus clean compact pixel gacha-machine & cozy cat-house scenes for `gacha`/`house`).

- [ ] **Step 2: Run Node `rAF` runtime smoke test + syntax check**
  Run: `node --check static/js/landing-hero.js` plus a Node `-e` script mocking `document`/`requestAnimationFrame`/`matchMedia` that calls `createLandingHero`, ticks 10 frames (both normal and `reducedMotion = true`), calls `refresh()` after `hydrateCatalogCats` with distinct palettes, calls `stop()`, and calls `renderCardArt` for all 7 kinds.
  Expected: `PASS` with zero exceptions and non-zero painted pixel calls.

- [ ] **Step 3: Visually inspect scratch PNG of hero + all 7 cards**
  Write `preview-phase8.mjs` in the scratch directory (hydrating real palettes from `src/catalog.rs` or representative distinct palettes for Mochi/Sora/Matcha/Sakura/Midnight/Latte), render `phase8-art-preview.png` (`480×270` hero + 7 `160×64` cards), and inspect via `read_file`. Fix any clipping, overlap with the center emblem zone, or awkward cat pixels, and re-verify if edited.

- [ ] **Step 4: Commit locally**
  `git add static/js/landing-hero.js && git commit -m "art: add procedural pixel-art landing hero with jumping cats and card banners"`

---

### Task 2: Update `static/index.html` Markup & `static/styles.css` Styling

**Files:**
- Modify: `static/index.html:12-265`
- Modify: `static/styles.css:90-224`, `static/styles.css:2195-2346`, `static/styles.css:3004-3070`

**Interfaces:**
- Produces exact DOM IDs consumed by `app.js` and `battle.js`:
  - Topbar: `#btn-brand-home` (clickable brand button), 5 `[data-nav]` buttons (`house`, `cats`, `gacha`, `profile`, `leaderboard`), `#btn-nav-play` (`▶ play`).
  - Landing (`#landing-root`): `#landing-hero-canvas`, `#btn-landing-cb`, `#btn-landing-back`, `#btn-landing-play-top`, `#btn-landing-scroll`, `#landing-features`, 3 `<canvas data-card-art="battle|gacha|house">`, 3-step Sync & Backup visual guide with inline SVG icons, `#landing-name-input`, `#btn-landing-start`, `#btn-landing-restore-toggle`, `#landing-restore-row`, `#landing-sync-input`, `#btn-landing-sync`, `#landing-backup-input`, `#btn-landing-backup-restore`, `#landing-sync-msg`. *(Remove obsolete `#landing-cat-canvas`.)*
  - Play hub: `#play-hub`, `#btn-play-solo` (`<canvas data-card-art="solo">`), `#btn-play-multi` (`<canvas data-card-art="multi">`).
  - Solo bar: `#btn-solo-back-modes` (`← modes`) inside `#solo-submode-bar`.
  - Battle root: `#battle-mode-hub`, `#btn-battle-mode-back` (`← back`), `#btn-multi-1v1` (`<canvas data-card-art="1v1">`), `#btn-multi-many` (`<canvas data-card-art="many">`), moved `.join-code-row` (`#join-code-input`, `#btn-join-code`), and `#btn-battle-entry-back` (`← back`) inside `#battle-entry`. *(Remove the old duplicate `.battle-mode-section` toggle pill inside `#battle-entry`.)*

- [ ] **Step 1: Update `static/index.html`**
  Apply the updated `.topbar`, full-bleed `#landing-root` (with exact spec copy, `Gacha New Cats`, `Visit Coming soon` badge, crisp inline SVG icons for play triangle, scroll-down double-chevron, card badges, and the 3 Sync & Backup steps), `#play-hub`, `#btn-solo-back-modes`, `#battle-mode-hub`, and `#btn-battle-entry-back`.

- [ ] **Step 2: Update `static/styles.css`**
  - Make `.brand` a clean reset `<button>` (`#btn-brand-home`); style `#btn-nav-play` as an accented pill CTA on the right of `.topbar-controls`.
  - Add `body.is-landing` overrides (`padding: 0`, `.shell { max-width: none; gap: 0; }`, `.topbar { display: none; }`).
  - Replace old compact `.landing-*` styles with full-bleed `100svh` hero (`min-height: 540px`), sticky frosted landing header, `object-fit: cover` pixelated hero canvas, centered pixel title badge, bouncing `scroll down` button, centered `max-width: 960px` below-the-fold container, 3-column illustrated `.landing-cards` (with `.coming-soon-pill`), 3-column `.sync-steps-grid` with SVG icon medallions, and clean restore/CTA bar.
  - Add `.mode-hub` / `.mode-hub-grid` (2 equal illustrated cards with hover lift & shadow) shared by `#play-hub` and `#battle-mode-hub`.
  - Ensure `html.cb-mode`, `prefers-reduced-motion: reduce`, and `@media (max-width: 640px)` stack cleanly with zero horizontal overflow.

- [ ] **Step 3: Commit locally** (paired with Task 3 right after JS wiring so the repo never sits in a half-wired state between HTML IDs and JS).

---

### Task 3: Wire `static/js/app.js`, `static/js/battle.js`, and `static/js/stats.js`

**Files:**
- Modify: `static/js/stats.js` (constructor param + `logoutBtn` handler around line 426)
- Modify: `static/js/battle.js` (sub-view `'mode'`, `1v1`/`Many` cards, `onBackToPlay`, card art refresh, remove duplicate mode toggle)
- Modify: `static/js/app.js` (`landingHero`, `renderCardArt`, `'play'` mode, `body.is-landing`, `lastAppNav`, returning-visitor `'house'` default, synced `CB`, `onLogout`, `Play`/`Solo`/`Restore` handlers)

**Interfaces:**
- `createStatsController({ onProfileRefresh, onLogout })` — calls `onLogout?.()` after successful `POST /api/profile/logout` and profile refresh.
- `createBattleController({ typingHost, onDurationLock, onCatChange, onProfileRefresh, onBackToPlay })` — `enter({ durationSecs, roomCode })` opens `'mode'` when `!roomCode` (or `'entry'` joining immediately when `roomCode` is set); `leaveCurrentRoom()` and WS disconnect return to `'mode'`.
- `app.js` removes all references to removed `#landing-cat-canvas` (`landingCatCanvas`), exports nothing, adds `clearWelcomeSeen()`, `shouldSkipLanding()` (`hasSeenWelcome() || Boolean(profileData?.is_synced) || (profileData?.total_runs ?? 0) > 0`), and `refreshCardArt(catId)`.

- [ ] **Step 1: Update `static/js/stats.js`**
  Accept optional `onLogout` in `createStatsController` and call `if (onLogout) onLogout();` at the end of a successful logout (after `await onProfileRefresh()`).

- [ ] **Step 2: Update `static/js/battle.js`**
  - Import `renderCardArt` from `./landing-hero.js`.
  - Wire `#battle-mode-hub`, `#btn-battle-mode-back`, `#btn-multi-1v1`, `#btn-multi-many`, and `#btn-battle-entry-back`; remove `modeButtons` listener for the deleted `[data-battle-mode]` pill.
  - Extend `showSubView(view, style)` with `modeHubEl.hidden = view !== 'mode'`.
  - `enter()` without `roomCode` shows `'mode'` (and calls `refreshStylePreviews()` which also refreshes `[data-card-art]` inside `rootEl`).
  - Clicking `1v1` sets `profile.style = 'duel'`, saves, calls `syncStyleSelectionUI()`, and shows `'entry'`. Clicking `Many` sets `profile.style = profile.multiStyle`, saves, calls `syncStyleSelectionUI()`, and shows `'entry'`.
  - `leaveCurrentRoom()` and WS `close` return to `'mode'`.

- [ ] **Step 3: Update `static/js/app.js`**
  - Import `createLandingHero, renderCardArt` from `./landing-hero.js`; instantiate `landingHero` on `#landing-hero-canvas`.
  - Remove `landingCatCanvas` and replace its calls with `landingHero.refresh()` + `refreshCardArt(activeCatId)` (called inside `applyProfileEverywhere` and in `bootstrapCatalogAndProfile` right after `hydrateCatalogCats`).
  - Update `applyCbMode(enabled)` to sync both `#btn-toggle-cb` and `#btn-landing-cb`.
  - Add `'play'` mode to `switchNav`: toggle `document.body.classList.toggle('is-landing', target === 'guide')`, toggle `playHubEl.hidden = target !== 'play'`, toggle `navPlayBtn.classList.toggle('active', ['play', 'solo', 'battle'].includes(target))`, track `lastAppNav = target` whenever `target !== 'guide'`, call `landingHero.start()` on `'guide'` and `landingHero.stop()` otherwise, toggle `landingBackBtn.hidden = !hasSeenWelcome()`, and scroll to top on entering `'guide'`.
  - Wire `#btn-brand-home` → `switchNav('house')`, `#btn-nav-play` → `switchNav('play')`, `#btn-landing-play-top` & `#btn-landing-start` → shared `enterPlayFromLanding()` (saves nickname if edited, `markWelcomeSeen()`, `switchNav('play')`), `#btn-landing-back` → `switchNav(lastAppNav || 'house')`, `#btn-landing-scroll` → smooth-scroll `#landing-features`, `#btn-landing-cb` → toggle CB mode, `guideBtn` (`?`) → toggle `'guide'` ↔ `lastAppNav || 'house'`.
  - Wire `#btn-play-solo` → `soloSubMode = 'free'; switchNav('solo');`, `#btn-play-multi` → `switchNav('battle')`, `#btn-solo-back-modes` → `switchNav('play')`.
  - On landing Sync Code restore and `.neko.json` restore success: `markWelcomeSeen(); switchNav('house');`.
  - Pass `onBackToPlay: () => switchNav('play')` to `createBattleController` and `onLogout: () => { clearWelcomeSeen(); lastAppNav = 'house'; switchNav('guide'); }` to `createStatsController`.
  - Update initial boot routing: `/room/CODE` → `'battle'`; `shouldSkipLanding()` → `markWelcomeSeen(); switchNav('house')`; else `switchNav('guide')`.

- [ ] **Step 4: Commit HTML + CSS + JS locally**
  `git add static/index.html static/styles.css static/js/app.js static/js/battle.js static/js/stats.js && git commit -m "feat: add full-viewport landing page and Play/House UX navigation"`

---

### Task 4: Full Local Verification & Local Server Launch (No Push)

**Files:**
- None modified (verification only; fix inline if any check fails)

- [ ] **Step 1: Run automated JS, DOM ID, and Rust test checks**
  Run:
  ```bash
  for f in static/js/*.js; do node --check "$f" || exit 1; done
  node --test tests/typing-engine.test.mjs
  cargo test
  ```
  Plus DOM ID audit script asserting every `getElementById(...)` across `static/js/*.js` exists in `static/index.html`, and asserting zero occurrences of `landing-cat-canvas`, `Gatcha`, or `data-battle-mode` in `static/`.
  Expected: All checks exit 0 (30/30 Rust tests, 8/8 JS tests, 0 missing DOM IDs).

- [ ] **Step 2: Start local server on port 3123 and smoke-test**
  Start `PORT=3123 ./target/debug/neko-type` as a daemon and verify `curl -fsS` returns `200` on `/api/health`, `/`, `/js/landing-hero.js`, `/js/app.js`, `/js/battle.js`, and `/styles.css`.
  Confirm `git status --short -b` shows only local commits ahead of `origin/main` (no push!).
