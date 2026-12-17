# Phase 10: Duel Polish, Katana Parry QTE, Solo Revamp & Points Rebalance — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver randomized 3-tier bots, trimmed 1v1 rules copy, server-authoritative Katana parry anti-cheat + `Space` QTE, Staff common-filler/hard-elemental prompts, Solo tab renames (`speed | chat | train | journey`) with a 1v1 practice dojo, 64 new short quotes (100 total), and a unified per-character points rebalance.

**Architecture:** All combat, timing, bot-tier, and scoring rules stay server-authoritative in Rust (`src/runs.rs`, `src/bots.rs`, `src/duel.rs`, `src/rooms.rs`), with Solo `train` reusing `RoomHub`'s 1v1 duel engine via `ClientMsg::StartPractice` and `RoomInner.practice_dummy_wpm: Option<u32>`. The Katana parry QTE uses a single upfront `ServerMsg::DuelParryQte` (`600–1200ms` wind-up + `500ms` window) and `Phase::DuelParryQte` validated against `Instant::now()`, while `static/js/duel-arena.js` renders crisp pixel-art wind-up/flash/bar graphics with `fillRect` and snaps `DuelRoundResult` straight to impact.

**Tech Stack:** Rust (`axum 0.8`, `tokio`, bundled `rusqlite`, `rand`, `serde`), zero-build vanilla ES modules, HTML/CSS, Node built-in test runner (`node --test`).

**Spec:** `docs/superpowers/specs/2026-12-18-neko-type-phase10-duel-polish-solo-train-design.md`

## Global Constraints

- **Local-only:** Do **not** `git push` or deploy; commit locally on `main` and restart the local daemon (`PORT=3123 ./target/debug/neko-type`) after building.
- **Zero new dependencies** (Rust or JS) and **zero SQLite schema changes** (`runs.source` stays `'solo' | 'battle'`; `runs.mode` accepts `'train'`).
- **Keep internal Solo identifiers intact:** keep `data-solo-submode="free"` / `"quotes"` and API/DB keys unchanged; rename only visible labels (`free` → `speed`, `quotes` → `chat`) and add `data-solo-submode="train"` before `journey`.
- **No unrequested UI/audio:** no bot difficulty badge, no QTE SFX subsystem, no endless-HP toggle, no custom dummy weapon selector (`DummyBot` always uses `Weapon::Sword`), no punctuation bonus on Chat/Journey.
- **Pixel-art canvas contract:** `duel-arena.js` must draw QTE visuals using `fillRect` / existing `drawPixelText` (no `arc`/`stroke`/`beginPath`), matching the pixel-art style and the mock canvas in `tests/duel-weapons.test.mjs`.
- **Do not touch** unrelated commit `cd898d7` (Events spec).

## Review Focus

1. **Stray trailing `Space` followed by a real parry press:** Pressing `Space` inside the `0..250ms` typing grace window right after the 10s buzzer must be ignored *without* consuming the player's single press or leaving `Phase::DuelParryQte`, so a follow-up press inside `delay_ms..=(delay_ms + window_ms + 150ms)` still parries (pinned in **Task 3** and **Task 5**).
2. **Slow-typed untimed quote rounding drift:** A short quote (~86 chars) completed in 10 minutes (`600_000ms`) must still yield `34` points (`86 / 2.5`), not an inflated value from `net_wpm` rounding up (pinned in **Task 1**).
3. **Elemental/common word collision in Staff prompts:** If `common_words` happens to contain a word chosen for `[fire]`/`[ice]`/`[earth]`/`[air]`, `SpellPool::generate_prompt` must still emit 12 distinct words with no duplicates (pinned in **Task 2**).
4. **Mid-QTE disconnect, early finish & empty-room prune:** Both fighters finishing early into `DuelParryQte`, an active human disconnecting during `DuelParryQte` (forfeits opponent win with 0 HP), and `Room::tick` pruning a `DuelParryQte` room with 0 connected humans must all terminate cleanly without double-counting `rounds_scored` or `total_points_sum` (pinned in **Task 3**).
5. **Practice room navigation & URL isolation:** `enterPractice` must never push `/room/CODE`, switching from `train` to `speed`/`chat`/`journey` or leaving must call `battle.exit()` / `onExitPractice()`, and `stats.js` must display `mode === 'train'` as `train` (not `story`) (pinned in **Task 5**).

---

### Task 1: Unified Points Formula, Tiered & Practice Bots, and Expanded Short Quotes

**Files:**
- Modify: `src/runs.rs:555-660`
- Modify: `src/bots.rs:13-173`
- Modify: `src/rooms.rs:552-585`, `625-630`, `756-763`, `1099-1104` *(caller sync for dropped `slot_idx` and `duration_secs`)*
- Modify: `data/quotes.json` *(append 64 original pure-ASCII short quotes, IDs `121..=184`)*
- Modify: `src/quotes.rs:74-106`

**Interfaces:**
- Consumes: none.
- Produces:
  - `runs::compute_base_points(correct_chars: u32, net_wpm: u32, accuracy: f64) -> u32`
  - `bots::BOT_HESITATION_FACTOR: f64` (`0.913`)
  - `bots::new_bot_state<R: Rng + ?Sized>(rng: &mut R) -> BotState`
  - `bots::new_duel_bot_state<R: Rng + ?Sized>(rng: &mut R) -> BotState`
  - `bots::new_practice_bot_state<R: Rng + ?Sized>(target_wpm: u32, rng: &mut R) -> BotState`
  - `bots::reset_duel_bot_round<R: Rng + ?Sized>(bot: &mut BotState, rng: &mut R)`
  - `bots::duel_bot_parry_chance(bot: &BotState) -> u8`
  - `bots::finalize_bot_score_with_elapsed(bot: &BotState, elapsed_secs: f64) -> BotFinalScore`

- [ ] **Step 1: Write failing tests in `src/runs.rs`, `src/bots.rs`, and `src/quotes.rs`**

```rust
// src/runs.rs (mod tests)
#[test]
fn compute_base_points_scales_by_chars_and_avoids_slow_quote_drift() {
    assert_eq!(compute_base_points(200, 80, 100.0), 80);   // Speed 30s
    assert_eq!(compute_base_points(400, 80, 100.0), 160);  // Speed 1m
    assert_eq!(compute_base_points(86, 80, 100.0), 34);    // Chat short
    assert_eq!(compute_base_points(217, 80, 100.0), 87);   // Chat medium
    assert_eq!(compute_base_points(406, 80, 100.0), 162);  // Chat long
    assert_eq!(compute_base_points(86, 2, 100.0), 34);     // 10-min slow quote: no rounding drift
    assert_eq!(compute_base_points(200, 80, 49.9), 0);
    assert_eq!(compute_base_points(200, 0, 100.0), 0);
}

// src/bots.rs (mod tests)
#[test]
fn randomizes_three_tiers_preserves_duel_speed_and_scales_practice_dummy() {
    let mut rng = StdRng::seed_from_u64(19);
    let (mut easy, mut med, mut hard) = (0usize, 0usize, 0usize);
    for _ in 0..300 {
        let b = new_bot_state(&mut rng);
        assert!((50.0..=110.0).contains(&b.base_wpm));
        if b.base_wpm <= 70.0 { easy += 1; assert_eq!(duel_bot_parry_chance(&b), 40); }
        else if b.base_wpm <= 90.0 { med += 1; assert_eq!(duel_bot_parry_chance(&b), 60); }
        else { hard += 1; assert_eq!(duel_bot_parry_chance(&b), 80); }
    }
    assert!(easy >= 50 && med >= 50 && hard >= 50);

    let mut duel = new_duel_bot_state(&mut rng);
    let orig = duel.base_wpm;
    assert!((50.0..=110.0).contains(&orig));
    duel.chars_f64 = 55.0;
    reset_duel_bot_round(&mut duel, &mut rng);
    assert_eq!(duel.base_wpm, orig);
    assert_eq!(duel.chars_f64, 0.0);

    let mut dummy = new_practice_bot_state(80, &mut rng);
    assert!((dummy.base_wpm - 80.0 / BOT_HESITATION_FACTOR).abs() < 0.01);
    let mut t = 0.0;
    for _ in 0..400 { t += 0.15; step_bot(&mut dummy, t, 0.15, 5000); }
    let s = finalize_bot_score(&dummy, 60);
    assert!((66..=94).contains(&s.net_wpm));
}
```
Also update the existing `picks_distinct_names_and_cats_and_simulates_realistic_pace` call to `new_bot_state(&mut rng)` and bounds `50.0..=110.0` / `net_wpm` `35..=130`, and tighten `src/quotes.rs` `embedded_quotes_dataset_is_valid_pure_ascii_and_tiered` to assert `quotes.len() >= 184`, `short >= 100`, `text.len()` in `60..=120` for `"short"`, and unique normalized `q.text`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cargo test -- compute_base_points randomizes_three_tiers embedded_quotes_dataset`
Expected: FAIL (missing `compute_base_points`, signature mismatch on `new_bot_state`, `quotes.len() < 184`).

- [ ] **Step 3: Implement Task 1 changes**
  - `src/runs.rs`: add `pub fn compute_base_points(correct_chars: u32, net_wpm: u32, accuracy: f64) -> u32` returning `0` when `net_wpm == 0 || accuracy < 50.0`, else `((f64::from(correct_chars) / 2.5) * (accuracy / 100.0)).round().max(1.0) as u32`. Call it from `score_run` using `wpm_correct_chars`.
  - `src/bots.rs`: add `pub const BOT_HESITATION_FACTOR: f64 = 0.913;` and private `random_tiered_wpm` (equal 1/3 picks from `50.0..=70.0`, `71.0..=90.0`, `91.0..=110.0`). Use it in `new_bot_state(rng)` (drop unused `slot_idx`) and `new_duel_bot_state(rng)`. Add `reset_duel_bot_round` (preserves `base_wpm`, resets `chars_f64 = 0.0`, re-rolls `accuracy` 20% `100.0` / 80% `93.0..=98.5`, `phase`, `freq`, `pause_phase`), `duel_bot_parry_chance` (`<= 70.0` → `40`, `<= 90.0` → `60`, else `80`), and `new_practice_bot_state(target_wpm, rng)` (`base_wpm = f64::from(target_wpm) / BOT_HESITATION_FACTOR`). Drop unused `duration_secs` parameter from `finalize_bot_score_with_elapsed` and delegate `points_preview` to `crate::runs::compute_base_points(net_chars as u32, net_wpm, accuracy)`.
  - `src/rooms.rs`: update the two `new_bot_state` callers (remove `idx`/`slot_idx`) and two direct `finalize_bot_score_with_elapsed` callers (remove `dur_secs`).
  - `data/quotes.json`: append 64 original, non-copyrighted, pure-ASCII (`0x20..=0x7e`) `"short"` quotes with IDs `121..=184`, `65–110` chars each, `≥8` words, distinct text, varied cozy/literary fictional book/journal sources matching existing entries.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cargo test -- compute_base_points applies_60s scores_perfect randomizes_three_tiers picks_distinct embedded_quotes_dataset`
Expected: PASS (0 failures, 0 warnings).

- [ ] **Step 5: Commit**

```bash
git add src/runs.rs src/bots.rs src/rooms.rs data/quotes.json src/quotes.rs
git commit -m "feat(balance): unify char-based points, add 3-tier bots, and expand short quotes to 100"
```

---

### Task 2: Katana Parry Anti-Cheat & Staff Hard-Elemental Spell Pool

**Files:**
- Modify: `data/spells.txt` *(remove `[filler]`; curate 16 difficult ASCII-lowercase words `≥7` chars per element)*
- Modify: `src/duel.rs:7-170`, `228-315`, `370-571`
- Modify: `src/rooms.rs:15-18`, `78-87`, `515-520`, `750-820`, `1110-1122`, `1995-2010` *(caller sync for `generate_prompt`, `SubmittedScore.clean_chars` / `finished_prompt`, and `FighterState`)*

**Interfaces:**
- Consumes: `crate::words::load_words` (in tests) and `word_pool: &[&str]` in `rooms::start_countdown_locked`.
- Produces:
  - `duel::PARRY_MIN_WPM: u32` (`30`)
  - `duel::PARRY_MIN_OPPONENT_PCT: u32` (`50`)
  - `duel::FighterState` (adds `pub clean_chars: bool`, `pub finished_prompt: bool`, `pub parry_success: bool`)
  - `duel::pick_duel_winner(a: &FighterState, b: &FighterState) -> Option<(usize, usize)>`
  - `duel::can_attempt_parry(atk: &FighterState, def: &FighterState) -> bool`
  - `duel::SpellPool::generate_prompt<R: Rng + ?Sized>(&self, common_words: &[&str], rng: &mut R) -> (Vec<String>, Vec<SpellElementTag>)`

- [ ] **Step 1: Write failing tests in `src/duel.rs`**

```rust
// In spell_pool_loads_valid_unique_words_and_generates_non_adjacent_prompt:
// - assert fire/ice/earth/air each have len() >= 16, all ASCII lowercase, len() >= 7, unique, disjoint from crate::words::load_words()
// - call pool.generate_prompt(&common, &mut rng) 50 times: 12 unique words, 4 non-adjacent tagged slots from matching buckets, 8 untagged slots all in common
// - collision check: pass common slice containing pool.fire[0] + 15 other words; assert 12 unique words every time

// In katana_parry_anti_cheat_and_qte_flag:
#[test]
fn katana_parry_anti_cheat_and_qte_flag() {
    let atk = fighter(Weapon::Sword, 80, 95.0);
    let mut def = fighter(Weapon::Katana, 10, 100.0); // stalled at 10 WPM
    assert!(!can_attempt_parry(&atk, &def));
    def.wpm = 29; // below 30 WPM floor vs 50 WPM attacker
    assert!(!can_attempt_parry(&fighter(Weapon::Sword, 50, 95.0), &def));
    def.wpm = 30; // meets 30 floor & >= 50% of 50
    assert!(can_attempt_parry(&fighter(Weapon::Sword, 50, 95.0), &def));
    def.wpm = 39; // below 50% of 80
    assert!(!can_attempt_parry(&atk, &def));
    def.wpm = 40; // exact 50% of 80
    assert!(can_attempt_parry(&atk, &def));
    def.clean_chars = false; // forged keystrokes with bad chars
    assert!(!can_attempt_parry(&atk, &def));
    def.clean_chars = true;
    def.wpm = 20;
    def.finished_prompt = true; // finished entire prompt cleanly
    assert!(can_attempt_parry(&atk, &def));

    def.wpm = 40;
    def.finished_prompt = false;
    def.parry_success = false; // failed QTE -> takes full hit
    let miss = resolve_exchange(&atk, &def);
    assert!(!miss.parried);
    assert_eq!(miss.damage, 1);
    def.parry_success = true;
    assert!(resolve_exchange(&atk, &def).parried);
}
```
Update `fighter()` test helper to default `clean_chars: true, finished_prompt: false, parry_success: true`, and update `spell_orbs_and_combat_matrix` parry line (`atk` 90 WPM vs `def` 45 WPM so `45 >= 50% of 90`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `cargo test -- spell_pool_loads katana_parry_anti_cheat spell_orbs_and_combat`
Expected: FAIL (missing `can_attempt_parry`, extra `generate_prompt` arg, `FighterState` fields).

- [ ] **Step 3: Implement Task 2 changes**
  - `data/spells.txt`: delete `[filler]`; set `[fire]`, `[ice]`, `[earth]`, `[air]` to 16 curated, difficult ASCII-lowercase words each (`≥7` chars, unique across all 4 sections, zero overlap with `data/words.txt`).
  - `src/duel.rs`: drop `filler` from `SpellPool` and require `>= 16` per element (plus `line.len() >= 7`). Update `generate_prompt(&self, common_words: &[&str], rng)` to pick the 4 elemental words first (slots `1..=2`, `4..=5`, `7..=8`, `10`), then sample 8 distinct words from `common_words` excluding any already-chosen elemental word. Add `PARRY_MIN_WPM = 30`, `PARRY_MIN_OPPONENT_PCT = 50`, `pick_duel_winner`, `can_attempt_parry`, the 3 fields on `FighterState`, and gate `AttackKind::Parry` on `can_attempt_parry(atk, def) && def.parry_success`.
  - `src/rooms.rs`: pass `word_pool` to `spell_pool.generate_prompt(word_pool, &mut rng)`; add `clean_chars: bool` and `finished_prompt: bool` to `SubmittedScore` (human: `res.chars.incorrect == 0 && res.chars.extra == 0 && res.chars.missed == 0` and `req.completed_words.len() == target_words.len()`; bot: `s.accuracy >= 100.0` and `cap > 0 && chars >= cap`; unsubmitted: `false`); populate `FighterState` in `resolve_duel_round_locked` (setting `parry_success: can_attempt` temporarily until Task 3 wires the QTE).

- [ ] **Step 4: Run tests to verify they pass**

Run: `cargo test -- spell_pool_loads katana_parry_anti_cheat spell_orbs_and_combat`
Expected: PASS (0 failures, 0 warnings).

- [ ] **Step 5: Commit**

```bash
git add data/spells.txt src/duel.rs src/rooms.rs
git commit -m "feat(duel): add Katana parry anti-cheat and common-filler Staff spell prompts"
```

---

### Task 3: `Phase::DuelParryQte`, `StartPractice` Rooms, & Per-Round Duel/Train Points

**Files:**
- Modify: `src/rooms.rs:15-150`, `176-235`, `298-355`, `450-605`, `742-975`, `1000-1215`, `1315-1360`, `1483-1575`, `1650-1715`, `1905-1945`, `2050-2265`, `2600-2961` *(tests)*

**Interfaces:**
- Consumes: `bots::{reset_duel_bot_round, duel_bot_parry_chance, new_practice_bot_state}`, `duel::{pick_duel_winner, can_attempt_parry, resolve_exchange, FighterState}`.
- Produces:
  - `ClientMsg::StartPractice { name, cat_id, weapon, dummy_wpm }`
  - `ClientMsg::ParryPress { round }`
  - `ServerMsg::RoomState` adds `#[serde(default, skip_serializing_if = "std::ops::Not::not")] is_practice: bool`
  - `ServerMsg::DuelParryQte { round, attacker_id, defender_id, attacker_weapon, lit_elements, delay_ms, window_ms }`
  - `ServerMsg::DuelRoundResult` adds `#[serde(default, skip_serializing_if = "std::ops::Not::not")] parry_missed: bool`
  - `RoomHub::start_practice(self: &Arc<Self>, player_id, name, cat_id, weapon, dummy_wpm, spawn_ticker) -> JoinResult`

- [ ] **Step 1: Write failing tests in `src/rooms.rs`**

Add two focused async/sync tests following the existing `rooms.rs` test helpers:
1. `duel_parry_qte_timing_anti_mash_forfeit_and_no_double_count`:
   - 2-human 1v1 duel (Sword vs Katana): Sword submits ~80 WPM, Katana submits ~40 WPM @ 100% clean → `resolve_duel_round_locked` (including via early-finish when both complete prompt!) emits `duel_parry_qte` with `delay_ms` in `600..=1200`, `window_ms == 500`, `phase.as_str() == "duel_intermission"`, and `rounds_scored == 0`.
   - Wrong sender (`p1`), wrong round (`round + 1`), and stray press (`started_at = now - 100ms < 250ms`) are all ignored and keep `Phase::DuelParryQte`.
   - Follow-up press inside window (`started_at = now - (delay_ms + 100)ms`) emits `duel_round_result` with `parried == true`, `parry_missed == false`, `damage == 0`, `iai_armed == true`, `rounds_scored == 1` (not 2!), and duplicate press afterward is ignored.
   - Early press (`started_at = now - 350ms`, `250 <= 350 < delay_ms`) whiffs immediately: `parried == false`, `parry_missed == true`, full damage lands.
   - Timeout in `Room::tick` (`started_at = now - (delay_ms + window_ms + 200)ms`) resolves with `parried == false`, `parry_missed == true`.
   - Active human leaving during `DuelParryQte` forfeits (`hp == 0`, `race_results` broadcast); `tick` with 0 connected humans sets `prune_room == true`.
   - Bot Katana defender skips `DuelParryQte` and emits `duel_round_result` directly with `parry_missed == false`.
   - Duel round 2 preserves a regular bot's `base_wpm` via `reset_duel_bot_round`.
2. `practice_room_clamps_wpm_blocks_join_awards_base_points_only_and_prunes`:
   - `start_practice(..., dummy_wpm = 5)` clamps to `20`, `dummy_wpm = 999` clamps to `160`; starts immediately in `Phase::Countdown` (`is_practice == true`, `DummyBot` has `Weapon::Sword`); `join_private` returns `Err("room not found or expired")`.
   - Round 2 keeps `DummyBot`'s `base_wpm` at `160 / BOT_HESITATION_FACTOR`.
   - Winning a practice match credits `r.total_points_sum` (sum of per-round `points_preview`) with **no** `+30`/`+10` bonus, inserts a DB run with `source == "solo"` and `mode == "train"`, and `Rematch` restarts directly into `Phase::Countdown` (not `Waiting`).
   - `leave_room` on a finished practice room sets `prune_room` immediately (room removed from `hub.inner.rooms`).
   - Verify a regular 1v1 duel credits `total_points_sum + 30` for the winner.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cargo test -- duel_parry_qte_timing practice_room_clamps`
Expected: FAIL (missing `start_practice`, `ParryPress`, `DuelParryQte`, `parry_missed`, `is_practice`).

- [ ] **Step 3: Implement Task 3 in `src/rooms.rs`**
  - Add constants: `PARRY_QTE_DELAY_MIN_MS = 600`, `PARRY_QTE_DELAY_MAX_MS = 1_200`, `PARRY_QTE_WINDOW_MS = 500`, `PARRY_QTE_STRAY_GRACE_MS = 250`, `PARRY_QTE_TAIL_GRACE_MS = 150`, `PRACTICE_MIN_WPM = 20`, `PRACTICE_MAX_WPM = 160`.
  - Add `total_points_sum: u32` on `Racer` (reset to `0` on `inner.round == 0` and `Rematch`), `practice_dummy_wpm: Option<u32>` on `RoomInner`, `DuelRoundScore`, `PendingDuelExchange`, and `Phase::DuelParryQte { started_at, delay_ms, window_ms, defender_id, pending }` (`as_str()` → `"duel_intermission"`).
  - Add `ClientMsg::{StartPractice, ParryPress}`, `ServerMsg::DuelParryQte`, `ServerMsg::RoomState.is_practice`, and `ServerMsg::DuelRoundResult.parry_missed`.
  - Split `resolve_duel_round_locked` (computes scores without mutating racer totals; enters `DuelParryQte` for eligible human Katana defender, rolls `duel_bot_parry_chance` for bot Katana defender, otherwise finishes) and `finish_duel_round_locked` (increments `rounds_scored`/`total_wpm_sum`/`total_acc_sum`/`best_round_wpm`/`total_points_sum` once, runs `resolve_exchange`, applies HP/Iai/streak, sets `Phase::DuelIntermission`, emits `DuelRoundResult`).
  - Handle `ClientMsg::ParryPress { round }` in `handle_room_action` (ignore `< 250ms`, otherwise `std::mem::replace` out of `Phase::DuelParryQte` and call `finish_duel_round_locked` with `parry_ok = (delay_ms..=delay_ms + window_ms + 150).contains(&elapsed_ms)`).
  - Handle `Phase::DuelParryQte` in `Room::tick` (prune if 0 connected humans; timeout if `elapsed_ms > delay_ms + window_ms + 150` using `std::mem::replace` without cloning `pending`), in `leave_room` active-duel forfeit branch, and in `Phase::Finished` prune branch (prune immediately if `practice_dummy_wpm.is_some()`).
  - Implement `RoomHub::start_practice` (and wire `ClientMsg::StartPractice` in both branches of `handle_socket`), reject practice rooms in `join_private`, keep `new_practice_bot_state` / `reset_duel_bot_round` in `start_countdown_locked`, restart straight into `start_countdown_locked` on `Rematch` for practice rooms, and in `finalize_duel_match_locked` use `r.total_points_sum`, skip `+30`/`+10` when `is_practice`, and log `source = "solo", mode = Some("train")` for practice.

- [ ] **Step 4: Run all Rust tests**

Run: `cargo test`
Expected: PASS (all tests green, 0 warnings).

- [ ] **Step 5: Commit**

```bash
git add src/rooms.rs
git commit -m "feat(rooms): add DuelParryQte state machine, StartPractice rooms, and per-round duel points"
```

---

### Task 4: QTE Arena Animation, Weapon Labels, & 1v1 Description Trim

**Files:**
- Modify: `static/js/weapons.js:1-6`
- Modify: `static/js/duel-arena.js:350-425`, `800-845`, `1020-1208`
- Modify: `static/index.html:365-371`
- Modify: `static/styles.css:586-617`
- Modify: `tests/duel-weapons.test.mjs`

**Interfaces:**
- Consumes: `ServerMsg::DuelParryQte` (`{ round, attacker_id, defender_id, attacker_weapon, lit_elements, delay_ms, window_ms }`) and `DuelRoundResult.parry_missed`.
- Produces:
  - `duelArena.triggerParryQte(msg)`
  - `duelArena.clearParryQte()`
  - `WEAPONS` updated summaries for `staff` and `katana`.

- [ ] **Step 1: Write failing tests in `tests/duel-weapons.test.mjs`**

```js
test('duelArena renders parry QTE wind-up, window, impact snap, and MISSED PARRY banner', async () => {
  installMockDom();
  let rafCb = null;
  globalThis.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
  const { WEAPONS } = await import('../static/js/weapons.js');
  const { createDuelArena } = await import('../static/js/duel-arena.js');
  assert.equal(WEAPONS.find((w) => w.id === 'staff').summary, 'hard spell words · 4-orb beam');
  assert.equal(WEAPONS.find((w) => w.id === 'katana').summary, '100% parry (Space QTE, ≥30 wpm) → 5 dmg Iai');

  const cv = makeMockCanvas();
  const bannerEl = makeMockEl('duel-banner');
  const arena = createDuelArena(cv, { bannerEl });
  arena.setState({
    racers: [
      { id: 'p1', name: 'Mochi', cat_id: 'mochi', weapon: 'katana', hp: 5, max_hp: 5 },
      { id: 'p2', name: 'Kuro', cat_id: 'tuxedo', weapon: 'sword', hp: 5, max_hp: 5 },
    ],
    youId: 'p1',
    racing: false,
    round: 1,
  });
  arena.triggerParryQte({
    round: 1, attacker_id: 'p2', defender_id: 'p1',
    attacker_weapon: 'sword', lit_elements: [], delay_ms: 800, window_ms: 500,
  });
  assert.match(bannerEl.textContent, /GET READY/i);
  assert.equal(bannerEl.hidden, false);

  arena.start();
  let now = 0;
  for (let i = 0; i < 20; i++) { now += 50; rafCb(now); } // 1000ms -> inside 800..1300ms window
  assert.match(bannerEl.textContent, /PRESS SPACE/i);
  assert.equal(bannerEl.classList.contains('is-parry-qte'), true);

  arena.triggerRoundResult({
    round: 1, winner_id: 'p2', loser_id: 'p1', damage: 1, attack_kind: 'slash',
    attacker_weapon: 'sword', defender_weapon: 'katana', parry_missed: true,
    fighters: [{ id: 'p1', name: 'Mochi', hp: 4 }, { id: 'p2', name: 'Kuro', hp: 5 }],
  });
  assert.match(bannerEl.textContent, /^MISSED PARRY! · /);
  assert.equal(bannerEl.classList.contains('is-parry-qte'), false);
  arena.stop();
});
```
Also verify attacker view shows `PARRYING` (not `PRESS SPACE`) and `clearBanner()`/`reset()` clears QTE banner/class, and check `static/index.html` `#duel-mode-card` no longer contains `Sword (100% CRIT)`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/duel-weapons.test.mjs`
Expected: FAIL (`staff`/`katana` summary mismatch, `arena.triggerParryQte is not a function`).

- [ ] **Step 3: Implement Task 4 changes**
  - `static/js/weapons.js`: set `staff.summary` to `'hard spell words · 4-orb beam'` and `katana.summary` to `'100% parry (Space QTE, ≥30 wpm) → 5 dmg Iai'`.
  - `static/index.html:369`: set `.duel-mode-rules` to `Face off in ~10s rounds with <strong>4 weapons</strong>. First cat to 0 HP is KO'd.`.
  - `static/styles.css`: add `.duel-banner.is-parry-qte` (high-contrast cyan/white `#7cf7ff` background, `#0f1a24` ink, bright white border, slight pulse/scale) and keep `.duel-banner` compact.
  - `static/js/duel-arena.js`: add `burstTFor(kind)` helper; track `qte` state (`attackerSide`, `attackerWeapon`, `litElements`, `delayMs`, `windowMs`, `isDefender`, `defenderName`, `t`); add `triggerParryQte(msg)` and `clearParryQte()`; advance `qte.t += dt` in `renderFrame(dt)` and switch `#duel-banner` from `GET READY…` to `! PRESS SPACE !` (`.is-parry-qte`) when `tMs >= delayMs` (or `⚔ <defenderName> PARRYING…` for non-defenders). In `drawDuelFrame`, render wind-up approach (or Staff `chargeOrb` + partial beam) and raised Katana guard during `tMs < delayMs`, then hold at contact with subtle vignette, pixel-art `fillRect` flash box + `drawPixelText` `!` at `guardX`, and draining cyan timing bar during `delayMs..delayMs + windowMs`. In `triggerRoundResult(msg)`, capture `fromQte = Boolean(qte)`, clear `qte` & `.is-parry-qte`, snap `action.t = Math.max(0, burstTFor(attackKind) - 0.04)` when `fromQte && attackKind !== 'clash'`, and prefix banner with `MISSED PARRY! · ` when `msg.parry_missed`. Clear `qte` in `clearBanner()` and `reset()`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --check static/js/weapons.js static/js/duel-arena.js && node --test tests/duel-weapons.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add static/js/weapons.js static/js/duel-arena.js static/index.html static/styles.css tests/duel-weapons.test.mjs
git commit -m "feat(ui): add pixel-art Katana parry QTE animation and trim 1v1 rules copy"
```

---

### Task 5: Solo Revamp (`speed | chat | train | journey`), Train Dojo UI, QTE Input, & `stats.js` Labels

**Files:**
- Modify: `static/index.html:96-100`, `216-238`, `264-277`
- Modify: `static/styles.css` *(compact `.train-panel` / `.train-wpm-row` slider styling matching `.battle-panel`)*
- Modify: `static/js/battle.js:64-66`, `225-270`, `505-525`, `859-1075`, `1197-1229`
- Modify: `static/js/app.js:20-35`, `130-135`, `655-680`, `745-765`, `915-935`, `1035-1145`, `1574-1591`
- Modify: `static/js/stats.js:309-315`, `349-355`
- Modify: `tests/battle-routing.test.mjs`

**Interfaces:**
- Consumes: `duelArena.{triggerParryQte, clearParryQte}` (Task 4), `ClientMsg::{start_practice, parry_press}`, `ServerMsg::{duel_parry_qte, room_state.is_practice}` (Task 3).
- Produces:
  - `createBattleController({ ..., onExitPractice })`
  - Returned controller adds `enterPractice({ weapon, dummyWpm })` (defaults `weapon` to current `profile.weapon` when omitted), `renderWeaponPicker(container)`, and `isPracticeActive()`.
  - `localStorage` key `neko_train_dummy_wpm` (clamped `20..=160`, step `5`, default `60`).

- [ ] **Step 1: Write failing tests in `tests/battle-routing.test.mjs`**

Extend `setupBattleEnv` to capture `document` `keydown` listeners and expose `dispatchDocKey(event)` and `el.dispatch(ev, payload)`, then add:
1. `duel_parry_qte ignores repeat and <250ms stray space, sends once, and clears on result`:
   - Enter battle, receive `welcome` (`p1`) and `duel_parry_qte` (`round: 2, defender_id: 'p1', attacker_id: 'p2', delay_ms: 800, window_ms: 500`).
   - Dispatch `Space` with `repeat: true` → 0 `parry_press` sent.
   - Dispatch `Space` at `t + 100ms` (`< 250ms`) → `preventDefault()` called, 0 `parry_press` sent.
   - Dispatch `Space` at `t + 350ms` → `preventDefault()` called, 1 `{ type: 'parry_press', round: 2 }` sent.
   - Dispatch `Space` again at `t + 900ms` → still 1 sent.
   - Receive second `duel_parry_qte` where `defender_id: 'p2'` (attacker view) → `Space` sends nothing.
   - Receive `duel_parry_qte` for `p1`, then `duel_round_result`, then `Space` at `t + 400ms` → sends nothing.
2. `enterPractice sends start_practice, never rewrites URL, shows practice results, and calls onExitPractice`:
   - Call `battle.enterPractice({ weapon: 'katana', dummyWpm: 95 })` → sends `{ type: 'start_practice', ..., weapon: 'katana', dummy_wpm: 95 }`.
   - Receive `room_state` with `is_practice: true, code: 'PRAC01', is_public: false, race_style: 'duel', phase: 'countdown'` → `location.pathname` stays `'/'`.
   - Receive `race_results` → `playAgainBtn.textContent` matches `/practice again/i`, `backLobbyBtn.textContent` matches `/training setup/i`, `rematchBtn.hidden === true`, `resultsSubEl.textContent` matches `/no win bonus/i`.
   - Clicking `backLobbyBtn` sends `leave`, hides `battle-root`, and increments `exitPracticeCalls` to `1`.
   - Read `static/index.html` and assert Solo tabs appear in order `speed`, `chat`, `train`, `journey` (with `data-solo-submode` `free`, `quotes`, `train`, `journey`), and `#solo-train-panel`, `#train-weapon-grid`, `#train-dummy-wpm`, `#btn-start-practice` exist; also verify `static/js/stats.js` maps `r.mode === 'train'` to `'train'` and `r.mode === 'quote'` to `'chat'` (and `static/js/app.js` calls `battle.exit()` / hides `soloTrainPanel` when leaving `train`).

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/battle-routing.test.mjs`
Expected: FAIL (`battle.enterPractice is not a function`, `parry_press` not sent, Solo tab labels still `free`/`quotes`).

- [ ] **Step 3: Implement Task 5 changes**
  - `static/index.html`:
    - Update Solo submode buttons (`lines 233–235`) to `free`→`speed`, `quotes`→`chat`, new `data-solo-submode="train"`→`train`, `journey`→`journey`.
    - Update landing battle tooltip (`line 98`) and Solo Play-hub card subtitle (`line 218`) to mention Speed, Chat, Train, and Journey.
    - Add `<section id="solo-train-panel" class="battle-panel train-panel" hidden>` before `#journey-map-panel` with heading `TRAINING DOJO · 1V1 PRACTICE`, brief subtitle (`Practice all 4 weapons & Katana parry QTE against a dummy. Earns base typing points (no win bonus).`), `<div id="train-weapon-grid" class="weapon-picker-grid" role="group" aria-label="Choose training weapon"></div>`, Dummy WPM slider (`#train-dummy-wpm`, `min="20" max="160" step="5" value="60"`) + `<output id="train-dummy-wpm-val">60 WPM</output>`, and `<button id="btn-start-practice" type="button" class="btn-primary">start practice</button>`.
  - `static/styles.css`: style `.train-panel`, `.train-wpm-row`, `.train-wpm-slider`, and `.train-wpm-val` concisely (responsive flex/wrap matching existing panels & accent color).
  - `static/js/battle.js`:
    - Add `onExitPractice` option, `activeParryQte` state, and `practiceConfig` state (`null` outside practice).
    - Add `clearParryQte()` (clears `activeParryQte` and calls `duelArena.clearParryQte()`), wire `case 'duel_parry_qte':` (locks typing if not spectating, sets `activeParryQte`, calls `duelArena.triggerParryQte(msg)`), attach `document` `keydown` (`Space`, ignore `repeat`/modifiers, `preventDefault()` while active, ignore `< 250ms` stray grace, send once) and `duelStageEl` `pointerdown` tap fallback. Clear QTE on `duel_round_result`, `room_state` (`waiting`/`countdown`/`finished`), `race_results`, `leaveCurrentRoom`, `exit`.
    - Add `enterPractice({ weapon, dummyWpm })` and `renderWeaponPicker(container)` (`buildWeaponCards(container); syncWeaponSelectionUI();`). Guard all `setUrlPath('/room/...')` calls with `!msg.is_public && !msg.is_practice`.
    - Update `syncResultsActionButtons()`, `renderResults()` subtitle, `playAgainBtn` click, `leaveCurrentRoom()`, and `exit()` for `practiceConfig` / `roomState?.is_practice` (including resetting `backLobbyBtn.textContent = '← back to lobby'` and `practiceConfig = null` when returning to normal battle).
    - Expose `enterPractice`, `renderWeaponPicker`, and `isPracticeActive` on returned controller (also allow reading `profile.weapon` via passing `undefined` or `getWeapon()`).
  - `static/js/app.js`:
    - Wire `#solo-train-panel`, `#train-weapon-grid`, `#train-dummy-wpm`, `#train-dummy-wpm-val`, `#btn-start-practice` (persist slider to `neko_train_dummy_wpm`).
    - Call `battle.renderWeaponPicker(trainWeaponGridEl)` once after `createBattleController`, passing `onExitPractice()` that shows `#solo-train-panel` when `navMode === 'solo' && soloSubMode === 'train'`.
    - Add `openTrainPanel()` (stops solo timers/canvases, exits any active practice room, hides duration/quote navs, track/coffee/journey/typing/results, shows `#solo-train-panel`).
    - Hide `soloTrainPanel` in `openJourneyMap`, `loadQuoteRun`, `loadSoloRun`, and `switchNav`. In `switchNav`, call `battle.exit()` whenever leaving `battle` or leaving `solo/train`. In the Solo submode click handler, exit practice when switching away from `train`, and clicking `train` while mid-practice (`battle.isPracticeActive()`) re-opens `#solo-train-panel`.
  - `static/js/stats.js:311` and `351`: map `r.mode === 'train' ? 'train'` and `r.mode === 'quote' ? 'chat'` (before falling through to `'story'`).

- [ ] **Step 4: Run full verification suite**

Run:
- `cargo test`
- `cargo build`
- `node --check static/js/*.js`
- `node --test tests/*.test.mjs`
Expected: all Rust tests PASS (0 warnings), debug binary compiles cleanly, all JS files syntax-check clean, all Node tests PASS.

- [ ] **Step 5: Commit locally & restart local daemon**

```bash
git add static/index.html static/styles.css static/js/battle.js static/js/app.js static/js/stats.js tests/battle-routing.test.mjs
git commit -m "feat(solo): revamp tabs to speed/chat/train/journey, add 1v1 train dojo, and wire QTE input"
```
Then stop the running `task-2746` daemon via `manage_task`, start `PORT=3123 ./target/debug/neko-type` with `IsDaemon: true`, and verify its startup log (`Neko Type running at http://127.0.0.1:3123`) before invoking the final whole-branch code review. Do **not** `git push`.
