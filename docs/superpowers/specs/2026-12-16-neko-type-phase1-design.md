# Neko Type — Design Specification (Roadmap & Phase 1)

**Date:** 2026-12-16
**Status:** Draft for review
**Scope:** Shared 3-phase architecture roadmap + full Phase 1 specification (Core Solo Typing, Pixel-Art Training Track & Rust Server Foundation)
**Execution policy:** Planned with Superpowers; implemented with Ponytail (simplest working code, stdlib/native features first, no speculative abstractions).

---

## 1. Product Vision & Shared 3-Phase Roadmap

**Neko Type** is a public browser-based pixel-art cat typing game built with **vanilla JavaScript** (zero build step, maximum typing responsiveness) and a single-binary **Rust** backend (`axum` + `tokio`), designed to deploy cleanly to a single small server (VPS / Fly.io).

### Guiding Constraints
- **Typing feel first:** Smooth, crisp, distraction-free Monkeytype-inspired typing mechanics (referenced for ergonomics, not copied wholesale).
- **Art style:** Crisp pixel art (`image-rendering: pixelated` / `imageSmoothingEnabled = false`) rendered procedurally on `<canvas>`.
- **Identity model:** Frictionless guest-first play (zero signup barrier), adding server-persisted guest tokens with optional account claim in Phase 3.
- **Initial modes:** `30s` and `1m` (`60s`) timed tests only.

### Phased Delivery Plan
Each phase has its own spec → plan → implementation cycle and plugs directly into the prior phase without premature scaffolding:

1. **Phase 1 (this spec) — Core Solo Typing, Training Track & Rust Foundation**
   - Single `axum` binary serving vanilla ES modules (`static/`) plus stateless/in-memory run endpoints (`POST /api/runs/start`, `POST /api/runs/finish`, `GET /api/health`).
   - Crisp DOM typing viewport (3-line scroll, GPU-gliding caret, `30s`/`1m` toggle, instant prefetched restarts).
   - Pixel-art `<canvas>` **solo training track** where the starter cat (**Mochi**) runs laps around an oval stadium track at a speed driven smoothly by live typing velocity.
   - Server-validated results card with canonical WPM, accuracy, char breakdown, laps, WPM curve, and **Neko Points preview**.
2. **Phase 2 (future spec) — Real-Time Multiplayer Cat Battles, Bots & QR Rooms**
   - Adds WebSocket rooms (`GET /ws/rooms`) on the same Rust `axum` binary.
   - **Public rooms:** match players by duration (`30s`/`60s`); if unfilled after 15 seconds, spawn server-driven bots with realistic WPM/error pacing.
   - **Private rooms:** short room code, shareable URL (`/room/<code>`), and client-rendered QR code.
   - Reuses Phase 1's typing engine and palette-driven pixel cat sprites, swapping the oval training canvas for horizontal **Nyan Cat-style rainbow race** lanes where players pick a cat for battle.
3. **Phase 3 (future spec) — Persistence, Cat Gacha, Daily Streaks & Cat House**
   - Adds embedded SQLite (`rusqlite`) + automatic guest cookie/token (with optional account claim/login later).
   - Connects Phase 1/2 run completions to persistent server-side **Neko Points** and **daily streak** tracking.
   - Adds cat gacha & discovery dex (unlockable pixel palettes/accessories usable in solo training and multiplayer battles), starter cat house (3–4 cat capacity), house tier upgrades, and a pixel-art house decoration canvas.

---

## 2. Phase 1 Architecture & Module Boundaries

### System Architecture
- **Frontend (Hybrid DOM + Canvas, zero build step):**
  - **DOM + CSS `transform`** renders the typing viewport and gliding caret so typography uses native browser sub-pixel rendering with zero custom text-layout code.
  - **`<canvas>`** renders the pixel-art oval training track and animated cat in an isolated `requestAnimationFrame` loop with zero DOM interaction per frame.
- **Backend (Single Rust binary):**
  - `axum` + `tokio` + `tower-http` (`fs` only) + `serde`/`serde_json` + `rand`.
  - Word list compiled directly into the binary via `include_str!("../data/words.txt")`.
  - Prerequisite before execution: update local Rust toolchain via `rustup update stable` (from `1.71.1`) so current `axum 0.8` compiles cleanly.

### File Layout
```text
neko-type/
├── Cargo.toml
├── data/
│   └── words.txt               # ~250 curated common lowercase English words (one per line)
├── src/
│   ├── main.rs                 # HOST/PORT config (default 127.0.0.1:3000), router, ServeDir("static")
│   ├── words.rs                # Embedded wordlist parser + random batch generator (no adjacent duplicates)
│   └── runs.rs                 # In-memory run store (TTL + cap), /start & /finish handlers, canonical scoring
├── static/
│   ├── index.html              # Single-page shell: header, training canvas, typing box, results card
│   ├── styles.css              # Warm dark palette, typography, caret & line-shift transitions
│   └── js/
│       ├── app.js              # Run lifecycle, background prefetching, mode toggle, module wiring
│       ├── typing-engine.js    # Pure typing state machine & local metrics (zero DOM dependencies)
│       ├── typing-view.js      # DOM word renderer, gliding caret, 3-line scroll, focus overlay, SVG WPM curve
│       ├── cat-sprites.js      # Procedural pixel grids, Mochi palette, offscreen sprite cache
│       └── training-track.js   # <canvas> oval track, velocity inertia, lap counter, dust/sparkle particles
└── tests/
    └── typing-engine.test.mjs  # Zero-dep Node (`node --test`) checks for typing-engine.js
```

### Unit Boundaries
Each module has one responsibility and communicates through small, explicit interfaces:
- `words.rs`: takes `(duration_secs, rng)` → returns `Vec<String>` of valid words. Knows nothing about HTTP or scoring.
- `runs.rs`: owns run storage (`RunStore`), request/response validation, and pure `score_run(...)`. Handlers stay thin wrappers around `RunStore` and `score_run`.
- `typing-engine.js`: pure JS state machine (`createEngine(words, durationSecs)`). Exposes `handleChar(ch)`, `handleSpace()`, `handleBackspace()`, `handleDeleteWord()`, `tick(nowMs)`, `snapshot()`, and `getSubmission()`. Knows nothing about DOM or `<canvas>`.
- `typing-view.js`: renders engine snapshots into DOM, positions the gliding caret, handles focus/blur overlay, and renders the results card + SVG WPM curve.
- `cat-sprites.js`: pure procedural pixel art renderer exposing `drawCat(ctx, pose, frame, palette, x, y, flipX)` and `STARTER_CAT` (**Mochi**). Designed for direct reuse in Phase 2 rainbow races and Phase 3 gacha cats.
- `training-track.js`: owns the `<canvas>` animation loop and accepts lightweight live telemetry (`updateTelemetry({ wpm, correctChars, onError, active })`, `reset()`).
- `app.js`: thin orchestrator connecting `fetch('/api/runs/...')`, `typing-engine.js`, `typing-view.js`, and `training-track.js`.

---

## 3. Phase 1 Typing Engine & Visual UX

### Visual Theme & Layout
- Warm dark palette: deep espresso/charcoal background (`#1b1918`), warm cream typed characters (`#f2e9dc`), muted taupe untyped characters (`#6d655e`), soft coral errors (`#e06c75`), amber/apricot accent (`#e5a95c`) for caret, active mode pill, and highlights.
- Centered single column (`max-width: 720px`):
  1. Compact top bar: **Neko Type** wordmark + `30s` / `1m` mode toggle pills (softly dimmed to low opacity once typing starts).
  2. Crisp pixel-art training track `<canvas>` (`360×96` logical pixels, `2×` integer-scaled to `720×192` CSS pixels on desktop, responsive `width: 100%` on narrow screens).
  3. Minimal live HUD row directly above the words: countdown timer (`30`) and subtle rolling WPM.
  4. 3-line clipped typing viewport (`overflow: hidden`) with monospace font (`'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace`).
  5. Subtle restart control (`Tab` + `Enter` or icon button) below the viewport.

### Smooth Animations & Caret Behavior
- **Gliding caret:** Single absolutely-positioned vertical bar (`width: 2px`) moved exclusively via `transform: translate3d(x, y, 0)` with `transition: transform 75ms cubic-bezier(0.2, 0, 0, 1)`. Caret blinks smoothly when idle and switches to solid while typing (resuming blink after `500ms` of inactivity).
- **3-line rolling viewport:** Words are rendered once at run start (`180` words for `30s`, `360` words for `60s`). Line tops are measured lazily after layout/resize; once the active word moves onto line index `>= 2` (third line), the inner words container shifts upward by `(activeLine - 1) * lineHeight` using `transform: translateY(...)` with `120ms cubic-bezier(0.22, 1, 0.36, 1)` ease — keeping the active word anchored on line 2 with zero DOM removal mid-run.
- **Instant restart:** When a run finishes (or on initial boot for the other duration mode if needed, and on every test start), `app.js` prefetches the next run for the active duration in the background so `Tab` + `Enter` or clicking Restart swaps in fresh words in `0ms`. Switching between `30s` and `1m` cancels any active run and loads a fresh run for the chosen mode.

### Input Rules & State Machine (`typing-engine.js`)
- **Focus capture:** A visually hidden `<input type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">` receives keyboard focus. Clicking anywhere inside the typing area focuses it; losing focus shows a soft blurred overlay ("Click or press any key to resume").
- **Start trigger:** Test begins on the **first printable character** typed, recording `startedAtMs = performance.now()`. Timer counts down monotonically from `durationSecs` using `performance.now() - startedAtMs` (sampled via `requestAnimationFrame`, zero `setInterval` drift).
- **Character entry:**
  - Only printable non-space ASCII characters (`0x21..=0x7e`) are accepted into the active word.
  - Typed chars beyond the target word length render as muted-red `.extra` spans, capped at `target.length + 10` characters per word.
  - Keystroke accounting: if `pos < target.length && ch === target[pos]`, `keystrokes.correct += 1`; otherwise `keystrokes.incorrect += 1`.
- **Space (advance word):**
  - Ignored if the current word has `0` characters typed (prevents accidental double-space skipping).
  - Advances `activeWordIndex += 1`.
  - Keystroke accounting: if the completed word matches `target` exactly, `keystrokes.correct += 1`; otherwise `keystrokes.incorrect += 1`.
  - If advancing past the final word in the batch (`activeWordIndex === words.length`), the run completes immediately.
- **Backspace & word delete:**
  - `Backspace` removes the last character of the active word.
  - If at position `0` of the active word and `activeWordIndex > 0`, `Backspace` steps back into the previous word **only if that previous word had an error or missed characters** (`typed !== target`). Correctly completed words are locked.
  - `Alt+Backspace` (macOS) / `Ctrl+Backspace` clears all typed characters in the active word (or if already empty and the previous word had an error, steps back and clears that previous word).
  - Deletions do not decrement `keystrokes.correct` or `keystrokes.incorrect` (corrections improve Net WPM while Accuracy truthfully reflects keystroke precision).
- **Sampling for WPM curve:** Every `1s` elapsed while active, `typing-engine.js` records the live net WPM into a `wpmSamples` array for the results sparkline.

### Results View
When the timer hits `0` (or the batch completes):
- Typing input locks immediately; `app.js` submits the run to `POST /api/runs/finish`.
- Displays a clean results card with:
  - **Net WPM** & **Accuracy %** (primary metrics)
  - **Raw WPM**, **Characters** (`correct / incorrect / extra / missed`), **Cat Laps**, and **Neko Points** (labeled `Preview — saved in Phase 3`)
  - **WPM over time** lightweight inline SVG polyline from `wpmSamples`
  - **Next Test** button (`Tab` + `Enter` shortcut)

---

## 4. Phase 1 Pixel-Art Cat Training Track (`<canvas>`)

### Procedural Pixel Sprites (`cat-sprites.js`)
- Logical sprite size: `16×12` pixels encoded as compact ASCII grids (each character maps to a semantic color slot: `fur`, `stripe`, `belly`, `ear`, `eye`, `nose`, `outline`).
- Pre-rendered once per `(pose, frame, palette)` to tiny offscreen `<canvas>` elements so per-frame drawing is a single `ctx.drawImage(...)` call.
- **Starter cat (`STARTER_CAT`):** **Mochi** — warm ginger/cream tabby palette.
- **Poses:**
  - `idle`: 2 frames (gentle breathing + tail flick)
  - `run`: 4 frames (crisp bouncing stride)
  - `sprint`: 4 frames (flattened ears, stretched stride, triggered at `rollingWpm >= 70`)
  - `stumble`: 1 frame (brief `180ms` bobble + tiny pixel sweat-drop above head on typing mistake)
- **Public interface for reuse:** `drawCat(ctx, { pose, frame, palette, x, y, flipX })` — Phase 2 adds rainbow trails behind `drawCat` in horizontal battle lanes; Phase 3 swaps `palette` and optional accessory overlays per gacha cat.

### Oval Running Track (`training-track.js`)
- Logical canvas: `360×96`, drawn with `ctx.imageSmoothingEnabled = false`.
- **Visual elements:**
  - Stadium oval path centered in the canvas: warm terracotta running lane with subtle chalk border lines, muted sage-green infield with tiny pixel props (start/finish checkered strip, small water bowl, lap flag), and a crisp pixel `LAP X` readout in the corner.
- **Motion & Velocity Coupling:**
  - Track progress (`targetDist`) tracks `wpmCorrectChars` monotonically during a run (`targetDist = Math.max(targetDist, wpmCorrectChars)`) so fixing a typo never teleports the cat backward; `displayDist` eases smoothly toward `targetDist`, while instantaneous speed (`velocity`) drives animation cadence and pose (`idle` → `run` → `sprint`).
  - **Lap scale:** `1 lap = 150 correct characters` (~30 words). Progress wraps around the parametric stadium loop (two horizontal straightaways + two semicircular turns); `flipX` automatically faces the cat left along the top straightaway and right along the bottom straightaway. The corner HUD shows completed laps (`LAPS: 0`, incrementing each time Mochi crosses the checkered line).
  - **Particles (max ~24 pooled pixel particles, zero per-frame allocations):**
    - Tiny warm dust pixels behind paws while running.
    - Subtle warm gold/amber speed lines/sparkles when in `sprint` (`>= 70 WPM`).
    - Tiny blue sweat-drop pixel burst for `250ms` on error (no camera shake).
- **Lifecycle:** Pauses `requestAnimationFrame` cleanly when `document.hidden` is true, and resets cleanly when a new run begins.

---

## 5. Rust Backend, API Contracts & Error Handling

### Configuration & Serving (`main.rs`)
- Reads `HOST` (default `127.0.0.1`) and `PORT` (default `3000`) from environment variables.
- Serves `static/` via `tower_http::services::ServeDir::new("static")`.
- Fails fast with a clear stderr message and non-zero exit code if the bind address fails or `static/index.html` is missing.

### Word Generation (`words.rs`)
- Parses `include_str!("../data/words.txt")` at startup (trimmed lowercase ASCII lines, filtering blank lines).
- `generate_batch(duration_secs, rng)` returns `180` words for `30s` and `360` words for `60s`, never picking the same word twice in a row.

### Endpoints & Data Contracts (`runs.rs`)

#### `GET /api/health`
- Response `200 OK`: `{ "status": "ok" }`

#### `POST /api/runs/start`
- Request:
  ```json
  { "duration_secs": 30 }
  ```
- Validation: `duration_secs` must be `30` or `60`; otherwise `400 Bad Request` `{ "error": "duration_secs must be 30 or 60" }`.
- Behavior:
  - Generates 16 random bytes formatted as 32-char lowercase hex `run_id`.
  - Stores `RunRecord { words, duration_secs, created_at }` in `Arc<Mutex<HashMap<String, RunRecord>>>`.
  - Lazy hygiene on every insert: evicts records older than `2 hours`, and if the map still exceeds `10,000` entries, evicts the oldest entries down to `10,000` (guards public server memory).
- Response `200 OK`:
  ```json
  {
    "run_id": "a3f9...",
    "duration_secs": 30,
    "words": ["cat", "jump", "soft", "..."]
  }
  ```

#### `POST /api/runs/finish`
- Request:
  ```json
  {
    "run_id": "a3f9...",
    "completed_words": ["cat", "jump"],
    "current_word": "so",
    "elapsed_ms": 30012,
    "keystrokes": { "correct": 12, "incorrect": 1 }
  }
  ```
- Validation & Trust Boundaries:
  - Removes `run_id` from `RunStore` (single-use; missing/expired/replayed returns `404 Not Found` `{ "error": "run not found or expired" }`).
  - `completed_words.len() <= record.words.len()`, and if `completed_words.len() == record.words.len()`, `current_word` must be empty.
  - Every submitted word in `completed_words` and `current_word` must contain only printable ASCII non-space bytes (`0x21..=0x7e`) and have length `<= target.len() + 10` (matches client extra-char cap).
  - Timing window: if `completed_words.len() < record.words.len()`, `elapsed_ms` must fall in `[duration_secs * 1000 - 500, duration_secs * 1000 + 2500]`; if the full word batch was finished early, `elapsed_ms` must be in `[1000, duration_secs * 1000 + 2500]`.
  - Keystroke ceiling: `keystrokes.correct + keystrokes.incorrect <= (duration_secs as u32 * 90)` (plenty of headroom above human limits, prevents abuse).
  - Computed `net_wpm <= 350` (human sanity ceiling; otherwise `400 Bad Request`).
  - Note: Phase 1 does not persist economy points yet; Phase 3 can add a lightweight first-keystroke ping or timing digest if leaderboard/economy anti-cheat demands it (documented with a `ponytail:` note in code).

#### Canonical Scoring Formula (Identical in `runs.rs` and `typing-engine.js`)
1. **Completed words** (`i` in `0..completed_words.len()`, `target = words[i]`, `typed = completed_words[i]`):
   - Up to `min(target.len(), typed.len())`: matching chars → `chars.correct += 1`; mismatches → `chars.incorrect += 1`.
   - `typed.len() > target.len()` → `chars.extra += typed.len() - target.len()`.
   - `typed.len() < target.len()` → `chars.missed += target.len() - typed.len()`.
   - If `typed == target`: `wpm_correct_chars += target.len() + 1` (includes trailing space). Otherwise `0` credit.
2. **In-progress word** (`current_word` against `target = words[completed_words.len()]`, when non-empty):
   - Up to `min(target.len(), current_word.len())`: matching chars → `chars.correct += 1`; mismatches → `chars.incorrect += 1`.
   - `current_word.len() > target.len()` → `chars.extra += current_word.len() - target.len()`.
   - Untyped trailing characters do **not** count as `missed`.
   - If `target.starts_with(current_word)`: `wpm_correct_chars += current_word.len()`. Otherwise `0` credit.
3. **Final metrics:**
   - `minutes`: if the full batch finished early, `(elapsed_ms as f64) / 60_000.0`; otherwise `(duration_secs as f64) / 60.0`.
   - `net_wpm = ((wpm_correct_chars as f64 / 5.0) / minutes).round() as u32`
   - `total_ks = keystrokes.correct + keystrokes.incorrect`
   - `raw_wpm = ((total_ks as f64 / 5.0) / minutes).round() as u32`
   - `accuracy = if total_ks == 0 { 0.0 } else { ((keystrokes.correct as f64 / total_ks as f64) * 1000.0).round() / 10.0 }`
   - `laps = ((wpm_correct_chars as f64 / 150.0) * 100.0).round() / 100.0`
   - `multiplier = if duration_secs == 60 { 2.0 } else { 1.0 }`
   - `points_preview = if net_wpm == 0 || accuracy < 50.0 { 0 } else { ((net_wpm as f64) * (accuracy / 100.0) * multiplier).round().max(1.0) as u32 }`

- Response `200 OK`:
  ```json
  {
    "net_wpm": 84,
    "raw_wpm": 89,
    "accuracy": 96.4,
    "chars": { "correct": 210, "incorrect": 4, "extra": 2, "missed": 1 },
    "laps": 1.4,
    "points_preview": 81
  }
  ```

### Client Resilience & Error Handling
- If `POST /api/runs/start` fails on initial load, display a clean retry banner ("Could not reach server — Retry").
- If `POST /api/runs/finish` fails (e.g., transient disconnect or expired `run_id` after leaving a tab idle >2h), **never discard the user's test**: display locally computed results from `typing-engine.js` with a subtle status note ("Offline or session expired — showing local score") and request a fresh run on next test.

---

## 6. Verification Strategy

Following Ponytail, verification stays lean, fast, and focused on real logic and user experience:

1. **Rust checks (`cargo test`):**
   - `words.rs`: word list loads cleanly, batch sizes are `180` (`30s`) and `360` (`60s`), no adjacent duplicates.
   - `runs.rs`: canonical scoring edge cases (perfect run, errored completed word gives 0 net WPM credit, mid-word cutoff does not count untyped tail as missed, extra chars, zero keystrokes, accuracy < 50% yields 0 points, 60s multiplier = 2×), validation errors (`duration_secs`, extra-char overflow, WPM ceiling), single-use replay rejection (`404`), and TTL/cap eviction.
   - One in-process `axum` router test (`GET /api/health`, `POST /api/runs/start` → `POST /api/runs/finish` → replay returns `404`).
2. **Vanilla JS checks (`node --test tests/typing-engine.test.mjs`):**
   - First-character start trigger, Space double-tap guard, backspace within word, backspace into errored previous word vs. locked clean word, `Alt/Ctrl+Backspace` word clear, `+10` extra-char cap, and parity with Rust's canonical scoring formula.
3. **Live browser verification:**
   - Start the Rust server and verify in Chrome: smooth gliding caret, 3-line upward shift on line 2 → 3, blur/resume overlay, pixel-art **Mochi** smoothly running laps around the oval track with dust/sprint effects, `30s`/`1m` switching, instant `Tab` + `Enter` restart, and results screen with SVG WPM curve and server-returned Neko Points preview.
