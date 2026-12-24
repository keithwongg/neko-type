# Driver.js Per-Topic User Onboarding Design

**Date:** 2026-12-24
**Scope:** Interactive multi-screen onboarding tour powered by self-hosted Driver.js v1, with per-topic DB tracking (`onboarding_seen`), Skip-everywhere controls, Profile Replay/Reset panel, and zero-backend-change extensibility for future features.

---

## 1. Goals & User Outcomes

1. **First-deployment & first-sync onboarding:** On initial deployment, all synced users (existing synced players who haven't seen the tour yet, plus every new player upon first syncing) automatically get a guided tour covering Neko Type's core features.
2. **Future-proof per-topic tracking:** Every onboarding topic has an independent string ID persisted per account in SQLite. Once a user finishes or skips the initial 8 topics, adding a 9th feature later automatically shows **only** the new feature's tour to existing users without re-triggering earlier topics.
3. **Skip everywhere & full control:** Every popover step includes a **Skip** button that exits the entire tour immediately and marks the topics in that tour as seen.
4. **Profile replay & reset:** Profile includes a **Tutorial & Onboarding** panel where any player can replay the full tour, reset their onboarding state back to unseen, or replay any individual topic on demand.
5. **Self-hosted & theme-native:** Driver.js v1 is vendored into `static/vendor/` (no external CDN dependency) and styled with Neko Type's CSS variables across Light, Dark, Color-Blind, and Dark+Color-Blind themes.

---

## 2. Data Model & Backend API

### 2.1 SQLite Schema Migration (`user_version = 8`)
- Add column to `players` in [src/db.rs](file:///Users/keithwong/Repos/neko-type/src/db.rs):
  ```sql
  ALTER TABLE players ADD COLUMN onboarding_seen TEXT NOT NULL DEFAULT '[]';
  ```
- **No backfill on v8 migration:** Existing synced players intentionally start with `'[]'` for this first deployment so they receive the initial onboarding once (with one-click Skip). After completing or skipping, all 8 initial IDs are recorded, so future feature additions will only surface the newly added topic ID(s).
- **Validation helper (`sanitize_onboarding_seen`):**
  - Accepts lowercase ASCII alphanumeric + underscore IDs matching `^[a-z0-9_]{1,32}$`.
  - Deduplicates while preserving order and caps at **64** topic IDs (`MAX_ONBOARDING_TOPICS = 64`).
  - Because validation is pattern-based rather than a hardcoded enum in Rust, adding future onboarding topics requires **zero Rust changes or DB migrations**.

### 2.2 Profile Payload & Update Endpoint
- **`ProfilePayload` (`GET /api/profile`, [src/db.rs](file:///Users/keithwong/Repos/neko-type/src/db.rs)):**
  - Add `pub onboarding_seen: Vec<String>` (default `Vec::new()` for cookieless guests).
- **`POST /api/profile/update` ([src/profile.rs](file:///Users/keithwong/Repos/neko-type/src/profile.rs)):**
  - Extend `UpdateProfileRequest` with two optional fields (no new HTTP route):
    - `onboarding_seen_add: Option<Vec<String>>`: merges valid new IDs into the player's existing `onboarding_seen` array (idempotent additive merge so concurrent browser tabs never clobber each other).
    - `onboarding_reset: Option<bool>`: when `Some(true)`, clears `onboarding_seen` back to `'[]'` (applied before `onboarding_seen_add` if both were ever passed).
  - Returns the updated `ProfilePayload` as usual.

### 2.3 Signed Backups (`.neko.json`)
- Add `#[serde(default)] pub onboarding_seen: Vec<String>` to `BackupPlayerData` in [src/db.rs](file:///Users/keithwong/Repos/neko-type/src/db.rs).
- Export includes the sanitized `onboarding_seen` vector.
- Fresh restore persists the sanitized `onboarding_seen` (missing field in pre-v8 backups defaults to `[]`).
- Relink to an existing live account keeps the live account's `onboarding_seen` intact.

---

## 3. Vendoring Driver.js v1

- Vendor the official Driver.js v1 browser IIFE bundle and base stylesheet into:
  - `static/vendor/driver.js.iife.js`
  - `static/vendor/driver.css`
- Load `driver.css` (before `styles.css` so theme overrides win cleanly) and `driver.js.iife.js` (`defer`, before `app.js` or inline-loaded before ESM bootstrap) in [static/index.html](file:///Users/keithwong/Repos/neko-type/static/index.html).
- Note: `security_and_cache_headers` in [src/main.rs](file:///Users/keithwong/Repos/neko-type/src/main.rs) already applies static caching to `.js` and `.css` paths automatically.
- `static/js/onboarding.js` accesses `window.driver?.js?.driver` (and accepts an injectable `createDriver` factory for unit testing without a browser DOM).

---

## 4. Extensible Topic Registry & Initial 8 Topics

`static/js/onboarding.js` exports `ONBOARDING_TOPICS`, an ordered array of topic definitions:

```js
// Each topic: { id, label, steps: [{ nav?, subAction?, element, fallbackElement?, title, description, side?, align? }] }
```

| Order | Topic ID | Profile Label | Steps & Highlighted Targets | Description Summary |
|---|---|---|---|---|
| 1 | `play` | `Play` | 1. `#btn-nav-play` (on `play`)<br>2. `#play-hub .mode-hub-grid` (on `play`)<br>3. `#solo-mode-hub [data-solo-pick="train"]` (on `solo` mode hub) | 1. Jump into typing tests anytime to earn Neko Points & build your streak.<br>2. Choose **Solo** (Speed, Chat, Journey, Souls-like) or **Multiplayer** (1v1 5 HP Sword Duels & 6-map races).<br>3. **Train** pinpoints weak letter pairs on a live mastery heatmap & builds focused 25/50-word drills. |
| 2 | `profile` | `Profile` | 4. `#stats-root .profile-name-form` (on `stats`)<br>5. `#stats-root .sync-panel` (on `stats`) | 4. Set your display name, check typing progress, and equip unlocked awards & badges.<br>5. Generate a sync code to link another device, or download & restore signed `.neko.json` backups. |
| 3 | `house` | `House` | 6. `#house-root .house-stage-wrap` (on `house`) | Place cats in your house to boost Neko Points earned per run, upgrade rooms for more slots, and decorate freely. |
| 4 | `cats` | `Cats` | 7. `#cats-grid-view` (on `cats`, closes detail view if open) | Customize cat outfits and auras. Running more tests with a cat builds friendship, giving even bigger point bonuses when added to your house. |
| 5 | `social` | `Social` | 8. `#social-hub-view` (fallback `#social-root` on `social`) | Add synced friends, visit their houses, and send Paw Mail messages or gifts. |
| 6 | `gacha` | `Gacha` | 9. `#gacha-machine` (on `gacha`) | Spend Neko Points to roll for rare new cats (5× rolls guarantee Rare+, duplicates refund points). |
| 7 | `cb` | `Color-blind` | 10. `#btn-toggle-cb` (topbar) | Toggle high-contrast color-blind friendly palettes across tests, heatmaps, and UI. |
| 8 | `stealth` | `Stealth` | 11. `#btn-stealth-menu` (topbar) | Switch into Work / Stealth skins (VS Code, Excel, ChatGPT, Claude, Obsidian) from here or with `Alt+Shift+S`. |

### Adding Future Feature Tours
To onboard existing and new users on a new feature later:
1. Append `{ id: 'my_feature', label: 'My Feature', steps: [...] }` to `ONBOARDING_TOPICS` in `static/js/onboarding.js`.
2. No Rust, SQL, or Profile UI changes are needed — Profile's topic replay pills render dynamically from `ONBOARDING_TOPICS`, and existing users automatically see only the new topic(s) not yet in their `onboarding_seen`.

---

## 5. Tour Lifecycle, Auto-Trigger & Safety Guards

### 5.1 Auto-Trigger Eligibility (`maybeStartAutoTour`)
Auto-onboarding starts **only** when all conditions pass:
1. `profile?.is_synced === true`
2. Not currently running a tour (`!isActive()`)
3. User is in the main app (not on landing page `navMode === 'guide'`, not in `battle`, not actively typing/finishing a solo test, and not in Stealth mode)
4. No `<dialog open>` modal is open (e.g. Special Event gift modal, Gacha sync reminder, Stealth hint modal)
5. Not currently holding a freshly generated sync code visible in Profile (`!isSyncCodeRevealed()`), so the tour never covers a code the player is trying to copy
6. At least one topic in `ONBOARDING_TOPICS` is missing from `profile.onboarding_seen`

**Trigger points:**
- After entering the main app from the landing page (`enterPlayFromLanding` / `onLinked` / `onRestored`) once profile is applied.
- On initial app load when an already-synced user opens the app directly (skipping landing).
- When navigating away from `stats` (Profile) after generating a first sync code inside Profile.
- When `special-event-modal` closes (in case a gift popup deferred the tour on initial load).

### 5.2 Cross-Screen Stepping & Skip Behavior
- Each step carries its target `nav` (and optional sub-view helper, e.g. opening `#solo-mode-hub` for Train or ensuring `#cats-grid-view` is visible for Cats).
- Before starting step 0 and inside `onNextClick` / `onPrevClick`:
  - Call `prepareStep(nextIndex)` which navigates to that step's view if needed, then waits via `requestAnimationFrame` (2 ticks or synchronous in tests) so DOM visibility & bounding rects settle before calling `driverObj.moveNext()` / `driverObj.movePrevious()`.
  - Element target is resolved lazily (choosing `fallbackElement` if `element` is hidden/missing, e.g., when a guest replays the `social` topic and sees `#social-guest-gate` inside `#social-root`).
- **Skip button on every step:**
  - `onPopoverRender(popover)` injects a `<button type="button" class="neko-tour-skip-btn">Skip</button>` into `popover.footer` (left side of the footer) on **every** step, including the first and last steps.
  - Clicking **Skip** (or pressing `Esc` / `×` / completing **Done** on the final step) destroys the Driver.js instance cleanly.
- **Persistence on exit:**
  - If the tour was an **auto-tour** (running unseen topics `[id1, id2, ...]`), exiting via **Done**, **Skip**, `×`, or `Esc` immediately:
    1. Marks those topic IDs seen in local `profileData.onboarding_seen` (preventing re-triggers even offline).
    2. Fires `POST /api/profile/update` with `{ onboarding_seen_add: activeTopicIds }` and applies the returned profile.
  - Manual **replays** (full tour or single topic from Profile) do not clear or overwrite existing seen topics; if a guest or unsynced user replays, no DB write is sent.
- **Post-tour destination:**
  - Manual replays launched from Profile return the user to `stats` (Profile) on exit.
  - Auto-tours launched on first app entry leave the user cleanly on `play` (if starting from landing/play) or their prior tab (`returnNav`).
- **Stealth / Navigation Guard:**
  - Entering Stealth mode immediately destroys any active tour with `abortWithoutPersisting = true` (so hitting panic-stealth mid-tour hides everything instantaneously without writing seen state to DB; auto-onboarding stays suppressed for the rest of the current Stealth session and only resumes once the user returns to normal mode).

---

## 6. Profile "Tutorial & Onboarding" Panel

Inside `#stats-root` ([static/index.html](file:///Users/keithwong/Repos/neko-type/static/index.html)), add a compact `.battle-panel` below the Profile card (and above App Icon / Typing Progress):

- Header badge: `TUTORIAL & ONBOARDING`
- Primary action row:
  - `replay full tour` (`#btn-onboarding-replay-all`, `.btn-secondary`): launches all topics in `ONBOARDING_TOPICS` immediately and returns to Profile on close.
  - `reset onboarding` (`#btn-onboarding-reset`, `.btn-secondary`, shown for synced users): sends `POST /api/profile/update` with `{ onboarding_reset: true }`, shows a confirmation message (`Onboarding reset — the welcome tour will show again when you leave Profile, or click Replay full tour now.`), and clears local `onboarding_seen`.
- Individual topic pills container (`#onboarding-topic-pills`, rendered dynamically from `ONBOARDING_TOPICS` in `onboarding.js`):
  - One compact pill per topic (`Play`, `Profile`, `House`, `Cats`, `Social`, `Gacha`, `Color-blind`, `Stealth`) with a subtle `✓` indicator when seen (for synced users).
  - Clicking any pill immediately runs **only** that topic's steps and returns to Profile on exit.

---

## 7. Styling & Theme Support

In [static/styles.css](file:///Users/keithwong/Repos/neko-type/static/styles.css):
- Apply `popoverClass: 'neko-tour-popover'` to Driver.js config.
- Style `.driver-popover.neko-tour-popover` using existing CSS custom properties (`--surface`, `--surface-2`, `--text`, `--subtle`, `--muted`, `--border`, `--border-soft`, `--accent`, `--accent-hover`, `--accent-ink`, `--shadow`, `--focus-ring`) so Light, `html.dark-mode`, `html.cb-mode`, and `html.dark-mode.cb-mode` automatically render with crisp contrast, matching rounded corners, pixel-cozy borders, and legible Skip / Back / Next buttons.
- Ensure mobile viewports (`max-width: 600px`) keep `.neko-tour-popover` comfortably bounded within viewport width with touch-friendly footer buttons.

---

## 8. Testing Strategy

1. **Rust unit & integration tests ([src/db.rs](file:///Users/keithwong/Repos/neko-type/src/db.rs), [src/profile.rs](file:///Users/keithwong/Repos/neko-type/src/profile.rs)):**
   - v8 migration from v7 (and v1) adds `onboarding_seen` defaulting to `[]` without disturbing existing rows.
   - `onboarding_seen_add` merges idempotently, rejects invalid characters/oversized strings, deduplicates, and enforces the 64-topic cap.
   - `onboarding_reset: true` clears `onboarding_seen` back to `[]`.
   - Signed backup export/restore round-trips `onboarding_seen`, handles pre-v8 backups missing the field (`[]`), and preserves live `onboarding_seen` on relink.
   - `POST /api/profile/update` handles `onboarding_seen_add` and `onboarding_reset` cleanly alongside existing fields (`nickname`, `active_cat_id`, `active_badge_id`).
2. **Frontend unit tests (`tests/onboarding.test.mjs`):**
   - `ONBOARDING_TOPICS` covers all 8 required topics (`play`, `profile`, `house`, `cats`, `social`, `gacha`, `cb`, `stealth`) with valid non-empty steps and descriptions.
   - Auto-tour launches all 8 topics for a synced user with `onboarding_seen: []`, launches **only** the newly added topic when an existing user already has the initial 8 IDs, and stays idle when all topics are seen or for unsynced guests.
   - Auto-tour is suppressed during landing page, active typing, battle, Stealth mode, open `<dialog>`, and revealed Profile sync code.
   - `onPopoverRender` injects the Skip button on **every** step; clicking Skip destroys the driver and persists only the topics shown in that auto-tour.
   - Cross-tab Next and Back invoke `navigate` hooks before `moveNext()` / `movePrevious()`; single-topic replay runs only that topic's steps and restores `stats` on close.
   - Fallback selector (`#social-root`) is chosen cleanly when `#social-hub-view` is hidden.
   - Static wiring assertions confirm [static/index.html](file:///Users/keithwong/Repos/neko-type/static/index.html) loads `driver.css` and `driver.js.iife.js`, includes the Profile tutorial panel elements, and [static/styles.css](file:///Users/keithwong/Repos/neko-type/static/styles.css) defines `.neko-tour-popover` theming rules.
