# Neko Type — Codebase & Multiplayer Walkthrough

Neko Type is a **single-binary Rust web app** (`axum 0.8`, `tokio`, bundled `rusqlite`) serving a **zero-build vanilla ES-module frontend** (`static/`). There is no bundler, frontend framework, or external database server. All active multiplayer state and in-flight solo runs live in memory; finished runs, accounts, inventory, and leaderboards live in a single SQLite file in WAL mode.

---

## 1. Big Picture & Deployment

```mermaid
flowchart LR
    Browser["Browser SPA (static/index.html + ES modules)"]
    Router["Axum Router (src/main.rs)"]
    Static["Static Assets (ServeDir + ServeFile /room/code)"]
    HTTP["REST Handlers (profile.rs, runs.rs, qr.rs)"]
    WS["WebSocket Handler (/ws/rooms in rooms.rs)"]
    RunStore["RunStore (in-memory Mutex HashMap)"]
    Limiter["LinkRateLimiter (in-memory per-IP)"]
    Hub["RoomHub (in-memory rooms + 150ms tickers)"]
    DB["Db (Mutex Connection -> SQLite WAL)"]

    Browser -->|"HTML/CSS/JS"| Router
    Browser -->|"JSON + neko_session cookie"| Router
    Browser <-->|"JSON over WS"| Router
    Router --> Static
    Router --> HTTP
    Router --> WS
    HTTP --> RunStore
    HTTP --> Limiter
    HTTP --> DB
    WS --> Hub
    Hub -->|"cat lookup & run rewards"| DB
```

- **Build & runtime** — [Dockerfile](../Dockerfile) compiles the release binary with [data/words.txt](../data/words.txt) (304 lines) and [data/quotes.json](../data/quotes.json) (184 quotes: 100 short, 44 medium, 40 long) embedded via `include_str!`, then copies only the binary and `static/` into `debian:bookworm-slim`.
- **Hosting** — [fly.toml](../fly.toml) and [.github/workflows/deploy.yml](../.github/workflows/deploy.yml) deploy a **single** Fly.io machine (`--ha=false`, region `sin`, 256 MB RAM, 1 shared CPU, `min_machines_running = 0` with auto-stop/start) backed by a 1 GB persistent volume at `/data/neko.db`.
- **Tests** — Rust unit/integration tests live inline under `#[cfg(test)]` in `src/*.rs` (`cargo test`). Frontend tests use Node's built-in test runner under `tests/*.test.mjs` (`node --test tests/*.test.mjs`; [.github/workflows/deploy.yml](../.github/workflows/deploy.yml) currently executes only [tests/typing-engine.test.mjs](../tests/typing-engine.test.mjs)).

---

## 2. Frontend (Zero-Build SPA)

All UI lives in [static/index.html](../static/index.html) and [static/styles.css](../static/styles.css), loaded via `<script type="module" src="/js/app.js">`.

### Shell, Routing & Boot

- **View switching** — Every screen (`landing-root`, `play-hub`, `solo-mode-hub`, `battle-root`, `leaderboard-root`, `gacha-root`, `cats-root`, `house-root`, `stats-root`, `typing-section`, `results-card`) is a `<section>` toggled with the `hidden` attribute by `switchNav` in [static/js/app.js](../static/js/app.js).
- **No-cache revalidation** — Because ES modules are not content-hashed, `revalidate_static_assets` middleware in [src/main.rs](../src/main.rs) attaches `Cache-Control: no-cache` to every non-`/api/`, non-`/ws/` response so browsers revalidate after deploys.
- **Bootstrap sequence** — [static/js/app.js](../static/js/app.js) calls `GET /api/catalog` and `GET /api/profile` in parallel (hydrating cat palettes/outfits into `cat-sprites.js`, rendering the active event banner, and minting the guest `neko_session` cookie if new). It then checks `window.location.pathname` against `/^\/room\/([A-Za-z0-9]{4,10})\/?$/` to auto-join invite links; otherwise it opens `house` for returning players or `guide` (landing) for first-time visitors.
- **State management** — No store library. [static/js/app.js](../static/js/app.js) holds `catalogData` and `profileData` in module scope and pushes updates down to each controller via `applyProfileEverywhere(prof)`. Controllers receive `onProfileRefresh` / `onEquipCat` callbacks to pull fresh server state after mutations. `localStorage` only stores UI preferences (nickname fallback, selected cat/style/weapon, color-blind mode, welcome flag, dismissed event banners, dummy WPM).

### Module Map (`static/js/`)

| Layer | Files | Responsibility |
| --- | --- | --- |
| Orchestrator | [app.js](../static/js/app.js) | Boot, nav, solo modes (Free/Quotes/Train/Journey), prefetching next solo word batch, input listeners, and `typingHost` adapter passed into `battle.js` |
| Typing core | [typing-engine.js](../static/js/typing-engine.js), [typing-view.js](../static/js/typing-view.js) | Pure typing state machine (smart backspace across earlier mistakes, instant finish on final char, local `scoreRun` mirroring Rust `runs::score_run`) and DOM renderer with frame-rate-independent `requestAnimationFrame` exponential-glide caret/scrolling |
| Procedural art | [cat-sprites.js](../static/js/cat-sprites.js), [weapons.js](../static/js/weapons.js) | 16×12 palette-driven pixel cat sprites (hydrated from `/api/catalog`), accessories, 38×24 Bongo Cat, and duel weapon metadata/pixel drawing |
| Canvas scenes | [training-track.js](../static/js/training-track.js), [coffee-scene.js](../static/js/coffee-scene.js), [journey-scene.js](../static/js/journey-scene.js), [landing-hero.js](../static/js/landing-hero.js) | Low-res pixel canvases (`360×96`, etc.) for solo oval track (also reused for `track` battles), 2-cat coffee chat, 8-chapter Journey backgrounds, and landing art |
| Multiplayer UI | [battle.js](../static/js/battle.js), [race-track.js](../static/js/race-track.js), [duel-arena.js](../static/js/duel-arena.js) | WebSocket lifecycle, lobbies, ready/ping/spectator/QR UI, sprint renderer (`space`/`beach`/`city`), and 1v1 dojo arena |
| Meta controllers | [gacha.js](../static/js/gacha.js), [cats.js](../static/js/cats.js), [house.js](../static/js/house.js), [stats.js](../static/js/stats.js), [leaderboard.js](../static/js/leaderboard.js) | Gacha rolls & 1-of-1 event UI, wardrobe & per-cat stats, grid-based house editor + 4× PNG export, history/heatmap/sync/backup, and global ranks |

---

## 3. Backend (Rust & Axum)

[src/main.rs](../src/main.rs) shares an `AppState` across all handlers using Axum's `FromRef`:

- `runs: Arc<RunStore>` — pending solo runs (2-hour TTL, max `10_000` entries).
- `rooms: Arc<RoomHub>` — live multiplayer and practice rooms (max `500` active rooms).
- `db: Arc<Db>` — SQLite wrapper.
- `link_limiter: Arc<LinkRateLimiter>` — per-IP failure limiter (5 failures per 300 s window, max `10_000` tracked IPs) shared by `/api/profile/link` and `/api/profile/backup/restore`.
- `backup_secret: BackupSecret` — loaded from `NEKO_BACKUP_SECRET`, falling back to `.env` or a dev constant.

### Modules & Routes

| Module | Endpoints / Role |
| --- | --- |
| [src/runs.rs](../src/runs.rs) | `GET /api/health`, `POST /api/runs/start`, `POST /api/runs/finish`. Issues a 16-byte hex `run_id` + word list (180 words for `30s`, 360 for `60s`, a quote, or an unlocked Journey chapter). `take_run` pops the run once and `score_run` computes canonical Net/Raw WPM, accuracy, laps (`150` chars/lap), and base points (`correct_chars × 1.2 × accuracy%`, requiring `net_wpm > 0` and `accuracy >= 50%`), then credits via SQLite. |
| [src/profile.rs](../src/profile.rs) | `GET /api/catalog`, `GET /api/profile`, `POST /api/profile/{update,sync-code,link,logout}`, `GET /api/profile/backup`, `POST /api/profile/backup/restore`, `GET /api/stats`, `GET /api/leaderboard`, `POST /api/gacha/pull`, `POST /api/cats/{buy-accessory,outfit}`, `GET /api/cats/stats`, `POST /api/house/{upgrade,cats,buy-decor}`, `PUT /api/house/layout`. |
| [src/catalog.rs](../src/catalog.rs) | Static source of truth for **30 cats** (10 Common, 8 Rare, 6 Epic, 4 Legendary, 1 God, 1 Event: `santa` for `xmas-2026`), 4 house tiers, wall/floor themes, 12 decor items, 15 accessories (including exclusive `traveler_cap` for Journey Ch. 8), 8 story chapters, and gacha roll/guarantee logic (x1 = 150, x5 = 675 with 1 Rare+, x100 = 13,500 with 1 Epic+ and 2 other Rare+). |
| [src/rooms.rs](../src/rooms.rs), [src/duel.rs](../src/duel.rs), [src/bots.rs](../src/bots.rs) | `GET /ws/rooms`, room matchmaking/state machine, pure 1v1 combat resolver, and bot pacing simulation (detailed in Section 5). |
| [src/qr.rs](../src/qr.rs) | `GET /api/rooms/{code}/qr.svg` — generates an uncached SVG QR code pointing to `{origin}/room/{code}` for active private rooms, sanitizing `Host` and `X-Forwarded-Proto`. |
| [src/words.rs](../src/words.rs), [src/quotes.rs](../src/quotes.rs) | Compile-time embedded word and quote loaders; `generate_batch` avoids adjacent duplicate words; `pick_quote` supports `exclude_id`. |

### Sessions, Sync Codes & Signed Backups

- **Guest-first auth** — `ensure_player` in [src/profile.rs](../src/profile.rs) reads the 64-hex `neko_session` cookie (`HttpOnly; SameSite=Lax; Max-Age=31536000`, plus `Secure` when `X-Forwarded-Proto: https`). Missing or unknown cookies automatically create a `Guest-Neko-XXXX` row (seeded with 150 points, `mochi`, starter wall/floor, cushion, and bowl) and store only the **SHA-256 hash** of the token in `sessions`.
- **Cross-device sync codes** — `NEKO-XXXX-XXXX-XXXX-XXXX` (16 random chars from a 32-char unambiguous alphabet = 80 bits of entropy; stored both hashed in `sync_hash` for lookup and plaintext in `sync_code` for display). Linking replaces the caller's old session token with a new session attached to the target `player_id`.
- **Signed backups ("Option C" restore)** — `GET /api/profile/backup` exports an envelope `{ v: 1, payload, sig }` signed with RFC 2104 HMAC-SHA256 (up to 500 recent runs, 512 KB cap). On restore (`restore_signed_backup` in [src/db.rs](../src/db.rs)), after constant-time signature verification and catalog allow-list validation: if `player_id` already exists in SQLite it returns `mode: "relinked"` without overwriting live state (preventing save-scumming); if absent (e.g., DB reset) it atomically restores the snapshot (`mode: "restored"`), protecting 1-of-1 `event_claims`.

---

## 4. Database (SQLite in WAL Mode)

[src/db.rs](../src/db.rs) wraps a single `rusqlite::Connection` inside `std::sync::Mutex<Connection>`. On startup `Db::init` enables `PRAGMA journal_mode = WAL`, `foreign_keys = ON`, and `busy_timeout = 5000`, runs `CREATE TABLE IF NOT EXISTS`, executes idempotent `ALTER TABLE` / rename (`capu` → `sora`) migrations, and backfills legacy `point_spends` once. Every mutating operation uses `TransactionBehavior::Immediate`.

```mermaid
erDiagram
    players ||--o{ sessions : has
    players ||--o{ player_cats : owns
    players ||--o{ player_accessories : owns
    players ||--o{ player_story : clears
    players ||--o{ player_decor : owns
    players ||--o{ house_placements : places
    players ||--o{ run_history : logs
    players ||--o{ point_spends : spends
    players ||--o{ event_claims : wins

    players {
        TEXT id PK
        TEXT sync_hash UK
        TEXT sync_code
        TEXT nickname
        TEXT active_cat_id
        INTEGER points
        INTEGER house_tier
        TEXT wall_theme
        TEXT floor_theme
        INTEGER streak_days
        INTEGER best_streak
        TEXT last_daily_date
        INTEGER total_runs
        INTEGER best_wpm
        INTEGER created_at
    }
    sessions {
        TEXT token_hash PK
        TEXT player_id FK
        INTEGER created_at
    }
    player_cats {
        TEXT player_id PK
        TEXT cat_id PK
        INTEGER count
        INTEGER in_house
        INTEGER discovered_at
        TEXT hat_id
        TEXT necklace_id
    }
    player_accessories {
        TEXT player_id PK
        TEXT accessory_id PK
        INTEGER purchased_at
    }
    player_story {
        TEXT player_id PK
        TEXT chapter_id PK
        INTEGER best_stars
        INTEGER best_wpm
        INTEGER completed_at
    }
    player_decor {
        TEXT player_id PK
        TEXT item_id PK
        INTEGER owned_count
    }
    house_placements {
        INTEGER id PK
        TEXT player_id FK
        TEXT item_id
        TEXT zone
        INTEGER gx
        INTEGER gy
    }
    run_history {
        INTEGER id PK
        TEXT player_id FK
        TEXT source
        TEXT mode
        INTEGER duration_secs
        INTEGER net_wpm
        INTEGER raw_wpm
        REAL accuracy
        REAL laps
        TEXT cat_id
        INTEGER points_awarded
        INTEGER created_at
    }
    point_spends {
        INTEGER id PK
        TEXT player_id FK
        INTEGER amount
        TEXT reason
        INTEGER created_at
    }
    event_claims {
        TEXT event_id PK
        TEXT cat_id UK
        TEXT player_id FK
        INTEGER claimed_at
    }
```

Notable persistence details:

- **Economy & bonuses** — `credit_run_reward` in [src/db.rs](../src/db.rs) adds the house bonus (sum of rarity bonus + friendship bonus `+1%` per 100 runs with that cat, derived on the fly from `run_history`, capped at `50%`) plus the daily UTC streak bonus (`30 + 15 × (streak - 1)`, capped at `150`). Ineligible runs (`net_wpm == 0` or `accuracy < 50%`) still increment `total_runs` and log a 0-point row in `run_history`.
- **1-of-1 seasonal event claims** — `pull_gacha_inner` checks `event_claims`, drops the `Db` mutex while rolling (allowing a 5-second `EVENT_RACE_WINDOW_SECS` overlap when `expected_event_id` matches), then re-acquires the lock and executes `INSERT OR IGNORE INTO event_claims`. Whoever inserts first wins the cat; a simultaneous loser receives `2,000` compensation points instead.
- **Themes inside `player_decor`** — Wall and floor themes are stored as `wall:<id>` and `floor:<id>` keys alongside furniture counts.
- **Leaderboards** — `get_leaderboard` computes `wpm` (via `ROW_NUMBER() OVER (PARTITION BY player_id ...)`), `tests` (run count), and `spent` (`SUM(point_spends.amount)`) over `all`, `week` (7 UTC days including today), or `day`, returning the top 50 plus the viewer's own `me` row.
- **What is not in the DB** — Multiplayer rooms, rosters, live ticks, duel rounds, and pending solo `RunStore` entries are strictly ephemeral. Only the final summary of a finished race or duel match is written to `run_history` (`source = 'battle'`, or `source = 'solo', mode = 'train'` for Solo Train) and `players`.

---

## 5. Deep Dive: How Multiplayer Works

Multiplayer is **server-authoritative over a single WebSocket endpoint** (`GET /ws/rooms`) carrying tagged JSON messages, paired with a reusable typing bridge (`typingHost`) on the client.

### 5.1 Concurrency Model & Locking

In [src/rooms.rs](../src/rooms.rs):

- **`RoomHub`** owns `inner: Mutex<HubInner>` containing `rooms: HashMap<String, Arc<Room>>` (keyed by 6-char room code) and `public_waiting: HashMap<(u16, String), String>` (one open public lobby per `(duration_secs, race_style)` bucket).
- **Each `Room`** owns `inner: Mutex<RoomInner>` and a `tokio::sync::broadcast::Sender<String>` (capacity `64`).
- **One ticker task per room** — `spawn_ticker` spawns a `tokio` task ticking every `TICK_INTERVAL_MS = 150` ms. It calls `room.tick(...)`, which returns a `TickAction { broadcasts, clear_public_key, prune_room }`. When `prune_room` is true, the room is removed from `HubInner` and the task exits.
- **One socket task per player** — `ws_rooms` resolves `player_id` **once** from the `neko_session` cookie on the HTTP upgrade (it does not create a guest; the client's `GET /api/profile` boot handles that), caps frames at `64 KB`, and runs `handle_socket`. Once joined, `tokio::select!` multiplexes `socket.recv()` and `rx.recv()`. On disconnect/close/drop, `leave_room` runs automatically.
- **Deadlock avoidance & lag recovery** — `hub.inner` and `room.inner` are never held simultaneously: callers clone `Arc<Room>` and drop `hub.inner` before locking `room.inner`, and drop `room.inner` before re-locking `hub.inner` to prune or clear `public_waiting`. If a slow client overflows the 64-slot broadcast channel (`RecvError::Lagged`), `handle_socket` sends a fresh full `RoomState` snapshot instead of disconnecting.
- **Lock-order caveat** — `db` (`std::sync::Mutex<Connection>`) *is* acquired while holding `room.inner` during `finalize_race_locked`, `finalize_duel_match_locked`, duel forfeits, and `UpdateProfile`. It cannot deadlock (because `db` never calls `rooms`), though SQLite writes execute synchronously on a Tokio worker thread while that room is locked.

### 5.2 Four Entry Flows (Including Solo Train)

Every room — even **Solo → Train** — runs through `RoomHub`:

| Flow | Client trigger | Cap | Match start & bots | Persistence |
| --- | --- | --- | --- | --- |
| **Public Race** (`space`, `track`, `beach`, `city`) | `join_public` | 4 | Reuses `public_waiting[(dur, style)]`. Auto-ready. Starts immediately when 4/4 join, or auto-fills remaining seats with bots after `15s`. | `source = "battle"`, `mode = NULL`, rank bonus `+15 / +8 / +4` (if ≥2 racers) |
| **Public 1v1 Duel** (`duel`) | `join_public` | 2 | Same matchmaking keyed on `(10, "duel")`. Starts at 2/2 or fills 1 bot after `15s`. | `source = "battle"`, `mode = "duel"`, `duration_secs = 0`, winner `+30` / ≥1 round won `+10` |
| **Private Room** (Race or Duel) | `create_private` / `join_private` | Unlimited humans (race) / 2 (duel) | 6-char code from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no `I/O/0/1`). Share link `/room/{code}` + SVG QR. Host is always `ready`, can switch race style, add bots (max 3 race / 1 duel), `ping_player` (5s cooldown), `start_race`, and `rematch`. Unready humans become `spectating = true`. In a 2-person private duel where only 1 is ready, a `temp_bot = true` fills in and is purged on `rematch`. | Same as Public Race / Duel |
| **Solo Practice (Train)** | `start_practice` | 1 human + `DummyBot` | Private duel room with `practice_dummy_wpm = Some(20..=160)`. Rejects `join_private`. Starts countdown immediately against a `Sword`-wielding `DummyBot`. | `source = "solo"`, `mode = "train"`, no win/round bonus |

If a private room's host leaves, host ownership migrates to the next connected human (and sets them `ready = true` if in `Waiting`).

### 5.3 WebSocket Protocol

- **Client → Server (`ClientMsg`)**: `join_public`, `create_private`, `join_private`, `start_practice`, `update_profile`, `set_style`, `set_weapon`, `set_ready`, `ping_player`, `add_bot`, `start_race`, `rematch`, `progress { chars, wpm }`, `submit { completed_words, current_word, elapsed_ms, keystrokes }`, `parry_press { round }`, `leave`.
- **Server → Client (`ServerMsg`)**: `welcome { you_id }`, `room_state` (full snapshot; `words` included only during `countdown`, `racing`, and `collecting`), `race_tick { remaining_ms, racers }`, `race_ending`, `duel_parry_qte`, `duel_round_result`, `ready_ping`, `race_results { standings }`, `error { message }`.
- **Identity & cosmetics verification** — On join and `update_profile`, `resolve_human_cat` checks `db.owns_cat` (falling back to `mochi`) and pulls `hat_id` and `necklace_id` straight from SQLite, so clients cannot spoof unowned cats or outfits.

### 5.4 Room State Machine

```mermaid
stateDiagram-v2
    [*] --> Waiting: create_public / create_private
    [*] --> Countdown: start_practice
    Waiting --> Countdown: public full or 15s wait expired / host start_race
    Waiting --> [*]: empty (immediate if public, 15s grace if private)
    Countdown --> Racing: 3s elapsed (2s for duel round 2+)
    Racing --> Collecting: duration_secs elapsed (broadcast race_ending)
    Racing --> DuelParryQte: duel all finished early + eligible human Katana
    Racing --> DuelIntermission: duel all finished early (no human parry)
    Collecting --> Finished: race all submitted or 2.5s grace
    Collecting --> DuelParryQte: duel round end + eligible human Katana
    Collecting --> DuelIntermission: duel round end (no human parry)
    DuelParryQte --> DuelIntermission: parry_press or delay+window+150ms timeout
    DuelIntermission --> Countdown: 2.4s elapsed and no KO (round + 1)
    DuelIntermission --> Finished: 2.4s elapsed and KO
    Countdown --> Finished: duel human forfeits (hp = 0)
    Racing --> Finished: duel human forfeits (hp = 0)
    Finished --> Waiting: host rematch (private)
    Finished --> Countdown: host rematch (practice)
    Finished --> [*]: empty (15s grace; immediate if practice)
```

*(Any active phase `Countdown`, `Racing`, `DuelParryQte`, or `DuelIntermission` also prunes immediately when `connected_humans == 0`.)*

### 5.5 Live Sync, Prediction & Canonical Scoring

1. **Client bridge** — [static/js/app.js](../static/js/app.js) exposes `typingHost` to [static/js/battle.js](../static/js/battle.js). On `countdown`, `prepareBattleWords` renders the server's batch with input locked. On `racing`, `startBattleTyping` unlocks input and calls `engine.startNow(now)` (keyed by `lastLoadedWordsKey` / `lastStartedRaceKey` so duplicate `RoomState` snapshots or lag resyncs are idempotent).
2. **150 ms loop** — While `racing`, `battle.js` sends `progress { chars, wpm }` every `150 ms` (clamped server-side to `max_chars` and `350` WPM). Every `150 ms`, the room ticker advances all bots and broadcasts `race_tick`.
3. **Smooth client rendering** — Renderers never wait on a round trip for the local cat:
   - [static/js/race-track.js](../static/js/race-track.js) (`space`, `beach`, `city`) sets the local target to `Math.max(serverChars, localTrackChars)`, interpolates `displayChars` toward `target` each frame (`diff * Math.min(1, dt * 9)`), and displays a "top 4 + you" spotlight when a private room has more than 6 racers.
   - [static/js/training-track.js](../static/js/training-track.js) reuses the solo oval track in `mode = 'battle'` for the `track` style.
   - [static/js/duel-arena.js](../static/js/duel-arena.js) drives the left/right dojo fighters, HP pips, weapon animations, Mark reticle, and parry banner.
4. **Canonical finish** — When the server clock hits `duration_secs` (`30s`, `60s`, or `10s` for duels), the server moves to `Collecting` and sends `race_ending`. Clients call `forceCollectSubmission` and send `submit` (players who finish all words early submit immediately). The server scores each submission with the **exact same** `runs::score_run` used in solo mode. If a client disconnects or never submits within `2500 ms`, the server falls back to their last clamped `progress.chars` with `0%` accuracy and `0` points (and skips crediting DB rewards for non-submitted race racers). Once `race_results` arrives, `battle.js` triggers `onProfileRefresh()` to update the header points/streak.

### 5.6 1v1 Duel Combat, Weapons & Katana Parry QTE

Duel rules are isolated as pure functions in [src/duel.rs](../src/duel.rs): each fighter starts at **`5 HP`** (`DUEL_MAX_HP = 5`) and fights **`10s` short-quote rounds** until KO (or disconnect forfeit, which sets the leaver's `hp = 0` and immediately finalizes the match). Round winner is picked by higher Net WPM, breaking ties by accuracy (`>= 0.05` diff); exact ties or double-0 WPM resolve as `Clash` (`0 dmg`).

| Weapon | Behavior in `resolve_exchange` |
| --- | --- |
| **Sword** (default) | `1 dmg`, or `2 dmg` (`crit`) at `100%` accuracy. |
| **Bow** *(aliases `staff`, `book`)* | Unmarked hit deals `1 dmg` and applies `marked` for the **next round only**. Hitting a `marked` foe consumes it for `2 dmg` (or `3 dmg` `crit` at `100%`). Mark expires on loss, clash, or parry. |
| **Katana** | Unarmed win deals `1 dmg`. Losing with `100%` accuracy, zero unfixed char errors (`clean_chars`), and either `finished_prompt` or (`wpm >= 30` and `wpm >= 50%` of attacker WPM) unlocks a parry. A successful parry blocks all damage, resets the attacker's `hammer_streak` / `iai_armed`, and sets `iai_armed = true`. Next win at `100%` unleashes `Iai` for **`5 dmg` (one-shot)**; winning below `100%` deals `1 dmg` and spends `iai_armed`. |
| **Hammer** | Consecutive wins ramp damage `1 → 2 → 3` (`hammer_streak`, capped at 3), no 100% crit. Resets to `0` on loss or parry. |

```mermaid
sequenceDiagram
    participant A as Attacker Client
    participant S as RoomHub (Server)
    participant D as Defender (Katana)

    A->>S: submit (faster WPM)
    D->>S: submit (slower, 100% acc, clean)
    Note over S: can_attempt_parry == true; pick delay_ms in 600..=1200ms
    S-->>A: duel_parry_qte (delay_ms, window_ms=500)
    S-->>D: duel_parry_qte (delay_ms, window_ms=500)
    Note over D: Locks typing; Space/tap ignored for 250ms stray grace
    D->>S: parry_press (round)
    Note over S: Check elapsed_ms in delay_ms .. delay_ms + 650ms
    S-->>A: duel_round_result (parried or hit, HP, statuses)
    S-->>D: duel_round_result (parried or hit, HP, statuses)
    Note over S: DuelIntermission 2400ms, then Countdown or RaceResults
```

*(If the defender is a **bot**, no QTE is broadcast — the server rolls immediately using `duel_bot_parry_chance`: `40%` for `<= 70` WPM, `60%` for `<= 90`, `80%` above `90`.)*

### 5.7 Bot Simulation

[src/bots.rs](../src/bots.rs) picks unused names (`TamaBot`, `YuzuBot`, `NoriBot`, `BobaBot`, `KuroBot`, `PuddingBot`, or `NekoBot-XX`) and non-Legendary/God/Event cats. Each bot rolls a `base_wpm` across three uniform tiers (`50–70`, `71–90`, `91–110`). On each 150 ms tick, `step_bot` multiplies speed by a sinusoidal cadence wave (`±14%`) and occasional hesitation dips (`0.45×` when `sin(...) > 0.88`). Practice `DummyBot` divides `target_wpm` by `BOT_HESITATION_FACTOR = 0.913` so its net average matches the slider. In duels, bots keep the same `base_wpm` across rounds and re-roll accuracy (`20%` chance of `100%`, otherwise `93–98.5%`) and wave phases each round; duel bots get randomized weapons when spawned (except `DummyBot`, which always holds `Sword`).

---

## 6. Notable Trade-offs & Known Caveats

- **Single-instance by design** — `RoomHub`, `RunStore`, `LinkRateLimiter`, and SQLite are all process-local. Scaling beyond one Fly.io machine would require moving session, rate-limit, and room state to shared infrastructure and replacing SQLite.
- **No mid-race reconnect** — Closing or refreshing the tab calls `leave_room`, marking the racer `connected = false` (or forfeiting a duel). Private `Waiting`/`Finished` rooms stay alive for `15s` when empty, but rejoining assigns a new `p<N>` ID and fails if a race is already running.
- **Server-trusted client timing fields** — As noted in `ponytail:` comments inside [src/runs.rs](../src/runs.rs), `score_run` enforces bounds (`elapsed_ms` window, `MAX_NET_WPM = 350`, `MAX_EXTRA_CHARS = 10`, keystroke cap), but still trusts client-reported `elapsed_ms` within that window and raw `keystrokes` counts for accuracy/raw WPM. Also, `battle.js` does not resync the local countdown display from `race_tick.remaining_ms`; instead, the server's `race_ending` signal enforces the cutoff.
- **Minor race/edge details** — In `join_public` ([src/rooms.rs](../src/rooms.rs)), two simultaneous first-joiners can each create a public room because `hub.inner` is dropped between lookup and creation (both still work and fill with bots). On join, `room.tx.subscribe()` runs before `room.tx.send(state_msg)`, so a joining client can receive its initial `RoomState` twice (handled idempotently in `battle.js`). And `is_active_private_room` checks `!inner.is_public` without excluding practice rooms, though `join_private` does reject them.
- **Leftover Phase 12 (Book → Bow) hooks** *(as of commit `2d51a2d`)* — [static/js/typing-view.js](../static/js/typing-view.js) still imports the removed `ELEMENT_ORDER`/`ELEMENTS` exports from [static/js/weapons.js](../static/js/weapons.js), and [static/js/battle.js](../static/js/battle.js) still checks `spell_words` / `staff`.
