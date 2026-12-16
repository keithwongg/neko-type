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

- **Rust** (stable toolchain with `cargo`)
- **Node.js 20+** *(optional — only needed to run the JS typing engine unit tests)*

### Start the Server

Run from the repository root (the server serves `static/` directly and creates `data/neko.db` automatically):

```bash
cargo run
```

Open **http://127.0.0.1:3000** in your browser.

### Optional Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Interface to bind (`0.0.0.0` in Docker/production) |
| `PORT` | `3000` | HTTP/WebSocket port |
| `NEKO_DB_PATH` | `data/neko.db` | Path to the SQLite database file |
| `NEKO_BACKUP_SECRET` | *(dev fallback)* | Secret key used to HMAC-sign downloadable profile backups |

Example on a custom port:

```bash
PORT=3123 cargo run
```

### Run Tests

```bash
# Rust backend tests (scoring, rooms, duel combat, DB, gacha, backups, leaderboard)
cargo test

# Vanilla JS typing engine unit tests
node --test tests/typing-engine.test.mjs
```

### Project Layout

```text
src/
  main.rs       # Axum router, static file serving, server entrypoint
  runs.rs       # Canonical WPM/accuracy scoring & solo/quote/story run APIs
  rooms.rs      # WebSocket multiplayer rooms (Space/Track/Beach/City & 1v1 Duel)
  bots.rs       # Multiplayer & 1v1 Duel bot pacing simulation
  db.rs         # SQLite schema, migrations, stats, leaderboard, signed backups
  catalog.rs    # 28 cats, house tiers, decor, accessories, 8 Journey chapters
  profile.rs    # Guest cookie sessions, sync codes, gacha, wardrobe & house APIs
  quotes.rs     # Embedded quote dataset loader (data/quotes.json)
  words.rs      # Word list loader (data/words.txt)
  qr.rs         # Private room SVG QR code generator
static/
  index.html    # App shell
  styles.css    # Theme, layout, Color-Blind mode, responsive styles
  favicon.svg   # Cat paw tab icon
  js/           # Vanilla ES modules (typing engine, canvases, battle, house, etc.)
tests/
  typing-engine.test.mjs
```
