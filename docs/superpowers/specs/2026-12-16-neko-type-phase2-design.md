# Neko Type — Phase 2 Design Specification (Multiplayer Cat Battles, Bots & QR Rooms)

**Date:** 2026-12-16
**Status:** Draft for review
**Scope:** Real-time multiplayer rooms (4-racer public matchmaking with 15s bot fill; unlimited private rooms with link + QR invites), 4 starter battle cats, synchronized timed `30s`/`1m` typing races, and the Nyan Cat rainbow starfield race canvas.
**Prerequisites:** Builds directly on Phase 1 ([2026-12-16-neko-type-phase1-design.md](2026-12-16-neko-type-phase1-design.md)).
**Execution policy:** Planned with Superpowers; implemented with Ponytail (simplest working code, minimal dependencies, reuse Phase 1 modules directly).

---

## 1. Goals & Product Rules

- **Navigation:** Single-page app with a compact `Solo | Battle` switch in the top bar alongside `30s | 1m`. Visiting `/room/<CODE>` directly (via link or QR scan) loads the app straight into that private room.
- **Guest identity:** Zero signup. Players get an auto-generated guest handle (e.g., `Neko-42`) editable in the lobby and saved in `localStorage` alongside their preferred battle cat.
- **4 starter battle cats** (usable immediately in Phase 2; rarer cats reserved for Phase 3 gacha):
  - **Mochi** (`mochi`) — warm ginger tabby, Classic Nyan Rainbow trail
  - **Matcha** (`matcha`) — sage & cream tuxedo, Matcha Mint Rainbow trail
  - **Midnight** (`midnight`) — indigo-black with gold eyes, Cosmic Neon Rainbow trail
  - **Sakura** (`sakura`) — pastel pink calico, Sunset Pastel Rainbow trail
- **Public rooms (`max 4 racers`):**
  - Match by duration (`30s` or `1m`).
  - First player starts a `15s` matchmaking countdown (`Waiting`).
  - If `4/4` humans join early → immediately start the `3s` race countdown (`3… 2… 1… GO!`).
  - When the `15s` timer hits `0` → spawn bots to fill remaining empty slots up to `4`, lock the room, and start the `3s` countdown.
- **Private rooms (unlimited human racers):**
  - Created with a 6-character unambiguous uppercase code (alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, excluding `0/O/1/I`).
  - Displays shareable URL (`/room/<CODE>`), one-click **Copy Link**, and a crisp high-contrast SVG QR code (`GET /api/rooms/<CODE>/qr.svg`).
  - **Host controls** (host auto-transfers to the oldest remaining connected human if the host disconnects):
    - **Start Battle** (enabled when total racers `>= 2`)
    - **+ Add Bot** (optional, up to `3` bots per private room so small groups can pad races)
    - **Rematch** (resets a finished room back to `Waiting` while keeping connected players & bots in the room so nobody needs to re-scan the QR code)
  - New friends can join private rooms in `Waiting` (ready for next start) or `Finished` (waiting for host Rematch); joining mid-race (`Countdown` / `Racing`) returns a clear retryable message.
- **Race format & win condition:**
  - Timed `30s` or `1m` endless Nyan Cat starfield sprint where all racers in the room share the exact same word list.
  - Highest canonical **Net WPM** at `0s` wins (tie-breakers: **Accuracy %** desc, then **Raw WPM** desc).

---

## 2. Architecture & File Layout

### Minimal Crate Additions (`Cargo.toml`)
- Enable Axum's built-in `"ws"` feature (`axum = { version = "0.8", features = ["ws"] }`).
- Add one new crate: `qrcode = { version = "0.14", default-features = false, features = ["svg"] }`.
- No `futures-util` needed: each WebSocket connection runs a single `tokio::select!` loop over `socket.recv()` and a room `tokio::sync::broadcast::Receiver`.

### New & Updated Files
```text
neko-type/
├── Cargo.toml                  # + axum ws feature, + qrcode (svg)
├── src/
│   ├── main.rs                 # + RoomHub state, GET /ws/rooms, GET /api/rooms/{code}/qr.svg, GET /room/{code}
│   ├── runs.rs                 # Reuse score_run() + FinishRunRequest/FinishRunResponse across Solo & Battle
│   ├── bots.rs                 # NEW: bot naming/cat assignment + wave-paced WPM simulator
│   ├── qr.rs                   # NEW: safe origin derivation + SVG QR renderer for active private rooms
│   └── rooms.rs                # NEW: RoomHub, public/private room state machine, 150ms ticker, WS handler
├── static/
│   ├── index.html              # + Solo|Battle toggle, Battle lobby, Nyan Cat canvas wrap, Battle podium/results
│   ├── styles.css              # + Battle lobby, cat picker cards, QR box, countdown overlay, leaderboard styles
│   └── js/
│       ├── app.js              # + Solo|Battle controller, /room/{code} routing, shared typing stage wiring
│       ├── typing-engine.js    # + startNow(nowMs) for synchronized GO! start (Solo untouched)
│       ├── cat-sprites.js      # + 4 starter cat palettes, 6-band rainbow trail palettes, renderCatPreview()
│       ├── race-track.js       # NEW: 360x128 pixel Nyan Cat starfield, waving rainbow trails, Spotlight scaling
│       └── battle.js           # NEW: WebSocket client, lobby/QR/host UI, countdown, live sync, battle results
└── tests/
    └── typing-engine.test.mjs  # + tests for startNow(nowMs) synchronized battle start
```

---

## 3. Rust Backend Design

### Room State Machine (`src/rooms.rs`)
- `RoomHub`:
  - `Arc<Mutex<HubInner>>` holding `rooms: HashMap<String, Arc<Room>>` (hard cap: `500` active rooms to protect single-server memory; returns an error if full) and `public_waiting: HashMap<u16, String>` (`30 | 60` → current open public room code).
  - Each `Room` owns `Mutex<RoomInner>` plus a `tokio::sync::broadcast::Sender<String>` (capacity `64`) for pre-serialized JSON broadcasts so `N` racers in an unlimited private room serialize each tick only **once**.
- **Room phases:**
  1. `Waiting`:
     - Public rooms store `wait_deadline = Instant::now() + 15s` when created.
     - Players can update `name` / `cat_id`. Host in private rooms can `add_bot` (max 3 bots) or `start_race` (`racers.len() >= 2`).
     - Empty rooms (all humans disconnected) are pruned immediately in public `Waiting` and after a `15s` grace period in private `Waiting` / `Finished` (or immediately once all humans disconnect while `Racing`).
  2. `Countdown` (`3s`):
     - Triggered when a public room reaches `4/4` humans, when `wait_deadline` expires (spawning `4 - humans.len()` bots), or when a private host clicks **Start Battle**.
     - Removes public room from `public_waiting`, generates one shared word list via `words::generate_batch(duration_secs)`, broadcasts `room_state` containing `words` and `countdown_secs: 3` (then `2`, `1`), and locks typing until `GO!`.
  3. `Racing` (`duration_secs`):
     - Broadcasts `room_state` with `phase: "racing"` (`GO!`).
     - Room ticker runs every `150ms`: advances all bots via `bots.rs`, broadcasts compact `race_tick` (`remaining_ms`, `racers: [{ id, chars, wpm }]`).
     - At `duration_secs` elapsed, transitions to `Collecting` (`2.5s` grace window) and broadcasts `race_ending` so clients immediately send `submit`.
  4. `Finished`:
     - Triggered as soon as every connected human submits OR when the `2.5s` grace window expires.
     - Validates every human `submit` via `runs::score_run(&room.words, room.duration_secs, &req)`. If a submission fails validation, the server sends an `error` to that client and records a `0`-point invalid result for that slot so one bad client never blocks the room. Any disconnected or non-submitting human is scored conservatively from their last reported `(chars, wpm)` with `accuracy = 0.0` (`points_preview = 0`).
     - Computes canonical final metrics for bots from their simulated progress & accuracy.
     - Sorts standings by `(net_wpm desc, accuracy desc, raw_wpm desc)` and adds a battle podium bonus to `points_preview` when `net_wpm > 0 && accuracy >= 50.0 && standings.len() >= 2`:
       - 1st place: `+15`
       - 2nd place: `+8`
       - 3rd place: `+4`
     - Broadcasts `race_results`. Private host can trigger `rematch` to reset back to `Waiting` with the same connected roster & bots.

### WebSocket Protocol (`GET /ws/rooms`)
All messages are JSON objects tagged by `"type"`. Max incoming frame size: `64KB`.

- **Client → Server:**
  - `{"type":"join_public","duration_secs":30,"name":"MochiFan","cat_id":"mochi"}`
  - `{"type":"create_private","duration_secs":30,"name":"MochiFan","cat_id":"sakura"}`
  - `{"type":"join_private","code":"K7M9XP","name":"Guest","cat_id":"midnight"}`
  - `{"type":"update_profile","name":"NewName","cat_id":"matcha"}` (ignored outside `Waiting`)
  - `{"type":"add_bot"}` / `{"type":"start_race"}` / `{"type":"rematch"}` (host-only, private rooms)
  - `{"type":"progress","chars":95,"wpm":78}` (during `Racing`; clamped to `chars <= words_total_chars` and `wpm <= 350`)
  - `{"type":"submit","completed_words":[...],"current_word":"...","elapsed_ms":30000,"keystrokes":{"correct":120,"incorrect":3}}`
  - `{"type":"leave"}`
- **Server → Client:**
  - `{"type":"welcome","you_id":"p1"}` (sent once on room join so client knows its own racer ID)
  - `{"type":"room_state","code":"K7M9XP","is_public":false,"duration_secs":30,"phase":"waiting","host_id":"p1","wait_remaining_ms":12000,"countdown_secs":0,"words":null,"racers":[{"id":"p1","name":"MochiFan","cat_id":"mochi","is_bot":false,"chars":0,"wpm":0,"connected":true}]}` (`words` populated on `Countdown`/`Racing`)
  - `{"type":"race_tick","remaining_ms":18450,"racers":[{"id":"p1","chars":95,"wpm":78}]}`
  - `{"type":"race_ending"}`
  - `{"type":"race_results","standings":[{"rank":1,"id":"p1","name":"MochiFan","cat_id":"mochi","is_bot":false,"net_wpm":84,"raw_wpm":87,"accuracy":96.6,"laps":1.4,"points_preview":96,"connected":true}]}`
  - `{"type":"error","message":"..."}`

### Bot Simulator (`src/bots.rs`)
- Distinct bot names (`TamaBot`, `YuzuBot`, `NoriBot`, `BobaBot`, `KuroBot`, `PuddingBot`) picking cats not yet chosen in the room when possible.
- Each bot is seeded with:
  - `base_wpm`: distributed across `38..=88` WPM
  - `accuracy`: `91.0..=98.5%`
  - `phase_offset` & `wave_freq` for smooth speed variation (`0.84..=1.16` multiplier + brief natural pauses)
- On each `150ms` tick during `Racing`, `step_bot(bot, elapsed_secs, dt_secs, max_chars)` advances fractional `chars_f64` and computes instantaneous smoothed `wpm`, producing believable overtakes on the Nyan Cat lanes.

### QR Endpoint & SPA Route (`src/qr.rs`, `src/main.rs`)
- `GET /room/{code}`: serves `static/index.html` so direct links & phone QR scans boot directly into the Battle room join flow.
- `GET /api/rooms/{code}/qr.svg`:
  - Checks `RoomHub` for an existing **private** room matching `code.to_ascii_uppercase()`. Unknown or public rooms return `404 Not Found`.
  - Derives origin strictly from `X-Forwarded-Proto` (`"http"` or `"https"`, default `"http"`) and sanitized `Host` header (ASCII `[A-Za-z0-9.\-:]`, fallback `"127.0.0.1:3000"`).
  - Encodes `"{proto}://{host}/room/{code}"` via `qrcode::QrCode` and returns `image/svg+xml` (`#1b1918` dark modules on `#ffffff` background, quiet zone enabled) with `Cache-Control: no-store`.

---

## 4. Frontend Design & Nyan Cat Race Canvas

### Cat Roster & Preview (`static/js/cat-sprites.js`)
- Exports `CAT_ROSTER` (`mochi`, `matcha`, `midnight`, `sakura`), `getCat(id)`, `drawCat(...)`, and `renderCatPreview(canvas, cat)` (`48×36` crisp `3×` preview for lobby selection cards).
- Each cat entry carries `id`, `name`, `palette` (for the existing `16×12` pixel sprite frames), and `trail` (6 hex colors for its Nyan Cat rainbow bands).

### Nyan Cat Rainbow Race Canvas (`static/js/race-track.js`)
- Logical size: `360×128`, CSS `image-rendering: pixelated; aspect-ratio: 360 / 128;`.
- **Starfield:** Deep space `#141526` with two parallax layers of pooled pixel stars (`+` twinkling crosses and 1–2px dots) scrolling right-to-left faster as the room leader speeds up.
- **Stepped Nyan Cat rainbow trail:**
  - Drawn directly behind each cat's torso as `6` stacked `1px`–`2px` color bands sliced into `6px`-wide columns alternating vertically by `±1px` in phase with a global wave clock (classic Nyan Cat undulating rainbow!).
  - Trail length scales smoothly from `12px` (idle/slow) up to `135px` (fast typing), emitting tiny twinkling pixel star sparks off the tail at `>= 60 WPM`.
- **Relative positioning & zero-lag local feel:**
  - All racers ease smoothly toward server `chars`, while your own cat (`id === youId`) directly uses `Math.max(serverChars, localTrackChars)` so every keystroke feels instantaneous.
  - At race start (`leaderChars < 40`), cats launch smoothly across `x = 46..230`; once cruising (`leaderChars >= 40`), leader rides near `x = 278` and trailing racers position at `x = Math.max(40, 278 - (gap / Math.max(80, leaderChars * 0.45)) * 226)`.
- **Unlimited private room scaling:**
  - `<= 6` racers: renders all racers in evenly spaced lanes with tiny name + WPM tags.
  - `>= 7` racers: **Spotlight mode** — displays Top 4 racers in lanes 1–4, plus guarantees your own cat in lane 5 (if ranked 5th+) with a `#rank / total` HUD pill in the corner.
- Pauses `requestAnimationFrame` cleanly when `document.hidden` is true or when Solo mode is active.

### Battle Controller & Shared Typing Stage (`static/js/battle.js`, `static/js/app.js`)
- Reuses Phase 1's exact `#typing-section`, `typing-view.js`, and `typing-engine.js` (with `engine.startNow(nowMs)` called on `GO!`, hiding Solo's restart button during a battle).
- **Battle states in UI:**
  1. **Entry Lobby:** Editable nickname input, 4-cat visual picker (`renderCatPreview`), **Quick Battle (Public)** button, **Create Private Room** button, and compact **Join Code** input + button.
  2. **Room Waiting Lobby:** Room code pill + status (`Public · Bots join in 12s` or `Private · Host`), live racer roster with pixel cat icons, Private room Share Link + **Copy Link** + `<img src="/api/rooms/{code}/qr.svg">` card, and Host controls (**Start Battle**, **+ Add Bot**), plus **Leave Room**.
  3. **Countdown & Racing:** `race-track.js` Nyan Cat canvas above `#typing-section` with crisp `3… 2… 1… GO!` overlay on the canvas; sends throttled `progress` every `150ms` and submits cleanly on timer `0s` or server `race_ending`.
  4. **Battle Results:** Podium/ranked standings table (Rank `#1/#2/#3` medals, pixel cat badge, name, Bot tag if bot, Net WPM, Accuracy %, Laps, Neko Points preview), plus **Rematch** (private host) / **New Public Battle** / **Back to Lobby**.
- **Navigation & Resilience:** While inside an active room, the top-bar `30s`/`1m` toggle locks to the room's duration; creating/joining a private room updates the URL bar via `history.replaceState` to `/room/<CODE>` (and back to `/` on leave). Switching to `Solo` cleanly leaves any active Battle room. Dropping the WebSocket mid-lobby or mid-race displays a clear disconnect banner with a one-click return to Battle Lobby (or Solo), cleanly tearing down timers and listeners.

---

## 5. Verification Plan

1. **Rust tests (`cargo test`):**
   - `bots.rs`: wave progression stays within expected WPM bounds, finishes cleanly, assigns distinct names/cats.
   - `qr.rs`: generates valid `<svg` QR markup for an active private room; returns `404` for unknown or public rooms; rejects/sanitizes malformed `Host` headers.
   - `rooms.rs`:
     - Public room starts early when 4th human joins (`Countdown` + shared words).
     - Public room fills remaining slots with bots at 15s deadline.
     - Private room accepts >4 humans (e.g., 8 racers), enforces max 3 bots, transfers host on host disconnect, supports `rematch`.
     - Canonical battle finish reuses `runs::score_run`, ranks ties correctly, awards podium bonuses, and handles a disconnected/non-submitting player gracefully.
     - End-to-end WebSocket router integration check (`create_private` → `join_private` → `start_race` → `submit` → `race_results`).
2. **Rust lint & JS checks:**
   - `cargo clippy --all-targets -- -D warnings`
   - `node --test tests/typing-engine.test.mjs` (covering `startNow(nowMs)` + existing Phase 1 tests)
   - `node --check static/js/*.js`
3. **Live verification:**
   - Verify Solo mode remains untouched and smooth, and verify Battle mode (Quick Battle 15s bot fill, Private room link + QR SVG, cat selection, Nyan Cat rainbow race canvas, and podium results).
