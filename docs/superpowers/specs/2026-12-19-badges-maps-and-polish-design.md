# Awards & Badges, Two New Race Maps, and UI Polish

**Date:** 2026-12-19  
**Status:** Draft — awaiting user approval  
**Scope:** Five user-requested changes bundled into one minimal, server-authoritative rollout:
1. Fix invisible (black) cat names in Dark Mode.
2. Add **Awards & Badges** (4 badges) with equip/unequip in **Your Profile** and display beside player names across Leaderboard, Season Event Winner, and Battle lobby/results.
3. Update the **YOUR CATS & WARDROBE** description text.
4. Pin the currently equipped cat first and apply rarity outlines/glows in the Battle cat picker.
5. Add **Jungle** and **Mountain** multiplayer horizontal race maps.

**Out of scope:**
- Changing the 2×2 map collage in `static/js/landing-hero.js`.
- Rendering badges inside live moving race lane labels during an active race.
- Adding `point_spends` history rows to `.neko.json` backup files.
- Touching unrelated unstaged parallel-session edits in `README.md`, `static/index.html`, `static/js/app.js`, `static/js/gacha.js`, `static/styles.css`, and `tests/gacha-sync-prompt.test.mjs`.

---

## 1. Dark-Mode Cat Names Fix

### Root Cause
In `static/styles.css`, `.reveal-card, .dex-card, .shop-card` and `.cat-owned-card` do not declare `color` or `font`. **Your Cats** renders owned cats as `<button class="dex-card cat-owned-card ...">` (`static/js/cats.js`), so browsers paint `.dex-name` with default black `buttontext` in Dark Mode (unlike `.cat-card` and `.house-cat-card`, which set `color: var(--text)`). An audit of every other dynamically created `<button>` card in `static/js/*.js` confirmed all of them already specify `color`.

### Change
- Add `color: var(--text);` to `.reveal-card, .dex-card, .shop-card`.
- Add `font: inherit;` to `.cat-owned-card` (matching `.house-cat-card`).

---

## 2. Awards & Badges

### Architecture Choice
**Selected:** Server-derived unlocks + a single nullable `active_badge_id TEXT` column on `players` (`PRAGMA user_version = 2`).
- Zero extra tables and zero unlock-hook duplication across gacha/shop/house/restore endpoints.
- Retroactively unlocks badges for all existing players immediately on upgrade and cannot drift out of sync with inventory.
- Server-authoritative validation prevents equipping locked or unknown badges.

### Badge Catalog
Defined as `pub const BADGES: &[BadgeDef]` (plus `pub fn find_badge(id: &str)`) in `src/catalog.rs`, exposed via `CatalogPayload.badges` on `GET /api/catalog`, and mirrored for zero-dependency client rendering in `static/js/badges.js` (matching `cat-sprites.js` and `weapons.js`, avoiding changes to `static/js/app.js` catalog wiring). A Node test verifies the JS badge IDs match `src/catalog.rs`.

| ID | Icon | Name | Unlock Rule (derived from catalog & DB) | Progress (`current / target`) |
| --- | --- | --- | --- | --- |
| `cat_master` | `🐾` | Cat Master | Owns every cat in `CATS` where `rarity != Rarity::Event` (29 cats, incl. Prismatic God cat) | `owned_non_event_cats / total_non_event_cats` |
| `architect` | `🏠` | Architect | `house_tier >= max(HOUSE_TIERS.tier)` (3) AND owns `>= 1` of every `WALL_THEMES` (`wall:<id>`), `FLOOR_THEMES` (`floor:<id>`), and `DECOR_ITEMS` (`<id>`) (starter items count) | `owned_house_parts / total_house_parts` (`1 + walls + floors + decor` = 21) |
| `completionist` | `👑` | Completionist | `cat_master` AND `architect` AND owns every accessory in `ACCESSORIES` where `!exclusive` (14 shop items; excludes Journey Ch. 8 `Explorer Cap`) | `(owned_cats + owned_house_parts + owned_shop_acc) / (total_cats + total_house_parts + total_shop_acc)` (64) |
| `big_spender` | `💎` | Big Spender | `COALESCE(SUM(amount), 0) >= 100_000` in `point_spends` | `total_spent.min(100_000) / 100_000` |

Constant `pub const BIG_SPENDER_THRESHOLD: u64 = 100_000;` lives in `src/catalog.rs`.

### Database & Migration (`src/db.rs`)
- Add `active_badge_id TEXT` to `players` in `SCHEMA_SQL`.
- Add `CREATE INDEX IF NOT EXISTS idx_point_spends_player ON point_spends (player_id);` in `SCHEMA_SQL` so per-player spend sums in `get_profile` / `update_profile` avoid full table scans.
- Add `if user_version < 2` migration block running `ALTER TABLE players ADD COLUMN active_badge_id TEXT`, creating `idx_point_spends_player`, and updating `PRAGMA user_version = 2`.
- Add helper `compute_badges(...) -> Vec<BadgeProgress>` shared by `get_profile`, `update_profile`, `restore_signed_backup`, and `default_guest_profile` (guest gets `active_badge_id: None` and starter progress, all locked).
- Add `BadgeProgress { pub id: &'static str, pub unlocked: bool, pub current: u64, pub target: u64 }`.
- Add `pub fn get_active_badge(&self, player_id: &str) -> Option<String>`.
- Extend `ProfilePayload` with `active_badge_id: Option<String>` and `badges: Vec<BadgeProgress>`.
- Extend `LeaderboardEntry` and `EventClaimant` with `active_badge_id: Option<String>` (updating the 3 leaderboard SQL queries, `EventClaimsMap`, `load_event_claims`, and `build_event_statuses`).
- Add `invalidate_leaderboard_cache(&self)` and call both `invalidate_leaderboard_cache()` and `invalidate_event_claims_cache()` when `active_badge_id` changes in `update_profile` (and on `RestoreMode::Restored`).

### API & Backup (`src/profile.rs`, `src/db.rs`)
- Reuse `POST /api/profile/update`. Add `#[serde(default, deserialize_with = "deserialize_double_option")] active_badge_id: Option<Option<String>>` to `UpdateProfileRequest`:
  - Omitted (`None`): leave unchanged.
  - `null` (`Some(None)`): unequip (`SET active_badge_id = NULL`).
  - `"<id>"` (`Some(Some(id))`): verify `catalog::find_badge(id).is_some()` and `unlocked == true` for the player inside the write transaction; return `400 Bad Request` (`"unknown badge"` or `"badge not unlocked"`) otherwise.
- Extend `PlayerBackupData` with `#[serde(default)] pub active_badge_id: Option<String>` so older `.neko.json` files stay valid.
  - `validate_backup_data`: if `Some(id)` and `catalog::find_badge(id).is_none()`, return `Err("unknown badge in backup")`.
  - `restore_signed_backup`: after inserting restored cats, accessories, and decor, compute badges for the restored player (`total_spent = 0` because `point_spends` is not stored in backups); persist `active_badge_id` only if unlocked on the restored account, otherwise store `NULL`.

### Multiplayer Rooms (`src/rooms.rs`)
- Extend `Racer`, `RacerSummary`, and `Standing` with `badge_id: Option<String>`.
- Resolve `badge_id` from SQLite alongside `(cat_id, hat_id, necklace_id)` in `resolve_human_cat_on_db` (returns `None` for guests/unauthenticated sockets and bots). Also refresh `badge_id` on `ClientMsg::UpdateProfile`.
- Both standard multiplayer races and 1v1 duels emit final results through `ServerMsg::RaceResults { standings }` (`renderResults` in `static/js/battle.js`).

### Frontend Display & Accessibility
- New `static/js/badges.js` exports `BADGES`, `getBadge(id)`, and `createBadgePill(badgeId, { showLabel = false } = {})` using safe DOM APIs (`createElement`, `textContent` — no `innerHTML`).
  - Compact pill (`showLabel: false`) renders `<span class="badge-pill badge-<id>" title="<Name> — <desc>" aria-label="<Name> badge" role="img"><icon></span>`.
  - Profile active pill (`showLabel: true`) renders icon + name (`aria-label` omitted since visible text is present).
- **Your Profile** (`static/index.html`, `static/js/stats.js`):
  - Wrap `#profile-summary-sub` in `.profile-summary-row` with `#profile-active-badge` (`hidden` when unequipped) displaying the equipped badge pill (`showLabel: true`).
  - Directly below `#profile-name-msg` (above `.profile-streak-strip`), add `.profile-badges-strip` with header `awards & badges`, count (`X / 4 unlocked`), and `#profile-badges-grid` (2×2 on desktop, 1 column on narrow screens).
  - Each badge renders as a `<button type="button" class="badge-card badge-<id>">` with explicit `color: var(--text); font: inherit;`, showing icon, name, short requirement description, formatted progress (`12 / 29`, `45,200 / 100,000`), and status (`equipped` / `equip` / `locked`). Locked badges are disabled and dimmed; clicking an unlocked badge calls `POST /api/profile/update` with `{ active_badge_id: isEquipped ? null : badge.id }` and calls `onProfileRefresh()` (surfacing any error via `#stats-error`).
- **Beside player names** (compact `createBadgePill(id)` placed immediately after the name element, before `you` / `bot` tags):
  - Leaderboard top-50 rows and pinned standing card (`static/js/leaderboard.js`).
  - Season Event Winner card (`static/js/leaderboard.js`).
  - Battle waiting-room roster (inside `.roster-name-row` next to `.roster-name`) and final standings (`static/js/battle.js`).
- **Color & contrast (WCAG AA >= 4.5:1 across all 4 themes + distinct icons/borders for color-blind safety):**
  - Light: `cat_master` `#1d4ed8` on `#dcebfa` (5.52:1), `architect` `#1f5e34` on `#dcf5e3` (6.72:1), `completionist` `#6b21a8` on `#efe3fc` (7.09:1), `big_spender` `#7c470b` on `#fef0c7` (6.70:1).
  - Dark: `cat_master` `#bfdbfe` on `#1b314d` (9.28:1), `architect` `#bbf7d0` on `#163824` (10.66:1), `completionist` `#e9d5ff` on `#321f4d` (10.72:1), `big_spender` `#fde68a` on `#423112` (10.04:1).
  - Color-blind (`html.cb-mode` / `html.dark-mode.cb-mode`): shift `architect` from green to teal (`#0d5e75` on `#dff4f8` light; `#a5f3fc` on `#133138` dark) so it stays distinct from `big_spender` amber under red-green color-vision deficiency.

---

## 3. Wardrobe Description Copy

Update `static/index.html` under **YOUR CATS & WARDROBE** from:
> Click any cat to dress it up with hats & necklaces and view its typing stats.

to:
> Dress a cat and equip it to grow with you! Every 100 tests +1% to house.

---

## 4. Battle Cat Picker Sorting & Rarity Outline/Glow

- In `buildCatCards` (`static/js/battle.js`), sort owned cats by pinning `profile.catId` first, then `compareCatsByRarity` (matching `static/js/cats.js`), for both `#cat-picker-grid` and `#wait-cat-strip`.
- Add `rarity-${cat.rarity}` to the `.cat-card` / `.cat-chip` button class list.
- Extend the `.dex-card.rarity-{rare,epic,legendary,god,event}` border/shadow/rainbow/chromatic rules in `static/styles.css` to `.cat-card` and `.cat-chip` (using `2px` border on `.cat-chip.rarity-god` / `.cat-chip.rarity-event` so compact chips don't jump in height, and setting `--god-card-bg: var(--accent-soft)` / `--event-card-bg: var(--accent-soft)` on `.selected`).

---

## 5. Two New Multiplayer Race Maps (`jungle` & `mountain`)

Standard horizontal scrolling race themes matching `beach` and `city`, each with its own public matchmaking queue and private-room host option:
- **Backend (`src/rooms.rs`):** Allow `"jungle"` and `"mountain"` in `sanitize_style` and `sanitize_multi_style`.
- **HTML (`static/index.html`):** Add `jungle` (`emerald canopy & vines`) and `mountain` (`alpine peaks & crisp snow`) buttons to `#multi-style-section` and `#host-style-row` (yielding a balanced 2×3 `.style-card-grid`).
- **Battle controller (`static/js/battle.js`):** Add `'jungle'` and `'mountain'` to `MULTI_STYLES`, to `raceWrapEl.classList.remove(...)` in `activateRaceRenderer`, and to `styleLabel` (`'JUNGLE'`, `'MOUNTAIN'`).
- **Race renderer (`static/js/race-track.js`):**
  - Allow `'jungle'` and `'mountain'` in `normalizeRaceTheme`.
  - Add pixel-art backdrops in `drawRaceBackdrop`:
    - `jungle`: deep emerald canopy sky, sunbeam shafts, distant misty green ridges, scrolling jungle trees & hanging vines, mossy forest-floor trail with subtle dirt bands; `topPad = 32`; emerald-gold trail & firefly sparks (`#d9f99d` / `#fde047`).
    - `mountain`: crisp alpine blue sky, drifting clouds, distant & mid snow-capped peaks, pine treeline, bright snow-dusted alpine trail; `topPad = 32`; icy trail & snow sparks (`#ffffff` / `#bae6fd`).
  - Add idle `rankBadgeEl` strings (`JUNGLE BATTLE`, `MOUNTAIN BATTLE`), lane highlight/divider tints, and ground shadows.
- **Miniature style previews (`static/js/training-track.js`):** Add `96×34` preview blocks for `'jungle'` and `'mountain'` in `renderStylePreview`.
- **Styles (`static/styles.css`):**
  - `.race-wrap-jungle`: dark canvas `#11301e`; `.track-badge` `#eef7f0` on `rgba(14, 34, 22, 0.88)` (15.25:1); inherits dark `.race-lane-label`.
  - `.race-wrap-mountain`: `#7fb3d5` canvas; `.track-badge` `#1c2a3a` on `rgba(244, 249, 253, 0.92)` with `#3c5068` border (13.74:1); light `.race-lane-label` (`#182433` on `rgba(244, 249, 253, 0.92)`, 14.80:1); `.race-lane-wpm` `#3c5068` (7.80:1); `.race-lane-label.is-you` matches `.race-wrap-beach` (`var(--accent)` background, `#fffaf2` text in Light, `#19130f` in Dark, `#10131a` in Dark+CB, and matching readable `.race-lane-wpm` ink in Dark / Dark+CB).

---

## 6. Verification Plan
- **Rust (`cargo test`, `cargo check --release`):**
  - `db`: migration from `user_version = 1` adds `active_badge_id` and `idx_point_spends_player`; unlock logic for all 4 badges (incl. excluding `Event` cats from `cat_master`, including `God` cat, excluding exclusive `traveler_cap` from `completionist`, `100_000` threshold on `point_spends`); `update_profile` equips unlocked, unequips with `null`, leaves unchanged when omitted, rejects unknown/locked; cache invalidation clears leaderboard and event-claims caches on badge change; `export_signed_backup` / `restore_signed_backup` round-trips unlocked badge, accepts legacy backups without `active_badge_id`, rejects unknown badge ID, and clears locked badge (e.g. `big_spender` without spend rows) on restore.
  - `rooms`: `sanitize_style` / `join_public` accept `"jungle"` and `"mountain"` in distinct public queues; `RacerSummary` and `Standing` carry resolved `badge_id` for humans and `None` for bots/guests.
- **JS (`node --test tests/*.test.mjs`, `node --check`):**
  - New `tests/badges-maps-polish.test.mjs` covering: dark-mode `.dex-card` `color` & `.cat-owned-card` `font`; badge ID parity between `src/catalog.rs` and `static/js/badges.js`; WCAG AA contrast audit for all badge pill and jungle/mountain lane-label color pairs across themes; `normalizeRaceTheme` & battle `MULTI_STYLES` / `styleLabel` / HTML picker buttons for `jungle` and `mountain`; `battle.js` active-cat-first sorting + `rarity-` class; updated wardrobe copy.
