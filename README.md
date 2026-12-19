# Neko Type

A cozy, zero-build pixel-art cat typing game built with **vanilla JavaScript** and a single-binary **Rust (`axum` + bundled SQLite)** backend.

Live at **https://neko-type.keithwjh.com**

## Features

- **Smooth Solo Typing**
  - **Free (`30s` / `1m`)** — smooth sub-pixel rAF caret glide, smart backspace across earlier mistakes, animated pixel oval running track, and a palette-matched Bongo Cat typing beside your live WPM.
  - **Quotes (`all` / `short` / `med` / `long`)** — 120 literary-style quotes accompanied by a two-cat Coffee-Chat canvas.
  - **Journey** — 8 cozy pixel-art story worlds along a serpentine trail map with star ratings and an exclusive Explorer Cap reward.
- **Real-Time Multiplayer Battles (WebSockets + QR)**
  - **Multiple - Battle Track** — sprint across 4 pixel maps (**Space**, **Running Track**, **Beach**, **City**) in public rooms (bots auto-fill after 15s) or unlimited private rooms shared via link or QR code.
  - **1v1 - Cat Duel (`10 HP`)** — ~10s short-quote combat rounds where each round winner deals `1 dmg`, or **`2 dmg` (CRIT!)** at 100% accuracy, animated in a pixel dojo arena.
- **Collect, Dress & Decorate**
  - **Gacha** — spend Neko Points to roll 28 pixel cats across 4 rarities with rarity FX/SFX and confetti.
  - **Cats Wardrobe** — buy and equip hats & necklaces on individual cats and view per-cat typing stats.
  - **Cat House** — upgrade house tiers, place cats for passive point bonuses, decorate walls/floors freely, and export/copy your house as a 4× PNG.
- **Progress, Leaderboards & Local-First Sync**
  - **Profile** — interactive WPM/accuracy history chart, 365-day activity heatmap, daily streaks, optional 12-char sync code across devices (rate-limited), and HMAC-signed backup/restore.
  - **Global Ranks** — All-Time, Weekly, and Daily leaderboards for Highest WPM, Tests Completed, and Points Spent.
  - **Accessibility** — non-color error cues (underline + strikethrough) and a toggleable **CB** Color-Blind / High-Contrast mode.

## Tech Stack

- **Frontend:** Zero-build vanilla ES modules (`static/js/*.js`), HTML5 Canvas pixel art, plain CSS (`static/styles.css`)
- **Backend:** Rust (`axum 0.8`, `tokio`, `tower-http`), bundled SQLite (`rusqlite`), `qrcode`, `sha2`
- **Deployment:** Single Docker container on Fly.io with a persistent SQLite volume, auto-deployed via GitHub Actions (`.github/workflows/deploy.yml`)

## Run Locally

### Prerequisites

- **Rust** (stable toolchain with `cargo`) — SQLite is statically bundled via `rusqlite`, so no system SQLite package is required.
- **Node.js 20+** *(optional — CI uses Node 22; only needed to run the JS unit tests)*
- **Docker** *(optional — only needed to run the production container locally)*

### Start the Server (Cargo)

Run from the repository root (`static/index.html` must exist in the current working directory; `data/words.txt` and `data/quotes.json` are embedded in the binary at compile time, and the SQLite database plus parent directory are created automatically):

```bash
cargo run
```

Open **http://127.0.0.1:3000** in your browser. Static files are served with `Cache-Control: no-cache`, so refreshing picks up frontend edits; Rust, word-list, and quote edits require restarting `cargo run`.

To build an optimized binary or use a custom port and separate database file:

```bash
# Custom port + isolated dev database
PORT=3123 NEKO_DB_PATH=data/neko-dev.db cargo run

# Optimized release build (run from the repo root)
cargo run --release
```

### Run with Docker

You can run the same multi-stage container used in production (listens on port `8080`, persists SQLite under `/data`):

```bash
docker build -t neko-type .
docker run --rm -p 8080:8080 \
  -e NEKO_BACKUP_SECRET="$(openssl rand -hex 32)" \
  -v neko-type-data:/data \
  neko-type
```

Open **http://127.0.0.1:8080** in your browser. *(For anything beyond throwaway local runs, reuse a fixed `NEKO_BACKUP_SECRET` instead of regenerating it on every run.)*

### Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Interface to bind (`0.0.0.0` in `Dockerfile` and `fly.toml`). |
| `PORT` | `3000` | HTTP/WebSocket port (`8080` in `Dockerfile` and `fly.toml`). |
| `NEKO_DB_PATH` | `data/neko.db` | Path to the SQLite database file (`/data/neko.db` in `Dockerfile` and `fly.toml`). Parent directories are created automatically. |
| `NEKO_BACKUP_SECRET` | *(dev fallback)* | Secret key used to HMAC-SHA256 sign and verify downloadable profile backups. Set a strong, **stable** value in production — changing it invalidates previously exported backups. |
| `NEKO_EVENT_RATE_BPS` | *(event default)* | Debug builds only (`#[cfg(debug_assertions)]`; ignored in `--release` and Docker). Overrides active event gacha drop rate in basis points (`0`–`10000`). |

> **`.env` note:** Only `NEKO_BACKUP_SECRET` is loaded from `./.env` (when the environment variable is unset or blank; supports `KEY=VALUE`, optional `export`, and quotes). `.env` is gitignored. All other variables must be passed through the process environment.

### Run Tests

```bash
# Rust backend tests (scoring, rooms, duel combat, DB, gacha, backups, leaderboard)
cargo test

# All frontend JS unit tests (uses Node's built-in test runner; no npm install)
node --test tests/*.test.mjs

# Only the JS test file currently executed by GitHub Actions CI
node --test tests/typing-engine.test.mjs
```

## Deployment

### Architecture & Constraints

- **Single instance only:** Player profiles, stats, and leaderboards live in a local SQLite database (WAL mode), while active multiplayer rooms and solo run sessions live in memory. Always run **1 machine** — on Fly.io, always pass `--ha=false` (so Fly does not create a standby machine with an empty volume) and keep `strategy = "immediate"` in `fly.toml`.
- **Keep `NEKO_BACKUP_SECRET` stable:** Generate a strong secret once (e.g. `openssl rand -hex 32`) and save it safely. Without it, the server logs a warning and falls back to a hardcoded dev key; rotating it breaks verification of previously downloaded backup files.
- **Reverse proxy headers:** Session cookies get the `Secure` flag and private-room QR codes (`/api/rooms/{code}/qr.svg`) emit `https://` URLs when `X-Forwarded-Proto: https` is forwarded (QR codes also read `Host`). Fly.io handles this automatically; self-hosted proxies must also forward WebSocket upgrades for `/ws/rooms`.
- **Fly.io defaults (`fly.toml`):** App `neko-type` in region `sin` (Singapore), `shared` 1 CPU / `256mb` RAM, persistent `1gb` volume `neko_data` mounted at `/data` (`NEKO_DB_PATH=/data/neko.db`), internal port `8080` with `force_https = true`, `auto_stop_machines = "stop"`, `auto_start_machines = true`, `min_machines_running = 0`, and health check `GET /api/health`. *(When the machine auto-stops while idle, in-memory rooms reset and SQLite state persists on the volume.)*

### One-Time Fly.io Setup

Complete this once before using either Fly.io deployment method below (skip steps 2–3 if deploying to the already-provisioned `neko-type` app).

1. **Install `flyctl` and sign in:**

   ```bash
   brew install flyctl   # macOS (see https://fly.io/docs/flyctl/install/ for other platforms)
   flyctl auth login
   ```

2. **Create the app and persistent volume** *(if creating a new app or fork, first change `app` — and optionally `primary_region` — in `fly.toml` to a unique name)*:

   ```bash
   flyctl apps create neko-type
   flyctl volumes create neko_data --region sin --size 1
   ```

   Create only **one** volume, matching `source = "neko_data"` and `primary_region` in `fly.toml`.

3. **Set the backup signing secret:**

   ```bash
   flyctl secrets set NEKO_BACKUP_SECRET="$(openssl rand -hex 32)"
   ```

   Before the first deploy this is saved automatically for the first release. On an already-deployed app, pass `--stage` if you want to avoid an immediate restart and apply it on your next deploy.

4. *(Optional)* **Add a custom domain:**

   ```bash
   flyctl certs add neko-type.example.com
   flyctl certs setup neko-type.example.com
   flyctl certs check neko-type.example.com
   ```

### Deploy to Fly.io with GitHub Actions

Automated deploys are defined in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

1. Finish the **One-Time Fly.io Setup** above.
2. **Create a Fly.io deploy token** scoped to the app (run from the repo root so it reads `fly.toml`, or pass `-a <app-name>`):

   ```bash
   flyctl tokens create deploy -x 8760h
   ```

   `-x 8760h` sets a 1-year expiry (omit it for Fly's default 20-year expiry, or pick a shorter duration).

   > **Important:** Copy the **entire** output string including the leading `FlyV1 ` prefix and space (for example, `FlyV1 fm2_...`).

3. **Add the GitHub repository secret:**
   - Go to **GitHub repo → Settings → Secrets and variables → Actions → New repository secret**.
   - **Name:** `FLY_API_TOKEN`
   - **Secret:** the full token string from step 2.

4. **Trigger a deploy:**
   - **Automatic:** Push or merge commits to `main`.
   - **Manual:** Open **Actions → Test & Deploy to Fly.io → Run workflow**.

**What the workflow runs:**
- **`test` job (`ubuntu-latest`):** runs `cargo test` and `node --test tests/typing-engine.test.mjs` on Node 22 (note: the other files in `tests/` are not currently run by CI, so run `node --test tests/*.test.mjs` locally if you want full JS coverage).
- **`deploy` job (`needs: test`):** runs `flyctl deploy --remote-only --ha=false` with `FLY_API_TOKEN`.
- **Concurrency:** grouped under `deploy-fly` with `cancel-in-progress: false`, so overlapping runs queue instead of aborting an in-progress deploy.

### Deploy to Fly.io without GitHub Actions (Manual CLI)

1. Finish the **One-Time Fly.io Setup** above and ensure `flyctl auth login` is active.
2. **Run tests locally** (since manual deploys skip the GitHub Actions `test` job):

   ```bash
   cargo test
   node --test tests/*.test.mjs
   ```

3. **Deploy from the repository root:**

   ```bash
   # Recommended: build on Fly.io's remote builder (no local Docker needed; matches CI)
   flyctl deploy --remote-only --ha=false
   ```

   If the remote builder is unavailable, you can build locally with Docker instead *(prefer `--remote-only` on Apple Silicon Macs to avoid local `linux/amd64` cross-compilation)*:

   ```bash
   flyctl deploy --local-only --ha=false
   ```

   Always include `--ha=false` to keep a single machine attached to the SQLite volume. To deploy non-interactively with a token instead of `flyctl auth login`, prefix the command with `FLY_API_TOKEN="FlyV1 ..."`.

4. **Verify the deployment:**

   ```bash
   flyctl status
   flyctl logs
   curl -fsS https://neko-type.keithwjh.com/api/health   # expects {"status":"ok"}
   ```

   Replace the URL with `https://<your-app>.fly.dev` or your custom domain if deploying another instance.

### Self-Hosting without Fly.io

If you want to run on your own Linux server/VPS without Fly.io:

- **Docker:**

  ```bash
  docker build -t neko-type .
  docker run -d --name neko-type --restart unless-stopped \
    -p 127.0.0.1:8080:8080 \
    -e NEKO_BACKUP_SECRET="replace-with-stable-secret" \
    -v neko-type-data:/data \
    neko-type
  ```

  Generate `NEKO_BACKUP_SECRET` once with `openssl rand -hex 32` and reuse the same value when recreating the container (or pass `--env-file /path/to/.env`).

- **Bare binary (no Docker):**

  ```bash
  cargo build --release
  ```

  Copy `target/release/neko-type` and the `static/` directory together onto the server (built for the target OS/architecture), then run from that directory (e.g. under `systemd`):

  ```bash
  HOST=127.0.0.1 PORT=8080 NEKO_DB_PATH=/var/lib/neko-type/neko.db \
    NEKO_BACKUP_SECRET="replace-with-stable-secret" ./neko-type
  ```

Put a single TLS reverse proxy (such as Caddy or Nginx) in front of `127.0.0.1:8080`, forwarding `Host`, `X-Forwarded-Proto`, and WebSocket upgrades on `/ws/rooms`.

### Operations & SQLite Backups (Fly.io)

The production `Dockerfile` includes the `sqlite3` CLI. Use SQLite's `.backup` command rather than copying `/data/neko.db` directly so WAL-mode snapshots stay consistent *(if the machine has auto-stopped, wake it with a request to `/api/health` first)*:

```bash
# Inspect tables
flyctl ssh console -C "sqlite3 /data/neko.db '.tables'"

# Create and download a consistent snapshot
flyctl ssh console -C "sqlite3 /data/neko.db \".backup '/tmp/neko-backup.db'\""
flyctl sftp get /tmp/neko-backup.db ./neko-backup.db
flyctl ssh console -C "rm -f /tmp/neko-backup.db"
```

## Project Layout

```text
.github/workflows/
  deploy.yml              # GitHub Actions: Rust/JS tests + Fly.io deploy
Dockerfile                # Multi-stage Rust builder -> Debian slim runtime (+ sqlite3)
fly.toml                  # Fly.io app, volume mount, health check & VM config
src/
  main.rs                 # Axum router, static file serving, server entrypoint
  runs.rs                 # Canonical WPM/accuracy scoring & solo/quote/story run APIs
  rooms.rs                # WebSocket multiplayer rooms (Space/Track/Beach/City & 1v1 Duel)
  duel.rs                 # 1v1 Cat Duel combat rules & weapon mechanics
  bots.rs                 # Multiplayer & 1v1 Duel bot pacing simulation
  db.rs                   # SQLite schema, migrations, stats, leaderboard, signed backups
  catalog.rs              # Cats, house tiers, decor, accessories, events, Journey chapters
  profile.rs              # Guest cookie sessions, sync codes, gacha, wardrobe & house APIs
  quotes.rs               # Embedded quote dataset loader (data/quotes.json)
  words.rs                # Embedded word list loader (data/words.txt)
  qr.rs                   # Private room SVG QR code generator
data/
  quotes.json             # Embedded at compile time into the binary
  words.txt               # Embedded at compile time into the binary
static/
  index.html              # App shell
  styles.css              # Theme, layout, Color-Blind mode, responsive styles
  favicon.svg             # Cat paw tab icon
  js/                     # Vanilla ES modules (typing engine, canvases, battle, house, etc.)
tests/
  typing-engine.test.mjs  # Typing engine unit tests (run in CI)
  battle-routing.test.mjs # Room routing, invite, ready & spectator tests
  duel-weapons.test.mjs   # Duel weapons & arena rendering tests
  events-ui.test.mjs      # Event rarity & reveal UI tests
  landing-hero.test.mjs   # Landing hero & card art canvas tests
```
