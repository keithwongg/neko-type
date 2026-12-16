# Neko Type — Phase 7 Design Specification (Battle Maps: Space/Beach/City & 1v1 Cat Duel Arena)

**Date:** 2026-12-17
**Status:** Ready for review
**Delivery Mode:** Local build & test on `http://127.0.0.1:3123` first (no `git push` / Fly.io deploy until explicitly requested).
**Execution Policy:** Planned with Superpowers; implemented with Ponytail (extends existing `RoomHub` in `src/rooms.rs`, `race-track.js`, `training-track.js`, `battle.js`, and `quotes.rs` with zero new dependencies).

---

## 1. Multiplayer Maps (`Multiple - battle track`)

### Label & Style Names
- Rename UI section label `battle track` → **`Multiple - battle track`** (in `#battle-entry` and private lobby host selector `#host-style-row`).
- Rename `Nyan Cat` → **`Space`** (`race_style = "space"`; server normalizes legacy `"nyan"` → `"space"` for backward compatibility).
- Supported `race_style` values in `src/rooms.rs`:
  - Multiplayer tracks: `"space"`, `"track"`, `"beach"`, `"city"` (30s or 1m, up to 4 in public with 15s auto-bot fill, unlimited in private).
  - 1v1 Duel: `"duel"` (fixed 10s short-quote rounds, capped at 2 fighters in both public and private rooms).

### Two New Sprint Maps (`static/js/race-track.js` & `static/js/training-track.js`)
Parameterize `createRaceTrack(canvas, rankBadgeEl, labelsEl)` with `setTheme('space' | 'beach' | 'city')` and extend `renderStylePreview(canvas, style)` for all 4 multiplayer preview cards (`96×34` crisp pixel art):
1. **`space`** *(renamed from Nyan Cat)*: deep cosmos (`#141526`), parallax twinkling stars, rainbow cat trails.
2. **`track`** *(unchanged)*: pixel oval stadium with clay lanes, chalk lines, and lap overtaking.
3. **`beach`** *(new)*: bright sky (`#7ec8e3`), drifting sunlit clouds, turquoise ocean waves with animated white foam crests, palm-tree silhouettes, golden sandy boardwalk, and sea-foam/sunburst trails.
4. **`city`** *(new)*: twilight indigo-violet sky (`#1b1938`), parallax pixel skyscraper silhouettes with glowing amber/cyan windows, glowing streetlamps, elevated night boulevard, and neon speed trails.

---

## 2. 1v1 Cat Duel Mode (`race_style = "duel"`)

### Lobby & Room Rules (`src/rooms.rs`, `static/index.html`, `static/js/battle.js`)
- Inside `#battle-entry`, add a clear battle mode toggle:
  - **`Multiple - battle track`** — shows the 2×2 map preview grid (`Space`, `Running Track`, `Beach`, `City`) and the `30s | 1m` duration toggle.
  - **`1v1 - Cat Duel`** — shows a crisp pixel Duel preview card + rule summary (`10 HP · 10s short-quote rounds · 1 dmg · 2× CRIT at 100% acc`) and hides the `30s | 1m` duration toggle.
- Public matchmaking key remains `(duration_secs, race_style)` with `duel` normalizing `duration_secs = 10`.
- Room capacity for `duel`:
  - Strictly max **2 fighters** in both public and private rooms (`"duel room is full (2/2)"` on 3rd join).
  - Public `duel`: starts immediately when 2nd human joins, or adds **1 bot** after 15s wait.
  - Private `duel`: host can invite 1 friend via link/QR or click `+ add bot (0/1)`; cannot switch host map between multiplayer and duel inside an existing room (`host-style-row` shows only the 4 multiplayer maps when not a duel).

### Multi-Round Combat State Machine (`src/rooms.rs`)
- Constants: `DUEL_MAX_HP: u8 = 10`, `DUEL_ROUND_SECS: u16 = 10`, `DUEL_INTERMISSION_MS: u64 = 2_400`, `DUEL_NEXT_COUNTDOWN_SECS: u64 = 2`.
- `Racer` adds duel fields: `hp: u8` (initialized to `10`), `rounds_won: u32`, `total_damage: u32`, `best_round_wpm: u32`, `total_wpm_sum: u32`, `rounds_scored: u32`, `total_acc_sum: f64`.
- `RoomInner` adds `round: u32`, `last_quote_id: Option<u32>`, `quote_source: Option<String>`, and `Phase::DuelIntermission { started_at: Instant, ko: bool }`.
- `RoomHub` loads `quote_pool: Vec<quotes::QuoteDef>` once at startup.

#### Round Flow
1. **Round Start:** Server picks a random **`short`** quote from `quote_pool` (excluding `last_quote_id`), resets per-round `chars/wpm/submitted`, sets `words`, resets bot pacing for the short quote, and runs countdown (`3s` on Round 1, `2s` on Rounds 2+).
2. **Broadcast `race_start`:** includes existing fields plus optional duel fields `round`, `quote_source`, and `fighters: [{ id, hp, max_hp }]`.
3. **Typing Phase (`10s`):**
   - Both players type the exact same short quote (capitalization & punctuation intact); `typing-engine.js` auto-finishes immediately on the exact final character of the final word (no extra trailing space needed).
   - If a human finishes typing the final character before 10s, they submit immediately; if **all connected fighters** have submitted early, the server resolves the round immediately instead of waiting out remaining seconds.
   - At `10s`, server enters `Collecting` (`1.5s` grace) just like multiplayer, then resolves the round.
   - In `score_run`: allow `duration_secs == 10` (short duel round) with `min_ms = if finished_early { 1_000 } else { 9_500 }`, `max_ms = 12_500`.
   - Profile test log (`stats.js`) & Leaderboard (`db.rs`) format `mode = "duel"` cleanly as `battle duel` / `duel`.
4. **Round Resolution (`duel_round_result`):**
   - Compare fighter A vs fighter B canonical `net_wpm` (tie-breaker: higher `accuracy`; exact tie or both `0` WPM → **Draw / Clash**, `damage = 0`).
   - Otherwise:
     - `crit = winner.accuracy >= 100.0 && winner.net_wpm > 0`
     - `damage = if crit { 2 } else { 1 }`
     - `loser.hp = loser.hp.saturating_sub(damage)`
   - Track per-match aggregates (`rounds_won`, `total_damage`, `best_round_wpm`, avg WPM/acc) on each fighter.
   - Broadcast `duel_round_result`:
     ```json
     {
       "type": "duel_round_result",
       "round": 3,
       "winner_id": "r1",
       "loser_id": "r2",
       "damage": 2,
       "crit": true,
       "ko": false,
       "fighters": [
         { "id": "r1", "name": "Mochi", "hp": 8, "max_hp": 10, "net_wpm": 86, "accuracy": 100.0 },
         { "id": "r2", "name": "Bot-1", "hp": 5, "max_hp": 10, "net_wpm": 68, "accuracy": 95.2 }
       ]
     }
     ```
   - Enter `Phase::DuelIntermission { started_at, ko }`.
5. **After `2.4s` Intermission:**
   - If `ko` (either fighter at `0 HP`) → enter `Phase::Finished`, compute final match standings (ranked by remaining HP DESC, then avg WPM DESC), credit Neko Points + daily streak + `run_history` (`source = "battle"`, `mode = Some("duel")`, `duration_secs = 0`) to human players (with `+30` winner bonus pts!), and broadcast `race_results`.
   - Otherwise → `round += 1`, pick next short quote, enter `Countdown` (`2s`) for next round!
6. **Disconnect Handling:** If a human disconnects during an active duel round or countdown, immediately resolve the duel as a forfeit KO victory for the remaining connected fighter so nobody ever gets stuck.
7. **Bot Behavior in Duel:** Uses existing `BotState` paced to a realistic `46–74 WPM` over the short quote, with a ~20% chance of `100%` accuracy and ~80% chance of `93–98.5%` accuracy so crits feel exciting without making bots unfair.

---

## 3. Animated 1v1 Duel Arena Canvas (`static/js/duel-arena.js`, `360×128`)

- **Backdrop:** Cozy sunset-indigo pixel dojo/courtyard with glowing wooden stage, warm hanging paper lanterns, stone pillars, and subtle floating embers.
- **Top HUD inside canvas / overlay:**
  - Left fighter (always **You**, facing right) and Right fighter (opponent, facing left), each showing nickname, cat name, and a crisp **10-segment heart/HP bar** (`10/10`) that drains with a brief white damage flash on hit.
  - Center badge: `ROUND 3` (or `KO!` at match end).
- **2× Pixel Cats (`drawCat` with explicit `{ hat_id, necklace_id }`):**
  - **Idle / Typing:** Both cats stand in ready stance; typing keystrokes (`hit()`) make your cat bounce energetically with mini effort sparks and advance a subtle round-completion bar under each fighter.
  - **Attack & Hit Animation (`triggerRoundResult(payload)` — plays smoothly over the `2.4s` intermission):**
    - `0.0–0.35s`: Attacker **dashes rapidly across the arena** toward the defender with speed-lines.
    - `0.35–0.90s`: Impact! Pixel claw-slash burst (or golden star/lightning explosion + brief screen shake on **`CRIT!`**); defender flashes red/white, enters **`stumble` pose**, knocks backward `14px`, HP segments drop with white flash bar, and floating pixel text **`-1`** or **`CRIT! -2`** rises above defender.
    - `0.90–1.50s`: Attacker hops cleanly back to home position; defender recovers (or stays knocked down with orbiting dizzy stars if **`ko == true`** while victor bounces with victory sparkles!).
    - **Draw (`damage == 0`):** Both cats dash to center, clash with bright sparks (`CLASH! 0 DMG`), and hop back.

---

## 4. Verification Plan (Local Only — No Push/Deploy)

- **Rust (`cargo clippy --all-targets -- -D warnings && cargo test && cargo build`):**
  - Test `"space"` (plus legacy `"nyan"` alias), `"beach"`, `"city"`, `"track"` room styles.
  - Test `score_run` with `duration_secs = 10` (early finish & full 10s).
  - Integration tests in `src/rooms.rs` covering:
    - 1v1 Duel 2-player cap, public 1-bot fill, private `+ add bot (0/1)`.
    - Normal round win (`1 dmg`), `100%` accuracy round win (`2 dmg CRIT`), exact tie (`0 dmg`), multi-round progression, KO at `0 HP` → `race_results` + Neko Points credited, and opponent disconnect forfeit.
- **JS (`node --test tests/typing-engine.test.mjs`, `node --check static/js/*.js`, DOM ID cross-check):**
  - Verify `typing-engine.js` works seamlessly with `durationSecs = 10` + early finish on quote completion.
- **Visual Pixel Inspection:** Render `Beach`, `City`, and `1v1 Duel Arena` (idle + CRIT strike impact frame) to a scratch PNG and inspect via `read_file`.
- **Local Live Smoke Test:** Restart local server on `http://127.0.0.1:3123`, verify WebSocket creation for `beach`, `city`, and `duel` rooms — **do NOT `git push`** until user tests locally.
