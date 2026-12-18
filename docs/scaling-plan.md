# Neko Type — Future Scaling Plan (Past One Machine)

Reference runbook for scaling Neko Type beyond its current single Fly.io machine (`256mb` RAM, `shared-cpu-1x`, 1 GB volume in `sin`). See [codebase-architecture.md](./codebase-architecture.md) for the overall app layout.

> **Rule of thumb:** Exhaust **Stage 1 (bigger single machine)** before taking on **Stage 2 (multi-machine)**. Because the backend is a single Rust binary, one properly sized node will comfortably hold several thousand concurrent users without distributed-state complexity.

---

## Baseline: Already Done (Single-Machine Free-Tier Prep)

- WAL SQLite with `PRAGMA synchronous = NORMAL`, `PRAGMA temp_store = MEMORY`, and `PRAGMA user_version = 1` gating legacy startup migrations ([src/db.rs](../src/db.rs)).
- Separate read-only SQLite connection (`read_conn`) for read paths, and async DB offload via `Db::run` (`tokio::task::spawn_blocking`).
- Batched `credit_battle_rewards` (one `IMMEDIATE` transaction per finished room), executed after dropping `room.inner`; `UpdateProfile` cat lookup also runs outside `room.inner` ([src/rooms.rs](../src/rooms.rs)).
- Bounded leaderboard queries (`WHERE pos <= 50 OR player_id = ?2`), 15s top-50 cache (`get_leaderboard_cached`), and in-memory `event_claims_cache` invalidated on claim/restore/nickname change.
- Lazy guest creation on `GET /api/profile` (first mutating `POST` provisions the DB row/cookie; [static/js/battle.js](../static/js/battle.js) ensures a session before opening `/ws/rooms`).
- Subresource caching (`public, max-age=300, stale-while-revalidate=3600` for `.js`/`.css`/`.svg`; `no-cache` for HTML) in [src/main.rs](../src/main.rs), `Cache-Control: public, max-age=15` on `/api/catalog`, and `private, max-age=15` on `/api/leaderboard`.
- Bounds & abuse guards: `PRIVATE_MAX_RACERS = 64`, `MAX_ACTIVE_ROOMS = 500`, `MAX_WS_CONNECTIONS = 1_200` (503 when full), `BROADCAST_CAPACITY = 32`, `30` WS msgs/sec per socket, `5` `CreatePrivate`/min per IP, `fly-client-ip` preferred in `client_ip` ([src/profile.rs](../src/profile.rs)), and `[http_service.concurrency]` (`soft_limit = 200`, `hard_limit = 1200`) in [fly.toml](../fly.toml).

---

## Stage 1: Vertical Scaling (Still 1 Machine — Do First)

Do these when hitting CPU throttling, RAM pressure, `503`s, or the 500-room cap on `256mb` / `shared-cpu-1x`:

- [ ] **Upgrade VM & stop cold starts** in [fly.toml](../fly.toml): bump to `2+` vCPUs (prefer `performance` CPU for steady 150ms ticks) and `1gb`–`2gb` RAM; set `min_machines_running = 1`; raise `[http_service.concurrency]` `soft_limit`/`hard_limit` to match.
- [ ] **Raise per-node room & WS limits** in [src/rooms.rs](../src/rooms.rs#L44-L45): bump `MAX_ACTIVE_ROOMS` (currently `500`) and `MAX_WS_CONNECTIONS` (currently `1_200`) proportionally to RAM.
- [ ] **Swap `read_conn` to a small read pool** in [src/db.rs](../src/db.rs#L507-L511): replace the single `Option<Mutex<Connection>>` with 4–8 read-only connections (or `r2d2`/`deadpool`) if read contention appears on 2+ vCPUs.
- [ ] **Add DB backups & housekeeping**: extend the `neko_data` volume as needed; add automated backups (e.g. Litestream to S3/R2); prune abandoned anonymous guest accounts and stale `sessions` (e.g. 0 runs and older than 30 days) on a periodic task.
- [ ] **Offload solo `DummyBot` practice** ([src/rooms.rs](../src/rooms.rs#L1896)): `start_practice` currently allocates a server room, WebSocket, and 150ms ticker per player. Move `DummyBot` simulation client-side if solo practice starts crowding `MAX_ACTIVE_ROOMS`.
- [ ] **Persist per-cat run counts** ([src/db.rs](../src/db.rs#L3145)): store a `runs` counter column on `player_cats` instead of `GROUP BY cat_id` over `run_history` when power users accumulate thousands of runs.
- [ ] **Optional binary trim**: add `[profile.release] strip = true` and `lto = "thin"` in [Cargo.toml](../Cargo.toml).

---

## Stage 2: Moving Past a Single Machine (Horizontal Scaling)

Running `fly scale count 2` today breaks because of the **7 single-node blockers** below. Every item under a required blocker must be resolved before removing `--ha=false`.

### 1. Replace Local SQLite with a Shared Database *(Required)*
- **Current blocker:** [fly.toml](../fly.toml#L15-L18) mounts a single-machine 1 GB Fly Volume (`neko_data` -> `/data/neko.db`), and [src/db.rs](../src/db.rs#L509) opens SQLite directly from local disk.
- **Action:**
  - Migrate persistence to **Postgres** (e.g. managed Postgres or Supabase/Neon, using `sqlx` or `deadpool-postgres`) — or a distributed SQLite service (e.g. Turso/libSQL) that supports strict single-writer transactions.
  - Keep **strict atomicity** on `event_claims` (`UNIQUE (cat_id)` / `PRIMARY KEY (event_id)` with `ON CONFLICT DO NOTHING`), `pull_gacha_inner` point deduction (lock the player row with `SELECT ... FOR UPDATE`), `restore_signed_backup`, and batched `credit_battle_rewards`.
  - Remove `[mounts]` from [fly.toml](../fly.toml) once migrated.
  - Replace startup `PRAGMA user_version` migrations with a versioned, lock-protected migration step executed via Fly's `[deploy] release_command` so multiple booting machines never race on DDL.
  - Verify `NEKO_BACKUP_SECRET` is configured as a real Fly secret (shared across all machines) rather than the dev fallback or a local `.env` file.

### 2. Route Multiplayer Rooms & Matchmaking Across Machines *(Required)*
- **Current blocker:** `RoomHub` ([src/rooms.rs](../src/rooms.rs#L206)) keeps `rooms`, `public_waiting`, 150ms tickers, and `broadcast` channels solely in local memory. `GET /api/rooms/{code}/qr.svg` ([src/qr.rs](../src/qr.rs)) also calls `hub.is_active_private_room(&norm)` in memory.
- **Recommended architecture (room-pinned routing via `fly-replay`):**
  - Keep each room authoritative on **one** machine so the 150ms ticker and 300ms duel parry QTE stay in-process with zero cross-node serialization hops.
  - Add a tiny shared **Redis** (e.g. Upstash) registry:
    - `room:<code> -> <machine_id>` (with TTL refreshed while the room lives; deleted on prune).
    - Global `public_waiting` matchmaking buckets keyed by `(region, duration_secs, race_style)` (region-scoped so players aren't matched across oceans against the 300ms parry window).
  - Pass the target room code on the WebSocket URL (e.g. `/ws/rooms?room=<code>`) — or add a `POST /api/rooms/route` pre-join endpoint — because today `join_private` only sends `code` inside the first WS JSON frame (after the HTTP upgrade has already landed on a machine).
  - When `/ws/rooms?room=<code>` or `GET /api/rooms/{code}/qr.svg` hits a machine that doesn't own `<code>`, look up `<machine_id>` in Redis and respond with the `fly-replay: instance=<machine_id>` header so Fly Proxy forwards the request/upgrade transparently (also check that private codes stay globally unique via Redis `SETNX`).
  - *(Alternative only if a single room must hold thousands of cross-node spectators: externalize fan-out via Redis Pub/Sub and distributed ticker leases.)*
  - If a single node eventually exceeds a few thousand rooms, shard `RoomHub.inner` (`Mutex<HubInner>`, [src/rooms.rs](../src/rooms.rs#L205)) with `dashmap` or fixed hash buckets.

### 3. Externalize In-Flight Solo Runs (`RunStore`) *(Required)*
- **Current blocker:** `RunStore` ([src/runs.rs](../src/runs.rs#L34)) stores active solo/quote/story runs in a local `Mutex<HashMap<String, RunRecord>>` (`MAX_ACTIVE_RUNS = 10_000`, 2h TTL). If `POST /api/runs/start` hits machine A and `POST /api/runs/finish` hits machine B, the user gets `404 run not found or expired`.
- **Action:** Move `RunStore` to Redis (`SETEX run:<id> 7200 <json>`, and atomic `GETDEL run:<id>` on finish to preserve replay protection) or an `active_runs` table in Postgres (`DELETE ... RETURNING`). Avoid purely stateless signed tokens unless paired with a spent-ID table, otherwise finished runs can be replayed.

### 4. Make In-Process Caches Multi-Node Safe *(Required)*
- **`event_claims_cache` ([src/db.rs](../src/db.rs#L512)) — critical:** Currently has **no TTL** and only invalidates inside the process that ran the write (`pull_gacha_inner`, `restore_signed_backup`, `update_profile`). Across 2+ machines, if machine A claims an exclusive event cat, machine B will keep showing it as unclaimed on `/api/catalog` and `/api/leaderboard` until restart (the DB `UNIQUE` constraint still blocks double-awards, but UI/rates go stale).
  - **Fix:** Store event claims in Redis (or add a short 5–15s TTL + broadcast invalidations via Redis Pub/Sub or Postgres `LISTEN/NOTIFY`).
- **`leaderboard_cache` ([src/db.rs](../src/db.rs#L513)) & viewer rank scaling:**
  - Move the 15s top-50 cache to Redis so N machines don't independently recompute the same query on expiry (and don't show up to 15s skew across nodes).
  - When `run_history` / `point_spends` grow into hundreds of thousands+ of rows, replace on-demand `ROW_NUMBER()` scans (especially the per-viewer `include_top = false` rank lookup for players outside top 50 in `query_leaderboard_rows`) with Redis Sorted Sets (`ZADD` / `ZREVRANGE` / `ZREVRANK`) or periodically refreshed materialized/summary tables.

### 5. Share Rate Limiters & Tighten Abuse Controls *(Required)*
- **Current blocker:** `LinkRateLimiter` ([src/profile.rs](../src/profile.rs#L23)) is a local `Mutex<HashMap<String, Vec<Instant>>>` guarding `/api/profile/link`, `/api/profile/backup/restore`, and `RoomHub.create_private_limiter`. Across N machines, a single IP gets `N×` the quota.
- **Action:**
  - Back per-IP rate limiting with Redis (`INCR` + `EXPIRE` or a Lua sliding window) and/or an edge WAF (e.g. Cloudflare).
  - Add IP rate limits on `GET /api/rooms/{code}/qr.svg`, `POST /api/runs/start`, and guest creation (`POST /api/profile/update` when creating a new row).
  - Keep `MAX_WS_CONNECTIONS` and `MAX_ACTIVE_ROOMS` **per-machine** (they guard local memory/CPU).

### 6. Content-Hash Static Assets & Offload to Edge *(Required for Rolling Deploys)*
- **Current blocker:** [src/main.rs](../src/main.rs#L71-L80) serves unbundled, unhashed files from `static/` with `max-age=300`. During a rolling deploy, a browser can load `index.html` from v2 and a JS module from v1 (or a 5-minute cached v1 file) and break on changed exports.
- **Action:**
  - Add a minimal build step (e.g. `esbuild` or a content-hash manifest) to emit hashed filenames and serve them with `Cache-Control: public, max-age=31536000, immutable` (keeping `index.html` at `no-cache`).
  - Serve static assets via Fly's `[[statics]]` (or a CDN) so app machines only handle `/api/*` and `/ws/*`.

### 7. Zero-Downtime Deploys, Draining & Observability *(Required)*
- **Deploy config:**
  - In [.github/workflows/deploy.yml](../.github/workflows/deploy.yml#L34), remove `--ha=false` (and consider changing line 25 from `node --test tests/typing-engine.test.mjs` to `node --test tests/*.test.mjs`).
  - In [fly.toml](../fly.toml#L7-L8), change `strategy = "immediate"` to `rolling` (or `bluegreen`).
  - Set `min_machines_running >= 1` in each active region and disable `auto_stop_machines` on stateful room-hosting machines (or verify Fly Proxy's `auto_stop_machines` behavior does not terminate idle-looking WebSockets during lobby waits).
- **Graceful shutdown & room draining:**
  - Add `.with_graceful_shutdown(...)` (`SIGTERM`/`SIGINT`) to `axum::serve` in [src/main.rs](../src/main.rs).
  - On shutdown signal, flip a `draining: AtomicBool` flag so the machine stops accepting new rooms/matchmaking entries (routing new joins elsewhere via `fly-replay` / Redis), wait up to ~70s (matching Fly `kill_timeout`) for active 30s/60s races and duels to finish, and then exit.
  - Add bounded automatic reconnect/rejoin with backoff in [static/js/battle.js](../static/js/battle.js) for transient drops.
- **Observability:** Emit metrics (Prometheus/OpenTelemetry via Fly Metrics) for `active_ws`, `active_rooms`, room tick-loop lag, DB query duration, cache hit rate, `503` WS rejections, and `429` rate limits before changing machine counts or adding regions.

---

## Suggested Multi-Machine Rollout Order

1. **Metrics** (measure CPU, RSS, DB latency, tick lag, WS/room counts on the single node first).
2. **Stage 1 vertical bump** + automated SQLite backups.
3. **Database migration** (SQLite -> Postgres + `release_command` migrations; verify `event_claims` uniqueness and reward batching).
4. **Redis integration** (`RunStore` via `GETDEL`, `event_claims` & leaderboard caches, shared `LinkRateLimiter`).
5. **Hashed static assets + edge serving** (safe for mixed-version rolling deploys).
6. **Room-pinned routing** (Redis room registry + matchmaking + `?room=<code>` + `fly-replay` on `/ws/rooms` and `/api/rooms/{code}/qr.svg`).
7. **Graceful shutdown + multi-machine deploy** (drop `--ha=false` and `strategy = "immediate"`, scale to 2+ machines, then add regions with region-scoped public queues).
