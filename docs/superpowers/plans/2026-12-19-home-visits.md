# Home Visits, Friends & Paw Mail Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a synced-only Social section (between Cats and Gacha) with friend discovery/requests/silent removal, 3-day hard-deleting Paw Mail, an unread nav badge, and animated read-only Home Visits supporting notes and instant gifting of unowned items or capped Neko Points.

**Architecture:** Isolate backend handlers, `impl Db` social queries, and Rust tests in one new file (`src/social.rs`), keeping edits to `src/db.rs` (`CREATE TABLE IF NOT EXISTS` only, no `user_version` bump), `src/profile.rs`, and `src/main.rs` minimal. On the frontend, extract `drawFurniture`, `buildVisitActors`, and `createHouseStage` from `static/js/house.js` and add `static/js/social.js` so visiting toggles inline inside `#social-root` while keeping `social` highlighted in the topbar.

**Tech Stack:** Rust (`axum` 0.8, `rusqlite` 0.32 bundled WAL SQLite, `tokio`, `serde`/`serde_json`), vanilla ES modules, HTML5 Canvas 2D, CSS custom properties, `cargo test` (`tower::ServiceExt`), `node --test`.

**Spec:** [docs/superpowers/specs/2026-12-19-home-visits-design.md](../specs/2026-12-19-home-visits-design.md)

## Global Constraints

- Work strictly inside the isolated worktree `.worktrees/feat-home-visits` on branch `feat/home-visits`; **do not push or merge** (user will test locally first).
- Zero new Cargo or npm dependencies; follow **ponytail** (`full`) — reuse existing helpers (`extract_session_token`, `LinkRateLimiter`, `GACHA_COST_FIVE`, `drawCat` `outfit` override, `renderAccessoryPreview`, `drawFurniture`).
- Do **not** bump `PRAGMA user_version` in `src/db.rs` (avoids colliding with the parallel `user_version = 2` badges spec).
- Synced players only (`sync_hash IS NOT NULL`); never call `ensure_player` on any `/api/social/*` route (guests never get created or served).
- Every `/api/social/*` response includes `Cache-Control: private, no-store`.
- All Paw Mail deletion is a **physical hard delete** (`DELETE FROM paw_mail WHERE expires_at <= ?1`); `PAW_MAIL_TTL_SECS = 3 * 86_400`.
- Daily point gift cap is `GIFT_POINTS_DAILY_LIMIT = catalog::GACHA_COST_FIVE` (`675`) per `(sender_id, recipient_id)` per UTC day; gifting requires `total_runs >= 5` (`GIFT_MIN_RUNS = 5`).
- Zero `innerHTML` in `static/js/social.js` (use `document.createElement` + `textContent`).
- Interactive `.shop-card` buttons and new social badges/pills must meet WCAG AA (≥ 4.5:1) across Light, `html.dark-mode`, `html.cb-mode`, and `html.dark-mode.cb-mode`.
- Share `CARGO_TARGET_DIR=/Users/keithwong/Repos/neko-type/target` when invoking `cargo` from the worktree.

## Review Focus

- **In-memory SQLite deadlock on lazy mail purge:** When `read_conn` is `None`, `lock_read()` returns `self.conn`; `list_paw_mail_at` must drop the read `MutexGuard` before calling `purge_expired_mail` (pinned in Task 2: `social_mail_sanitizes_marks_read_and_hard_deletes_after_3_days`).
- **UTF-8 multi-byte chars & SQLite `LIKE` wildcards:** Truncating messages at 240 chars must use `.chars().take(240)` (not byte slicing), and search queries containing `%`, `_`, or `\` must match literally via `ESCAPE '\'` (pinned in Task 1 & Task 2).
- **Malformed gift payloads & mid-visit race/unfriend:** `gift_kind: "points"` with `gift_id`, empty/whitespace-only note with no gift, `gift_points` outside `1..=675`, gifting an already-owned item (`409`), or sending after silent removal (`403`) must return clean 4xx without debiting sender points (pinned in Task 2).
- **Unfriend → re-friend cap bypass & `point_spends` ping-pong:** Unfriending after sending 500 pts and re-friending the same UTC day must leave 175 pts remaining; point gifts must never write `point_spends` (pinned in Task 2).
- **Duplicate cat species & outfit leakage during Home Visit:** Visiting a friend who also owns `mochi` with a different hat must render two distinct actors keyed `host:mochi` and `visitor:mochi` with explicit `{ hat_id, necklace_id }` objects so global `outfitMap` never leaks (pinned in Task 3).

---

## File Structure

| File | Action | Responsibility |
| --- | --- | --- |
| `src/db.rs` | Modify | Add `friendships` & `paw_mail` tables + 5 indexes to `SCHEMA_SQL`; add `social_unread: u32` to `ProfilePayload`; expose `pub(crate)` `lock_read` and `lock_write`. |
| `src/profile.rs` | Modify | Promote `ApiError` and `api_err` to `pub(crate)`. |
| `src/social.rs` | Create | Constants, DTOs, `impl Db` social/visit/mail queries, 9 Axum handlers, and Rust unit/API tests. |
| `src/main.rs` | Modify | Declare `mod social;`, add `social_limiter: Arc<LinkRateLimiter>` to `AppState` + `FromRef`, mount 9 `/api/social/*` routes, purge expired mail on startup + hourly background task. |
| `static/js/house.js` | Modify | Export `drawFurniture`, `buildVisitActors`, and `createHouseStage`; delegate `createHouseController` canvas rendering to `createHouseStage`. |
| `static/js/social.js` | Create | Export `formatMailExpiry` and `createSocialController` (guest gate, friends/requests/discover, Paw Mail inbox/sent, inline Home Visit & gifting). |
| `static/index.html` | Modify | Add `social` nav pill + `#nav-social-badge` between `cats` and `gacha`, update `#landing-tip-house` copy, add `#social-root`. |
| `static/js/app.js` | Modify | Wire `createSocialController`, `updateSocialBadge`, `applyProfileEverywhere`, `refreshCatalog`, and `switchNav('social')`. |
| `static/styles.css` | Modify | Add `.nav-badge`, `.social-*`, `.mail-*`, and `.visit-*` rules with Light/Dark/CB/Dark+CB contrast overrides and mobile stacking. |
| `tests/social.test.mjs` | Create | Node tests for `buildVisitActors`, `createHouseStage`, `formatMailExpiry`, `index.html` anchors/order, `styles.css` braces/dark/CB overrides, and zero `innerHTML`. |

---

### Task 1: Schema, Unread Count & Friends/Discovery/Auth Backend

**Files:**
- Modify: `src/db.rs:256-281`, `src/db.rs:530-567`, `src/db.rs:670-677`, `src/db.rs:718-725`, `src/db.rs:1025-1049`
- Modify: `src/profile.rs:146-154`
- Create: `src/social.rs`
- Modify: `src/main.rs:1-72`, `src/main.rs:203-292`

**Interfaces:**
- Consumes: `crate::db::{Db, Placement, unix_secs_now, utc_days_now}`, `crate::profile::{extract_session_token, LinkRateLimiter}`, `crate::catalog`.
- Produces:
  - `Db::lock_read(&self) -> MutexGuard<'_, Connection>` (`pub(crate)`)
  - `Db::lock_write(&self) -> MutexGuard<'_, Connection>` (`pub(crate)`)
  - `ProfilePayload.social_unread: u32`
  - `profile::ApiError`, `profile::api_err` (`pub(crate)`)
  - `social::count_social_unread_on_conn(conn: &Connection, player_id: &str, now: i64) -> u32`
  - `Db::purge_expired_mail(&self, now: i64) -> usize`
  - `social::SOCIAL_RATE_WINDOW`, `social::SOCIAL_RATE_MAX_HITS`, `social::PAW_MAIL_TTL_SECS`, `social::PAW_MAIL_SWEEP_SECS`, `social::GIFT_POINTS_DAILY_LIMIT`, `social::GIFT_MIN_RUNS`
  - `social::get_overview`, `social::get_players`, `social::post_friend_request`, `social::post_friend_accept`, `social::post_friend_remove`

- [ ] **Step 1: Add schema tables, `pub(crate)` lock helpers, `social_unread`, and `ApiError` visibility; write stub `src/social.rs` with failing tests**

Update `src/db.rs` (`SCHEMA_SQL` with `friendships`, `paw_mail`, and the 5 indexes from the spec; `lock_read`/`lock_write`; `social_unread` on `ProfilePayload` calling `crate::social::count_social_unread_on_conn` when `row.has_sync` else `0`). Update `src/profile.rs` (`pub(crate)` on `ApiError`, `api_err`). Wire `mod social;`, `social_limiter: Arc<LinkRateLimiter>` (`with_limits(SOCIAL_RATE_WINDOW, SOCIAL_RATE_MAX_HITS)`), startup + hourly `purge_expired_mail`, and the 5 routes in `src/main.rs`. Create `src/social.rs` with `todo!()` bodies and these tests:
- `social_auth_blocks_guests_without_creating_rows`: unauth `GET /api/social/overview` → `401`, guest session → `403`, `SELECT COUNT(*) FROM players` stays `1`, `GET /api/profile` has `social_unread == 0`, `Cache-Control` contains `no-store`.
- `social_discover_orders_active_and_escapes_search`: 12 synced players + 1 guest + 1 accepted friend + 1 with `NULL` `last_daily_date` + 1 named `100%_cat\x`; empty `q` returns 10 excluding self/guest/friend with `NULL` last; `q=%_` matches `100%_cat\x` only; `q` matching accepted friend returns it with `relation == "friend"`.
- `social_friend_request_lifecycle_auto_accept_cap_and_silent_remove`: self → `400`; guest/missing → `404`; send → `pending`; resend → `pending`; mutual invite from B → `accepted`; already friends → `409`; accept checks `requester_id == target` (`404` otherwise); `remove` silently removes for both sides and is idempotent; outgoing cap of `50` rejects the 51st with `400`; `GET /api/profile` reflects `social_unread == 1` while incoming request is pending and `0` after accept/remove.

- [ ] **Step 2: Run the 3 tests to verify RED**

Run: `CARGO_TARGET_DIR=/Users/keithwong/Repos/neko-type/target cargo test social::tests`
Expected: FAIL (panics on `not yet implemented`).

- [ ] **Step 3: Implement auth, overview, discovery, friend lifecycle, and `purge_expired_mail` in `src/social.rs`**

Implement per spec: `canonical_pair`, `player_tag` (`.chars().take(4)`), `escape_like`, `require_synced_player` (never calls `ensure_player`), `no_store_json`, `count_social_unread_on_conn`, `Db::purge_expired_mail`, `Db::get_social_overview`, `Db::list_social_players`, `Db::request_friend`, `Db::accept_friend`, `Db::remove_friend`, and the 5 Axum handlers. Mark the hourly sweep in `src/main.rs` with a `ponytail:` comment.

- [ ] **Step 4: Run Rust tests to verify GREEN**

Run: `CARGO_TARGET_DIR=/Users/keithwong/Repos/neko-type/target cargo test social::tests`
Expected: PASS (3 passed, 0 failed).

- [ ] **Step 5: Commit**

```bash
git add src/db.rs src/profile.rs src/social.rs src/main.rs
git commit -m "feat(social): add schema, auth gating, discovery, and friend request routes"
```

---

### Task 2: Home Visit, Gifting, Paw Mail & Hard-Delete Backend

**Files:**
- Modify: `src/social.rs`
- Modify: `src/main.rs:240-255`

**Interfaces:**
- Consumes: Task 1 helpers (`require_synced_player`, `no_store_json`, `canonical_pair`, `player_tag`, `count_social_unread_on_conn`, `Db::purge_expired_mail`, `social_limiter`).
- Produces:
  - `Db::get_visit_house_at(&self, viewer_id: &str, friend_id: &str, now: i64) -> Result<VisitPayload, (StatusCode, &'static str)>`
  - `Db::send_visit_mail_at(&self, sender_id: &str, friend_id: &str, req: &SendMailRequest, now: i64) -> Result<SendMailResponse, (StatusCode, &'static str)>`
  - `Db::list_paw_mail_at(&self, player_id: &str, is_sent: bool, now: i64) -> Result<MailListResponse, (StatusCode, &'static str)>`
  - `Db::mark_paw_mail_read_at(&self, player_id: &str, now: i64) -> Result<u32, &'static str>`
  - Axum handlers: `social::get_visit`, `social::post_visit_send`, `social::get_mail`, `social::post_mail_read`

- [ ] **Step 1: Mount the 4 routes with stub handlers and write failing tests in `src/social.rs`**

Mount `/api/social/visit/{player_id}`, `/api/social/visit/{player_id}/send`, `/api/social/mail`, and `/api/social/mail/read` in `src/main.rs`. Add these 4 tests in `src/social.rs`:
- `social_visit_requires_friendship_and_filters_unowned_items`: non-friend & pending → `403`; accepted friend returns only `in_house` cats with `hat_id`/`necklace_id`, excludes `cushion`/`bowl` (`owned_count >= 1`), `cream`/`oak` (`cost == 0`), and `traveler_cap` (`exclusive == true`), and includes unowned paid decor/walls/floors/accessories plus `points_daily_limit == 675`, `gift_min_runs == 5`.
- `social_gifting_enforces_runs_inventory_daily_cap_and_point_spends`: sender with 4 runs gets `403` on gift but `200` on note-only; at 5 runs, gifting `item` (`plant`), `wall` (`matcha`), `floor` (`tatami`), and `accessory` (`beanie`) debits sender, credits friend immediately, logs `point_spends` with `reason = 'gift'`, and rejects duplicate with `409`; gifting `500` pts debits sender, credits friend, does **not** log `point_spends`, leaves `175` remaining; gifting `200` more → `400`; unfriend + re-friend same UTC day still rejects `200` (`400`) and allows `175`; next UTC day resets remaining to `675`; insufficient points → `400` with unchanged balances.
- `social_mail_sanitizes_marks_read_and_hard_deletes_after_3_days`: message with `\n\t\x07` and 300 multi-byte `猫` chars is stripped/flattened and truncated to 240 chars; `inbox` and `sent` both return it with `expires_at == created_at + 259_200`; `social_unread == 1` before read; `list_paw_mail_at(..., true, ...)` (sent) leaves inbox unread; `mark_paw_mail_read_at` clears unread to `0`; at `created_at + 259_200`, `list_paw_mail_at` drops read lock, purges without deadlocking on in-memory DB, returns 0 items for both inbox & sent, and `SELECT COUNT(*) FROM paw_mail` equals `0` (hard delete, not soft delete); unfriending before expiry leaves mail readable with `is_friend == false`.
- `social_write_endpoints_rate_limit_and_validate_payloads`: rejects empty/whitespace note without gift (`400`), `gift_kind: "points"` with `gift_id` (`400`), `gift_points: 0` or `676` (`400`), `gift_kind: "accessory"` with `traveler_cap` (`400`), `gift_kind: "bogus"` (`400`), and send after silent unfriend (`403`); sending 31 requests in 60s returns `429` on the 31st.

- [ ] **Step 2: Run the 4 new tests to verify RED**

Run: `CARGO_TARGET_DIR=/Users/keithwong/Repos/neko-type/target cargo test social::tests`
Expected: FAIL (new 4 tests panic on `not yet implemented`).

- [ ] **Step 3: Implement visit, send, mail list, and mark-read in `src/social.rs`**

Implement `sanitize_mail_message` and the 4 `Db` methods + 4 Axum handlers per spec. Add a `ponytail:` comment noting the `paw_mail`-based daily cap requires a dedicated ledger table if manual early mail deletion is ever added.

- [ ] **Step 4: Run tests to verify GREEN**

Run: `CARGO_TARGET_DIR=/Users/keithwong/Repos/neko-type/target cargo test social::tests`
Expected: PASS (7 passed, 0 failed).

- [ ] **Step 5: Commit**

```bash
git add src/social.rs src/main.rs
git commit -m "feat(social): add home visits, gifting, Paw Mail, and 3-day hard delete"
```

---

### Task 3: Shared House Canvas Stage (`static/js/house.js`)

**Files:**
- Modify: `static/js/house.js:14`, `static/js/house.js:177-686`, `static/js/house.js:976-1002`
- Create: `tests/social.test.mjs`

**Interfaces:**
- Consumes: `drawCat`, `getCat`, `poseFrameCount`, `SPRITE_H`, `SPRITE_W` from `./cat-sprites.js`.
- Produces (exported from `static/js/house.js`):
  - `drawFurniture(ctx, itemId, cx, cy, animTime)`
  - `buildVisitActors(friendCats, visitorCat)` → `Array<{ key, catId, outfit: { hat_id, necklace_id }, isVisitor }>`
  - `createHouseStage(canvas, { drawOverlay, onClick } = {})` → `{ setScene(scene), start(), stop(), renderFrame(dt, opts), getActors(), addHearts(x, y), canvasCoords(evt), hitTestGrid(pt) }` where `scene = { catalog, house_tier, wall_theme, floor_theme, placements, cats }` (each cat is `{ key, catId, outfit, isVisitor }`).

- [ ] **Step 1: Create `tests/social.test.mjs` with failing tests for `buildVisitActors` and `createHouseStage`**

Assert:
- `buildVisitActors([{ cat_id: 'mochi', hat_id: 'beanie', necklace_id: null }], { cat_id: 'mochi', hat_id: null, necklace_id: 'bowtie' })` returns 2 entries with distinct keys `host:mochi` (`isVisitor: false`, `hat_id: 'beanie'`) and `visitor:mochi` (`isVisitor: true`, `hat_id: null`, `necklace_id: 'bowtie'`).
- Calling `buildVisitActors` with `visitorCat = null` returns only host entries.
- `createHouseStage` exports cleanly and `house.js` exports `drawFurniture`.

- [ ] **Step 2: Run `tests/social.test.mjs` to verify RED**

Run: `node --test tests/social.test.mjs`
Expected: FAIL (`SyntaxError` — `buildVisitActors` not exported).

- [ ] **Step 3: Export `drawFurniture`, `buildVisitActors`, and `createHouseStage` in `static/js/house.js` and delegate from `createHouseController`**

Move room rendering, actor wandering, nap `zZz`, click-to-pet hearts, visitor chevron (`#d97736` with `#2b1e16` 1px outline above `isVisitor` cats), grid math, and rAF/`visibilitychange` loop into `createHouseStage` (keeping zero top-level `document` access). Guard `document` in `visibilitychange` with `typeof document !== 'undefined'`. Update `createHouseController` to call `createHouseStage(canvas, { drawOverlay, onClick })`, passing `outfit: { hat_id: c.hat_id || null, necklace_id: c.necklace_id || null }` on own resident cats and preserving decorate mode, shop, and 4× PNG snapshot export.

- [ ] **Step 4: Run Node tests to verify GREEN**

Run: `node --test tests/social.test.mjs tests/cat-sorting-and-house.test.mjs`
Expected: PASS (0 failed).

- [ ] **Step 5: Commit**

```bash
git add static/js/house.js tests/social.test.mjs
git commit -m "refactor(house): extract shared createHouseStage and drawFurniture for visits"
```

---

### Task 4: Social UI, Home Visit & Paw Mail (`index.html`, `social.js`, `app.js`, `styles.css`)

**Files:**
- Modify: `static/index.html:97-102`, `static/index.html:201-203`, `static/index.html:780-782`
- Create: `static/js/social.js`
- Modify: `static/js/app.js:12-15`, `static/js/app.js:78-82`, `static/js/app.js:244-256`, `static/js/app.js:356-361`, `static/js/app.js:1302-1308`, `static/js/app.js:1342-1350`, `static/js/app.js:1405-1415`
- Modify: `static/styles.css` (append section + dark/CB overrides near bottom)
- Modify: `tests/social.test.mjs`

**Interfaces:**
- Consumes: Task 1–2 `/api/social/*` JSON contracts; Task 3 `drawFurniture`, `buildVisitActors`, `createHouseStage` from `./house.js`; `renderCatPreview`, `renderAccessoryPreview`, `getCat` from `./cat-sprites.js`.
- Produces (exported from `static/js/social.js`):
  - `formatMailExpiry(expiresAt, nowSecs) -> string`
  - `createSocialController({ onProfileRefresh, onUnreadChange, onOpenSync }) -> { setData(catData, profData), show(), hide() }`

- [ ] **Step 1: Add failing tests to `tests/social.test.mjs`**

Add tests checking:
- `formatMailExpiry`: `72h` → `'auto-delete: 3 days'`, `25h` → `'auto-delete: 2 days'`, `24h` → `'auto-delete: 1 day'`, `23h59m` → `'auto-delete: 23h'`, `1h` → `'auto-delete: 1h'`, `59m` → `'auto-delete: <1h'`, `0` → `'auto-delete: <1h'`.
- `static/index.html`: `data-nav="cats"` appears before `data-nav="social"`, which appears before `data-nav="gacha"`; contains `id="nav-social-badge"`, `id="social-root"`, `id="social-guest-gate"`, `id="social-hub-view"`, `id="social-visit-view"`, `id="visit-house-canvas"`.
- `static/js/social.js`: zero occurrences of `innerHTML`; exports `createSocialController` and `formatMailExpiry`.
- `static/styles.css`: balanced `{`/`}` braces and contains `.nav-badge`, `.mail-expiry-pill`, `.mail-card.is-unread`, `html.dark-mode .nav-badge`, and `html.dark-mode.cb-mode .nav-badge`.

- [ ] **Step 2: Run `tests/social.test.mjs` to verify RED**

Run: `node --test tests/social.test.mjs`
Expected: FAIL (missing `static/js/social.js` and `#social-root` anchors).

- [ ] **Step 3: Implement `static/index.html`, `static/js/social.js`, `static/js/app.js`, and `static/styles.css`**

Implement strictly per spec:
- `static/index.html`: add `social` pill with `#nav-social-badge` between `cats` and `gacha`; remove `soon` from `#landing-tip-house`; add `#social-root` (error/status banners, `#social-guest-gate`, `#social-hub-view` with `friends` & `paw mail` panels, `#social-visit-view` with `#visit-house-canvas`, standalone note form, and gift panel with category pills, grid, `.visit-gift-bar`, and points box).
- `static/js/social.js`: zero `innerHTML`, zero top-level DOM lookups. Guest gate skips all API calls. `friends` tab shows incoming requests, friends (with `visit` + inline 2-click `remove` → `confirm?` with 4s reset), outgoing requests, and Find Players (debounced 200ms search with clear button, default 10 / search 20). `paw mail` tab has `inbox`/`sent`, expiry pills via `formatMailExpiry`, gift badges, relative timestamps, `.is-unread` highlight on initial inbox render, automatic `POST /api/social/mail/read` when opening inbox with `unread_mail > 0`, and conditional `visit` button when `is_friend`. Visit view renders `createHouseStage` + `buildVisitActors`, standalone 240-char note form, 5-run gift lock notice, unowned catalog cards (`decor`, `walls`, `floors`, `accessories`), selection `.visit-gift-bar` with optional 240-char note, `points` box with remaining daily allowance + quick chips + integer input + optional note, monotonic seq counters (`overviewSeq`, `searchSeq`, `mailSeq`, `visitSeq`), `sending` lock, `403` mid-visit exit back to hub + refresh, and `409`/`200` refresh.
- `static/js/app.js`: wire `createSocialController`, `updateSocialBadge` (`99+` cap), `applyProfileEverywhere`, `refreshCatalog`, and `switchNav('social')` (also reset visit state cleanly if the player logs out or becomes unsynced inside `setData`).
- `static/styles.css`: add compact `.nav-badge`, `.social-*`, `.mail-*`, `.visit-*` rules reusing theme tokens, `color: var(--text); font: inherit;` on interactive `.shop-card` buttons, explicit Light/Dark/CB/Dark+CB WCAG AA contrast colors, and `@media (max-width: 640px)` stacking.

- [ ] **Step 4: Run full Node and Rust test suites to verify GREEN**

Run:
- `node --test tests/*.test.mjs`
- `CARGO_TARGET_DIR=/Users/keithwong/Repos/neko-type/target cargo test`
Expected: PASS across every test file and Rust unit test, 0 failures, 0 compiler warnings.

- [ ] **Step 5: Commit**

```bash
git add static/index.html static/js/social.js static/js/app.js static/styles.css tests/social.test.mjs
git commit -m "feat(social): add Social tab, Paw Mail, and Home Visit UI"
```
