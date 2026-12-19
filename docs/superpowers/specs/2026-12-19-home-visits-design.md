# Home Visits, Friends & Paw Mail Design

**Date:** 2026-12-19
**Branch:** `feat/home-visits` (isolated worktree at `.worktrees/feat-home-visits`, branched from `main` `abf766d`)
**Status:** Draft — awaiting user review
**Delivery constraint:** Keep all commits local on `feat/home-visits`; do not push or merge so the user can test locally first.

## Summary & Scope

Add a **Social** section between **Cats** and **Gacha** supporting:
1. **Friend discovery, requests & silent removal** — synced players only; default list of 10 most recently active players plus name search; mutual-consent requests (invite + accept, with mutual invite auto-accept); silent one-row deletion on remove/decline/cancel.
2. **Paw Mail** — inbox and sent views for messages and gift receipts left during home visits; dynamic expiry badge (e.g. `auto-delete: 3 days`); **physical hard delete** from SQLite after 3 days (72 hours).
3. **Home Visits & Gifting** — open any accepted friend's animated read-only house canvas (with their cats in their outfits plus your active cat wandering alongside), leave a note, or instantly gift strictly unowned catalog items (decor with `owned_count == 0`, wallpapers, floors, non-exclusive hats/necklaces) or Neko Points (capped at `675` pts per friend per UTC day, reusing `GACHA_COST_FIVE`).
4. **Unread badge** — numeric pill on the `social` nav tab combining pending incoming friend requests and unread unexpired Paw Mail.

### Explicit Non-Goals (YAGNI)
- Guest access to Social (guests cannot appear in discovery, send/receive requests, visit, or open Paw Mail).
- Gifting duplicate decor (`owned_count >= 1`), house tier upgrades, gacha cats, or Journey-exclusive accessories (`traveler_cap`).
- Claim-based gift escrow or expiry refunds (gifts credit immediately on send).
- Manual early deletion of Paw Mail (rows expire automatically via 3-day hard delete).
- Shareable public `/visit/{id}` SPA routes, blocking/reporting, live WebSocket push notifications, or exporting friendships/Paw Mail in `.neko.json` backups.
- Touching `PRAGMA user_version` (avoids colliding with the parallel `user_version = 2` badges spec on `main`).

---

## Architecture (Approach A)

Keep social code isolated in one new Rust module (`src/social.rs`) and one new frontend module (`static/js/social.js`), reusing existing helpers and minimizing edits to shared files:

- **Backend:**
  - [src/social.rs](../../src/social.rs): constants, Axum handlers for 9 `/api/social/*` routes, `impl Db` social queries, and Rust unit/API tests.
  - [src/db.rs](../../src/db.rs): append 2 `CREATE TABLE IF NOT EXISTS` tables and 5 indexes to `SCHEMA_SQL`; add `pub social_unread: u32` to `ProfilePayload`; promote `lock_read` and add `lock_write` as `pub(crate)`.
  - [src/profile.rs](../../src/profile.rs): promote `ApiError` and `api_err` to `pub(crate)` for reuse (already exposes `extract_session_token` and `LinkRateLimiter`).
  - [src/main.rs](../../src/main.rs): wire `mod social;`, add `social_limiter: Arc<LinkRateLimiter>` to `AppState`, mount the 9 routes, purge expired mail on startup, and spawn an hourly hard-delete sweep task.
- **Frontend:**
  - [static/js/house.js](../../static/js/house.js): export `drawFurniture`, `buildVisitActors`, and `createHouseStage(canvas, opts)` so both `createHouseController` (own house + edit/snapshot) and `social.js` (read-only visit canvas) share one renderer with zero duplication.
  - [static/js/social.js](../../static/js/social.js): guest gate, `friends` & `paw mail` subtabs, inline `#social-visit-view` (matching `cats.js` grid/detail swap so `social` remains highlighted in the topbar), and exported `formatMailExpiry` helper.
  - [static/index.html](../../static/index.html): add `social` nav pill + `#nav-social-badge` between `cats` and `gacha`; update `#landing-tip-house` copy (`"visit friends' houses."`); add `#social-root`.
  - [static/js/app.js](../../static/js/app.js): instantiate `createSocialController`, wire `switchNav('social')`, sync `social.setData`, and update `#nav-social-badge` on profile refresh and `onUnreadChange`.
  - [static/styles.css](../../static/styles.css): minimal layout/badge/mail/visit rules reusing existing CSS variables, with explicit `html.dark-mode` and `html.cb-mode` contrast overrides (WCAG AA ≥ 4.5:1).

---

## Constants (`src/social.rs`)

| Constant | Value | Purpose |
| --- | --- | --- |
| `PAW_MAIL_TTL_SECS` | `3 * 86_400` (`259_200`) | 3-day retention before hard delete |
| `PAW_MAIL_SWEEP_SECS` | `3_600` | Hourly background purge interval |
| `GIFT_POINTS_DAILY_LIMIT` | `catalog::GACHA_COST_FIVE` (`675`) | Max points gifted per `(sender, recipient)` per UTC day |
| `GIFT_MIN_RUNS` | `5` | Minimum `total_runs` required to send a gift |
| `MAX_MAIL_MESSAGE_CHARS` | `240` | Max Unicode scalar chars for a Paw Mail note |
| `MAX_OUTGOING_PENDING` | `50` | Max open outgoing friend requests per player |
| `DISCOVER_DEFAULT_LIMIT` | `10` | Default players shown when search is empty |
| `DISCOVER_SEARCH_LIMIT` | `20` | Max players returned for a search query |
| `MAIL_LIST_LIMIT` | `100` | Max rows returned for inbox or sent |
| `SOCIAL_RATE_WINDOW` | `Duration::from_secs(60)` | Per-player write rate-limit window |
| `SOCIAL_RATE_MAX_HITS` | `30` | Max friend-request + visit-send writes per window |

---

## Data Model & Expiry (`src/db.rs`)

Added directly to `SCHEMA_SQL` with `CREATE TABLE IF NOT EXISTS` (no `PRAGMA user_version` change):

```sql
CREATE TABLE IF NOT EXISTS friendships (
    player_a     TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    player_b     TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    requester_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    status       TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
    created_at   INTEGER NOT NULL,
    updated_at   INTEGER NOT NULL,
    PRIMARY KEY (player_a, player_b),
    CHECK (player_a < player_b),
    CHECK (requester_id IN (player_a, player_b))
);

CREATE INDEX IF NOT EXISTS idx_friendships_b
    ON friendships (player_b, status);

CREATE TABLE IF NOT EXISTS paw_mail (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id    TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    recipient_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    gift_kind    TEXT CHECK (gift_kind IN ('item', 'wall', 'floor', 'accessory', 'points')),
    gift_id      TEXT,
    gift_points  INTEGER NOT NULL DEFAULT 0 CHECK (gift_points >= 0),
    message      TEXT NOT NULL DEFAULT '',
    read_at      INTEGER,
    created_at   INTEGER NOT NULL,
    expires_at   INTEGER NOT NULL,
    CHECK (gift_kind IS NOT NULL OR length(message) > 0)
);

CREATE INDEX IF NOT EXISTS idx_paw_mail_recipient
    ON paw_mail (recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_paw_mail_sender
    ON paw_mail (sender_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_paw_mail_expires
    ON paw_mail (expires_at);

CREATE INDEX IF NOT EXISTS idx_players_synced_active
    ON players (last_daily_date DESC, created_at DESC)
    WHERE sync_hash IS NOT NULL;
```

### Invariants
- **Canonical friendship pair:** `canonical_pair(u, v)` orders `(min, max)` so `CHECK (player_a < player_b)` blocks self-friending and reversed duplicates at the database level.
- **Mutual request auto-accept:** If `A` calls `/friends/request` for `B` while `(A, B)` is already `pending` with `requester_id = B`, the row transitions to `accepted` (`updated_at = now`).
- **Silent removal:** Unfriending, declining, and canceling all delete the single `friendships` row with no notification written. Existing `paw_mail` between the two players remains until its 3-day `expires_at` (so removal stays silent and unfriend → re-friend cannot reset the daily 675-pt cap).
- **Hard delete (no soft delete):** `Db::purge_expired_mail(&self, now: i64) -> usize` runs `DELETE FROM paw_mail WHERE expires_at <= ?1`. Because `inbox` and `sent` read the same row, hard deletion removes it from both sides immediately. It executes:
  1. Once in `main()` right after `Db::open`.
  2. Hourly via a `tokio::spawn` background task in `main()` (marked with a `ponytail:` comment noting single-process scope).
  3. Inside the write transaction of `POST /api/social/visit/{player_id}/send` and before listing in `GET /api/social/mail` (guarded by a fast `EXISTS (SELECT 1 FROM paw_mail WHERE expires_at <= ?1 LIMIT 1)` on `lock_read()`; the read guard **must** be dropped before calling `purge_expired_mail` because in-memory test DBs share one `Mutex<Connection>` for `lock_read` and `lock_write`).
- **Daily points gift cap:** Computed inside the `IMMEDIATE` write transaction of `send` as `SUM(gift_points)` from `paw_mail` where `sender_id = ?1 AND recipient_id = ?2 AND gift_kind = 'points' AND created_at >= day_start_secs` (`day_start_secs = now.div_euclid(86_400) * 86_400`). Since `paw_mail` survives 72h (> 24h) and cannot be deleted early or cleared by unfriending, no separate ledger table is needed (marked with a `ponytail:` comment noting to add a ledger table if manual early mail deletion is ever added).
- **`point_spends` leaderboard integrity:** Item, wall, floor, and accessory gifts insert `(sender_id, cost, 'gift', now)` into `point_spends` because points leave the economy. Point gifts do **not** insert into `point_spends`, preventing two friends from passing 675 pts back and forth to farm "points spent" or the upcoming `big_spender` badge.
- **`ProfilePayload.social_unread`:** `0` for guests/unsynced profiles. For synced profiles, computed on `lock_read()` as:
  - count of `friendships` where `(player_a = me OR player_b = me) AND status = 'pending' AND requester_id != me`, plus
  - count of `paw_mail` where `recipient_id = me AND read_at IS NULL AND expires_at > now`.
- **Backups:** `restore_signed_backup` keeps existing `players` rows intact (`RestoreMode::Relinked`), so friendships and unexpired mail are preserved.

---

## HTTP API (`src/social.rs`)

Every route sets `Cache-Control: private, no-store` and authenticates via `require_synced_player(db, headers)`:
- Uses `profile::extract_session_token` + `db.resolve_session` (never calls `ensure_player`, so zero guest rows are minted).
- Missing/invalid session → `401` (`"sign in with a sync code to use Social"`).
- Valid session with `sync_hash IS NULL` → `403` (`"generate a sync code in Profile to unlock Social"`).
- Never exposes any other player's `sync_code`, `sync_hash`, `points`, or `streak`.
- `social_limiter` (`LinkRateLimiter::with_limits(60s, 30)`) is keyed by authenticated `player_id` on `POST /api/social/friends/request` and `POST /api/social/visit/{player_id}/send` (returning `429` `"slow down — try again in a moment"`).

### Shared DTOs
- `SocialPlayer`: `{ player_id, tag, nickname, active_cat_id, hat_id, necklace_id, best_wpm, relation }` (`tag` = first 4 ASCII chars of `player_id`; `relation` ∈ `"none" | "friend" | "incoming" | "outgoing"`).
- `VisitCat`: `{ cat_id, hat_id, necklace_id }`.
- `PawMailItem`: `{ id, other_player_id, other_tag, other_nickname, other_cat_id, other_hat_id, other_necklace_id, gift_kind, gift_id, gift_points, message, read_at, created_at, expires_at, is_friend }`.

### Endpoints

| Method & Path | Auth / Limit | Behavior & Key Status Codes |
| --- | --- | --- |
| `GET /api/social/overview` | Synced (read-only) | Returns `{ friends, incoming, outgoing, unread_mail, social_unread }`. `friends` sorted by `nickname COLLATE NOCASE ASC`; `incoming`/`outgoing` by `created_at DESC`. |
| `GET /api/social/players?q=` | Synced (read-only) | Empty/whitespace `q`: synced players `id != me` excluding `accepted` friends, ordered by `last_daily_date DESC, created_at DESC, id ASC` (SQLite sorts `NULL` last in `DESC`), `LIMIT 10`. Non-empty `q` (trimmed, max 32 chars, `\`, `%`, `_` escaped with `ESCAPE '\'`): `LOWER(nickname) LIKE LOWER('%' || ? || '%')`, **includes** accepted friends (`relation: "friend"`), ordered by prefix match first then `last_daily_date DESC, created_at DESC, id ASC`, `LIMIT 20`. |
| `POST /api/social/friends/request` | Synced + rate limit | Body `{ player_id }`. Self → `400`. Missing or unsynced target → `404` (`"player not found"`). Already `accepted` → `409` (`"already friends"`). Outgoing `pending` already exists → idempotent `200 { status: "pending" }`. Incoming `pending` from target exists → `UPDATE` to `accepted`, `200 { status: "accepted" }`. If caller has `>= 50` outgoing pending → `400` (`"too many pending friend requests"`). Otherwise inserts `pending`, `200 { status: "pending" }`. |
| `POST /api/social/friends/accept` | Synced | Body `{ player_id }`. `UPDATE friendships SET status = 'accepted', updated_at = ?` where `status = 'pending' AND requester_id = target`. 0 rows → `404` (`"friend request not found"`). Returns `200 { status: "accepted" }`. |
| `POST /api/social/friends/remove` | Synced | Body `{ player_id }`. Deletes the canonical row regardless of status (handles unfriend, decline, cancel). Idempotent `200 { ok: true }`. Leaves `paw_mail` untouched. |
| `GET /api/social/visit/{player_id}` | Synced (read-only) | Requires `accepted` friendship (`403` `"you can only visit accepted friends"`). Returns `friend`, `house_tier`, `wall_theme`, `floor_theme`, `placements`, `cats` (`in_house = 1` only), `unowned_decor` (`DECOR_ITEMS` with `cost > 0` and `owned_count == 0`), `unowned_walls` (`WALL_THEMES` with `cost > 0` and not owned), `unowned_floors` (`FLOOR_THEMES` with `cost > 0` and not owned), `unowned_accessories` (`ACCESSORIES` with `!exclusive` and not owned), `points_gifted_today`, `points_daily_limit` (`675`), `points_remaining_today`, `can_gift` (`sender.total_runs >= 5`), `sender_runs`, `gift_min_runs` (`5`). |
| `POST /api/social/visit/{player_id}/send` | Synced + rate limit | Body `{ gift_kind?, gift_id?, gift_points?, message? }`. Sanitizes `message` (turns `\r`/`\n`/`\t` into `' '`, drops other control chars, trims, caps at 240 chars). Validates shape: `None` requires non-empty message, `gift_id: None`, `gift_points == 0`; item kinds require `gift_id: Some`, `gift_points == 0`; `"points"` requires `gift_id: None`, `1..=675`. In one `IMMEDIATE` tx: purge expired mail; confirm `accepted` friendship (`403`); if gifting confirm `sender.total_runs >= 5` (`403`); validate catalog item / unowned (`409` `"friend already owns this item"`) or daily point cap (`400`); check `sender.points >= cost` (`400` `"not enough Neko Points"`); use `checked_add` when crediting recipient points (`400` on overflow); debit sender & credit recipient; log `point_spends` with `reason = 'gift'` for item kinds only; insert `paw_mail` (`expires_at = now + 259_200`). Returns `{ mail_id, sender_points, points_gifted_today, points_remaining_today, expires_at }`. |
| `GET /api/social/mail?box=inbox\|sent` | Synced (read, lazy purge) | `box` is `"sent"` iff `box == "sent"`, otherwise `"inbox"`. Checks read-conn `EXISTS` for `expires_at <= now`, drops read guard, calls `purge_expired_mail(now)` only if true, then returns `{ now, box, items, unread_mail }` (`LIMIT 100`, `ORDER BY created_at DESC, id DESC`). |
| `POST /api/social/mail/read` | Synced | `UPDATE paw_mail SET read_at = ?1 WHERE recipient_id = ?2 AND read_at IS NULL AND expires_at > ?1`. Returns `{ unread_mail: 0, social_unread }`. |

---

## Frontend Design

All dynamic text (nicknames, tags, messages, gift names) uses `document.createElement` and `textContent` — zero `innerHTML`.

### Navigation (`static/index.html`, `static/js/app.js`)
- Place `<button type="button" class="mode-pill" data-nav="social" aria-pressed="false">social<span id="nav-social-badge" class="nav-badge" hidden></span></button>` between `cats` and `gacha`.
- `updateSocialBadge(count)` shows `count > 99 ? '99+' : String(count)` and sets `hidden = count <= 0 || !profileData?.is_synced`. Called from `applyProfileEverywhere` and `social`'s `onUnreadChange`.
- `switchNav('social')` hides all other views and calls `social.show()`; switching away calls `social.hide()` (stopping the visit stage animation loop and clearing any pending debounce/confirm timers).
- Update `#landing-tip-house` text from `"visit friends' houses soon."` to `"visit friends' houses."`.

### Guest Gate & Hub (`static/js/social.js`)
- When `!profile?.is_synced`, show `#social-guest-gate` (with an `open profile sync` button invoking `onOpenSync()` to switch to `stats` and focus `#stats-gen-sync`) and make zero `/api/social/*` calls.
- When synced, show `#social-hub-view` with two subtabs: `friends` (default) and `paw mail` (label updates to `paw mail (N)` while `unread_mail > 0`).
- **Friends subtab:**
  - *Incoming requests* (hidden when empty): cat preview, `nickname`, `#tag`, best WPM, `accept`, `decline`.
  - *Your friends*: header count, rows with `visit` and inline two-click `remove` → `confirm?` (resets after 4s; no `window.confirm`).
  - *Outgoing requests* (hidden when empty): compact rows with `pending` label and `cancel`.
  - *Find players*: debounced (`200ms`) search input (with clear button when non-empty) and results list (10 default / up to 20 matching). Uses a monotonic `searchSeq` counter to discard stale responses (same pattern for `overviewSeq`, `mailSeq`, and `visitSeq`). Each row shows its relation action (`add friend`, `pending` + `cancel`, `accept`, or `visit`).
- **Paw Mail subtab:**
  - `inbox` / `sent` toggle pills.
  - Cards show other player's cat preview, `nickname #tag`, relative sent timestamp, expiry pill from exported `formatMailExpiry(expiresAt, nowSecs)`:
    - `rem = Math.max(0, expiresAt - nowSecs)`
    - `rem >= 86_400` → `const d = Math.ceil(rem / 86_400); "auto-delete: " + d + (d === 1 ? " day" : " days")`
    - `rem >= 3_600` → `"auto-delete: " + Math.floor(rem / 3_600) + "h"`
    - else → `"auto-delete: <1h"`
  - Gift badge when `gift_kind` is present (resolved from `catalogData` for item/wall/floor/accessory names, or `★ X pts` for points) plus optional message body.
  - Unread inbox cards received in the current fetch get `.is-unread`; immediately after rendering `box === 'inbox'` with `unread_mail > 0`, fire `POST /api/social/mail/read` and update the badge (viewing `sent` does not mark inbox read).
  - Inbox cards include a `visit` button only when `item.is_friend` is true.

### Shared House Stage (`static/js/house.js`) & Visit View (`static/js/social.js`)
- Export `drawFurniture`, `buildVisitActors(friendCats, visitorCat)`, and `createHouseStage(canvas, { drawOverlay, onClick })` from `static/js/house.js`.
  - `buildVisitActors` maps each friend `in_house` cat to `{ key: "host:" + c.cat_id, catId: c.cat_id, outfit: { hat_id: c.hat_id || null, necklace_id: c.necklace_id || null }, isVisitor: false }` and, when `visitorCat` is provided, appends `{ key: "visitor:" + visitorCat.cat_id, catId: visitorCat.cat_id, outfit: { hat_id: visitorCat.hat_id || null, necklace_id: visitorCat.necklace_id || null }, isVisitor: true }`. Keying by `key` lets duplicate cats (e.g. two Mochis) coexist without colliding, and explicit `outfit` objects bypass global `outfitMap` in `cat-sprites.js`.
  - `createHouseStage` preserves actors by `key`, draws backdrop/tier flourishes/placements/Y-sorted cats/nap `zZz`/click-to-pet hearts, draws a tiny accent chevron (`#d97736` with dark outline) above `isVisitor` cats so the player can spot theirs, handles `visibilitychange`, and exposes `{ setScene, start, stop, renderFrame, getActors, addHearts, canvasCoords, hitTestGrid }`.
  - `createHouseController` reuses `createHouseStage` for its canvas while retaining decorate mode, grid overlays, shop, and 4× PNG snapshot export unchanged.
- Clicking `visit` hides `#social-hub-view` and shows `#social-visit-view`:
  - Header: `← back to friends`, friend cat preview, `{nickname}'s {tierName}`, `#tag · X cats`.
  - Animated read-only `<canvas id="visit-house-canvas" class="house-canvas">` inside `.house-stage-wrap.track-wrap`.
  - **Leave a Note** card (independent of gifting, available to all synced friends): input/textarea (`maxlength="240"`), live `0 / 240` counter, `send note` button, caption `Sent to Paw Mail · auto-delete: 3 days`.
  - **Send a Gift** card:
    - Shows locked notice (`Complete N more typing test(s) to unlock gifting — you can still leave a note above!`) when `!can_gift`, disabling send buttons.
    - Category pills: `decor`, `walls`, `floors`, `accessories`, `points`.
    - For catalog categories, renders unowned items in `.shop-grid` using `<button type="button" class="shop-card ...">` (`color: var(--text); font: inherit;`), `drawFurniture` for decor, theme color swatches for walls/floors, and `renderAccessoryPreview` for hats/necklaces. Empty categories display `Already owns all {category}!`.
    - Selecting a card reveals/updates a compact `.visit-gift-bar` with the chosen item name, price, optional `240`-char gift note input, `cancel`, and `send gift (X pts)` button (disabled while sending, when `!can_gift`, or when `profile.points < cost`).
    - For `points`, shows `Remaining today: {rem} / 675 pts (resets 00:00 UTC)`, quick preset chips (`150`, `300`, `675` clamped to `Math.min(rem, profile.points)`), `<input type="number" min="1" max="{rem}">`, optional `240`-char note, and `send points` button.
    - On `403` (removed mid-visit), exit back to `#social-hub-view`, display the inline error banner, and refresh overview and discovery. On `409` (already owned) or `200`, refresh `onProfileRefresh()` (updates topbar points) and reload the visit payload (removing the gifted item and updating remaining daily points), showing an inline confirmation banner on success.

### Theming & Contrast (`static/styles.css`)
- Reuse existing CSS variables and components.
- Give `.nav-badge`, `.mail-card.is-unread`, `.mail-expiry-pill`, `.mail-gift-badge`, and `.social-tag` explicit Light, `html.dark-mode`, `html.cb-mode`, and `html.dark-mode.cb-mode` colors meeting WCAG AA (≥ 4.5:1), and set `color: var(--text); font: inherit;` on interactive `.shop-card` buttons.
- Stack rows cleanly below `640px` width.

---

## Testing & Verification Plan

1. **Rust tests (`src/social.rs`, using `Db::open_in_memory()` + `tower::ServiceExt`):**
   - `401` unauthenticated and `403` unsynced guest on social endpoints; zero guest rows created.
   - `GET /api/profile` reports `social_unread = 0` for guests/unsynced and exact count (incoming + unread unexpired mail) for synced players.
   - Discovery default-10 ordering (excludes self, guests, accepted friends; `NULL` `last_daily_date` last) and search (case-insensitive, `%`/`_`/`\` escaping, prefix-first, includes accepted friends, `LIMIT 20`).
   - Friend lifecycle: request, self `400`, guest/missing `404`, idempotent resend, already-friends `409`, mutual auto-accept, outgoing pending cap (`50`), accept, decline/cancel, silent remove (both sides return to `none`; existing mail stays until expiry).
   - Visit endpoint: `403` for non-friend/pending; returns only `in_house` cats and strictly unowned paid catalog items (excludes owned decor, starter walls/floors, and `traveler_cap`).
   - Gifting & messaging: `< 5` runs blocks gifts (`403`) while note-only succeeds; item/wall/floor/accessory instant credit + `point_spends` logged + `409` duplicate + `400` insufficient points; points gift instant credit + `1..=675` validation + cumulative 675/UTC-day cap + next-UTC-day reset + unfriend/re-friend does not reset cap + excluded from `point_spends`; rate limit `429` after 30 writes in 60s.
   - Paw Mail: inbox/sent symmetry, control-char stripping & 240-char truncation, empty-without-gift `400`, `/mail/read` clears unread, and **physical hard delete** verified via `SELECT COUNT(*) FROM paw_mail` once `expires_at <= now`.
2. **Node tests (`tests/social.test.mjs`):**
   - `formatMailExpiry` boundary cases (`72h`, `25h`, `24h`, `23h59m`, `1h`, `59m`, `0`).
   - `buildVisitActors` keys duplicate host/visitor cats distinctly and preserves explicit `null` outfits.
   - `static/index.html` places `social` between `cats` and `gacha` and contains required `#social-root` / `#nav-social-badge` anchors.
   - `static/styles.css` has balanced braces and dark-mode / CB overrides for the new social classes.
3. **Full local verification** (inside `.worktrees/feat-home-visits`):
   - `CARGO_TARGET_DIR=/Users/keithwong/Repos/neko-type/target cargo test`
   - `node --test tests/*.test.mjs`
   - Leave all work committed locally on `feat/home-visits` with no push or merge.
