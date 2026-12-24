# Driver.js Per-Topic User Onboarding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an interactive, theme-native Driver.js v1 onboarding tour across Neko Type's screens with per-topic SQLite persistence (`onboarding_seen`), Skip-everywhere controls, a Profile Tutorial & Onboarding replay/reset panel, and zero-backend-change extensibility for future features.

**Architecture:** SQLite v8 adds `players.onboarding_seen TEXT NOT NULL DEFAULT '[]'` (no backfill on this first deployment), exposed in `ProfilePayload`, signed backups, and extended on `POST /api/profile/update` (`onboarding_seen_add`, `onboarding_reset`). On the frontend, Driver.js v1 is self-hosted in `static/vendor/` and driven by a dedicated `static/js/onboarding.js` module whose `ONBOARDING_TOPICS` registry powers auto-tours (unseen topics only), cross-screen Back/Next navigation, Skip button injection, and Profile's dynamic topic replay/reset panel.

**Tech Stack:** Rust (`axum` 0.8, `rusqlite` 0.32, `serde`), Vanilla ES Modules, Driver.js v1 (`driver.js.iife.js` + `driver.css`), CSS custom properties, `cargo test`, Node `node:test`.

**Spec:** [docs/superpowers/specs/2026-12-24-driverjs-onboarding-design.md](file:///Users/keithwong/Repos/neko-type/docs/superpowers/specs/2026-12-24-driverjs-onboarding-design.md)

## Global Constraints

- **Self-hosted only:** Vendor Driver.js v1 into `static/vendor/driver.js.iife.js` and `static/vendor/driver.css` (zero external CDN calls at runtime).
- **No new HTTP route:** Extend existing `POST /api/profile/update` with `onboarding_seen_add` and `onboarding_reset`.
- **SQLite v8 migration with no backfill:** `players.onboarding_seen TEXT NOT NULL DEFAULT '[]'`; existing synced accounts intentionally start with `[]` on this first deployment.
- **Pattern-validated topic IDs:** `^[a-z0-9_]{1,32}$`, deduplicated preserving order, capped at `MAX_ONBOARDING_TOPICS = 64` (future frontend topics need zero Rust changes).
- **Skip on every step:** Every popover renders a Skip button in its footer alongside Back / Next / Done; clicking Skip destroys the tour and persists only the topics in that auto-tour.
- **Theme parity:** `.driver-popover.neko-tour-popover` styles use existing CSS custom properties across Light, `html.dark-mode`, `html.cb-mode`, `html.dark-mode.cb-mode`, and mobile (`<= 600px`).
- **Keep commits local:** Do not push to `origin` until the user approves after local testing.

## Review Focus

1. **Rapid Next/Back/Skip/Escape during async `requestAnimationFrame` navigation:** Must cancel pending frame callbacks via a navigation generation counter so rapid clicks or immediate Escape never double-advance, jump to a stale step, or invoke methods on a destroyed driver.
2. **Keyboard & Stealth collision while tour is active:** Global typing/shortcut handlers must ignore input while `onboarding.isActive()` is true, and `enterStealth` must immediately abort any active tour with `abortWithoutPersisting = true` so panic-stealth never leaks seen state.
3. **Account switch / logout / relink mid-session:** Switching accounts or logging out must destroy any active tour without persisting to the wrong account and cleanly reset in-session suppression flags for the new `player_id`.
4. **Offline or failed persistence on Skip / Done / Reset:** Network errors on `onboarding_seen_add` must never throw unhandled rejections or re-trigger the tour in the current session; network errors on `onboarding_reset` must surface an error message without mutating local `onboarding_seen`.
5. **Concurrent tabs & hostile topic IDs:** Additive `onboarding_seen_add` must union inside an `IMMEDIATE` transaction without dropping IDs written by another tab, and malformed/oversized topic IDs must be stripped silently without rejecting concurrent `nickname` or `active_badge_id` updates.

---

### Task 1: SQLite v8 `onboarding_seen`, Profile Update API, and Signed Backup Support

**Files:**
- Modify: `src/db.rs` (constants, schema/v8 migration, `ProfilePayload`, `default_guest_profile`, `get_profile`, `update_profile_full`, `PlayerBackupData`, `export_signed_backup`, `restore_signed_backup`, unit tests)
- Modify: `src/profile.rs` (`UpdateProfileRequest`, `post_profile_update`, integration tests)

**Interfaces:**
- Consumes: Existing `Db::update_profile_with_badge`, `PlayerBackupData`, `ProfilePayload`, `post_profile_update`.
- Produces:
  - `pub const MAX_ONBOARDING_TOPICS: usize = 64;` in `src/db.rs`
  - `pub fn is_valid_onboarding_topic(s: &str) -> bool` and `pub fn sanitize_onboarding_seen(ids: &[String]) -> Vec<String>` in `src/db.rs`
  - `ProfilePayload.onboarding_seen: Vec<String>` serialized in `GET /api/profile` and `POST /api/profile/update`
  - `Db::update_profile_full(&self, player_id: &str, nickname: Option<&str>, active_cat_id: Option<&str>, active_badge_id: Option<Option<&str>>, onboarding_seen_add: Option<&[String]>, onboarding_reset: bool) -> Result<(), &'static str>`
  - `POST /api/profile/update` JSON body accepts optional `onboarding_seen_add: Option<Vec<String>>` and `onboarding_reset: Option<bool>`.

- [ ] **Step 1: Write failing Rust tests in `src/db.rs` and `src/profile.rs`**

Add unit tests in `src/db.rs`:
- `onboarding_seen_migration_merge_sanitization_cap_and_reset`: opens an old v7 DB with a synced player, migrates to `user_version = 8`, asserts `onboarding_seen == []` (no backfill); calls `update_profile_full` with `onboarding_seen_add` containing valid IDs (`play`, `house`), duplicates, uppercase/punctuation/33-char invalid IDs, and `nickname = Some("MochiTour")` — asserts nickname updates and only valid deduped IDs persist; calls a second additive merge (`social`) — asserts union `["play", "house", "social"]`; feeds 80 valid IDs — asserts length capped at `64`; calls `onboarding_reset = true` — asserts `onboarding_seen == []`.
- `signed_backup_round_trips_onboarding_seen_and_handles_legacy`: exports signed backup with `onboarding_seen = ["play", "cats"]`, restores into fresh DB and verifies `["play", "cats"]`; relinks onto live DB whose `onboarding_seen` already has `["play", "cats", "gacha"]` and verifies live state is preserved; restores a legacy backup payload omitting `onboarding_seen` and verifies `[]`.
- Update existing `badges_migration_from_v1_adds_column_and_index` assertion from `user_version == 7` to `8`.

Add integration test in `src/profile.rs`:
- `api_profile_update_onboarding_seen_add_and_reset`: creates synced player, `GET /api/profile` has `onboarding_seen: []`; `POST /api/profile/update` with `{"onboarding_seen_add":["play","profile","INVALID!"]}` returns `onboarding_seen: ["play","profile"]`; second `POST` with `{"onboarding_seen_add":["house"]}` returns `["play","profile","house"]`; third `POST` with `{"onboarding_reset":true}` returns `[]`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cargo test -- onboarding`
Expected: FAIL to compile (`onboarding_seen` / `update_profile_full` not defined).

- [ ] **Step 3: Implement v8 schema, sanitization, persistence, backup round-trip, and `post_profile_update` wiring**

In `src/db.rs`:
- Add `MAX_ONBOARDING_TOPICS = 64`, `is_valid_onboarding_topic` (`1..=32` bytes matching `a..=z | 0..=9 | _`), `sanitize_onboarding_seen`, and `parse_onboarding_seen_json`.
- Add `onboarding_seen TEXT NOT NULL DEFAULT '[]'` to `CREATE TABLE players` and add the `if user_version < 8` migration block (`ALTER TABLE players ADD COLUMN onboarding_seen TEXT NOT NULL DEFAULT '[]'` + `pragma_update(None, "user_version", 8)`).
- Add `pub onboarding_seen: Vec<String>` to `ProfilePayload` (empty `Vec::new()` in `default_guest_profile()`) and select/parse it in `get_profile`.
- Add `Db::update_profile_full(...)` and delegate `update_profile_with_badge(...)` to it. Inside the `IMMEDIATE` transaction, when `onboarding_reset` or `onboarding_seen_add.is_some()`: read current `onboarding_seen` (unless `onboarding_reset` starts from empty), merge sanitized additions preserving order and capping at `MAX_ONBOARDING_TOPICS`, and update `players.onboarding_seen`.
- Add `#[serde(default)] pub onboarding_seen: Vec<String>` to `PlayerBackupData`; populate in `export_signed_backup` and persist sanitized JSON on fresh insert in `restore_signed_backup`.

In `src/profile.rs`:
- Add `onboarding_seen_add: Option<Vec<String>>` and `onboarding_reset: Option<bool>` to `UpdateProfileRequest`.
- Pass `req.onboarding_seen_add.as_deref()` and `req.onboarding_reset.unwrap_or(false)` into `db.update_profile_full(...)` in `post_profile_update`.

- [ ] **Step 4: Run full Rust test suite to verify GREEN**

Run: `cargo test`
Expected: PASS (all existing + new Rust tests, 0 warnings).

- [ ] **Step 5: Commit**

```bash
git add src/db.rs src/profile.rs
git commit -m "feat(db,profile): add v8 per-topic onboarding_seen persistence, update API, and backup support"
```

---

### Task 2: Vendor Driver.js v1 and Build Onboarding Controller (`static/js/onboarding.js`)

**Files:**
- Create: `static/vendor/driver.js.iife.js`
- Create: `static/vendor/driver.css`
- Create: `static/js/onboarding.js`
- Create: `tests/onboarding.test.mjs`

**Interfaces:**
- Consumes: `window.driver?.js?.driver` (or injected `createDriver` in tests), `POST /api/profile/update` via injected `persistSeen(ids)` and `persistReset()`.
- Produces (exported from `static/js/onboarding.js`):
  - `ONBOARDING_TOPICS`: ordered array of 8 topics (`play`, `profile`, `house`, `cats`, `social`, `gacha`, `cb`, `stealth`) totaling 11 steps with exact spec selectors/fallbacks and descriptions.
  - `getUnseenTopics(seenIds, topics = ONBOARDING_TOPICS)`
  - `createOnboardingController({ createDriver, navigateTo, prepareStepView, getProfile, getCurrentNav, canAutoStart, persistSeen, persistReset, onLocalSeenChange, onTourClosed, scheduleFrame })` returning `{ isActive, maybeStartAutoTour, startFullTour, startTopic, resetOnboarding, abortForStealth, handleAccountSwitch, getTopics }`.

- [ ] **Step 1: Vendor official Driver.js v1 files into `static/vendor/`**

Download pinned `driver.js@1.3.6` `dist/driver.js.iife.js` and `dist/driver.css` from jsDelivr into `static/vendor/` and verify both files are non-empty, valid JS/CSS (no HTML error pages), and contain the `driver` export.

Run: `curl -fsSL "https://cdn.jsdelivr.net/npm/driver.js@1.3.6/dist/driver.js.iife.js" -o static/vendor/driver.js.iife.js && curl -fsSL "https://cdn.jsdelivr.net/npm/driver.js@1.3.6/dist/driver.css" -o static/vendor/driver.css && wc -c static/vendor/driver.js.iife.js static/vendor/driver.css`
Expected: Both files downloaded cleanly (~15–20 KB JS, ~5–8 KB CSS).

- [ ] **Step 2: Write failing unit tests in `tests/onboarding.test.mjs`**

Tests using an injected mock `createDriver(config)` capturing `steps`, `onPopoverRender`, `onNextClick`, `onPrevClick`, `onCloseClick`, `onDestroyed`, and exposing `drive()`, `moveNext()`, `movePrevious()`, `destroy()`, `getActiveIndex()`:
1. `ONBOARDING_TOPICS defines all 8 required topics and 11 steps with titles, descriptions, and selectors`.
2. `getUnseenTopics filters out seen IDs and surfaces newly added future topics only`.
3. `maybeStartAutoTour runs all 8 topics for synced user with empty onboarding_seen, only new topic for existing user with 8 seen, and stays idle for guests or blocked states` (covering landing, stealth, typing, battle, open dialog, revealed sync code).
4. `Skip button is injected into every step popover and exits tour while persisting only active auto-tour topic IDs` (verifying offline rejection does not throw or re-trigger in-session).
5. `Next and Back navigate cross-screen before moving, cancel stale pending rAF on rapid clicks, and resolve fallbackElement when primary target is hidden` (e.g. guest replaying `social` falls back from `#social-hub-view` to `#social-root`).
6. `startTopic replays single topic without persisting and restores stats view on exit; startFullTour replays all 8 topics and restores stats`.
7. `abortForStealth destroys active tour without persisting seen IDs; handleAccountSwitch destroys active tour and clears session suppression for new player`.
8. `resetOnboarding clears local seen state on success and preserves state with error return on failure`.

- [ ] **Step 3: Run tests to verify they fail**

Run: `node --test tests/onboarding.test.mjs`
Expected: FAIL (`Cannot find module '../static/js/onboarding.js'`).

- [ ] **Step 4: Implement `static/js/onboarding.js`**

Implement `ONBOARDING_TOPICS`, `getUnseenTopics`, and `createOnboardingController` following the spec:
- Guard async `requestAnimationFrame` transitions with a monotonic `stepSeq` + `sessionSeq` so rapid Next/Back/Skip/Esc or `destroy()` cleanly ignores stale frames.
- Resolve each step's target lazily via `resolveStepElement(step)` (checks `document.querySelector(step.element)` visibility via `!el.hidden && el.offsetParent !== null` or injected visibility check; falls back to `step.fallbackElement`).
- Inject `<button type="button" class="neko-tour-skip-btn">Skip</button>` into `popover.footer` in `onPopoverRender` on every step (before `popover.footerButtons`), avoiding duplicates if re-rendered.
- On `Done` / `Skip` / `×` / `Esc`: mark `activeTopicIds` seen locally and call `persistSeen(activeTopicIds)` (wrapped in `try/catch` so offline errors never reject unhandled) ONLY when `mode === 'auto'` and `!abortWithoutPersisting`.
- Restore `returnNav` (`'stats'` for manual Profile replays, or prior nav / `'play'` for auto-tours) cleanly in `onDestroyed` unless aborted by Stealth or account switch.

- [ ] **Step 5: Run tests to verify they pass**

Run: `node --test tests/onboarding.test.mjs`
Expected: PASS (all 8 test cases pass).

- [ ] **Step 6: Commit**

```bash
git add static/vendor/driver.js.iife.js static/vendor/driver.css static/js/onboarding.js tests/onboarding.test.mjs
git commit -m "feat(onboarding): vendor Driver.js v1 and implement per-topic onboarding controller"
```

---

### Task 3: Wire Onboarding into App, Profile Tutorial Panel, and Theme-Native CSS

**Files:**
- Modify: `static/index.html` (load `driver.css` + `driver.js.iife.js`; add `TUTORIAL & ONBOARDING` panel inside `#stats-root`)
- Modify: `static/js/stats.js` (expose `hasRevealedSyncCode()`, render dynamic `#onboarding-topic-pills` with seen `✓` indicator, wire `#btn-onboarding-replay-all` and `#btn-onboarding-reset`)
- Modify: `static/js/app.js` (instantiate `createOnboardingController`, wire auto-trigger hooks, Stealth abort, account switch/logout, keyboard guard while `onboarding.isActive()`, sub-view helpers for Solo hub & Cats grid)
- Modify: `static/styles.css` (theme `.driver-popover.neko-tour-popover`, `.neko-tour-skip-btn`, Profile tutorial panel & topic pills across Light, Dark, CB, Dark+CB, and mobile `<= 600px`)
- Modify: `tests/onboarding.test.mjs` (add static wiring & CSS theme regression tests)

**Interfaces:**
- Consumes: `createOnboardingController`, `ONBOARDING_TOPICS` from Task 2; `POST /api/profile/update` (`onboarding_seen_add`, `onboarding_reset`) from Task 1.
- Produces: End-to-end onboarding UX across all views + Profile replay/reset UI + theme-consistent styling.

- [ ] **Step 1: Add failing integration/wiring tests to `tests/onboarding.test.mjs`**

Add tests asserting:
- `static/index.html` loads `/vendor/driver.css` before `/styles.css`, loads `/vendor/driver.js.iife.js`, and contains `#onboarding-panel`, `#btn-onboarding-replay-all`, `#btn-onboarding-reset`, `#onboarding-topic-pills`, and `#onboarding-msg`.
- `static/js/app.js` imports `createOnboardingController`, guards global keydown handlers with `onboarding.isActive()`, calls `onboarding.abortForStealth()` inside `enterStealth`, calls `onboarding.handleAccountSwitch(...)` on account change/logout, and triggers `onboarding.maybeStartAutoTour()` after app entry and `special-event-modal` close.
- `static/styles.css` defines `.driver-popover.neko-tour-popover`, `.neko-tour-skip-btn`, `.onboarding-topic-pills`, and responsive mobile rules using CSS custom properties (`var(--surface)`, `var(--text)`, `var(--border)`, `var(--accent)`).

- [ ] **Step 2: Run test to verify new wiring tests fail**

Run: `node --test tests/onboarding.test.mjs`
Expected: FAIL on the new HTML/app/CSS wiring assertions.

- [ ] **Step 3: Wire HTML, `stats.js`, `app.js`, and `styles.css`**

- In `static/index.html`:
  - Add `<link rel="stylesheet" href="/vendor/driver.css" />` immediately before `<link rel="stylesheet" href="/styles.css" />`.
  - Add `<script defer src="/vendor/driver.js.iife.js"></script>` before `<script type="module" src="/js/app.js"></script>`.
  - Add `#onboarding-panel` (`.battle-panel.onboarding-panel`) inside `#stats-root` right below `.profile-card`, with `TUTORIAL & ONBOARDING` badge, `#btn-onboarding-replay-all` (`replay full tour`), `#btn-onboarding-reset` (`reset onboarding`), `#onboarding-topic-pills`, and `#onboarding-msg`.
- In `static/js/stats.js`:
  - Accept optional `onboarding` callbacks (`getTopics`, `onReplayAll`, `onReplayTopic`, `onResetOnboarding`) in `createStatsController`.
  - Render `#onboarding-topic-pills` dynamically from `getTopics()` with a `✓` indicator + `.is-seen` class for topics present in `profile.onboarding_seen` (when `profile.is_synced`), hide `#btn-onboarding-reset` for unsynced guests, wire clicks to `onReplayAll` / `onReplayTopic(id)` / `onResetOnboarding()`, and show reset confirmation/error in `#onboarding-msg`.
  - Expose `hasRevealedSyncCode: () => Boolean(revealedSyncCode)` on the returned stats controller.
- In `static/js/app.js`:
  - Import `createOnboardingController` from `./onboarding.js`.
  - Create `onboarding` controller wiring:
    - `navigateTo(nav)` → calls `switchNav(nav)` (with `soloSubMode = 'hub'` when `nav === 'solo-hub'`).
    - `prepareStepView(step)` → for `cats`, ensures `#cats-grid-view` is active (closes detail view if open); for `house`, switches to `cats` house subtab so the stage + cats panel are visible; for `social`, ensures Friends tab is active.
    - `canAutoStart()` → `!stealth.isActive() && navMode !== 'guide' && navMode !== 'battle' && !finishing && engine?.getSnapshot(performance.now()).status !== 'running' && !document.querySelector('dialog[open]') && !stats.hasRevealedSyncCode()`.
    - `persistSeen(ids)` → `POST /api/profile/update` with `{ onboarding_seen_add: ids }` and applies returned profile.
    - `persistReset()` → `POST /api/profile/update` with `{ onboarding_reset: true }` and applies returned profile.
  - Guard global typing/shortcut keydown handlers when `onboarding.isActive()` is true (still letting `Alt+Shift+S` trigger `enterStealth`).
  - Call `onboarding.abortForStealth()` at the top of `enterStealth`.
  - Call `onboarding.handleAccountSwitch(prof.player_id)` on account change in `applyProfileEverywhere` and on logout.
  - Call `onboarding.maybeStartAutoTour()` after `enterPlayFromLanding`, `onLinked`/`onRestored`, leaving `stats` in `switchNav`, `special-event-modal` `close` event, `exitStealth`, and post-bootstrap when skipping landing.
- In `static/styles.css`:
  - Theme `.driver-popover.neko-tour-popover` (`background: var(--surface)`, `color: var(--text)`, `border: 2px solid var(--border)`, `box-shadow: 0 6px 0 var(--shadow)`, crisp typography, arrow tint matching `--surface`, styled Back/Next/Done buttons and `.neko-tour-skip-btn`), plus `.onboarding-panel`, `.onboarding-actions`, `.onboarding-topic-pills`, `.onboarding-topic-pill`, and mobile responsive adjustments.

- [ ] **Step 4: Run full Rust + JS test suites and build**

Run: `cargo test && node --test tests/*.test.mjs && cargo build`
Expected: PASS (0 failures, 0 warnings across both Rust and JS).

- [ ] **Step 5: Commit**

```bash
git add static/index.html static/js/stats.js static/js/app.js static/styles.css tests/onboarding.test.mjs
git commit -m "feat(ui): wire Driver.js onboarding tour, Profile tutorial panel, and theme-native styles"
```
