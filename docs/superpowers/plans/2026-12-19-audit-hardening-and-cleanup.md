# Implementation Plan: Audit Hardening, Bug/Efficiency Fixes & Ponytail Cleanup

**Spec:** `docs/superpowers/specs/2026-12-19-audit-hardening-and-cleanup-design.md`  
**Branch:** `refactor/audit-hardening` (branched from `e93e071`, incorporating `7032ffc`, `c6b7f8b`, `04eada1`, `c39f289`, `e93e071`)  
**Date:** 2026-12-19

**Adjustments for commits `7032ffc`–`e93e071`:**
- `leaderboard.js` already gained `reqSeq` + `invalidate()` in `c6b7f8b` — preserve it and pair with server-side `invalidate_leaderboard_cache()` (`B2`).
- `stats.js` `toggleBadge` already gained optimistic state + `onProfileRefresh(data)` in `c6b7f8b` — preserve it when adding `fetchJson` (`P4`).
- `gacha.js` gained the guest sync-code reminder modal (`tests/gacha-sync-prompt.test.mjs`) in `e93e071` — preserve all modal timers/hooks when fixing `B6` and `E4`.
- `badges-maps-polish.test.mjs` and `social.test.mjs` gained pixel-art SVG icon assertions in `7032ffc`/`0973ee4` — verify all 87+ JS tests stay green after every batch.

---

## Batch A — Security, Overflow Guards & Deploy (`S1`–`S8`, `E5`, `u32` overflow)

### A1. `S1` Backup Secret Fail-Closed + `u32` Overflow Guards (`src/db.rs`)
- Add testable `BackupSecret::load(env_val: Option<&str>, is_prod: bool, dotenv_path: &Path) -> Result<Self, &'static str>`:
  - If `is_prod`: ignore `dotenv_path`, require `env_val` trimmed length `>= 32` bytes, else `Err(...)`.
  - If `!is_prod`: check `env_val`, then `dotenv_path`, else warn and use `DEV_BACKUP_SECRET`.
- `BackupSecret::from_env()` calls `Self::load` with `is_prod = !cfg!(debug_assertions) || env::var_os("FLY_APP_NAME").is_some()`, printing error and `std::process::exit(1)` on `Err`.
- Clamp `points` and `player_cats.count` in `pull_gacha_inner` (`(points - cost).saturating_add(total_refund)` and `MIN(count + ?3, ?4)` with `u32::MAX as i64`) and `record_story_clear` (`MIN(points + ?1, ?2)`).
- Add `Db::checkpoint_wal(&self)` (`PRAGMA wal_checkpoint(TRUNCATE)`) for `E5`.
- **Tests (`src/db.rs`):** `BackupSecret::load` prod rejects missing/blank/short `< 32` bytes and ignores `.env`; dev falls back; `pull_gacha_inner` does not overflow near `u32::MAX`.

### A2. `S2` & `S3` Rate Limiter Bounds, Proxy Trust, Cookieless Defaults & TOCTOU (`src/profile.rs`, `src/db.rs`, `src/main.rs`)
- `LinkRateLimiter`: if `map.len() >= LINK_MAX_TRACKED_IPS` *after* `retain`, fail closed (`check_and_record` returns `false`; `record_failure` does not grow map past cap).
- `client_ip`: read `Fly-Client-Ip` only when `FLY_APP_NAME` is set (expose testable `client_ip_with_proxy(headers, peer, trust_fly)`), otherwise use `peer` IP (no unconditional `X-Forwarded-For`).
- `db::empty_stats_payload(today_days)` for cookieless `GET /api/stats`, empty `Vec::new()` for cookieless `GET /api/cats/stats`, and `401 Unauthorized` for cookieless `GET /api/profile/backup`.
- Add `guest_limiter` (`10` / 60s per IP), `gacha_limiter` (`60` / 60s per IP), `sync_code_limiter` (`10` / 60s per IP), and `runs_limiter` (`60` / 60s per IP) on `AppState` (plus `leaderboard_limiter` `60` / 60s for Batch B).
- `ensure_player_limited(db, headers, guest_limiter, ip)` only checks `guest_limiter` when creating a brand-new guest (existing valid sessions never hit `guest_limiter`). Apply to all guest-creating endpoints (`profile/update`, `sync-code`, `gacha/pull`, `cats/*`, `house/*`, `runs/finish`).
- `post_link` & `post_restore_backup`: check + record attempts atomically via `check_and_record` *before* `db.run(...).await` (removing parallel TOCTOU burst), plus require `Content-Type` starting with `application/json` (`415`) on `post_restore_backup`.
- **Tests (`src/profile.rs`):** `LinkRateLimiter` cap never exceeds `max_tracked`; `client_ip_with_proxy` ignores spoofed `X-Forwarded-For` / `Fly-Client-Ip` when untrusted; cookieless `GET /api/stats` & `/api/cats/stats` return 200 without creating a DB row; cookieless `GET /api/profile/backup` returns 401; `post_restore_backup` rejects non-JSON `Content-Type` with 415; `guest_limiter` throttles burst cookieless creation.

### A3. `S4` `RunStore` Bounds, Story Binding & Timing/Keystroke Validation (`src/runs.rs`)
- Lower `MAX_ACTIVE_RUNS` to `2_000`. Store `words: Arc<Vec<String>>` and `player_id: Option<String>` in `RunRecord`, plus `order: VecDeque<(String, Instant)>` inside `RunStore` mutex; sweep expired/oldest entries only when `map.len() >= max_entries`.
- Per-IP `runs_limiter` on `POST /api/runs/start`.
- For `story_chapter` in `start_run`: resolve existing cookie without creating a guest; if `ch_id > 1` and no valid session (or `!is_chapter_unlocked`), return `400` without writing a guest row; if valid session, bind `player_id = Some(pid)` on `RunRecord`.
- In `finish_run`: verify `req.elapsed_ms <= now.saturating_duration_since(record.created_at).as_millis() as u64 + 2_500`; if `record.player_id` is `Some(owner)` and `owner != pid`, return `403`; re-check `db.is_chapter_unlocked(&pid, ch_id)` before recording story clear.
- In `score_run`: enforce `req.keystrokes.correct >= chars.correct` and `req.keystrokes.incorrect >= chars.incorrect + chars.extra`.
- Add `#[cfg(test)] pub fn backdate_run(&self, run_id: &str, age: Duration)` for API finish tests.
- **Tests (`src/runs.rs`):** story ch. 2 cookieless returns 400 with 0 players created; cross-player story `run_id` returns 403; forged `elapsed_ms` > server elapsed + grace returns 400; inconsistent `keystrokes` < visible chars returns 400; `RunStore` evicts oldest cleanly at `max_entries`.

### A4. `S5` WebSocket Hardening & Room Submit Timing (`src/rooms.rs`)
- Track per-IP WS counts (`MAX_WS_PER_IP = 15`) inside `RoomHub`, decremented in `WsGuard::drop`.
- Check `Origin` host[:port] == `Host` (case-insensitive) when both headers are present on `ws_rooms` (`403` on mismatch).
- Add `.max_frame_size(MAX_WS_MSG_BYTES)` on `ws`.
- Add per-IP `practice_limiter` (`15` / 60s) on `StartPractice` and `public_join_limiter` (`20` / 60s) on `JoinPublic` room creation.
- Add `WS_IDLE_TIMEOUT` (10 min) in `handle_socket` (reset on each client frame). Charge `rate.check()` on `Ping`/`Pong` and close on unexpected `Binary`.
- In `ClientMsg::Submit`, verify `elapsed_ms <= now.saturating_duration_since(started_at).as_millis() as u64 + 2_500` when `Phase::Racing { started_at }` (with `handle_room_action_at` for deterministic unit tests).
- **Tests (`src/rooms.rs`):** per-IP WS cap enforced and released on drop; mismatched `Origin` rejected with 403; `StartPractice` rate limit; forged future `elapsed_ms` rejected on Submit.

### A5. `S6`, `S7`, `S8`, `E5` Global Middleware, Graceful Shutdown & Deploy Config
- `src/main.rs`: fold global security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, `HSTS` on HTTPS/`FLY_APP_NAME`, `Cache-Control: private, no-store` on `/api/*` when unset) and cookie-bearing `POST`/`PUT`/`PATCH`/`DELETE` same-origin `Origin`/`Sec-Fetch-Site` check into the global middleware; apply global `DefaultBodyLimit::max(64 * 1024)` (preserving backup & social route overrides); remove redundant `social::security_headers` layer; add `with_graceful_shutdown(shutdown_signal())` + `db.checkpoint_wal()`.
- `Cargo.toml`: add `"signal"` to `tokio` features; add `[profile.release]\nstrip = true`.
- `fly.toml`: add `swap_size_mb = 256`.
- `Dockerfile`: add dummy `src/main.rs` dependency-build layer before `COPY src`.
- `.dockerignore`: add `.env`, `.env.*`, `.worktrees`, `.superpowers`, `data/*.db*`, `**/.DS_Store`.
- `.gitignore`: add `.worktrees/`, `.superpowers/`, `data/*.db*`.
- `.github/workflows/deploy.yml`: `node --test tests/*.test.mjs`, top-level `permissions: { contents: read }`, pin `setup-flyctl@ed8efb33836e8b2096c7fd3ba1c8afe303ebbff1 # 1.6`.
- Remove `static/.DS_Store` (and stray `.DS_Store` files in root/docs).
- **Tests (`src/main.rs`):** global security headers & `no-store` on `/api/profile`, preserved `max-age=15` on `/api/catalog` & `/api/leaderboard`, cross-origin cookie POST rejected with `403`, same-origin allowed.
- **Verify Batch A:** `cargo test`, `cargo check --release`, `cargo clippy --all-targets`, `node --test tests/*.test.mjs` → commit Batch A on `refactor/audit-hardening`.

---

## Batch B — Bugs, Races, Contrast, Efficiency & Social/Session Hardening

### B1. `B1` Room Prune Race & Practice QR (`src/rooms.rs`)
- In `spawn_ticker`, while holding `hub.inner`, re-lock `room.inner` and re-check `connected_humans == 0` before removing `&code` and breaking.
- In `is_active_private_room`, require `inner.practice_dummy_wpm.is_none()`.
- **Tests (`src/rooms.rs`):** practice room returns `false` from `is_active_private_room`; re-joined human prevents prune.

### B2. `B2`, `E1`, `E2`, `E3`, `S10` DB Migration v3, Indexes, Caches, Sessions & Auth Epoch (`src/db.rs`, `src/profile.rs`, `src/main.rs`)
- `user_version = 3` migration & `SCHEMA_SQL`:
  - `players.auth_epoch INTEGER NOT NULL DEFAULT 0`
  - `idx_run_history_player_cat ON run_history (player_id, cat_id)`
  - `idx_paw_mail_unread ON paw_mail (recipient_id, expires_at) WHERE read_at IS NULL AND deleted_by_recipient = 0`
  - `idx_point_gift_ledger_day ON point_gift_ledger (utc_day)`
  - `DROP INDEX IF EXISTS idx_point_spends_player` + `idx_point_spends_player_amt ON point_spends (player_id, amount)`
  - `idx_sessions_created_at ON sessions (created_at)`
- `B2`: `event_claims_cache: Mutex<(u64, Option<EventClaimsMap>)>` with generation check in `list_events`; call `invalidate_leaderboard_cache()` in `update_profile_with_badge` (on nickname/cat/badge change) and `set_cat_outfit`.
- `E1`: Outside-top-50 viewer lookup computes viewer's score first + direct rank count (no full `ROW_NUMBER()` scan), backed by a 15s bounded `viewer_rank_cache` (cleared by `invalidate_leaderboard_cache()`), plus per-IP `leaderboard_limiter` (`60` / 60s) on `GET /api/leaderboard`.
- `E2`: Fix `get_stats` to `ORDER BY created_at DESC, id DESC`.
- `E3`: `set_house_cats` rejects `cat_ids.len() > max_capacity` before `HashSet` and drops write lock before `cat_run_counts` (via `lock_read()`); `export_signed_backup` drops `read_conn` before JSON serialization & HMAC; `pull_gacha_inner` aggregates non-event duplicate counts before upserting `player_cats`.
- `S10`: `resolve_session` enforces `SESSION_TTL_SECS = 31_536_000`; `purge_expired_sessions_and_guests(now)` runs in the hourly sweeper (purging expired sessions and unsynced zero-run guests older than 30 days with no active session); `generate_sync_code(&self, player_id, keep_token)` bumps `auth_epoch` and deletes other sessions; `PlayerBackupData` adds `#[serde(default)] pub auth_epoch: u32`, rejecting stale backups on `RestoreMode::Relinked` and restoring `auth_epoch` on `RestoreMode::Restored`.
- **Tests (`src/db.rs`):** v2→v3 migration creates column & all 5 indexes; expired session fails `resolve_session` & gets purged; rotating sync code revokes other sessions & older backup on `Relinked` while keeping current session & pre-v3 (`auth_epoch=0`) backup valid before rotation; `event_claims_cache` generation prevents stale writeback; outside-top-50 viewer rank matches full query and caches within TTL.

### B3. `S9` & `E3` Social Rate Limits, Caps & Sweeper Cleanup (`src/social.rs`, `src/main.rs`)
- Add per-IP `social_read_limiter` (`120` / 60s) and `social_write_limiter` (`40` / 60s) middleware on `social_routes` running *before* SQLite.
- Cap accepted friends (`MAX_FRIENDS = 200`) and incoming pending requests (`MAX_PENDING_REQUESTS = 200`), and `LIMIT 200` on `get_social_overview`.
- Remove per-send `DELETE FROM paw_mail` (`social.rs:902`) and `GET`-time `purge_expired_mail` (`social.rs:1100-1112`).
- **Tests (`src/social.rs`):** expired mail still excluded from `list_paw_mail_at` without write-lock purge; social rate limit returns 429 before DB; friend/pending cap enforced.

### B4. `B3` CSS Contrast, A11y & Copy Fixes (`static/styles.css`, `static/index.html`)
- Beach `.race-lane-label.is-you .race-lane-wpm`: `#fffaf2` light/CB + dark/dark+CB ink overrides.
- `.house-cat-card:hover:not(:disabled) .btn-dex-equip`: add `html.dark-mode` `#19130f`.
- `.badge-card-progress`: `var(--subtle)`.
- `.house-edit-hint`: `var(--accent)` background + dark/dark+CB ink overrides.
- `html.dark-mode`: `color-scheme: dark;`.
- Global focus ring: add `textarea:focus-visible`.
- `.error-row`: `.error-row:not(:has(> :not([hidden]))) { display: none; }`.
- `static/index.html`: add `aria-label` to `#stats-link-input`; update stale `6-map` (Space, Track, Beach, City, Jungle, Mountain), `29 pixel cats across 5 rarities (+ seasonal event)`, and `150` placeholder copy.

### B5. `B4`–`B6` & `E4` Frontend Bug Fixes & Churn Reduction (`static/js/*.js`)
- `app.js`: fix `loadTrainDummyWpm()` null check (`60` default); add `seq` guards on `refreshCatalog`, `refreshProfile`, `equipCatServer`, `startJourneyChapter`, `loadQuoteRun`, `loadSoloRun`; skip duplicate `refreshProfile()` on initial boot `switchNav`; gate hidden `landingHero.refresh()` & `refreshCardArt()` on visibility; add in-flight lock on `landingSyncBtn`.
- `stats.js`: skip `fetchStats()` when `onLogout` runs (clear local state); add `seq` guard on `fetchStats`; add in-flight locks on `genSyncBtn`, `logoutBtn`, `linkBtn`.
- `gacha.js`: remove premature `rolling = false` / `clearInterval` at `852-855`; clear `rollTimerId` in `hide()`; wrap reveal SFX/burst/modals in `if (!rootEl.hidden)` (preserving `e93e071` sync prompt behavior); disable pull buttons in `doPull` without full Dex rebuild at start and skip redundant `render()` in `finally` on success.
- `house.js`: add `busy` locks on Buy, Upgrade, Save layout, and House cats (reading current `profile`); render only the active `subTab` in `renderUI()` and toggle `.selected` on decor chip click.
- `cats.js`: add `busy` guard on accessory buy/equip + `seq` guard on `fetchCatStats` + clear `catStats` when `player_id` changes.
- `cat-sprites.js`: drop `spriteCache.clear()` in `hydrateProfileOutfits`; clear `bongoCache` only when `outfitMap` actually changed.
- `battle.js` & `training-track.js`: `training-track.js` starts paused (`enabled = false`, drop eager `startLoop()` and `battle.js:138`); gate `battle.syncFromProfile()` hidden grid rebuilds with a `catsDirty` flag flushed in `enter()` / when visible.
- `social.js`: load `loadDiscover()` only when `subTab === 'friends'`; skip `renderFriendsPanel()` when hidden.
- **Tests (`tests/audit-hardening.test.mjs`, new):** verify `B3` contrast/copy/a11y, `B4` dummy WPM default 60, `B5` logout skips `/api/stats`, `B6` gacha hide suppresses burst/SFX & `house.js` buy lock & `cats.js` account-switch clear, `E4` `hydrateProfileOutfits` preserves `spriteCache` and `training-track` starts paused.
- **Verify Batch B:** `cargo test`, `cargo check --release`, `cargo clippy --all-targets`, `node --test tests/*.test.mjs`, `node --check` → commit Batch B on `refactor/audit-hardening`.

---

## Batch C — Dead Code & High-Payoff Ponytail Cleanup

### C1. Rust Dead Code, Shared Helpers, `handle_socket`, `get_manifest`, Clippy (`P3`, `P5`, `P9`, `P12`, `P16`)
- `P3`: delete `Weapon::as_str` (`src/duel.rs:44-52`, inline in test); gate 11 test-only sync wrappers (`rooms.rs` ×7, `db.rs` ×3, `main.rs` `build_app`) with `#[cfg(test)]`.
- `P5`: extract `handle_text_msg` in `src/rooms.rs` `handle_socket` and remove redundant `text.len() > MAX_WS_MSG_BYTES` check.
- `P9`: deduplicate `hex_lower`, `sanitize_name`/`sanitize_nickname`, `api_error`/`with_optional_cookie`, `OkResponse`, `CODE_ALPHABET`/`SYNC_ALPHABET`, `LAP_CHARS`; replace 16 inline `self.conn.lock()...` calls in `src/db.rs` with `self.lock_write()`.
- `P12`: collapse `get_manifest` in `src/main.rs` into a compact slice table.
- `P16`: drop the 2 redundant `.into_iter()` calls in `src/rooms.rs` (`731`, `1261`).

### C2. JS Shared Helpers & Dead Symbol Cleanup (`P1`, `P4`, `P8`, `P15`)
- `P1`: create `static/js/frame-loop.js` (`createFrameLoop(onFrame, shouldRun)`) and replace the 8 rAF + `dt` clamp + `visibilitychange` loops (`house.js`, `cats.js`, `duel-arena.js`, `race-track.js`, `training-track.js`, `coffee-scene.js`, `journey-scene.js`, `landing-hero.js`).
- `P4`: create `static/js/http.js` (`fetchJson(url, opts)`) promoted from `social.js:25-29` and replace the 27 unguarded `fetch` + `res.json()` calls across `app.js`, `stats.js`, `house.js`, `cats.js`, `gacha.js`, `leaderboard.js`, `battle.js`.
- `P8`: create `static/js/sync-ui.js` (`wireSyncControls(...)`) sharing sync-code / copy / link / backup-restore DOM wiring between `app.js` and `stats.js`.
- `P15`: remove `getOutfitForCat` (`cat-sprites.js`), `latestStats`/`getLatest` (`stats.js`), unused returned `addHearts`/`reset`/`refresh`, and the 4 unused `export` keywords (`coffee-scene.js`, `journey-scene.js`, `landing-hero.js`, `typing-engine.js`); remove merged worktree `.worktrees/feat-home-visits` and remaining stray `.DS_Store` files.

### C3. CSS Dead Code, `crisp-edges` & `--accent-ink` (`P6`, `P13`, `P14`)
- `P6`: delete 15 redundant `[hidden]` blocks (update literal assertion in `tests/events-ui.test.mjs:75`), 3 dead classes (`.battle-mode-section`, `.battle-mode-bar`, `.style-picker-row`), 3 overridden `@media (max-width: 560px)` rules, duplicate dark-mode `.mail-card.is-unread`, redundant `prefers-reduced-motion`, dead `--event-card-bg` (`styles.css:4985`), and 3L in `stealth.css`.
- `P13`: remove 29 duplicate `image-rendering: crisp-edges;` lines following `image-rendering: pixelated;`.
- `P14`: add `--accent-ink` (`#fffaf2` light/CB, `#19130f` dark, `#10131a` dark+CB) and replace the two duplicated 15-selector dark-ink lists (updating literal selector assertions in `tests/stealth-and-theme.test.mjs` and `tests/badges-maps-polish.test.mjs` to assert `--accent-ink` + WCAG AA contrast).
- **Verify Batch C:** `cargo test`, `cargo check --release`, `cargo clippy --all-targets` (0 warnings), `node --test tests/*.test.mjs`, `node --check` on all touched JS files, CSS brace balance check → commit Batch C on `refactor/audit-hardening`.

---

## Merge & Seeded Local Preview
1. Switch to `main`, merge `refactor/audit-hardening` (`--no-ff` to preserve clean branch history, or fast-forward — use `--no-ff` so all refactor commits stay visibly grouped on the branch!).
2. Build `cargo build` and re-seed `data/neko-preview.db` (fresh v3 schema with test profiles `BadgeMaster` `NEKO-BADGE-FULL-2026`, `BadgeClimber` `NEKO-BADGE-PART-2026`, `Preview100` `NEKO-ROLL-HUND-TEST-2026`, accepted friendships, and sample Paw Mail so the user can test every feature!).
3. Launch local preview daemon on `http://127.0.0.1:3000` using `data/neko-preview.db` (leaving `data/neko.db` untouched).
