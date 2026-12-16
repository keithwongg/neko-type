# Neko Type — Phase 3 Design Specification (SQLite Persistence, Cat Gacha, Daily Streaks & Cat House)

**Date:** 2026-12-16
**Status:** Draft for review
**Scope:** Embedded SQLite persistence (`rusqlite`), automatic guest cookie + optional Sync Code cross-device recovery, server-authoritative Neko Points economy & UTC daily streaks, 16-cat procedural roster with accessories, gacha machine & Cat Dex, and an upgradeable (`4 → 7 → 12 → 18` slots) interactive pixel-art Cat House with click-to-place furniture and themes.
**Prerequisites:** Builds directly on Phase 1 ([2026-12-16-neko-type-phase1-design.md](2026-12-16-neko-type-phase1-design.md)) and Phase 2 ([2026-12-16-neko-type-phase2-design.md](2026-12-16-neko-type-phase2-design.md)).
**Execution policy:** Planned with Superpowers; implemented with Ponytail (simplest working code, bundled SQLite, single source of truth catalog, atomic transactions, zero bloat).

---

## 1. Goals & Core Game Loop

1. **Type (Solo or Battle)** → earn server-validated **Neko Points** + **House Cozy Bonus** (`+1%`–`+50%` from cats lounging in your house) + **Daily Streak Bonus** (first valid run of each UTC day).
2. **Pull Gacha (`Gacha` tab)** → discover up to **16 pixel cats** across 4 rarities (Common, Rare, Epic, Legendary), each with its own palette, 6-band Nyan Cat rainbow trail, and optional pixel accessory (leaf, ribbon, glasses, wizard hat, crown, halo, etc.).
3. **Equip Everywhere** → any owned cat works automatically as your Solo track runner, Battle racer (Nyan Cat & Running Track), Bongo Keyboard Cat, and Cat House resident.
4. **Build & Decorate Your Cat House (`House` tab)** → start in the **Cozy Studio** (`4` cat slots, starter cushion + bowl), place owned cats inside for a points boost, buy pixel furniture & wall/floor themes, place them on a clickable pixel room grid, and upgrade to bigger houses (`4 → 7 → 12 → 18` slots).
5. **Frictionless Persistence** → automatic `HttpOnly` guest cookie starts saving immediately with zero signup; optional secret Sync Code (`NEKO-XXXX-XXXX-XXXX`) links additional browsers/devices to the same account without logging out existing sessions.

---

## 2. Architecture & File Layout

### Minimal Crate Additions (`Cargo.toml`)
- `rusqlite = { version = "0.32", features = ["bundled"] }` (compiles SQLite 3 directly into the binary — zero OS `libsqlite3` dependency on Fly.io/VPS).
- `sha2 = "0.10"` (SHA-256 hashing of session tokens and sync codes).
- No date library needed: pure 10-line UTC `YYYY-MM-DD` civil-date helper from `SystemTime::UNIX_EPOCH`.

### New & Updated Files
```text
neko-type/
├── Cargo.toml                  # + rusqlite (bundled), + sha2
├── src/
│   ├── main.rs                 # + Db init (NEKO_DB_PATH, default data/neko.db), Phase 3 routes
│   ├── catalog.rs              # NEW: 16 cats, 4 house tiers, wall/floor themes, 12 decor items, gacha rates
│   ├── db.rs                   # NEW: WAL SQLite schema, sessions/sync-code auth, atomic economy/gacha/house ops
│   ├── profile.rs              # NEW: cookie helper + REST handlers (/api/catalog, /api/profile/*, /api/gacha/*, /api/house/*)
│   ├── runs.rs                 # Hook /api/runs/finish into Db::credit_run_reward via session cookie
│   ├── bots.rs                 # Pick bot cats from catalog::CATS (no duplicate cat list)
│   └── rooms.rs                # Read session cookie on WS upgrade, verify cat ownership, credit Battle rewards
├── static/
│   ├── index.html              # + Gacha | House nav pills, top-bar streak & points HUD, Gacha & House views, Sync modal
│   ├── styles.css              # + Gacha machine/dex, House canvas/editor/shop, HUD badges, Sync modal
│   └── js/
│       ├── app.js              # + Profile bootstrap, 4-tab nav (Solo|Battle|Gacha|House), live top-bar balance/streak sync
│       ├── cat-sprites.js      # + Dynamic catalog hydration (16 cats) + procedural pixel accessories on runner & Bongo Cat
│       ├── battle.js           # Populate cat picker from owned cats + refresh profile after race_results
│       ├── gacha.js            # NEW: Daily streak card, Sync Code dialog, capsule shake/pop animation, 16-cat Dex
│       └── house.js            # NEW: 360x160 interactive pixel room canvas, autonomous cats, click-to-place grid, shop & upgrades
└── tests/
    └── typing-engine.test.mjs  # Existing JS engine tests (preserved green)
```

---

## 3. SQLite Schema, Identity & Economy (`src/db.rs`, `src/profile.rs`)

### Database Configuration
- Path read from `NEKO_DB_PATH` (default `data/neko.db`), creating parent directories if needed.
- On startup: `PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;` + idempotent `CREATE TABLE IF NOT EXISTS`.
- Wrapped in `Arc<Db>` holding `Mutex<Connection>` (`// ponytail: single Mutex<Connection> over WAL SQLite; swap to r2d2/deadpool if write contention ever appears`).

### Tables
```sql
CREATE TABLE IF NOT EXISTS players (
    id              TEXT PRIMARY KEY,
    sync_hash       TEXT UNIQUE,
    nickname        TEXT NOT NULL,
    active_cat_id   TEXT NOT NULL DEFAULT 'mochi',
    points          INTEGER NOT NULL DEFAULT 100,
    house_tier      INTEGER NOT NULL DEFAULT 0,
    wall_theme      TEXT NOT NULL DEFAULT 'cream',
    floor_theme     TEXT NOT NULL DEFAULT 'oak',
    streak_days     INTEGER NOT NULL DEFAULT 0,
    best_streak     INTEGER NOT NULL DEFAULT 0,
    last_daily_date TEXT,
    total_runs      INTEGER NOT NULL DEFAULT 0,
    best_wpm        INTEGER NOT NULL DEFAULT 0,
    created_at      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS player_cats (
    player_id     TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    cat_id        TEXT NOT NULL,
    count         INTEGER NOT NULL DEFAULT 1,
    in_house      INTEGER NOT NULL DEFAULT 0,
    discovered_at INTEGER NOT NULL,
    PRIMARY KEY (player_id, cat_id)
);

CREATE TABLE IF NOT EXISTS player_decor (
    player_id   TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    item_id     TEXT NOT NULL,
    owned_count INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (player_id, item_id)
);

CREATE TABLE IF NOT EXISTS house_placements (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    item_id   TEXT NOT NULL,
    zone      TEXT NOT NULL CHECK (zone IN ('floor', 'wall')),
    gx        INTEGER NOT NULL,
    gy        INTEGER NOT NULL,
    UNIQUE (player_id, zone, gx, gy)
);
```

### New Player Seeding (inside single transaction)
- `points = 100` (welcome bonus — enough for an immediate first gacha pull).
- Owns `mochi` (`in_house = 1`, `active_cat_id = 'mochi'`).
- Owns free themes stored in `player_decor` as `"wall:cream"` / `"floor:oak"` (`owned_count = 1`), and starter furniture stored by item ID (`"cushion"` `1×`, `"bowl"` `1×`), pre-placed at floor `(1, 1)` and `(4, 2)` so the starter room feels lived-in immediately. `GET /api/profile` separates these cleanly into `owned_decor`, `owned_walls`, and `owned_floors`, and reports effective live `streak_days` (`0` if `last_daily_date` is older than yesterday) plus `daily_claimed_today: bool`.

### Guest Session Cookie & Multi-Device Sync Code
- Cookie: `neko_session=<64-char random hex>` (`HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000`, appending `; Secure` when `X-Forwarded-Proto: https`).
- Stored as `SHA-256(token)` in `sessions`. Missing/unknown cookie transparently creates a new guest player and attaches `Set-Cookie`.
- `POST /api/profile/sync-code`: generates a fresh `NEKO-XXXX-XXXX-XXXX` code (alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, 60 bits entropy), overwrites `players.sync_hash = SHA-256(code)`, and returns `{ "sync_code": "NEKO-..." }` once to display & copy.
- `POST /api/profile/link` `{ "sync_code": "..." }`: normalizes uppercase/trimmed input, hashes it, looks up `player_id` (`404` if not found), inserts a new `sessions` token for the requesting browser, sets `Set-Cookie`, and returns the linked player's full profile (existing devices remain logged in!).

### Run Payouts, House Cozy Bonus & Daily Streaks
When a valid run finishes (`net_wpm > 0 && accuracy >= 50.0`) in Solo (`POST /api/runs/finish`) or Battle (`src/rooms.rs` `finalize_race_locked` for each human with a `player_id`):
1. **House Cozy Bonus %:** sum rarity bonus of all `player_cats` with `in_house = 1` (up to current house tier capacity):
   - Common `+1%`, Rare `+2%`, Epic `+4%`, Legendary `+6%`, capped at `+50%`.
   - `house_bonus_points = (base_points as f64 * (house_bonus_pct as f64 / 100.0)).round() as u32`.
2. **UTC Daily Streak Check-In:**
   - Compute `today` (`YYYY-MM-DD` UTC) and `yesterday`.
   - If `last_daily_date != Some(today)`:
     - `streak_days = if last_daily_date == Some(yesterday) { streak_days + 1 } else { 1 }`
     - `best_streak = best_streak.max(streak_days)`
     - `last_daily_date = Some(today)`
     - `daily_bonus_points = (30 + (streak_days - 1) * 15).min(150)`
   - Else `daily_bonus_points = 0`.
3. **Atomic update:** `points += base_points + house_bonus_points + daily_bonus_points`, `total_runs += 1`, `best_wpm = best_wpm.max(net_wpm)`.
4. If `net_wpm == 0 || accuracy < 50.0`: `0` points awarded, daily streak untouched (prevents zero-effort daily farming).
5. `POST /api/runs/finish` keeps all Phase 1 fields (`net_wpm`, `raw_wpm`, `accuracy`, `chars`, `laps`, `points_preview`) and adds `points_awarded`, `house_bonus_pct`, `house_bonus_points`, `daily_bonus_points`, `streak_days`, and `total_points`.

---

## 4. Catalog, Gacha & Cat Dex (`src/catalog.rs`, `static/js/gacha.js`)

### 16 Pixel Cats (`GET /api/catalog`)
| Rarity | Pull Rate | House Bonus | Dupe Refund | Cats (`id` — Name · accessory) |
|---|---|---|---|---|
| **Common** | `55%` | `+1%` | `+25` pts | `mochi` Mochi *(starter)*, `sesame` Sesame, `cream` Pudding, `cocoa` Cocoa, `snowball` Snowball, `marmalade` Biscuit |
| **Rare** | `30%` | `+2%` | `+45` pts | `matcha` Matcha *(leaf)*, `sakura` Sakura *(ribbon)*, `blueberry` Berry *(scarf)*, `calico` Patches *(bell)*, `latte` Latte *(glasses)* |
| **Epic** | `12%` | `+4%` | `+75` pts | `midnight` Midnight *(star)*, `wizard` Merlin *(wizard hat)*, `cyber` Pixel *(cyber visor)* |
| **Legendary** | `3%` | `+6%` | `+120` pts | `royal` King Neko *(golden crown)*, `celestial` Astral *(floating halo)* |

Each catalog cat includes `{ id, name, rarity, house_bonus_pct, accessory, palette, trail }` so `cat-sprites.js` hydrates dynamically from `GET /api/catalog` (keeping built-in `mochi` as instant pre-fetch fallback) and draws the matching pixel accessory on both the `16×12` runner and `38×24` Bongo Keyboard Cat.

### Gacha Endpoint (`POST /api/gacha/pull`)
- Request: `{ "count": 1 | 5 }` (`400` otherwise).
- Cost: `100` pts for `1×`, `450` pts for `5×` (`400` `"not enough Neko Points"` if insufficient).
- 5-pull guarantee: if the first 4 rolls are all Common, the 5th roll samples strictly from Rare/Epic/Legendary (`30:12:3` weighted).
- Runs in a single SQLite transaction: deduct cost → roll cats → upsert `player_cats` (incrementing `count` on duplicates) → add duplicate refund points → return `{ pulls: [{ cat_id, rarity, is_new, refund_points }], total_points, total_refund }`.

---

## 5. Cat House Upgrades, Pixel Room Canvas & Decoration (`static/js/house.js`)

### 4 House Tiers (`POST /api/house/upgrade`)
| Tier | Name | Cat Capacity | Floor Grid (`cols × rows`) | Wall Slots | Upgrade Cost |
|---:|---|---:|---|---:|---:|
| `0` | Cozy Studio | `4` | `6 × 3` | `4` | Free (starter) |
| `1` | Garden Cottage | `7` | `8 × 3` | `6` | `400` pts |
| `2` | Sunlit Loft | `12` | `10 × 4` | `8` | `1,000` pts |
| `3` | Grand Cat Mansion | `18` | `12 × 4` | `10` | `2,200` pts |

Upgrades happen sequentially (`tier -> tier + 1`); because grids strictly expand, all existing placements stay valid with zero data loss.

### Themes & Furniture (`POST /api/house/buy-decor`, `PUT /api/house/layout`)
- **Wall themes (unlock once):** `cream` (free), `matcha` (`120` pts), `sakura` (`160` pts), `midnight` (`220` pts).
- **Floor themes (unlock once):** `oak` (free), `tatami` (`140` pts), `checkered` (`180` pts), `plush` (`240` pts).
- **12 Furniture items (multiples buyable, `zone: 'floor' | 'wall'`):**
  - *Floor:* `cushion` (`60`), `bowl` (`50`), `scratcher` (`90`), `plant` (`80`), `rug` (`110`), `cat_tree` (`180`), `bookshelf` (`160`), `fish_tank` (`260`, animated swimming pixel fish).
  - *Wall:* `window` (`100`), `cat_poster` (`75`), `shelf` (`130`), `fairy_lights` (`150`, gently twinkling bulbs).
- **Validation on `PUT /api/house/layout`:** verifies owned wall/floor themes, verifies every placement's `item_id` exists and matches `zone`, verifies grid bounds (`0 <= gx < floor_cols && 0 <= gy < floor_rows` for `"floor"`; `0 <= gx < wall_slots && gy == 0` for `"wall"`), verifies no duplicate `(zone, gx, gy)`, and verifies placed count per `item_id` `<= owned_count`. Replaces `house_placements` atomically in one transaction.
- **Cats in House (`POST /api/house/cats`):** accepts `{ "cat_ids": [...] }`, verifies every `cat_id` is unique & owned, verifies `cat_ids.len() <= house_tier.capacity`, and updates `player_cats.in_house` atomically.

### Interactive Pixel Room Canvas (`360×160` logical → `720×320` crisp `2×`)
- Draws room architecture scaled to `house_tier` (walls, baseboard, floor pattern, architectural window/loft beams/chandeliers per tier) + placed wall & floor procedural pixel furniture + autonomous resident cats sorted cleanly by Y.
- **Resident cat behavior:** gentle state machine per cat (`walk` slow stride → `sit` swaying tail → `nap` near cushions/rugs/cat trees with floating pixel `z z` bubbles); clicking a cat pops a pixel `♥` heart!
- **Decorate mode (`Edit Decor` toggle):** overlays subtle dashed clickable floor/wall grid cells directly on the canvas. Select an owned item from the tray and click an empty matching cell to place it, or click a placed item to pick it back up into inventory, auto-saving via `PUT /api/house/layout`.
- Stops its `requestAnimationFrame` loop cleanly when switching away from `House` or when `document.hidden` is true.

---

## 6. Verification Plan

1. **Rust tests (`cargo test` using `Connection::open_in_memory()`):**
   - Guest creation seeds `100` pts, `mochi` in house, starter decor, and valid session cookie lookup.
   - Multi-device Sync Code: generate → link from second session → both sessions resolve to the same `player_id`; invalid sync code rejected (`404`).
   - Economy & Daily Streaks: Solo & Battle payouts include House Cozy Bonus (capped at `50%`), consecutive UTC days increment streak & bonus (capped at `150`), same-day repeat runs do not double-pay daily bonus, skipped day resets streak to `1`, and `0` WPM / `<50%` acc runs grant `0` points & leave streak unchanged.
   - Gacha: `1×` (`100` pts) & `5×` (`450` pts, Rare+ guarantee), duplicate refund points, insufficient balance rejection.
   - House: sequential upgrades (`4 → 7 → 12 → 18`), `POST /api/house/cats` enforces ownership & capacity, `buy-decor` blocks duplicate theme buys & allows multiple furniture items, `PUT /api/house/layout` enforces zone/grid bounds & owned counts.
   - End-to-end Axum router tests (`GET /api/catalog`, `GET /api/profile` with `Set-Cookie`, `POST /api/runs/start` → `finish` crediting points, `POST /api/gacha/pull`).
2. **Lint & JS checks:**
   - `cargo clippy --all-targets -- -D warnings`
   - `node --test tests/typing-engine.test.mjs`
   - `node --check static/js/*.js`
3. **Live verification:**
   - Restart server at `:3123`, verify Solo + Battle credit real points & daily streaks, verify Gacha pulls & Cat Dex silhouettes/equipping, verify House cat placement, upgrades, themes, and click-to-place furniture persist across page refreshes.
