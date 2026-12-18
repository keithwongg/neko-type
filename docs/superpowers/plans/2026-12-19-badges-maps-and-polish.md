# Implementation Plan: Awards & Badges, Two New Race Maps, and UI Polish

**Spec:** `docs/superpowers/specs/2026-12-19-badges-maps-and-polish-design.md`  
**Date:** 2026-12-19  
**Execution:** 5 small, TDD-verified tasks (RED → GREEN), zero new dependencies, keeping `static/js/app.js`, `static/js/gacha.js`, `README.md`, and `tests/gacha-sync-prompt.test.mjs` untouched.

> **Dirty shared files:** `static/index.html` and `static/styles.css` contain unrelated unstaged edits from a parallel session. Before editing either file, snapshot the pre-edit copy to `.superpowers/sdd/badges-maps-polish/pre/` so only our hunks can be staged later via `git diff --no-index --unified=3 pre/<file> <file>` → `git apply --cached` (with `a/`/`b/` headers rewritten).

---

## Task 1: Badge Catalog, DB Migration, Evaluation, API, Cache & Backup

**Files:** `src/catalog.rs`, `src/db.rs`, `src/profile.rs`

1. **RED (tests):**
   - In `src/db.rs` `#[cfg(test)] mod tests`, add tests for:
     - `badges_migration_from_v1_adds_column_and_index` (build a `user_version = 1` DB without `active_badge_id`, reopen/init via `init_schema`, verify column + `idx_point_spends_player` + `user_version = 2`).
     - `badges_unlock_rules_and_equip_validation`:
       - Starter player has all 4 badges locked with expected `current / target` (`1/29`, `4/21`, `5/64`, `0/100_000`).
       - `cat_master` unlocks when all 29 non-event cats (incl. `prismatic` `God`) are owned, and does NOT require `santa` (`Event`).
       - `architect` unlocks only when `house_tier == 3` AND all 4 walls (`wall:*`), 4 floors (`floor:*`), and 12 decor items are owned (`owned_count >= 1`).
       - `completionist` requires `cat_master` + `architect` + all 14 `!exclusive` accessories (does NOT require `traveler_cap`).
       - `big_spender` unlocks at `100_000` in `point_spends` (`99_999` stays locked; `100_000` unlocks; `current` clamps at `100_000`).
       - `update_profile_with_badge` rejects unknown badge (`"nope"`), rejects locked badge, equips unlocked badge, leaves badge unchanged when `None`, and unequips when `Some(None)`.
       - Equipping/unequipping invalidates both `leaderboard_cache` and `event_claims_cache`, and `active_badge_id` appears in `LeaderboardEntry` (`wpm`, `tests`, `spent`) and `EventClaimant`.
     - `badges_backup_roundtrip_legacy_and_locked_clear`:
       - Round-trips unlocked `cat_master` badge on `export_signed_backup` → `restore_signed_backup`.
       - Legacy backup JSON omitting `active_badge_id` restores cleanly with `active_badge_id: None`.
       - Unknown `active_badge_id` fails `validate_backup_data`.
       - Equipped `big_spender` clears to `None` on restore (since `point_spends` is not in backup) without failing restore.
   - In `src/profile.rs` `#[cfg(test)] mod tests`, add a `UpdateProfileRequest` deserialization test verifying omitted → `None`, `null` → `Some(None)`, `"cat_master"` → `Some(Some("cat_master"))`.
2. **GREEN (implementation):**
   - `src/catalog.rs`:
     - Add `pub const BIG_SPENDER_THRESHOLD: u64 = 100_000;`.
     - Add `BadgeDef { pub id: &'static str, pub name: &'static str, pub description: &'static str, pub icon: &'static str }`, `pub const BADGES: &[BadgeDef]` (`cat_master`, `architect`, `completionist`, `big_spender`), and `pub fn find_badge(id: &str) -> Option<&'static BadgeDef>`.
     - Add `pub badges: &'static [BadgeDef]` to `CatalogPayload` and populate in `full_catalog()`.
   - `src/db.rs`:
     - Add `active_badge_id TEXT` to `players` and `CREATE INDEX IF NOT EXISTS idx_point_spends_player ON point_spends (player_id);` in `SCHEMA_SQL`.
     - In `init_schema`, add `if user_version < 2` running idempotent `ALTER TABLE players ADD COLUMN active_badge_id TEXT`, creating `idx_point_spends_player`, and setting `PRAGMA user_version = 2`.
     - Add `BadgeProgress { pub id: &'static str, pub unlocked: bool, pub current: u64, pub target: u64 }`.
     - Add `active_badge_id: Option<String>` and `badges: Vec<BadgeProgress>` to `ProfilePayload` (and populate in `default_guest_profile` and `get_profile`).
     - Add `pub active_badge_id: Option<String>` to `EventClaimant`, `LeaderboardEntry`, and `#[serde(default)]` `PlayerBackupData`.
     - Update `EventClaimsMap` to `HashMap<String, (String, String, Option<String>, i64)>`, plus `load_event_claims`, `build_event_statuses`, and the 3 SELECT branches of `query_leaderboard_rows` (appending `p.active_badge_id` as the trailing column).
     - Add `invalidate_leaderboard_cache(&self)` (clears `leaderboard_cache`).
     - Add `compute_badges` + `compute_badges_in_conn` helpers shared by `default_guest_profile`, `get_profile`, `update_profile_with_badge`, and `restore_signed_backup`.
     - Add `pub fn get_active_badge(&self, player_id: &str) -> Option<String>`.
     - Add `pub fn update_profile_with_badge(&self, player_id: &str, nickname: Option<&str>, active_cat_id: Option<&str>, active_badge_id: Option<Option<&str>>) -> Result<(), &'static str>` inside one `TransactionBehavior::Immediate` (keeping `update_profile` delegating with `None` so existing test callers stay untouched). Validate unknown/locked badges; on `active_badge_id.is_some()`, invalidate both `leaderboard_cache` and `event_claims_cache`.
     - Update `export_signed_backup`, `validate_backup_data`, and `restore_signed_backup` (after inserting cats/accessories/decor, set `active_badge_id` only if unlocked on the restored record; also call `invalidate_leaderboard_cache()` on `RestoreMode::Restored`).
   - `src/profile.rs`:
     - Add tiny `deserialize_double_option` helper and `#[serde(default, deserialize_with = "deserialize_double_option")] active_badge_id: Option<Option<String>>` on `UpdateProfileRequest`.
     - Pass `req.active_badge_id.as_ref().map(|o| o.as_deref())` into `db.update_profile_with_badge`.
3. **Verify:** `cargo test db::tests profile::tests`

---

## Task 2: Multiplayer Maps (`jungle`, `mountain`) & Resolved `badge_id` in Rooms

**Files:** `src/rooms.rs`

1. **RED (tests):**
   - Extend/add tests in `src/rooms.rs` `#[cfg(test)] mod tests`:
     - `join_public` accepts `Some("jungle")` and `Some("mountain")`, creating distinct rooms with matching `race_style`, and `sanitize_multi_style` preserves `"jungle"` / `"mountain"`.
     - Human player with an equipped unlocked badge gets `badge_id: Some("...")` in `room_state` JSON (`RacerSummary`) and in `Standing` after race completion; bots and unauthenticated guests (`player_id: None`) get `badge_id: None`.
2. **GREEN (implementation):**
   - Add `"jungle"` and `"mountain"` arms to `sanitize_style` and `sanitize_multi_style`.
   - Define `type ResolvedHumanCat = (String, Option<String>, Option<String>, Option<String>);` and add `badge_id: Option<String>` to `Racer`, `RacerSummary`, and `Standing`.
   - Update `resolve_human_cat_on_db`, `resolve_human_cat`, and `resolve_human_cat_async` to also fetch `db.get_active_badge(pid)` (returning `None` for guests).
   - Update `join_public_with_cat`, `create_private_with_cat`, `start_practice_with_cat`, `join_private_with_cat`, `apply_profile_update`, `add_human_locked` (and its 5 callers), the bot `Racer` literal (`badge_id: None`), `RacerSummary` builder, and all 4 `Standing` literals.
3. **Verify:** `cargo test rooms::tests`

---

## Task 3: Shared Badge Helper, Profile UI, Leaderboard & Event Winner

**Files:** `static/js/badges.js` (new), `static/index.html`, `static/js/stats.js`, `static/js/leaderboard.js`, `tests/badges-maps-polish.test.mjs` (new)

1. **Snapshot dirty files first:** copy `static/index.html` and `static/styles.css` into `.superpowers/sdd/badges-maps-polish/pre/`.
2. **RED (tests):**
   - Create `tests/badges-maps-polish.test.mjs` with tests for:
     - `static/js/badges.js` `BADGES` IDs match `src/catalog.rs` `BADGES` IDs in order, and `createBadgePill` returns `null` for unknown/null IDs, returns compact `role="img"` + `aria-label` + `title` for `showLabel: false`, and includes the badge name for `showLabel: true` (no `innerHTML`).
     - `static/index.html` contains `#profile-active-badge` inside `.profile-head-meta` and `#profile-badges-grid` / `#profile-badges-count` below `#profile-name-msg` and above `.profile-streak-strip`.
     - `createStatsController` renders 4 badge buttons (locked disabled, unlocked enabled, equipped marked `is-equipped` + `aria-pressed="true"`), displays equipped badge in `#profile-active-badge`, and clicking equips (`{ active_badge_id: 'cat_master' }`) or unequips (`{ active_badge_id: null }`) via `POST /api/profile/update`.
     - `createLeaderboardController` renders `.badge-pill` beside the player name in top rows, pinned standing card, and Season Event Winner card (and omits it when `active_badge_id` is `null`).
3. **GREEN (implementation):**
   - Create `static/js/badges.js` exporting `BADGES`, `getBadge(id)`, and `createBadgePill(badgeId, { showLabel = false } = {})` using `document.createElement` / `textContent`.
   - In `static/index.html`:
     - Wrap `#profile-summary-sub` in `.profile-summary-row` with `<span id="profile-active-badge" class="profile-active-badge" hidden></span>`.
     - Insert `.profile-badges-strip` (header `awards & badges`, `<span id="profile-badges-count" class="field-label">0 / 4 unlocked</span>`, `<div id="profile-badges-grid" class="profile-badges-grid"></div>`) between `#profile-name-msg` and `.profile-streak-strip`.
   - In `static/js/stats.js`:
     - Import `BADGES`, `createBadgePill` from `./badges.js`.
     - Render `#profile-active-badge` and the 4 badge cards inside `renderProfileHeader()` (showing icon, name, description, `current.toLocaleString() / target.toLocaleString()`, and status pill `equipped` / `equip` / `locked`). Guard against concurrent clicks while saving; POST `{ active_badge_id: isEquipped ? null : badge.id }` to `/api/profile/update`, call `onProfileRefresh()`, and report errors via `showError`.
   - In `static/js/leaderboard.js`:
     - Import `createBadgePill` from `./badges.js`.
     - Append compact pill right after `nameEl` in `makeEntryRow` and `renderEventWinner` when `active_badge_id` is set.
4. **Verify:** `node --test tests/badges-maps-polish.test.mjs`

---

## Task 4: Battle Cat Picker, Roster/Standings Badges, Wardrobe Copy & Two Race Maps

**Files:** `static/index.html`, `static/js/battle.js`, `static/js/race-track.js`, `static/js/training-track.js`, `tests/cat-sorting-and-house.test.mjs`, `tests/badges-maps-polish.test.mjs`

1. **RED (tests):**
   - Update `tests/cat-sorting-and-house.test.mjs` lines 266–267 so Battle entry grid and waiting strip expect the equipped cat (`Tux`) pinned first followed by the remaining cats in rarity order (`['Tux', ...EXPECTED_ALL.filter((n) => n !== 'Tux')]`).
   - Append tests to `tests/badges-maps-polish.test.mjs` covering:
     - `YOUR CATS & WARDROBE` description equals `Dress a cat and equip it to grow with you! Every 100 tests +1% to house.`.
     - `static/index.html` includes `data-battle-style="jungle"`, `data-battle-style="mountain"`, `data-host-style="jungle"`, and `data-host-style="mountain"`.
     - `normalizeRaceTheme('jungle') === 'jungle'`, `normalizeRaceTheme('mountain') === 'mountain'`, `normalizeRaceTheme('unknown') === 'space'`.
     - `drawRaceBackdrop` and `renderStylePreview` execute cleanly (drawing pixels via `fillRect`) for `'jungle'` and `'mountain'`.
     - `battle.js` `cat-picker-grid` and `wait-cat-strip` pin active cat first and apply `rarity-<rarity>` class on every `.cat-card` / `.cat-chip`.
     - `battle.js` `MULTI_STYLES` includes `'jungle'` and `'mountain'`, `activateRaceRenderer` cleans up `race-wrap-jungle` / `race-wrap-mountain`, `styleLabel` returns `'JUNGLE'` / `'MOUNTAIN'`, and roster + standings render `createBadgePill` for `r.badge_id` / `s.badge_id` (verified via mock `WebSocket` messages dispatching `room_state` waiting and `race_results`).
2. **GREEN (implementation):**
   - `static/index.html`:
     - Update the `YOUR CATS & WARDROBE` `<p class="room-status">` copy to `Dress a cat and equip it to grow with you! Every 100 tests +1% to house.`.
     - Add `jungle` (`emerald canopy & vines`) and `mountain` (`alpine peaks & crisp snow`) buttons to `#multi-style-section` and `#host-style-row`.
   - `static/js/battle.js`:
     - Import `createBadgePill` from `./badges.js`.
     - Add `'jungle'`, `'mountain'` to `MULTI_STYLES`; add `'race-wrap-jungle'`, `'race-wrap-mountain'` to `raceWrapEl.classList.remove(...)`; add `case 'jungle': return 'JUNGLE';` and `case 'mountain': return 'MOUNTAIN';` to `styleLabel`.
     - In `buildCatCards`: sort with `a.id === profile.catId ? -1 : b.id === profile.catId ? 1 : compareCatsByRarity(a, b)` and set `btn.className = `${compact ? 'cat-chip' : 'cat-card'} rarity-${cat.rarity}``.
     - In `renderWaitingRoom`: place `nm` and optional `createBadgePill(r.badge_id)` inside a `.roster-name-row` span inside `meta` (above `tags`).
     - In `renderResults`: insert optional `createBadgePill(s.badge_id)` right after `nm` (before `you`/`bot` tags).
   - `static/js/race-track.js`:
     - Accept `'jungle'` and `'mountain'` in `normalizeRaceTheme`.
     - Add `'jungle'` and `'mountain'` scrolling pixel-art backdrops in `drawRaceBackdrop` (using distinct layered parallax, vines/trees for jungle, snow-capped peaks/clouds/pines for mountain, and grounded scrolling floor bands).
     - Add `jungle` / `mountain` cases in `drawTrail`, idle `rankBadgeEl` text (`JUNGLE BATTLE` / `MOUNTAIN BATTLE`), `topPad` (`32`), lane highlight/divider (`mountain` uses light-backdrop tints like `beach`; `jungle` uses dark-backdrop tints), ground shadows, and spark colors.
   - `static/js/training-track.js`:
     - Add `'jungle'` and `'mountain'` `96×34` miniature thumbnails in `renderStylePreview`.
3. **Verify:** `node --test tests/cat-sorting-and-house.test.mjs tests/badges-maps-polish.test.mjs`

---

## Task 5: Styles (Dark Mode, Badges, Rarity Cards, Maps) & Full Verification

**Files:** `static/styles.css`, `tests/badges-maps-polish.test.mjs`

1. **RED (tests):**
   - Append CSS assertions to `tests/badges-maps-polish.test.mjs`:
     - `.reveal-card, .dex-card, .shop-card` contains `color: var(--text)` and `.cat-owned-card` contains `font: inherit`.
     - `.badge-card` contains `color: var(--text)` and `font: inherit`.
     - `.cat-card.rarity-rare`, `.cat-card.rarity-epic`, `.cat-card.rarity-legendary`, `.cat-card.rarity-god`, `.cat-card.rarity-event` and corresponding `.cat-chip.rarity-*` selectors exist.
     - `.race-wrap-jungle` and `.race-wrap-mountain` rules exist, and `.race-wrap-mountain .race-lane-label.is-you` + `.race-lane-wpm` are included in `html.dark-mode` and `html.dark-mode.cb-mode` ink overrides.
     - Automated WCAG AA (`>= 4.5`) contrast check on all 4 badge pill color pairs (Light, Dark, Light+CB `architect`, Dark+CB `architect`) and `.race-wrap-jungle` / `.race-wrap-mountain` `.track-badge` / `.race-lane-label` pairs parsed directly from `static/styles.css`.
2. **GREEN (implementation):**
   - `static/styles.css`:
     - Add `color: var(--text);` to `.reveal-card, .dex-card, .shop-card` and `font: inherit;` to `.cat-owned-card`.
     - Extend `.dex-card.rarity-{rare,epic,legendary,god,event}` rules to `.cat-card` and `.cat-chip` (keep `border-width: 2px` on `.cat-chip.rarity-god` / `.cat-chip.rarity-event`; set `--god-card-bg: var(--accent-soft)` and `--event-card-bg: var(--accent-soft)` on `.cat-card.selected` / `.cat-chip.selected`).
     - Add `.race-wrap-jungle` (canvas `#11301e`, dark `.track-badge` `#eef7f0` on `rgba(14, 34, 22, 0.88)`) and `.race-wrap-mountain` (canvas `#7fb3d5`, light `.track-badge` `#1c2a3a` on `rgba(244, 249, 253, 0.92)` with `#3c5068` border, light `.race-lane-label` `#182433` on `rgba(244, 249, 253, 0.92)`, `.race-lane-wpm` `#3c5068`, `.race-lane-label.is-you` `var(--accent)` with `#fffaf2` ink in Light and dark-ink overrides in `html.dark-mode` / `html.dark-mode.cb-mode` including `.race-lane-wpm`).
     - Add `.roster-name-row`, `.profile-summary-row`, `.profile-badges-strip`, `.profile-badges-head`, `.profile-badges-grid` (2×2 desktop, 1-col `<= 560px`), `.badge-card` (`color: var(--text); font: inherit;`), `.badge-card.is-equipped`, `.badge-card:disabled`, `.badge-pill` and `.badge-cat_master` / `.badge-architect` / `.badge-completionist` / `.badge-big_spender` palettes for Light, Dark, Light+CB, and Dark+CB.
3. **Full verification (fresh output):**
   - `cargo test`
   - `cargo check --release`
   - `node --test tests/*.test.mjs`
   - `node --check static/js/badges.js static/js/stats.js static/js/leaderboard.js static/js/battle.js static/js/race-track.js static/js/training-track.js`
