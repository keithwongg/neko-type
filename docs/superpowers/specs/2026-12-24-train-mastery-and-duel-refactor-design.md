# Neko Type — 1v1 Sword Simplification, Pair-Mastery Train Mode, and Word/Quote Expansion

**Date:** 2026-12-24  
**Scope:** Architectural refactor across three coordinated areas:
1. Simplify **1v1 Multiplayer Duel** back to the original pure-Sword mechanic (5 HP, no weapon selection or special weapon gimmicks).
2. Replace the old 1v1 dummy **Train** dojo with a **Skill Mastery & Weak-Pair Practice** system driven by passive bigram telemetry across all typing modes.
3. Expand the **common words bank** (`data/words.txt`) and **quotes bank** (`data/quotes.json`) for richer variety across Solo, Souls-like, Battle, and focused weak-pair drills.

---

## 1. 1v1 Multiplayer Duel Simplification (Pure Sword, 5 HP)

### Goal
Return 1v1 Multiplayer Duels to a pure typing-speed-and-accuracy showdown without weapon meta, loadout picking, or QTE interruptions.

### Mechanics
- **HP:** Remains **`DUEL_MAX_HP = 5`** (5 HP bars per fighter).
- **Round resolution (`src/duel.rs`):**
  - Compare `net_wpm` first; tie-break on `accuracy` (difference `>= 0.05%`); otherwise tie.
  - **Winner with `< 100%` accuracy (or any char error):** `AttackKind::Slash`, **`1` damage**.
  - **Winner with `100%` accuracy and zero char errors (`clean_chars && wpm > 0`):** `AttackKind::Slash` with `crit = true`, **`2` damage**.
  - **Tie (or both `0` WPM):** `AttackKind::Clash`, **`0` damage**.
- **Removed combat systems:**
  - Remove `Weapon` enum variants (`Bow`, `Katana`, `Hammer`), `can_attempt_parry`, `iai_armed`, `parries_left`, `hammer_streak`, `marked`, and `AttackKind::{Arrow, Iai, Smash, Parry}`.
  - Remove `set_weapon` and `parry_press` WebSocket client messages, `duel_parry_qte` server messages, and the Parry QTE collecting sub-phase in `src/rooms.rs`.
  - Remove the old `start_practice` / `is_practice` / dummy-bot practice room path from `src/rooms.rs` (since Solo Train is now the Skill Mastery system).
- **UI & Visuals:**
  - Remove `#entry-weapon-row`, `#wait-weapon-row`, weapon picker cards/tooltips, roster weapon tags, and Katana Parry QTE overlays from `static/index.html`, `static/js/battle.js`, `static/js/duel-arena.js`, and `static/styles.css`.
  - Retain `drawWeapon(ctx, 'sword' | 'katana', ...)` in `static/js/weapons.js` so 1v1 Duels keep animating crisp sword clashes/slashes (and Souls-like keeps its katana-vs-sword parry duel scene untouched).
  - Update 1v1 lobby/hub copy to reflect pure Sword combat (`5 HP · faster WPM deals 1 dmg · 100% accuracy deals 2 dmg CRIT`).

---

## 2. Skill Mastery & Weak-Pair Train Mode

### Core Model: Pure Letter-Pair (Bigram) Mastery
Instead of duplicating separate single-letter and pair tables, **2-letter lowercase transitions (`a–z` × `a–z`, e.g. `ec`, `br`, `th`, `qu`)** are the single source of truth for mastery analytics, storage, and focused drills. Single-key heatmap colors on the QWERTY explorer are **derived** directly from the player's pair stats (zero redundant storage).

### 2.1 Passive Telemetry (`static/js/typing-engine.js`)
Collected automatically across **all typing modes** (Solo Speed, Chat, Journey, Souls-like, Train, and Multiplayer Battle):
- Maintain `prevCorrectChar` (most recent correctly typed `a–z` character in the current word) and `prevCorrectMs` (timestamp of that keypress). Reset `prevCorrectChar = null` on word advance (Space), backspace, or non-letter characters so cross-word / post-pause gaps never skew pair timings.
- On every typed character where `prevCorrectChar` is a lowercase ASCII letter `a–z` and the expected character `target[cur.length]` (lowercased) is also `a–z`:
  - Form bigram `pair = prevCorrectChar + expectedLower`.
  - **Correct char:** increment `pair.hits += 1`; add clamped transition time `dt = clamp(round(nowMs - prevCorrectMs), 20, 2000)` to `pair.total_ms`; update `prevCorrectChar = expectedLower`, `prevCorrectMs = nowMs`.
  - **Incorrect char:** increment `pair.misses += 1`; reset `prevCorrectChar = null` (so subsequent error-recovery keystrokes don't corrupt adjacent pairs).
- Expose `getPairStats()` / include `pair_stats` (compact `{ "ec": [hits, misses, total_ms], ... }`, only non-empty pairs from this run) in `getSubmission(runId)`.
  - Piggybacks directly on existing `POST /api/runs/finish` for all Solo runs (zero extra HTTP requests).
  - For Battle rooms (`rooms.rs` WebSocket `submit_progress` / `finish`), include optional `pair_stats` on final submission so multiplayer runs also feed your mastery profile seamlessly (validated & merged on reward commit).

### 2.2 Server Persistence & Rolling Decay (`src/db.rs`, `user_version = 7`)
- **Schema (`player_mastery`):**
  ```sql
  CREATE TABLE IF NOT EXISTS player_mastery (
      player_id  TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
      pairs_json TEXT NOT NULL DEFAULT '{}',
      updated_at INTEGER NOT NULL
  );
  ```
  - **1 single row per player (~3–5 KB max)** storing `HashMap<String, [u32; 3]>` (`[hits, misses, total_ms]`).
  - **Sanitization & anti-tamper:** Server validates every pair key is exactly 2 ASCII lowercase bytes (`a–z`), caps per-run counts (`hits + misses <= 200` per pair per run, `total_ms <= hits * 2000`), and caps total stored pairs per player at **260** (pruning lowest-sample / oldest-stale least-informative pairs only if exceeded — almost all English words fit inside ~260–320 pairs; 260 easily holds every active transition).
  - **Rolling decay so improvement shows up quickly:** When a pair's `hits + misses > 400`, scale `[hits, misses, total_ms]` by `3 / 4` (integer math, preserving ratios while keeping recent practice impactful).
  - **Signed Backup Support:** Add `#[serde(default)] pub mastery_pairs: HashMap<String, [u32; 3]>` to `BackupData`, validated identically on restore so mastery follows players across sync codes and disaster backups.

### 2.3 Weakness Scoring & API Endpoints
- **Pair Weakness Score (shared formula in `src/db.rs` & UI):**
  - Eligible pairs require `attempts = hits + misses >= 5`.
  - Compute player's median `avg_ms` across all eligible pairs (`avg_ms = total_ms / max(1, hits)`).
  - `error_rate = misses / attempts` (0.0 – 1.0).
  - `slow_ratio = ((avg_ms / median_ms) - 1.0).clamp(0.0, 1.5)` (0.0 if faster than median).
  - `weakness = error_rate * 2.5 + slow_ratio * 0.6` (miss rate dominates, hesitation breaks ties and catches slow-but-accurate transitions).
  - Classification bands (for chips & heatmap):
    - **Untested:** `attempts < 5` (neutral)
    - **Weak:** `error_rate >= 0.10 || weakness >= 0.45` (red)
    - **Watch:** `error_rate >= 0.04 || weakness >= 0.22` (yellow/amber)
    - **Strong:** otherwise (green)
- **Endpoints (`src/profile.rs` / `src/runs.rs`):**
  - `GET /api/train/mastery` — returns `{ total_attempts, tracked_pairs, median_ms, pairs: [{ pair, hits, misses, accuracy, avg_ms, weakness, band }], top_weak: [...] }` (sorted weakest-first). Cookieless visitors receive an empty mastery payload without creating a DB row (matching `/api/stats` lazy-guest behavior).
  - `POST /api/train/reset` — deletes the player's `player_mastery` row (with UI confirmation dialog in Train panel).
  - `POST /api/runs/start` — accepts optional `train_pairs: Option<Vec<String>>` (up to 8 valid 2-letter `a–z` pairs; empty/omitted with `train_mode: true` auto-picks the player's top 6 weakest pairs, or falls back to a balanced calibration set of common + tricky pairs like `th, er, in, br, ec, pl, qu, st` when the player has `< 5` eligible pairs) and `train_words: Option<u16>` (`25` or `50`, default `25`).
  - **Targeted Word Generation (`src/words.rs`):**
    - Partition `word_pool` into `matching` (words containing at least one target pair, weighted toward words matching higher-priority / rarer target pairs) and `filler` (general words).
    - Generate `train_words` (`25` or `50`) with **~75% matching words** and **~25% natural filler words** (no adjacent repeats), ensuring balanced coverage across every selected target pair.
  - **Train Run Finishing (`POST /api/runs/finish`):**
    - Records `mode = Some("train")`, `duration_secs = 0` (untimed word-count finish on final char).
    - `streak_bonus_enabled = false` (base points only, matching existing Train rules).
    - `counts_for_leaderboard = false` (excluded from leaderboards and WPM records, while still awarding honest base points and updating `player_mastery`!).
    - Returns `pair_summary` for the targeted pairs practiced in that drill (`[{ pair, hits, misses, accuracy, avg_ms }]`) so the results screen shows immediate drill feedback!

### 2.4 Train Dashboard & Drill UI (`static/index.html`, `static/js/train.js`, `static/js/app.js`, `static/styles.css`)
- **Solo Hub Card (`solo-train`):**
  - Update title/copy to **Train** — *"Pinpoint weak letter pairs on a live mastery heatmap & run focused 25/50-word drills."*
  - Update `solo-train` pixel art in `static/js/landing-hero.js` from the katana dummy dojo to a cozy pixel **typing dojo / glowing keyboard desk** with the player's cat practicing!
- **Skill Mastery Dashboard (`#solo-train-panel`, managed by new `static/js/train.js`):**
  1. **Header & Onboarding State:**
     - Shows `SKILL MASTERY · WEAK-PAIR TRAINING` badge + summary (`N pairs tracked · median X ms`), or a friendly callout when `< 5` pairs are tracked: *"Run a quick 25-word calibration drill (or any solo test) to map your weakest transitions."*
  2. **Top Weak Pairs Strip:**
     - Up to 8 clickable pair chips sorted weakest-first (e.g., `ec · 82% · 260ms`, `br · 87% · 235ms`), color-coded red/yellow/green (with dark-mode and color-blind-safe palettes). Clicking toggles a pair into Custom selection.
  3. **Derived Interactive QWERTY Keyboard Explorer (`a–z`):**
     - Standard 3-row QWERTY layout (`q–p`, `a–l`, `z–m`).
     - Each key's color is derived from the worst/weighted mastery of pairs landing on that key (fallback to pairs starting with that key when landing samples `< 5`).
     - Clicking a key selects/inspects it and reveals a compact **Pairs with `[KEY]`** tray right underneath (e.g., clicking `R` shows `br`, `tr`, `gr`, `er`, `pr`, `cr` with accuracy & ms) where clicking any pair toggles it for custom drilling!
  4. **Drill Controls Row:**
     - Target mode toggle: **Auto Weakest** (default) vs **Custom Pairs** (shows selected pair chips + clear button).
     - Length pills: **`25 words`** | **`50 words`**.
     - Primary button: **`Start Drill`** (or **`Start Calibration`** if `< 5` tracked pairs).
     - Subtle ghost button: **`reset stats`** (inline two-click confirm `"confirm reset?"` to avoid accidental wipes).
- **Active Drill & Results:**
  - Uses the standard Solo typing card (no running track or battle stage) with a clean drill banner above the card (`DRILL · EC · BR · QU · PL · 25 WORDS`, plus a `← mastery` back button in `#solo-submode-bar`).
  - Live HUD shows `elapsed`, current WPM, and live accuracy pill (green/yellow/red) — **no** streak multiplier pill or prismatic aura (since Train awards base points only).
  - Results card hides Laps, shows total time, base points (`+N` with note `"Train drill — base points only (excluded from leaderboards)"`), a crisp **Target Pair Results** strip (`ec 95% · 185ms`, `br 100% · 160ms`), and **`drill again ↻`** + **`← mastery board`** buttons.

---

## 3. Common Word Bank & Quotes Expansion

### 3.1 Common Words Bank (`data/words.txt`)
- Expand from **364** to **1,000+** clean, natural lowercase English words (`^[a-z]+$`, 2–10 characters, zero duplicates, everyday readable vocabulary — no obscure Scrabble jargon or hyphenated words).
- Guarantee **broad bigram & rare-letter coverage**: ensure every letter `a–z` (especially `j, k, q, v, x, z`) and high-friction transitions (`qu`, `br`, `cr`, `dr`, `ec`, `ce`, `gr`, `io`, `my`, `nu`, `pl`, `pr`, `st`, `tr`, `un`, `wh`, `ex`, `az`, `iz`, `je`, `ju`, `kn`, `lk`, `mp`, `nk`, `ph`, `sc`, `sk`, `sp`, `sw`, `tw`, `wr`, `xp`, `zz`) have abundant real words so targeted 25/50-word drills never feel repetitive.
- Update `words::tests` to assert `pool.len() >= 1000`, zero duplicates, and every lowercase letter `a–z` appears in at least 15 words.

### 3.2 Quotes Bank (`data/quotes.json`)
- Expand from **185** to **320+** verified, authentic, pure-ASCII (`0x20..=0x7e`) quotes with zero duplicate IDs or normalized texts across all three tiers:
  - `short` (60–120 chars): expand from ~100 → **170+**
  - `medium` (121–240 chars): expand from ~45 → **85+**
  - `long` (241+ chars): expand from ~40 → **65+**
- All quotes preserve existing `quotes::tests` invariants (pure ASCII, `>= 8` words, non-empty source, exact length bounds on `short` tier).

---

## 4. Verification & Testing Strategy
- **Rust (`cargo test`):**
  - Update `src/duel.rs` & `src/rooms.rs` tests to verify pure Sword combat (`+1 dmg`, `+2 dmg` CRIT at 100%, `0 dmg` Clash, 5 HP KO) and removal of weapon/parry/practice paths.
  - Add `src/db.rs` tests for `user_version = 7`, `player_mastery` upsert + rolling decay above 400 attempts, weakness ranking, `POST /api/train/reset`, and signed backup round-trip with `mastery_pairs`.
  - Add `src/runs.rs` & `src/words.rs` tests for targeted `train_pairs` word generation (~75% match ratio, rare-letter coverage, 1,000+ words, 320+ quotes), base-points-only Train scoring, `counts_for_leaderboard = false`, and passive `pair_stats` ingestion on `/api/runs/finish`.
- **Frontend (`node --test tests/*.test.mjs`):**
  - Update `tests/battle-routing.test.mjs`, `tests/duel-weapons.test.mjs`, and `tests/landing-hero.test.mjs` to match pure-Sword 1v1 (no weapon pickers/QTE) and the new Skill Mastery Train UI + card art.
  - Add JS unit tests covering `typing-engine.js` passive bigram telemetry (hits, misses attributed to expected pair, word-boundary & backspace reset, 2000ms clamp) and `train.js` (heatmap derivation, key-click pair explorer, Auto vs Custom selection, 25/50 drill launch, reset confirmation, per-pair results display).
