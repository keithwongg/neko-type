# Security Hardening, Bug/Efficiency Fixes, and Ponytail Cleanup

**Date:** 2026-12-19  
**Base HEAD:** `0973ee4`  
**Status:** Draft — awaiting user approval  
**Scope:** All **Medium and above** findings from the 2026-12-19 whole-repo audit, rolled out in **3 sequential, independently verified batches** (A → B → C):
- **Batch A — Security & Deploy:** `S1`–`S8`, `E5`, plus the `u32` overflow fix on `points` / `player_cats.count` (originally Medium).
- **Batch B — Bugs, Contrast, Efficiency & Social/Session Hardening:** `B1`–`B6`, `E1`–`E4`, `S9`–`S10`.
- **Batch C — Dead Code & High-Payoff Ponytail Cleanup:** `P1`, `P3`–`P6`, `P8`–`P9`, `P12`–`P16` (~750–800 lines saved).

**Out of scope:**
- Low defense-in-depth rollup (`S11`, except the `u32` overflow fix included in Batch A), `E6` (Low/Medium redundant queries/allocations), and the heavier refactoring items (`P2`, `P7`, `P10`, `P11`).
- Strict CSP requiring removal of the inline `<head>` bootstrap script.
- File splitting purely for line count, JS bundlers, Redis, or removing `sqlite3` from `Dockerfile`.
- Modifying or committing the parallel session's unstaged edits in `README.md`, `static/index.html`, `static/js/app.js`, `static/js/gacha.js`, `static/styles.css`, and `tests/gacha-sync-prompt.test.mjs` (all 4 shared edited files will be snapshotted before editing under git-ignored `.superpowers/sdd/audit-hardening/pre/`).

---

## Batch A — Security, Overflow & Deploy

1. **`S1` Backup secret fail-closed (`src/db.rs`):**
   - `BackupSecret::from_env()` checks `NEKO_BACKUP_SECRET` env var.
   - In release builds (`#[cfg(not(debug_assertions))]`) or when `FLY_APP_NAME` is set: skip reading `.env` and exit non-zero if `NEKO_BACKUP_SECRET` is unset, blank, or `< 32` bytes.
   - In local debug builds without `FLY_APP_NAME`: keep `.env` lookup and `DEV_BACKUP_SECRET` fallback with warning.
   - Extract testable `BackupSecret::load(env_val, is_prod, dotenv_path) -> Result<Self, &'static str>`.
2. **`S2` Cookieless `create_guest` hardening (`src/profile.rs`, `src/db.rs`, `src/runs.rs`, `src/main.rs`):**
   - `GET /api/stats` and `GET /api/cats/stats` return empty default payloads without calling `create_guest()` when no valid session cookie is present.
   - `GET /api/profile/backup` returns `401 Unauthorized` when no valid session cookie is present.
   - `POST /api/runs/start` with `story_chapter`: if `ch_id > 1` and no valid session cookie, return `400` without creating a guest; if `ch_id == 1` and no cookie, allow starting without creating a guest (`finish_run` persists the session). If a valid cookie exists and `!is_chapter_unlocked`, return `400`.
   - Add `ensure_player_limited` guarding `db.create_guest()` behind a per-IP `guest_limiter` (`10` new guests / 60s; never blocks valid existing sessions). Add per-IP `gacha_limiter` (`60` / 60s) on `POST /api/gacha/pull` and `sync_code_limiter` (`10` / 60s) on `POST /api/profile/sync-code`, keeping 1-click Roll / Generate Sync Code working for legitimate first-time users while capping throwaway farming.
3. **`S3` `LinkRateLimiter` bounds, proxy trust & TOCTOU (`src/profile.rs`):**
   - After `map.retain(...)` at `LINK_MAX_TRACKED_IPS` (`10_000`), if still `>= 10_000`, reject new keys fail-closed (`check_and_record` returns `false`, `record_failure` skips inserting / evicts oldest only when returning `true`) instead of growing unboundedly.
   - `client_ip` reads `Fly-Client-Ip` only when `FLY_APP_NAME` is set; otherwise falls back directly to `peer` `SocketAddr` (dropping unconditional `X-Forwarded-For` trust).
   - `post_link` and `post_restore_backup` check and record attempts atomically via `check_and_record` *before* `db.run(...).await` (removing the parallel-burst TOCTOU window; returning `429` with `Retry-After`).
4. **`S4` `RunStore` bounds, story ownership & server-elapsed/keystroke checks (`src/runs.rs`, `src/rooms.rs`):**
   - Add per-IP `runs_limiter` (`60` / 60s) on `POST /api/runs/start`.
   - Lower `MAX_ACTIVE_RUNS` to `2_000`. Store `words: Arc<[&'static str]>`? Keep `Arc<[String]>` (or `Arc<Vec<String>>`) returned by reference on `create_*` to avoid cloning the 360-word `Vec` on insert. Track insertion order in a `VecDeque<(String, Instant)>` alongside `HashMap` and only sweep expired/oldest entries when `map.len() >= max_entries`.
   - Store `player_id: Option<String>` on `RunRecord` (populated when starting a story run with a session). In `finish_run`, reject with `403` if `record.player_id` is `Some(owner)` and `owner != pid`, and re-check `db.is_chapter_unlocked(&pid, ch_id)` before recording a story clear.
   - In `finish_run`, verify `req.elapsed_ms <= now.saturating_duration_since(record.created_at).as_millis() as u64 + 2_500` (returning `400` `"elapsed_ms exceeds server elapsed time"`). In `score_run`, enforce `req.keystrokes.correct >= chars.correct` and `req.keystrokes.incorrect >= chars.incorrect + chars.extra` (invariant of `static/js/typing-engine.js`, incl. final-word auto-finish). In `rooms.rs` `ClientMsg::Submit`, enforce `elapsed_ms <= server_elapsed_ms + 2_500` against `Phase::Racing { started_at }` (with a `#[cfg(test)]` clock parameter `now` on `handle_room_action_at`).
5. **`S5` WebSocket hardening (`src/rooms.rs`):**
   - Track active WS count per IP inside `RoomHub` (`MAX_WS_PER_IP = 15`), released automatically by `WsGuard::drop`.
   - Validate `Origin` host[:port] matches `Host` header (case-insensitive) when both `Origin` and `Host` are present; return `403` otherwise.
   - Set `.max_frame_size(MAX_WS_MSG_BYTES)` alongside `.max_message_size(MAX_WS_MSG_BYTES)`.
   - Add per-IP rate limit on `StartPractice` (`15` / 60s) and `JoinPublic` room creation (`20` / 60s).
   - Add idle timeout (`WS_IDLE_TIMEOUT = 10 min`) resetting on any incoming client frame, closing idle sockets cleanly.
   - Charge `rate.check()` on `Message::Ping`/`Pong`; close immediately on unexpected `Message::Binary`.
6. **`S6` & `S7` `.dockerignore`, `.gitignore` & CI (`.dockerignore`, `.gitignore`, `.github/workflows/deploy.yml`):**
   - `.dockerignore`: add `.env`, `.env.*`, `.worktrees`, `.superpowers`, replace `data/*.db*`, change `.DS_Store` → `**/.DS_Store`. Remove stray `static/.DS_Store` (plus root/docs `.DS_Store` in Batch C).
   - `.gitignore`: add `.worktrees/`, `.superpowers/`, collapse `data/*.db*`.
   - `.github/workflows/deploy.yml`: change `node --test tests/typing-engine.test.mjs` → `node --test tests/*.test.mjs`; add top-level `permissions: { contents: read }`; pin `superfly/flyctl-actions/setup-flyctl@ed8efb33836e8b2096c7fd3ba1c8afe303ebbff1 # 1.6`.
7. **`S8` Global security headers, body limits & CSRF checks (`src/main.rs`, `src/profile.rs`, `src/social.rs`):**
   - Extend the global middleware in `src/main.rs` to set `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, `Strict-Transport-Security: max-age=31536000; includeSubDomains` (when `x-forwarded-proto` is `https` or `FLY_APP_NAME` is set), and `Cache-Control: private, no-store` on `/api/*` when not already set (preserving `catalog`/`leaderboard` `max-age=15`). Remove redundant `social::security_headers` layer.
   - For cookie-bearing state-changing methods (`POST`, `PUT`, `PATCH`, `DELETE`), verify `Origin` host matches `Host` when `Origin` is present, else if `Sec-Fetch-Site` is present verify `same-origin` or `none` (else `403`).
   - Add global `DefaultBodyLimit::max(64 * 1024)` (keeping `MAX_BACKUP_PAYLOAD_BYTES + 8192` on `/api/profile/backup/restore` and `MAX_SOCIAL_BODY_BYTES` on `social_routes`).
   - Require `Content-Type` starting with `application/json` on `post_restore_backup` (`415` otherwise).
8. **`E5` Fly resilience, graceful shutdown & Docker build (`fly.toml`, `Cargo.toml`, `Dockerfile`, `src/main.rs`, `src/db.rs`):**
   - `fly.toml`: add top-level `swap_size_mb = 256`.
   - `Cargo.toml`: add `"signal"` feature to `tokio`; add `[profile.release]\nstrip = true`.
   - `src/main.rs` & `src/db.rs`: attach `.with_graceful_shutdown(shutdown_signal())` handling `ctrl_c` and `SIGTERM` (on Unix), then run `db.checkpoint_wal()` (`PRAGMA wal_checkpoint(TRUNCATE)`) on shutdown.
   - `Dockerfile`: compile dependencies via a dummy `src/main.rs` layer before `COPY src`, then rebuild the real binary cleanly.
9. **`u32` overflow guard (`src/db.rs`):**
   - `pull_gacha_inner`: `(points - cost).saturating_add(total_refund)` and clamp `player_cats.count` with `MIN(count + ?3, ?4)` (`u32::MAX as i64`).
   - `record_story_clear`: clamp `points = MIN(points + ?1, ?2)` (`u32::MAX as i64`).

---

## Batch B — Bugs, Races, Contrast, Efficiency & Social/Session Hardening

1. **`B1` Room-prune TOCTOU & practice QR (`src/rooms.rs`):**
   - In `spawn_ticker`, while holding `hub.inner` and `action.prune_room`, re-lock `room.inner` and verify `connected_humans == 0` before removing `&code` and breaking.
   - In `is_active_private_room`, require `inner.practice_dummy_wpm.is_none()`.
2. **`B2` Stale-cache race in `list_events` & leaderboard cache invalidation (`src/db.rs`):**
   - Pair `event_claims_cache` with a monotonic `u64` generation (`Mutex<(u64, Option<EventClaimsMap>)>`). Increment on invalidate; in `list_events`, only populate `Some(loaded)` if the generation still matches the value observed before reading SQLite.
   - Call `invalidate_leaderboard_cache()` in `update_profile_with_badge` when `nickname`, `active_cat_id`, or `active_badge_id` changes, and in `set_cat_outfit`.
3. **`E2` & `S10` SQLite `user_version = 3` migration, session TTL & `auth_epoch` (`src/db.rs`, `src/profile.rs`):**
   - Add `auth_epoch INTEGER NOT NULL DEFAULT 0` to `players` (in `SCHEMA_SQL` and `if user_version < 3`).
   - Add indexes in `SCHEMA_SQL` and `if user_version < 3`:
     - `idx_run_history_player_cat ON run_history (player_id, cat_id)`
     - `idx_paw_mail_unread ON paw_mail (recipient_id, expires_at) WHERE read_at IS NULL AND deleted_by_recipient = 0`
     - `idx_point_gift_ledger_day ON point_gift_ledger (utc_day)`
     - `DROP INDEX IF EXISTS idx_point_spends_player` + `idx_point_spends_player_amt ON point_spends (player_id, amount)`
     - `idx_sessions_created_at ON sessions (created_at)`
   - Change `get_stats` ordering from `ORDER BY id DESC` to `ORDER BY created_at DESC, id DESC`.
   - `resolve_session` enforces `SESSION_TTL_SECS = 31_536_000` (365 days, matching cookie `Max-Age`). Add `purge_expired_sessions_and_guests(now)` (expired sessions + unsynced guests with `total_runs = 0` older than 30 days and no active session) to the hourly sweep in `src/main.rs`.
   - `generate_sync_code(&self, player_id: &str, keep_token: Option<&str>)` increments `auth_epoch = auth_epoch + 1` and deletes other sessions for `player_id` (keeping `keep_token` if supplied).
   - Add `#[serde(default)] pub auth_epoch: u32` to `PlayerBackupData`. On `RestoreMode::Relinked`, require `data.auth_epoch >= live_auth_epoch` (else `Err("backup has been revoked; export a fresh backup or use your latest sync code")`); on `RestoreMode::Restored`, store `data.auth_epoch`. Pre-existing backups default to `0` and stay valid until sync code rotation.
4. **`E1` Outside-top-50 leaderboard query & rate limit (`src/db.rs`, `src/profile.rs`, `src/main.rs`):**
   - For `include_top == false`, compute the viewer's single aggregate/best row first (returning early if `None`), then compute rank via a lightweight count of strictly better players instead of running `ROW_NUMBER()` over all players. Add a short-lived per-viewer rank cache (15s TTL, bounded to 1,000 entries, cleared by `invalidate_leaderboard_cache()`) and per-IP rate limit (`60` / 60s) on `GET /api/leaderboard`.
5. **`E3` Write-lock & query-work trims (`src/social.rs`, `src/db.rs`):**
   - Remove per-send `DELETE FROM paw_mail` (`social.rs:902`) and `GET`-time `purge_expired_mail` (`social.rs:1100-1112`), relying on the hourly sweeper and `expires_at > ?` filters.
   - In `set_house_cats`, reject `cat_ids.len() > max_capacity` before building the `HashSet`, and `drop(conn)` before calling `cat_run_counts` on `lock_read()`.
   - In `export_signed_backup`, `drop(conn)` before `serde_json::to_string` and `sign_hex`.
   - In `pull_gacha_inner`, group non-event duplicate counts in a `HashMap<&str, u32>` before upserting `player_cats` (and keep exact per-pull `is_new` ordering for the response).
6. **`S9` Social rate limiting & caps (`src/social.rs`, `src/main.rs`):**
   - Add per-IP `social_read_limiter` (`120` / 60s) and `social_write_limiter` (`40` / 60s) checked *before* `require_synced_player` / SQLite across all `/api/social/*` routes (via a small route middleware on `social_routes`).
   - Cap total accepted friends (`200`) and incoming pending requests (`200`) in `request_friend` / `accept_friend`, and add `LIMIT 200` on `get_social_overview` queries.
7. **`B3` CSS contrast, a11y & stale copy (`static/styles.css`, `static/index.html`):**
   - Beach `.race-lane-label.is-you .race-lane-wpm`: `#fffaf2` in Light/CB + dark-ink overrides (`#19130f` dark, `#10131a` dark+CB).
   - `.house-cat-card:hover:not(:disabled) .btn-dex-equip`: add `html.dark-mode` `#19130f` override.
   - `.badge-card-progress`: switch `var(--muted)` → `var(--subtle)`.
   - `.house-edit-hint`: use `var(--accent)` background (with dark-ink override in dark/dark+CB).
   - Add `color-scheme: dark;` to `html.dark-mode`.
   - Add `textarea:focus-visible` to the global focus ring rule.
   - Replace `.error-row:empty, ...` with `.error-row:not(:has(> :not([hidden]))) { display: none; }`.
   - Add `aria-label="Sync code to link another device"` to `#stats-link-input`.
   - Update stale copy in `static/index.html`: `6-map` / add `Jungle & Mountain` at lines 167, 292, 430; `29 pixel cats` (or `30` incl. seasonal event — match `29 pixel cats across 5 rarities (+ seasonal event)`) at line 185; `150` pts placeholder at line 75.
8. **`B4`–`B6` & `E4` Frontend bug fixes & churn reduction (`static/js/*.js`):**
   - `B4` `app.js`: `loadTrainDummyWpm()` checks `raw !== null && raw !== ''` before `Number(raw)`.
   - `B5` `stats.js`: skip `await fetchStats()` in logout handler when `onLogout` runs (clear local view state instead).
   - `B6` `gacha.js`: remove premature `rolling = false` / `clearInterval` at `852-855` (rely on `finally`); clear `rollTimerId` in `hide()`; guard reveal SFX/burst/modals with `if (!rootEl.hidden)`. `house.js`: add in-flight `busy` guards on Buy, Upgrade, Save layout, and House cats (reading current `profile`, not stale closure). `cats.js`: add in-flight guard on equip/buy, clear `catStats` on `player_id` change. `stats.js`, `leaderboard.js`, `app.js`, `cats.js`: add monotonic `seq` counters on async loads (`fetchStats`, `refresh`, `refreshCatalog`, `refreshProfile`, `equipCatServer`, `startJourneyChapter`, `loadQuoteRun`, `loadSoloRun`, `fetchCatStats`). Add in-flight guards on `genSyncBtn`/`logoutBtn`/`linkBtn` (`stats.js`) and `landingSyncBtn` (`app.js`).
   - `E4`: Skip duplicate `refreshProfile()` on initial boot `switchNav` (`app.js`). In `cat-sprites.js` `hydrateProfileOutfits`, stop calling `spriteCache.clear()` and only clear `bongoCache` when `outfitMap` actually changed. Gate hidden `landingHero.refresh()`, `refreshCardArt()`, and `battle.syncFromProfile()` grid rebuilds behind visibility/dirty flags. In `house.js`, render only the visible `subTab` and toggle `.selected` on chip click. In `gacha.js` `doPull`, disable pull buttons without full Dex rebuild at start and avoid redundant `render()` in `finally` on success. In `social.js`, load `loadDiscover()` only when `subTab === 'friends'` and skip `renderFriendsPanel()` when hidden. In `training-track.js`, default `enabled = false` and drop eager `startLoop()` (and drop `battle.js:138` `.stop()`).

---

## Batch C — Dead Code & High-Payoff Ponytail Cleanup

- **`P1` (`static/js/loop.js` or `frame-loop.js`):** shared `createFrameLoop(onFrame, shouldRun)` replacing the 8 rAF + `dt` clamp + `visibilitychange` loops (`house.js`, `cats.js`, `duel-arena.js`, `race-track.js`, `training-track.js`, `coffee-scene.js`, `journey-scene.js`, `landing-hero.js`).
- **`P3` (`src/`):** delete `Weapon::as_str` (`#[allow(dead_code)]`, `src/duel.rs:44-52`, inline in its 1 test); gate the 11 test-only sync wrappers (`rooms.rs` ×7, `db.rs` ×3, `main.rs` `build_app`) with `#[cfg(test)]`.
- **`P4` (`static/js/http.js`):** shared `fetchJson(url, opts)` helper (promoted from `social.js:25-29`) replacing the 27 unguarded `fetch` + `res.json()` calls.
- **`P5` (`src/rooms.rs`):** extract `handle_text_msg` in `handle_socket` and remove redundant `text.len() > MAX_WS_MSG_BYTES` check.
- **`P6` (`static/styles.css`, `static/stealth.css`):** delete 15 redundant `[hidden]` blocks (updating `tests/events-ui.test.mjs:75`), 3 dead classes (`.battle-mode-section`, `.battle-mode-bar`, `.style-picker-row`), 3 overridden `@media (max-width: 560px)` rules, duplicate dark-mode `.mail-card.is-unread`, redundant `prefers-reduced-motion`, dead `--event-card-bg` on `.event-winner-panel`, and 3L in `stealth.css`.
- **`P8` (`static/js/sync-ui.js`):** share sync-code / link / backup-restore DOM wiring between `app.js` and `stats.js`.
- **`P9` (`src/`):** deduplicate `hex_lower`, `sanitize_name`/`sanitize_nickname`, `api_error`/`with_optional_cookie`, `OkResponse`, `CODE_ALPHABET`/`SYNC_ALPHABET`, `LAP_CHARS`, and replace the 16 inline `self.conn.lock()...` calls in `src/db.rs` with `self.lock_write()`.
- **`P12` (`src/main.rs`):** collapse `get_manifest` 7-way repeated icon JSON into a compact slice table.
- **`P13` (`static/styles.css`):** remove the 29 redundant `image-rendering: crisp-edges;` lines after `image-rendering: pixelated;`.
- **`P14` (`static/styles.css`):** introduce `--accent-ink` (`#fffaf2` light/CB, `#19130f` dark, `#10131a` dark+CB) replacing the two duplicated 15-selector dark-ink lists (updating literal selector checks in `tests/stealth-and-theme.test.mjs` and `tests/badges-maps-polish.test.mjs`).
- **`P15` (`static/js/`, local repo):** remove `getOutfitForCat`, `latestStats`/`getLatest`, unused returned `addHearts`/`reset`/`refresh`, and the 4 unused `export` keywords (`coffee-scene.js`, `journey-scene.js`, `landing-hero.js`, `typing-engine.js`); remove merged worktree `.worktrees/feat-home-visits` and stray `.DS_Store` files.
- **`P16` (`src/rooms.rs`):** drop the 2 redundant `.into_iter()` calls (`731`, `1261`).

---

## Verification
After **each** batch (A, B, C), run:
- `cargo test`
- `cargo check --release`
- `cargo clippy --all-targets`
- `node --test tests/*.test.mjs`
- `node --check` on touched JS files
- Add targeted RED → GREEN Rust & Node tests for every new security rule, migration (`user_version = 3`), cache/race fix, bug fix, and CSS contrast rule.
