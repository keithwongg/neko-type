# Neko Type — Phase 4 Design Specification (Personal Stats & Progress Chart, Display Name, First-Visit Guide & Sync Hardening)

**Date:** 2026-12-16
**Status:** Approved for implementation
**Scope:** Persistent typing test history (`run_history`), filtered personal stats & zero-dependency WPM/accuracy progress chart (`Stats` tab), prominent Display Name settings, first-visit Landing / How-It-Works Guide explaining cookie-first saving & Sync Codes, and brute-force hardening (16-char Sync Codes + per-IP rate limiting).
**Prerequisites:** Builds directly on Phases 1–3.
**Execution policy:** Planned with Superpowers; implemented with Ponytail (zero external chart libs, atomic SQLite logging, minimal clean diff).

---

## 1. Goals & User Experience

1. **Personal Typing Stats & Progress Over Time (`Stats` tab):**
   - Every completed Solo run and Battle race is logged automatically in SQLite (`run_history`) so progress syncs across devices with your Sync Code.
   - Displays KPIs (`Total Tests`, `Best WPM`, `Avg WPM`, `Last 10 Avg`, `Avg Accuracy`), an interactive zero-dependency SVG chart of **WPM & Accuracy over time** filterable by `All | 30s | 1m` and `All | Solo | Battle`, and a reverse-chronological personal test log table.
2. **Display Name Setting:**
   - Dedicated **Profile & Display Name** card at the top of `Stats` (plus an optional quick name input on the first-visit Landing Guide), persisted to SQLite via `POST /api/profile/update` and synced automatically with Battle rooms.
3. **First-Visit Landing / Welcome Guide (`#landing-root`):**
   - Shown automatically on `/` for first-time browsers (`!localStorage.getItem('neko_seen_welcome')`), bypassed on `/room/<CODE>` private QR links, and reopenable anytime via a compact `?` pill in the top bar.
   - Clearly explains all modes (Solo + Bongo Cat, Multiplayer Nyan Cat / Track + QR, Gacha & Cat House) and dedicates a highlighted section to **cookie-first saving & Sync Codes** (no account required, how to back up/link devices, keep your code private like a key), plus an inline optional **"Restore with Sync Code"** shortcut and **"Start Typing →"** CTA.
4. **Sync Code Brute-Force Hardening:**
   - Bump newly generated Sync Codes from 12 to **16 unambiguous characters** (`NEKO-XXXX-XXXX-XXXX-XXXX`, $32^{16} = 2^{80} \approx 1.2 \times 10^{24}$ keyspace; existing 12-char hashes remain accepted).
   - Add an in-memory per-IP rate limiter on `POST /api/profile/link`: max `5` failed link attempts per IP per `5 minutes` → `429 Too Many Requests` with `Retry-After`.

---

## 2. Backend Changes (`src/db.rs`, `src/profile.rs`, `src/runs.rs`, `src/rooms.rs`, `src/main.rs`)

### Schema Addition (`src/db.rs`)
```sql
CREATE TABLE IF NOT EXISTS run_history (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id      TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    source         TEXT NOT NULL CHECK (source IN ('solo', 'battle')),
    duration_secs  INTEGER NOT NULL,
    net_wpm        INTEGER NOT NULL,
    raw_wpm        INTEGER NOT NULL,
    accuracy       REAL NOT NULL,
    laps           REAL NOT NULL,
    cat_id         TEXT NOT NULL,
    points_awarded INTEGER NOT NULL,
    created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_run_history_player_time
    ON run_history (player_id, created_at DESC, id DESC);
```

- `Db::credit_run_reward(...)` accepts a `RunLogInput { source, duration_secs, net_wpm, raw_wpm, accuracy, laps, cat_id: Option<&str> }` and inserts into `run_history` inside the same atomic SQLite transaction (using `players.active_cat_id` when `cat_id` is `None` for Solo runs).
- `Db::get_stats(player_id, duration_filter: Option<u16>, source_filter: Option<&str>) -> StatsPayload`:
  - Computes aggregate `summary { total_runs, best_wpm, avg_wpm, avg_accuracy, recent_10_avg_wpm }` over all matching rows for that player.
  - Returns the latest `100` matching rows (`id DESC`) as `runs`.

### New Endpoint & Hardening (`src/profile.rs`, `src/main.rs`)
- `GET /api/stats?duration=all|30|60&source=all|solo|battle`: resolves guest cookie (auto-provisioning if new) and returns `StatsPayload`.
- `LinkRateLimiter` (`Arc<LinkRateLimiter>` in `AppState`, bounded to `10_000` IP buckets with lazy stale eviction):
  - Extracts client IP from leftmost `X-Forwarded-For` entry (when behind Fly.io/reverse proxy) or `Option<ConnectInfo<SocketAddr>>` (using `into_make_service_with_connect_info::<SocketAddr>()` in `main.rs`).
  - Before calling `db.link_sync_code`, checks whether the IP has `>= 5` failed attempts within the last `300s`; if so, returns `429 Too Many Requests` + `Retry-After`. Records a timestamp only on invalid code lookup failures.

---

## 3. Frontend Changes (`static/js/stats.js`, `static/js/app.js`, `static/index.html`, `static/styles.css`)

- **Top bar:** `Solo | Battle | Gacha | House | Stats` + `?` guide pill + `🔥 streak` + `★ points`.
- **`static/js/stats.js` (`Stats` tab):**
  - **Profile & Name card:** Equipped cat pixel canvas, editable display name input + **Save** button (`POST /api/profile/update`), quick summary counters, and the **Device Sync Code** panel (16-char generation, copy, and link device).
  - **Progress Chart:** Filter pills (`All | 30s | 1m`, `All | Solo | Battle`), 5 KPI cards, and responsive inline SVG plotting chronological Net WPM (terracotta curve + soft fill) and Accuracy % (dashed matcha line) with interactive hover/click dot selection updating a crisp readout strip (`date · WPM · raw · acc · mode · cat`).
  - **Test Log Table:** Scrollable reverse-chronological list of logged runs with formatted local date/time, mode badge, WPM, raw WPM, accuracy %, cat name, and `+pts`.
- **First-Visit Landing View (`#landing-root`, wired in `app.js`):**
  - Renders cozy pixel **Mochi** preview, quick 3-card feature overview, dedicated **"No-Signup Saving & Secret Sync Code"** explanation card (including security tip), optional nickname input, collapsible Sync Code restore form, and **"Start Typing →"** button.

---

## 4. Verification Plan

1. **Rust tests (`cargo test`):**
   - `run_history` logs both Solo & Battle runs atomically; `get_stats` filters accurately by `duration` & `source` and computes exact `best_wpm`, `avg_wpm`, `avg_accuracy`, and `recent_10_avg_wpm`.
   - `generate_sync_code` emits 16-char `NEKO-XXXX-XXXX-XXXX-XXXX` codes; `LinkRateLimiter` returns `429 Too Many Requests` on the 6th failed attempt from the same IP within 5 minutes while leaving other IPs unaffected.
   - All 17 existing Phase 1–3 tests remain green.
2. **Lint & JS checks:**
   - `cargo clippy --all-targets -- -D warnings`, `node --test tests/typing-engine.test.mjs`, `node --check static/js/*.js`.
3. **Live server:**
   - Rebuild and restart `:3123` cleanly so the landing guide, Stats tab & chart, Display Name editor, and Sync Code hardening are live immediately.
