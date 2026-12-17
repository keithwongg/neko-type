# Neko Type — Phase 8: Full-Viewport Landing Page & Play/House UX Redesign

**Date:** 2026-12-17  
**Status:** Draft for review  
**Delivery constraint:** Local-only commits and testing on `http://127.0.0.1:3123` — do **not** `git push` or deploy to Fly.io until explicitly approved after manual testing.

## 1. Goal & Scope

Replace the compact card-style first-visit guide with a full-viewport, graphic-rich pixel-art Landing Page and restructure top-level navigation around **House** as the returning player's home base plus a dedicated **`Play → Solo / Multiplayer → 1v1 / Many`** hub.

- **In scope (frontend-only, zero Rust backend changes):**
  - Full-viewport (`100svh`) Landing Page with procedural pixel-art background and 6 front-facing jumping pixel cats, sticky overlay bar (`Play` top-right), and animated `scroll down` cue.
  - Below-the-fold tagline, 3 illustrated feature cards, and a 3-step illustrated **Sync & Backup** guide (generate sync code, copy code, download/restore `.neko.json`) with interactive restore & display name controls.
  - Updated locked app header: 5 tabs (`house`, `cats`, `gacha`, `profile`, `leaderboard` — renaming `ranks`) + prominent `▶ play` CTA on the nav row; streak/stars/`CB`/`?` remain anchored top-right.
  - Returning/synced entry defaults to **`house`**; brand-new visits (and post-logout visits) open the **Landing Page**; `?` toggles the Landing Page anytime.
  - New 2-card **`Play` hub** (`Solo` / `Multiplayer`) and 2-card **`Multiplayer` mode hub** (`1v1` / `Many` + room-code join row).
- **Out of scope:**
  - Backend API/DB changes (`src/` stays untouched).
  - Implementing friend house visiting (`Visit Coming soon` stays a badge on Landing Card #3 only).
  - Splitting into multiple HTML entrypoints (remains a zero-build SPA).

## 2. Entry & Routing Rules

`navMode` values in `static/js/app.js`: `'guide' | 'play' | 'solo' | 'battle' | 'leaderboard' | 'gacha' | 'cats' | 'house' | 'stats'`.

| Condition on page load | Initial `navMode` | Notes |
| --- | --- | --- |
| Path matches `/room/{CODE}` | `'battle'` | Bypasses landing/house and joins private room directly. |
| `hasSeenWelcome() \|\| profile.is_synced \|\| profile.total_runs > 0` | `'house'` | Marks welcome seen so future visits skip landing. |
| Otherwise (brand-new visitor or after logout) | `'guide'` | Shows full-bleed Landing Page. |

- **`lastAppNav`** tracks the most recent non-`'guide'` view (defaults to `'house'`).
- **Toggling `?`:** Switches `'guide'` ↔ `lastAppNav`. When opening `'guide'` while `hasSeenWelcome()` is true, the landing overlay header reveals a `← back` button returning to `lastAppNav`.
- **Logout (`Profile`):** `stats.js` invokes optional `onLogout()` after `POST /api/profile/logout` succeeds, clearing `neko_seen_welcome` and returning the user to `'guide'` so they can start fresh or restore another account.
- **Clicking `▶ Play` on the Landing Page:** Saves optional display name if changed, marks welcome seen, and switches to `'play'` (the 2-card `Solo / Multiplayer` picker).
- **Restoring on the Landing Page** (Sync Code or `.neko.json` upload): Applies the restored profile, marks welcome seen, and transitions directly to `'house'`.

## 3. Header & Navigation Structure

- **On Landing (`body.is-landing` when `navMode === 'guide'`):**
  - The standard `.topbar` is hidden; `#landing-root` spans `100%` viewport width (`min-height: 100svh`).
  - A sticky translucent landing header overlays the top of the hero:
    - **Left:** `/favicon.svg` pink paw icon + `neko type` wordmark.
    - **Right:** Synced `CB` toggle button (`#btn-landing-cb`), `← back` ghost button (`#btn-landing-back`, hidden on first visit), and prominent **`▶ Play`** primary CTA (`#btn-landing-play-top`).
- **Inside the App (`navMode !== 'guide'`):**
  - **Row 1:** Left = `=^._.^= neko type` (clickable to navigate to `'house'`); Right = `🔥 streak` · `★ points` · `CB` · `?`.
  - **Row 2 (`.topbar-controls`):**
    - Left: 5-tab `.mode-toggle` group in exact order: `house` · `cats` · `gacha` · `profile` · `leaderboard`.
    - Right: Prominent **`▶ play`** button (`#btn-nav-play`), highlighted (`active`) whenever `navMode` is `'play'`, `'solo'`, or `'battle'`. Clicking it from `'solo'` or `'battle'` returns cleanly to the `'play'` 2-card hub (exiting any active battle room first via existing `battle.exit()`).

## 4. Landing Page Layout & Visuals

### 4.1 Full-Viewport Hero (`100svh`, `min-height: 540px`)
- **Canvas (`#landing-hero-canvas`, `480×270` logical 16:9, `object-fit: cover`, `image-rendering: pixelated`):**
  - Layered warm milk-tea / golden-sunrise pixel sky, slowly drifting fluffy pixel clouds, soft rolling meadow hills with tiny distant cat-house silhouettes, subtle rotating pixel sunburst centered behind the title, and floating sparkles + pixel keycaps (`N`, `E`, `K`, `O`).
  - **6 front-facing jumping pixel cats** rendered from a crisp palette-driven `18×18` front-facing sprite (pointy ears, shiny eyes, whiskers, `:3` mouth, blush cheeks, stretched front paws with pink toe beans) tinted from real `CAT_ROSTER` palettes (`mochi`, `sora`, `matcha`, `sakura`, `midnight`, `latte`). Each cat arcs radially outward from behind the center emblem on a staggered bouncy loop. Under `prefers-reduced-motion: reduce`, renders a single lively static fan pose.
- **Centerpiece:** Clean centered `=^._.^= neko type` pixel-framed title badge (keeping the cats jumping clearly out from behind the center with no clutter).
- **Bottom cue:** Clickable `#btn-landing-scroll` button displaying **`scroll down`** and a gently bouncing inline-SVG double-chevron that smoothly scrolls to `#landing-features`.

### 4.2 Below the Fold (`max-width: 960px` centered)
1. **Tagline (`#landing-features`):** `Type fast, race cats, build a cozy cat house.`
2. **3 Illustrated Hero Cards** (each with a `160×64` crisp pixel `<canvas>` banner + inline SVG icon badge + concise copy):
   - **Train and Battle** — Solo Free, Quotes & Journey, Bongo Cat companion, 4-map multiplayer sprints, and 10 HP 1v1 Cat Duels with 2× CRIT accuracy hits.
   - **Gacha New Cats** — Earn Neko Points & daily streaks, roll 28 pixel cats across 4 rarities, and dress them in hats & necklaces.
   - **Decorate and Visit Houses** *(with pill badge `Visit Coming soon`)* — Upgrade house tiers, place cats for bonus points, decorate freely, export 4× PNGs, and visit friends' houses soon.
3. **Sync & Backup Visual Guide (3-step card grid with crisp inline SVG icons):**
   - **1. Generate Sync Code** — Open **Profile** → **Generate sync code** (`NEKO-XXXX-XXXX-XXXX-XXXX`). No email or password required.
   - **2. Copy & Link Devices** — Tap **Copy** to sync your cats, house, and stats across browsers or phones (rate-limited for safety).
   - **3. Download & Restore `.json`** — Export a signed `.neko.json` backup anytime from **Profile**, and upload it back to restore if needed.
4. **Restore & Bottom CTA Bar:**
   - Optional display name input (`#landing-name-input`) + bottom **`▶ play now`** button (`#btn-landing-start`).
   - Collapsible restore panel (reusing `#btn-landing-restore-toggle`, `#landing-restore-row`, `#landing-sync-input`, `#btn-landing-sync`, `#btn-landing-backup-restore`, `#landing-backup-input`, `#landing-sync-msg`).

## 5. `Play` Hub & `Multiplayer` Flow

1. **`#play-hub` (`navMode === 'play'`):** 2 large illustrated cards side-by-side (stacking on mobile `≤640px`):
   - **Solo** (`#btn-play-solo`) — pixel oval-track & cat banner; copy: *"Free typing, literary quotes & 8-chapter Journey"*. Opens `switchNav('solo')` with the existing `free` · `quotes` · `journey` tabs, inline `30s|1m` / `all|short|med|long` filters, and a compact `← modes` button (`#btn-solo-back-modes`) returning to `'play'`.
   - **Multiplayer** (`#btn-play-multi`) — pixel battle banner; copy: *"1v1 Cat Duels (10 HP) or 4-map races with friends & bots"*. Opens `switchNav('battle')` into `#battle-mode-hub`.
2. **`#battle-mode-hub` (new `'mode'` sub-view in `battle.js`):** 2 large illustrated cards + shared join-by-code row:
   - **1v1** (`#btn-multi-1v1`) — pixel 1v1 Dojo duel preview; opens `#battle-entry` locked to `duel` (duration hidden, 4-map picker hidden, duel rules card visible).
   - **Many** (`#btn-multi-many`) — pixel multi-map sprint preview; opens `#battle-entry` locked to `multi` (duration `30s|1m` visible, 4-map `Multiple - battle track` cards visible, duel rules card hidden).
   - Shared `join-code-row` (`#join-code-input` + `#btn-join-code`) moved below the 2 cards so friends can paste a room code without choosing 1v1 vs Many first.
   - `← back` buttons: `#btn-battle-mode-back` (`mode → play` via `onBackToPlay()` callback) and `#btn-battle-entry-back` (`entry → mode`). The redundant `battle mode` toggle pill inside `#battle-entry` is removed.
   - Leaving a room or disconnecting returns to `#battle-mode-hub`.

## 6. File Boundaries & Interfaces

| File | Responsibility |
| --- | --- |
| `static/js/landing-hero.js` *(new)* | `drawLandingHeroFrame(ctx, t, reduced)`, `createLandingHero(canvas)` (`start`, `stop`, `refresh`), and `renderCardArt(canvas, kind, catId)`. Reuses `getCat`/`drawCat` from `cat-sprites.js` and `renderStylePreview` from `training-track.js`. |
| `static/index.html` | Updated `.topbar`, full-bleed `#landing-root`, `#play-hub`, `#btn-solo-back-modes`, and `#battle-mode-hub` + `#btn-battle-entry-back`. |
| `static/js/app.js` | `'play'` nav mode, `body.is-landing`, `lastAppNav`, returning-visitor default to `'house'`, landing overlay buttons, `landingHero` lifecycle + post-catalog `refresh()`, synced `CB` buttons, and `onLogout` clearing `neko_seen_welcome`. |
| `static/js/battle.js` | `'mode'` sub-view, `1v1` / `Many` selection, `← back` wiring (`onBackToPlay`), card art refresh on cat change, removal of duplicate in-entry mode toggle. |
| `static/js/stats.js` | Invoke optional `onLogout?.()` after successful `POST /api/profile/logout`. |
| `static/styles.css` | Full-bleed landing layout, sticky overlay header, bouncing scroll cue, 3-card & 3-step grids, 2-card hub styling, highlighted `#btn-nav-play`, `html.cb-mode` parity, `prefers-reduced-motion`, and mobile breakpoints. |

## 7. Verification Plan (Local-Only)

1. Render a scratch PNG (`drawLandingHeroFrame` + 3 landing cards + 4 picker cards) with real catalog palettes and visually inspect via `read_file`; refine any misaligned/clipped pixels.
2. Run a Node `requestAnimationFrame` runtime smoke test for `createLandingHero` and `renderCardArt` (catching any undeclared identifiers or null refs).
3. Run `node --check` across all `static/js/*.js`, verify every `getElementById` in `static/js/*.js` exists in `static/index.html`, and run `node --test tests/typing-engine.test.mjs` + `cargo test`.
4. Start the local server on `http://127.0.0.1:3123` and verify HTTP `200` on `/` and `/js/landing-hero.js`. Commit locally only — **no `git push`**.
