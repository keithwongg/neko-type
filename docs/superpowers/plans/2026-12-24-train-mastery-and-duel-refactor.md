# 1v1 Sword Simplification, Pair-Mastery Train Mode, and Word/Quote Expansion — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Simplify 1v1 Multiplayer Duels back to pure Sword combat (5 HP, `+1` dmg / `+2` dmg CRIT at 100% acc), replace the old 1v1 dummy Train dojo with a passive letter-pair (bigram) Skill Mastery dashboard and targeted 25/50-word drills, and expand `data/words.txt` (1,000+ words) and `data/quotes.json` (320+ quotes).

**Architecture:** Three cleanly separated vertical slices sharing one compact storage model: (1) pure-Sword duel resolution in `src/duel.rs`/`src/rooms.rs` and lean weapon-sprite rendering in `static/js/weapons.js`/`duel-arena.js`/`battle.js`; (2) single-source-of-truth bigram telemetry (`typing-engine.js`) piggybacking on existing `POST /api/runs/finish` and Battle `submit` into one JSON row per player (`player_mastery`, SQLite `user_version = 7`, rolling `3/4` decay above 400 attempts, included in signed backups); (3) targeted ~75%/25% weak-pair word generation (`src/words.rs`) powering a dedicated `static/js/train.js` mastery dashboard with a derived QWERTY explorer.

**Tech Stack:** Rust (`axum` 0.8, `rusqlite` 0.32 bundled WAL SQLite, `serde`/`serde_json`, `rand`, `tokio`), Vanilla ES modules, HTML5 Canvas 2D, CSS custom properties, `cargo test`, `node --test`.

**Spec:** [2026-12-24-train-mastery-and-duel-refactor-design.md](file:///Users/keithwong/Repos/neko-type/docs/superpowers/specs/2026-12-24-train-mastery-and-duel-refactor-design.md)

## Global Constraints

- **Zero new dependencies:** No new crates in `Cargo.toml` and no npm runtime dependencies.
- **1v1 Duel HP stays `5`:** `DUEL_MAX_HP = 5`; pure Sword only (`+1 dmg` Slash, `+2 dmg` CRIT at 100% accuracy + zero char errors, `0 dmg` Clash); preserve `drawWeapon(ctx, 'sword' | 'katana', ...)` so 1v1 slashes and Souls-like katana-vs-sword parry visuals stay intact.
- **Pure letter-pairs (`a–z` × `a–z`) single data model:** No duplicate single-letter table in SQLite; QWERTY key colors are derived client-side from pair stats.
- **SQLite schema bump:** Add `player_mastery` table under `PRAGMA user_version = 7`; cap 260 pairs/player; rolling `3/4` decay when `hits + misses > 400`; include `#[serde(default)] mastery_pairs` in `PlayerBackupData`.
- **Lazy-guest cookieless invariant:** `GET /api/train/mastery` without a valid `neko_session` cookie returns an empty mastery payload without inserting a guest row in `players`.
- **Train scoring rules:** Untimed 25/50-word finish on final char; base points only (`streak_bonus_enabled = false`, no multiplier pill or prismatic aura); excluded from leaderboards (`counts_for_stats = false` / `counted_for_leaderboard = false`).
- **Content floors:** `data/words.txt` ≥ 1,000 unique lowercase ASCII words (`^[a-z]+$`, every `a–z` letter in ≥ 15 words); `data/quotes.json` ≥ 320 unique pure-ASCII (`0x20..=0x7e`) quotes (`short`: 170+ in 60–120 chars, `medium`: 85+ in 121–240 chars, `long`: 65+ in 241+ chars).
- **Local commits only:** Commit each task locally on `main`; do **not** push to remote until the user explicitly approves after local testing.

## Review Focus

1. **Unmatchable custom pair fallback:** A player requests a Train drill for a rare/impossible custom pair (e.g., `qz` or `vx` with zero matching words in `data/words.txt`) — `generate_train_batch` must never panic or loop infinitely, and must still return the exact requested `25`/`50` words with no adjacent repeats. *(Pinned in Task 1.)*
2. **Untrusted/inflated `pair_stats` payloads:** A client submits malformed keys (`"1a"`, `"TH"`, `"abc"`, `""`), `hits + misses > 200`, `total_ms > hits * 2000`, or >260 pairs — server drops invalid keys, clamps counts/ms, caps stored pairs at 260 keeping highest-sample entries, and completes the run without error. *(Pinned in Task 4.)*
3. **Cookieless mastery read & legacy backup compatibility:** A cookieless request to `GET /api/train/mastery` must not create a row in `players`, and restoring a pre-v7 signed backup lacking `mastery_pairs` must succeed cleanly. *(Pinned in Task 4.)*
4. **Pause clamping, word-boundary resets, and error-recovery isolation:** Pausing >2 s mid-word clamps transition `dt` to `[20, 2000]ms`; Space, Backspace, DeleteWord, non-letters, and typos reset `prevCorrectChar` so error-recovery keystrokes never pollute adjacent pairs; typos still record a miss against the expected pair (including on Souls-like instant fail). *(Pinned in Task 5.)*
5. **Reset confirmation safety & stale drill guard:** Clicking `reset stats` once arms `"confirm reset?"` without hitting `POST /api/train/reset`, resets its armed state when cancelled/re-rendered, and only posts on the explicit second click; rapid double-click on Start Drill does not fire overlapping drill starts. *(Pinned in Task 6.)*

---

### Task 1: Expand Word Bank (1,000+), Quotes Bank (320+), and Targeted Weak-Pair Generator

**Files:**
- Modify: `data/words.txt` (364 → 1,000+ everyday lowercase ASCII words with rare-letter & tricky-bigram coverage)
- Modify: `data/quotes.json` (208 → 320+ pure-ASCII quotes across `short`, `medium`, `long`)
- Modify: `src/words.rs` (add `CALIBRATION_PAIRS`, `sanitize_train_pair`, `generate_train_batch`)
- Test: `src/words.rs` (unit tests), `src/quotes.rs` (unit tests)

**Interfaces:**
- Consumes: `data/words.txt`, `data/quotes.json`
- Produces:
  - `pub const CALIBRATION_PAIRS: &[&str] = &["th", "er", "in", "br", "ec", "pl", "qu", "st"];`
  - `pub fn is_valid_pair(s: &str) -> bool` (exactly 2 lowercase ASCII bytes `b'a'..=b'z'`)
  - `pub fn generate_train_batch<R: Rng + ?Sized>(pool: &[&'static str], target_pairs: &[String], count: usize, rng: &mut R) -> Vec<String>`

- [ ] **Step 1: Write failing tests in `src/words.rs` and `src/quotes.rs`**

In `src/words.rs::tests`, add:
```rust
#[test]
fn word_pool_has_1000_unique_words_and_rare_letter_coverage() {
    let pool = load_words();
    assert!(pool.len() >= 1000, "expected >= 1000 words, got {}", pool.len());
    let uniq: std::collections::HashSet<&str> = pool.iter().copied().collect();
    assert_eq!(uniq.len(), pool.len(), "duplicate words found in data/words.txt");
    for ch in 'a'..='z' {
        let count = pool.iter().filter(|w| w.contains(ch)).count();
        assert!(count >= 15, "letter '{ch}' only appears in {count} words (need >= 15)");
    }
}

#[test]
fn generate_train_batch_hits_target_ratio_and_handles_unmatchable_pairs() {
    let pool = load_words();
    let mut rng = StdRng::seed_from_u64(42);
    let targets = vec!["qu".to_string(), "br".to_string(), "ec".to_string()];
    let batch = generate_train_batch(&pool, &targets, 50, &mut rng);
    assert_eq!(batch.len(), 50);
    assert!(batch.windows(2).all(|w| w[0] != w[1]), "no adjacent repeats");
    let matched = batch.iter().filter(|w| targets.iter().any(|p| w.contains(p.as_str()))).count();
    assert!((32..=42).contains(&matched), "expected ~75% (~37/50) matching words, got {matched}");
    for p in &targets {
        assert!(batch.iter().any(|w| w.contains(p.as_str())), "missing coverage for pair {p}");
    }

    // Review Focus #1: unmatchable custom pair falls back cleanly without panic/hang
    let impossible = vec!["qz".to_string()];
    let fallback = generate_train_batch(&pool, &impossible, 25, &mut rng);
    assert_eq!(fallback.len(), 25);
    assert!(fallback.windows(2).all(|w| w[0] != w[1]));
}
```

In `src/quotes.rs::tests`, add tier-count assertions inside a new test `quotes_pool_meets_expanded_tier_counts`:
- `quotes.len() >= 320`
- `short` count `>= 170` (each `60..=120` chars)
- `medium` count `>= 85` (each `121..=240` chars)
- `long` count `>= 65` (each `>= 241` chars)

- [ ] **Step 2: Run tests to verify failure**

Run: `cargo test words::tests quotes::tests`
Expected: FAIL (`generate_train_batch` missing, word count 364 < 1000, quote count 208 < 320).

- [ ] **Step 3: Expand `data/words.txt`, expand `data/quotes.json`, and implement `src/words.rs`**

1. Expand `data/words.txt` to **1,000–1,100** unique everyday lowercase English words (`^[a-z]+$`, 2–10 chars), preserving the existing 364 words and adding rich coverage for rare letters (`j, k, q, v, x, z`) and high-friction bigrams (`qu, br, cr, dr, ec, ce, gr, io, my, nu, pl, pr, st, tr, un, wh, ex, az, iz, je, ju, kn, lk, mp, nk, ph, sc, sk, sp, sw, tw, wr, xp, zz`).
2. Expand `data/quotes.json` from ID `209` upward to **≥ 320** authentic, verifiable pure-ASCII (`0x20..=0x7e`) quotes across `short` (`60..=120` chars, ≥ 170 total), `medium` (`121..=240` chars, ≥ 85 total), and `long` (`>= 241` chars, ≥ 65 total) with `>= 8` words each, non-empty `source`, unique `id`, and unique normalized text.
3. Implement in `src/words.rs`:
   - `pub const CALIBRATION_PAIRS: &[&str] = &["th", "er", "in", "br", "ec", "pl", "qu", "st"];`
   - `pub fn is_valid_pair(s: &str) -> bool`
   - `pub fn generate_train_batch<R: Rng + ?Sized>(pool: &[&'static str], target_pairs: &[String], count: usize, rng: &mut R) -> Vec<String>`:
     - Build per-target buckets `Vec<Vec<&'static str>>` (only keeping non-empty buckets) plus a `filler` list of words not containing any target pair (falling back to full `pool` if `filler` is empty).
     - Target ~75% matching slots (`target_slots = (count * 3 + 2) / 4` when at least one non-empty bucket exists, else `0`) and `count - target_slots` filler slots.
     - Fill matching slots round-robin across non-empty buckets (weighted slightly toward earlier/higher-priority target pairs or cycled evenly across all non-empty buckets so every matchable pair is guaranteed representation), pick filler slots from `filler`, shuffle the combined sequence, and fix any adjacent duplicates by swapping/re-picking from the pool.

- [ ] **Step 4: Run tests to verify pass**

Run: `cargo test words::tests quotes::tests`
Expected: PASS (all word and quote tests pass).

- [ ] **Step 5: Commit**

```bash
git add data/words.txt data/quotes.json src/words.rs src/quotes.rs
git commit -m "feat(words,quotes): expand banks to 1000+ words, 320+ quotes, and add weak-pair generator"
```

---

### Task 2: Simplify 1v1 Multiplayer Duel to Pure Sword (Backend)

**Files:**
- Modify: `src/duel.rs` (remove `Weapon`, `can_attempt_parry`, Bow/Katana/Hammer fields & `AttackKind` variants; keep `DUEL_MAX_HP = 5`, `AttackKind::{Clash, Slash}`, `pick_duel_winner`, `resolve_exchange`)
- Modify: `src/rooms.rs` (remove `weapon`, `iai_armed`, `parries_left`, `hammer_streak`, `marked`, `DuelParryQte`, `PendingDuelExchange`, `SetWeapon`, `ParryPress`, `StartPractice`, `practice_dummy_wpm`, `is_practice`, `DuelParryQte` server msg, and practice room helpers)
- Test: `src/duel.rs`, `src/rooms.rs`

**Interfaces:**
- Consumes: `src/runs.rs::score_run`
- Produces:
  - `src/duel.rs`:
    - `pub const DUEL_MAX_HP: u8 = 5;`
    - `pub enum AttackKind { Clash, Slash }` (`#[serde(rename_all = "snake_case")]`)
    - `pub struct FighterState { pub hp: u8, pub wpm: u32, pub accuracy: f64, pub clean_chars: bool }`
    - `pub struct FighterOutcome { pub hp: u8 }`
    - `pub struct ExchangeOutcome { pub attack_kind: AttackKind, pub winner_idx: Option<usize>, pub loser_idx: Option<usize>, pub damage: u8, pub crit: bool, pub fighters: [FighterOutcome; 2] }`
    - `pub fn pick_duel_winner(a: &FighterState, b: &FighterState) -> Option<(usize, usize)>`
    - `pub fn resolve_exchange(a: &FighterState, b: &FighterState) -> ExchangeOutcome`
  - `src/rooms.rs`:
    - `DuelFighterResult { id, name, cat_id, hp, max_hp, net_wpm, accuracy }`
    - `ServerMsg::DuelRoundResult { round, winner_id, loser_id, damage, crit, ko, attack_kind, fighters }`
    - `RacerSummary` without `weapon`, `iai_armed`, `parries_left`, `hammer_streak`, `marked`
    - `RoomState` without `is_practice`
    - `ClientMsg` without `SetWeapon`, `ParryPress`, `StartPractice`, or `weapon` fields on join/create

- [ ] **Step 1: Replace weapon/parry/practice tests in `src/duel.rs` and `src/rooms.rs` with pure-Sword tests**

In `src/duel.rs::tests`, replace `katana_parry_anti_cheat_and_qte_flag`, `bow_mark_damage_and_expiry_rules`, and `combat_matrix` with `pure_sword_combat_rules`:
- Faster WPM at `< 100%` acc → `AttackKind::Slash`, `damage = 1`, `crit = false`, loser HP `5 -> 4`.
- Faster WPM at `100.0%` acc & `clean_chars = true` → `AttackKind::Slash`, `damage = 2`, `crit = true`, loser HP `5 -> 3`.
- Faster WPM at `100.0%` acc & `clean_chars = false` → `damage = 1`, `crit = false`.
- Same WPM, accuracy diff `>= 0.05` → higher accuracy wins (`1` dmg or `2` dmg CRIT at `100.0%`).
- Same WPM, accuracy diff `< 0.05`, or both `0` WPM → `AttackKind::Clash`, `damage = 0`, `winner_idx = None`.
- HP saturates at `0` on lethal CRIT (`hp = 1` taking `2` dmg → `hp = 0`).

In `src/rooms.rs::tests`, remove `bow_mark_*`, `duel_parry_qte_*`, `katana_*`, `hammer_*`, and `practice_room_*` tests; update remaining duel room tests to construct `JoinPublic` / `CreatePrivate` / `JoinPrivate` without `weapon`, and add `duel_room_resolves_pure_sword_slash_crit_clash_and_ko` verifying a 5 HP 1v1 match resolves rounds immediately without any parry QTE phase (`+1` slash, `+2` CRIT at 100% acc, `0` clash, KO at 0 HP).

- [ ] **Step 2: Run tests to verify compilation/test failure**

Run: `cargo test duel::tests rooms::tests`
Expected: FAIL (struct/enum signature mismatches until implementation is simplified).

- [ ] **Step 3: Refactor `src/duel.rs` and `src/rooms.rs` to pure Sword**

1. Simplify `src/duel.rs` to the exact types and functions in `Interfaces::Produces` above.
2. Simplify `src/rooms.rs`:
   - Remove `DuelParryQte` phase, `PendingDuelExchange`, `PARRY_QTE_*`, `PRACTICE_*`, `START_PRACTICE_MAX_PER_MIN`, `practice_limiter`, `practice_dummy_wpm`, and all `start_practice` / `parry_press` / `set_weapon` handlers.
   - Remove weapon/status fields from `Racer`, `RacerSummary`, `DuelFighterResult`, `ClientMsg`, and `ServerMsg::DuelRoundResult` (keep `attack_kind: AttackKind` = `slash` | `clash`).
   - In `resolve_duel_round_locked`, call `resolve_exchange(&f0, &f1)` directly and transition straight into `Phase::DuelIntermission { started_at: now, ko }`.

- [ ] **Step 4: Run Rust tests**

Run: `cargo test duel::tests rooms::tests`
Expected: PASS (all duel & rooms tests green, zero compiler warnings).

- [ ] **Step 5: Commit**

```bash
git add src/duel.rs src/rooms.rs
git commit -m "refactor(duel,rooms): simplify 1v1 multiplayer duels to pure 5 HP Sword combat"
```

---

### Task 3: Frontend Pure-Sword 1v1 Cleanup

**Files:**
- Modify: `static/js/weapons.js` (keep `drawWeapon` for `'sword'` and `'katana'`, drop `WEAPONS`, `renderWeaponPreview`, `weaponLabel`, `'bow'`, `'hammer'`)
- Modify: `static/js/duel-arena.js` (pure Sword rendering: `slash` & `clash` only, remove `arrow`/`iai`/`smash`/`parry` animations, parry QTE banner, status pills for `MARKED`/`PARRY`/`IAI`/`STREAK`, and weapon tags)
- Modify: `static/js/battle.js` (remove weapon picker UI/state/localStorage, `set_weapon`, `parry_press`, `duel_parry_qte`, `renderWeaponPicker`, `enterPractice`, `isPracticeActive`, `practiceConfig`)
- Modify: `static/index.html` (remove `#entry-weapon-row`, `#wait-weapon-row`, update 1v1 duel copy to `5 HP · faster WPM deals 1 dmg · 100% accuracy deals 2 dmg CRIT`; remove old weapon/dummy copy from landing/hub)
- Modify: `static/js/app.js` (temporarily disconnect old `battle.enterPractice` / `trainWeaponGridEl` / `trainDummyWpmInput` references so `app.js` stays clean before Task 6 wires `train.js`; simplify `isBattleTypingMode()` to `navMode === 'battle'`)
- Modify: `static/styles.css` (delete dead `.weapon-picker-*`, `.weapon-card*`, `.duel-weapon-tag`, `.tag-weapon`, `.duel-banner.is-parry-qte`, `.duel-status-pill.is-parry*`, `.train-wpm-*` CSS rules)
- Test: `tests/duel-weapons.test.mjs`, `tests/battle-routing.test.mjs`

**Interfaces:**
- Consumes: Backend pure-Sword `room_state` and `duel_round_result` from Task 2
- Produces:
  - `static/js/weapons.js`: `export function drawWeapon(ctx, weaponId, opts = {})` (supports `'sword'` and `'katana'`, defaults to `'sword'`)
  - `static/js/duel-arena.js`: `createDuelArena(canvas, hud)` and `drawDuelFrame(ctx, state)` handling `'clash'` and `'slash'` (`damage: 1|2`, `crit`, `ko`)
  - `static/js/battle.js`: `createBattleController(...)` without `renderWeaponPicker`, `enterPractice`, or `isPracticeActive`

- [ ] **Step 1: Update `tests/duel-weapons.test.mjs` and `tests/battle-routing.test.mjs` to assert pure-Sword 1v1**

1. In `tests/duel-weapons.test.mjs`:
   - Test `drawWeapon(ctx, 'sword', ...)` and `drawWeapon(ctx, 'katana', ...)` both paint pixels and `WEAPONS` / `renderWeaponPreview` are no longer exported.
   - Test `drawDuelFrame` renders `clash`, `slash` (1 dmg), and `slash` CRIT (2 dmg + KO) cleanly without throwing.
   - Test `createDuelArena` renders `5/5 HP`, triggers `slash` / `crit` / `clash` / `KO` banners cleanly, and asserts `static/index.html` contains NO `entry-weapon-row`, `wait-weapon-row`, `train-weapon-grid`, or `4 weapons`.
2. In `tests/battle-routing.test.mjs`:
   - Remove tests for `Bow`, `duel_parry_qte`, `enterPractice`, and `#entry-weapon-row`/`#wait-weapon-row`.
   - Keep invite fallback, WebSocket drop, ready toggle / ping, spectator, and add a pure-Sword `duel_round_result` routing test verifying `slash` CRIT updates HP and banners with no weapon messages sent on `join_public`/`create_private`.

- [ ] **Step 2: Run JS tests to verify failure**

Run: `node --test tests/duel-weapons.test.mjs tests/battle-routing.test.mjs`
Expected: FAIL (old exports/elements still present).

- [ ] **Step 3: Apply frontend pure-Sword cleanup**

1. Trim `static/js/weapons.js` to `drawWeapon` (`sword` + `katana` branches only; verify `static/js/souls-scene.js` and `static/js/landing-hero.js` still import `drawWeapon` cleanly).
2. Simplify `static/js/duel-arena.js` to always draw `'sword'` for both duel fighters and animate `clash` and `slash` (with golden CRIT burst & floating `-2 CRIT!` / `-1` / `CLASH` / `KO!`). Remove `showParryQte` / `clearParryQte` and weapon-gimmick status pills.
3. Clean `static/js/battle.js`: strip `STORAGE_WEAPON`, `weaponPickers`, `renderWeaponPicker`, `selectWeapon`, `sendParryPress`, `activeParryQte`, `duel_parry_qte` handling, `practiceConfig`, `enterPractice`, `isPracticeActive`, and `weapon` properties on WS payloads.
4. Update `static/index.html`, `static/styles.css`, and dead practice/weapon references in `static/js/app.js` (`isBattleTypingMode()` returns `navMode === 'battle'`).

- [ ] **Step 4: Run entire JS test suite**

Run: `node --test tests/*.test.mjs`
Expected: PASS (all JS tests green).

- [ ] **Step 5: Commit**

```bash
git add static/js/weapons.js static/js/duel-arena.js static/js/battle.js static/js/app.js static/index.html static/styles.css tests/duel-weapons.test.mjs tests/battle-routing.test.mjs
git commit -m "refactor(ui): remove 1v1 weapon selection, parry QTE, and dummy practice dojo"
```

---

### Task 4: SQLite Pair-Mastery Storage, Rolling Decay, Backup & Train/Run APIs

**Files:**
- Modify: `src/db.rs` (migration `user_version = 7`, `player_mastery` table, `PairStatsMap`, `MasteryPairRow`, `MasteryPayload`, `PairDrillSummary`, `sanitize_pair_stats`, `merge_pair_stats`, `get_mastery`, `reset_mastery`, `pick_auto_train_pairs`, `PlayerBackupData.mastery_pairs` export/restore)
- Modify: `src/profile.rs` (add `get_train_mastery`, `post_train_reset`)
- Modify: `src/runs.rs` (extend `StartRunRequest`/`StartRunBody`/`RunRecord` for `train_mode`, `train_pairs`, `train_words`, `train_calibration`; extend `FinishRunRequest` with `#[serde(default)] pair_stats: db::PairStatsMap` and `FinishRunResponse` with `pair_summary: Vec<db::PairDrillSummary>`; wire Train base-points-only + `counts_for_stats = false` + passive `merge_pair_stats` on every solo run)
- Modify: `src/rooms.rs` (accept `#[serde(default)] pair_stats: Option<db::PairStatsMap>` on `ClientMsg::Submit` and merge into `player_mastery` when a logged-in human submits a valid scored run)
- Modify: `src/main.rs` (register `GET /api/train/mastery` and `POST /api/train/reset` on `api_routes`)
- Test: `src/db.rs`, `src/runs.rs`, `src/profile.rs`, `src/rooms.rs`

**Interfaces:**
- Consumes: `src/words.rs::{CALIBRATION_PAIRS, is_valid_pair, generate_train_batch}` (Task 1)
- Produces:
  - `src/db.rs`:
    - `pub type PairStatsMap = HashMap<String, [u32; 3]>;` (`[hits, misses, total_ms]`)
    - `pub const MAX_MASTERY_PAIRS: usize = 260;`
    - `pub const PAIR_DECAY_THRESHOLD: u32 = 400;`
    - `pub const PAIR_MIN_ATTEMPTS: u32 = 5;`
    - `pub struct MasteryPairRow { pub pair: String, pub hits: u32, pub misses: u32, pub accuracy: f64, pub avg_ms: u32, pub weakness: f64, pub band: &'static str }`
    - `pub struct MasteryPayload { pub total_attempts: u64, pub tracked_pairs: usize, pub median_ms: u32, pub pairs: Vec<MasteryPairRow>, pub top_weak: Vec<MasteryPairRow> }`
    - `pub struct PairDrillSummary { pub pair: String, pub hits: u32, pub misses: u32, pub accuracy: f64, pub avg_ms: u32 }`
    - `pub fn empty_mastery_payload() -> MasteryPayload`
    - `pub fn sanitize_pair_stats(raw: &PairStatsMap, max_per_pair: u32) -> PairStatsMap`
    - `pub fn summarize_drill_pairs(target_pairs: &[String], run_stats: &PairStatsMap) -> Vec<PairDrillSummary>`
    - `Db::merge_pair_stats(&self, player_id: &str, delta: &PairStatsMap) -> Result<(), &'static str>`
    - `Db::get_mastery(&self, player_id: &str) -> Result<MasteryPayload, &'static str>`
    - `Db::reset_mastery(&self, player_id: &str) -> Result<(), &'static str>`
    - `Db::pick_auto_train_pairs(&self, player_id: &str, limit: usize) -> (Vec<String>, bool)` *(returns `(pairs, is_calibration)`)*
  - HTTP API:
    - `GET /api/train/mastery` → `MasteryPayload`
    - `POST /api/train/reset` → `{ "ok": true }`
    - `POST /api/runs/start` accepts `{ train_mode?: bool, train_pairs?: string[], train_words?: 25 | 50 }` → returns `{ run_id, duration_secs: 0, train_mode: true, train_pairs: [...], train_calibration?: true, words: [...] }`
    - `POST /api/runs/finish` accepts `{ ..., pair_stats?: { [pair]: [hits, misses, total_ms] } }` → returns `{ ..., counted_for_leaderboard, pair_summary?: [...] }`

- [ ] **Step 1: Write failing tests in `src/db.rs`, `src/runs.rs`, `src/profile.rs`, and `src/rooms.rs`**

1. In `src/db.rs::tests`:
   - Update `open_file_db_sets_wal_pragmas_user_version_and_reader_conn` to assert `ver == 7`.
   - Add `player_mastery_merge_decay_sanitization_and_weakness_ranking`:
     - Verify `merge_pair_stats` accumulates `[hits, misses, total_ms]` across calls.
     - Verify rolling decay: once `hits + misses > 400`, all 3 values scale by `* 3 / 4` (e.g., `[360, 44, 72_000]` → `[270, 33, 54_000]`).
     - **Review Focus #2:** Feed invalid keys (`"1a"`, `"TH"`, `"abc"`, `""`), over-cap counts (`[500, 100, 9_999_999]`), and 300 distinct valid pairs → invalid keys dropped, per-run counts capped (`hits + misses <= 200`, `total_ms <= hits * 2000`), stored map capped at `<= 260` retaining highest-attempt pairs.
     - Verify weakness formula (`error_rate * 2.5 + slow_ratio * 0.6`), bands (`untested` `<5`, `weak` `error_rate >= 0.10 || weakness >= 0.45`, `watch` `error_rate >= 0.04 || weakness >= 0.22`, `strong` otherwise), `top_weak` sorted weakest-first (max 8, eligible only), `reset_mastery` clears all rows.
   - Add `signed_backup_round_trips_mastery_pairs_and_accepts_legacy_without_it` (**Review Focus #3**): export/restore preserves `mastery_pairs`; restoring an envelope whose JSON omits `mastery_pairs` succeeds with empty mastery.
2. In `src/profile.rs::tests`:
   - Add `train_mastery_cookieless_does_not_create_guest_and_reset_clears_data` (**Review Focus #3**): `GET /api/train/mastery` without cookie returns 200 with `tracked_pairs: 0` and leaves `SELECT COUNT(*) FROM players` at `0`; authenticated `POST /api/train/reset` deletes stored mastery and returns `{ "ok": true }`.
3. In `src/runs.rs::tests`:
   - Add `train_run_start_finish_awards_base_points_only_excludes_leaderboard_and_updates_mastery`:
     - `POST /api/runs/start` with `train_mode: true, train_words: 25` on a fresh user returns 25 words, `train_calibration: true`, and `train_pairs == CALIBRATION_PAIRS`.
     - `POST /api/runs/finish` with `pair_stats` and 25 clean words returns `streak_bonus_points == 0`, `points_awarded > 0`, `counted_for_leaderboard == false`, non-empty `pair_summary`, updates `player_mastery`, and does **not** increment leaderboard runs.
     - Custom `train_pairs: ["qu", "br"]` with `train_words: 50` generates 50 words matching ~75% `qu`/`br` and returns `train_calibration: false`.
4. In `src/rooms.rs::tests`:
   - Add `battle_submit_merges_pair_stats_into_player_mastery`: human player submitting `pair_stats` in a Battle room updates `db.get_mastery(&pid)`.

- [ ] **Step 2: Run tests to verify failure**

Run: `cargo test player_mastery train_mastery train_run_start battle_submit_merges`
Expected: FAIL (functions/routes/fields not defined yet).

- [ ] **Step 3: Implement DB schema, mastery scoring, backup field, and endpoints**

1. `src/db.rs`:
   - Under `if user_version < 7`: create `player_mastery (player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE, pairs_json TEXT NOT NULL DEFAULT '{}', updated_at INTEGER NOT NULL)` and update `PRAGMA user_version = 7`.
   - Implement `sanitize_pair_stats` (valid 2-byte `a..=z`, clamp `hits` then `misses` so `hits + misses <= max_per_pair`, clamp `total_ms <= hits.saturating_mul(2000)`), `merge_pair_stats` (single transaction: read `pairs_json`, add sanitized delta, apply `* 3 / 4` decay when `hits + misses > 400`, prune lowest-attempt entries if `len > 260`, upsert `player_mastery`).
   - Implement `get_mastery`: compute median `avg_ms` across eligible pairs (`attempts >= 5`, `hits > 0`), score each pair with `error_rate * 2.5 + slow_ratio * 0.6` (guarding `median_ms == 0` → `slow_ratio = 0.0`), assign band, sort eligible pairs by `weakness` desc (tie-break by attempts desc, pair asc) followed by untested pairs, set `tracked_pairs = eligible_count`, `top_weak = first 8 eligible`.
   - Implement `pick_auto_train_pairs`: if `tracked_pairs < 5`, return `(CALIBRATION_PAIRS, true)`; else top `limit` (6) from `top_weak`, `false`.
   - Add `#[serde(default)] pub mastery_pairs: PairStatsMap` to `PlayerBackupData`; include in `export_signed_backup` and sanitize + upsert in `restore_signed_backup` (with `max_per_pair = 400`).
2. `src/profile.rs` & `src/main.rs`:
   - Add `get_train_mastery` (lazy cookieless read matching `get_stats`) and `post_train_reset` (uses `extract_session_token` → deletes mastery if valid session, returns `{ "ok": true }` without creating a guest if cookieless). Register both in `src/main.rs` on `api_routes`.
3. `src/runs.rs`:
   - Support `train_mode`, `train_pairs` (sanitize, dedup, cap at 8), `train_words` (`25` or `50`, default `25`) in `start_run` / `RunStore::create_train_run`.
   - Store `train_pairs: Option<Vec<String>>` on `RunRecord`.
   - In `finish_run`: disable streak bonus when `record.train_pairs.is_some()` (`streak_bonus_enabled = record.train_pairs.is_none()`), set `run_mode = Some("train")`, set `counts_for_stats = false` for Train runs, merge non-empty `req.pair_stats` into `db.merge_pair_stats(&pid, &req.pair_stats)` for **all** solo runs (including Train, Speed, Chat, Story, Souls-like), and populate `scored.pair_summary` for Train runs.
4. `src/rooms.rs`:
   - Add `#[serde(default)] pair_stats: Option<db::PairStatsMap>` to `ClientMsg::Submit` and store sanitized stats on `SubmittedScore` (or merge immediately via `db.merge_pair_stats` for `r.player_id` when a human submits a valid scored run).

- [ ] **Step 4: Run full Rust test suite**

Run: `cargo test`
Expected: PASS (100% of Rust unit + integration tests pass, zero warnings).

- [ ] **Step 5: Commit**

```bash
git add src/db.rs src/profile.rs src/runs.rs src/rooms.rs src/main.rs
git commit -m "feat(train,db): add v7 player_mastery bigram persistence, rolling decay, backup, and train APIs"
```

---

### Task 5: Passive Bigram Telemetry in Typing Engine & Battle Submit

**Files:**
- Modify: `static/js/typing-engine.js` (track within-word `a–z` bigrams in `createEngine`, expose `getPairStats()` and include `pair_stats` in `getSubmission(runId)`)
- Modify: `static/js/battle.js` (forward `sub.pair_stats` in Battle `submit` WebSocket payload)
- Test: `tests/typing-engine.test.mjs`, `tests/battle-routing.test.mjs`

**Interfaces:**
- Consumes: `FinishRunRequest.pair_stats` and `ClientMsg::Submit.pair_stats` schema (`{ [pair]: [hits, misses, total_ms] }`) from Task 4
- Produces:
  - `engine.getPairStats()` → plain object `{ "ec": [hits, misses, total_ms], ... }` (only non-empty pairs)
  - `engine.getSubmission(runId)` → includes `pair_stats`

- [ ] **Step 1: Write failing tests in `tests/typing-engine.test.mjs` and `tests/battle-routing.test.mjs`**

In `tests/typing-engine.test.mjs`, add `passive bigram telemetry tracks hits, misses, clamps pauses, and resets cleanly`:
- Typing `"cat"` at `t = 0, 120, 270` records `{ ca: [1, 0, 120], at: [1, 0, 150] }`.
- **Review Focus #4:**
  - Pausing `8000ms` between `'c'` and `'a'` clamps `dt` to `2000ms` (`ca: [1, 0, 2000]`), and ultra-fast `5ms` clamps to `20ms`.
  - Space between `"cat"` and `"dog"` does **not** create cross-word pair `"td"`.
  - Uppercase letters in quotes/story (e.g., `"The"`) lowercase cleanly to `"th"`, `"he"`; punctuation (`"it's"`) resets `prevCorrectChar` so `"ts"` is not recorded.
  - Typo on expected char: typing `'c'`, then `'x'` instead of `'a'` records `ca: [0, 1, 0]` and resets `prevCorrectChar = null` so typing `'t'` right after does **not** record `at` or `xt`.
  - `handleBackspace()` and `handleDeleteWord()` reset `prevCorrectChar = null`.
  - Souls-like mode (`soulsLike: true`): typing `'c'` then wrong `'x'` (triggering instant fail) still records `ca: [0, 1, 0]` in `getPairStats()` / `getSubmission()`.
  - `getSubmission('run-1').pair_stats` matches `getPairStats()`.

In `tests/battle-routing.test.mjs`, assert that `submit` WebSocket message includes `pair_stats` from `typingHost.getBattleSubmission()`.

- [ ] **Step 2: Run JS tests to verify failure**

Run: `node --test tests/typing-engine.test.mjs tests/battle-routing.test.mjs`
Expected: FAIL (`getPairStats` / `pair_stats` missing).

- [ ] **Step 3: Implement bigram telemetry in `static/js/typing-engine.js` and forward in `static/js/battle.js`**

1. In `createEngine` (`static/js/typing-engine.js`):
   - Maintain `const pairStats = new Map();`, `let prevCorrectChar = null;`, `let prevCorrectMs = 0;`.
   - Helper `lowerAsciiLetter(ch)` returning lowercase `'a'..'z'` or `null`.
   - In `handleChar(ch, nowMs)`: before the Souls-like early return on `!isCorrect`, check `expected = cur.length < target.length ? lowerAsciiLetter(target[cur.length]) : null`.
     - If `prevCorrectChar && expected`: form `pair = prevCorrectChar + expected`.
       - If `isCorrect`: increment `hits += 1`, `total_ms += Math.max(20, Math.min(2000, Math.round(nowMs - prevCorrectMs)))`.
       - Else: increment `misses += 1`.
     - Update state: if `isCorrect && expected`, set `prevCorrectChar = expected; prevCorrectMs = nowMs;`; else `prevCorrectChar = null`.
   - Reset `prevCorrectChar = null` in `handleSpace`, `handleBackspace`, `handleDeleteWord`, and `startNow`.
   - Implement `getPairStats()` returning a plain object of `[hits, misses, total_ms]` entries and attach `pair_stats: getPairStats()` to `getSubmission(runId)`.
2. In `static/js/battle.js` `submitFinalWords`: include `pair_stats: sub.pair_stats || {}` in the `{ type: 'submit', ... }` WS payload.

- [ ] **Step 4: Run JS tests to verify pass**

Run: `node --test tests/typing-engine.test.mjs tests/battle-routing.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add static/js/typing-engine.js static/js/battle.js tests/typing-engine.test.mjs tests/battle-routing.test.mjs
git commit -m "feat(typing): collect passive within-word bigram telemetry across solo and battle runs"
```

---

### Task 6: Skill Mastery Dashboard, Derived QWERTY Explorer, Train Drills UI & Card Art

**Files:**
- Create: `static/js/train.js` (Skill Mastery dashboard controller: fetch `/api/train/mastery`, Top Weak Pairs chips, derived QWERTY keyboard explorer + key-click pair tray, Auto Weakest vs Custom Pairs toggle, `25`/`50` word pills, Calibration state, inline 2-click `reset stats` confirmation, drill launch callback, per-pair results renderer)
- Modify: `static/index.html` (update `solo-train` hub card copy; replace `#solo-train-panel` markup with Skill Mastery dashboard; add `#train-drill-banner` above typing card and `#result-train-pairs` inside `#results-card` + `#btn-train-board`)
- Modify: `static/js/app.js` (wire `createTrainController`, start Train drills via `POST /api/runs/start` `{ train_mode: true, train_pairs, train_words }`, hide track/multiplier/prismatic aura during Train drills, render `pair_summary` & Train base-points note in results, refresh mastery when returning to `#solo-train-panel`)
- Modify: `static/js/landing-hero.js` (update `solo-train` card art from katana dummy dojo to cozy pixel typing dojo / glowing keyboard desk with player's cat)
- Modify: `static/styles.css` (styles for Skill Mastery dashboard, weak-pair chips, derived QWERTY keys & pair tray, active drill banner, per-pair results strip — with light, dark, and color-blind-safe WCAG AA palettes)
- Create: `tests/train.test.mjs`
- Modify: `tests/landing-hero.test.mjs`

**Interfaces:**
- Consumes:
  - `GET /api/train/mastery`, `POST /api/train/reset`, `POST /api/runs/start` (`train_mode`, `train_pairs`, `train_words`), `POST /api/runs/finish` (`pair_summary`) from Task 4
  - `typing-engine.js` `pair_stats` from Task 5
- Produces:
  - `static/js/train.js`:
    - `export const QWERTY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];`
    - `export function deriveKeyMastery(pairs)` → `Map<letter, { band, accuracy, avg_ms, attempts, weakness, pairs }>` (uses pairs landing on `letter` with `attempts >= 5`, falling back to pairs starting with `letter` when landing samples `< 5`)
    - `export function createTrainController({ container, onStartDrill, fetchImpl })` → `{ open(), refresh(), getSelection(), renderDrillResults(container, pairSummary), resetConfirmState() }`

- [ ] **Step 1: Write failing tests in `tests/train.test.mjs`**

Create `tests/train.test.mjs` covering:
1. `deriveKeyMastery` derives key bands from landing pairs (`attempts >= 5`), falls back to starting pairs when landing samples `< 5`, and marks keys with no qualifying pairs as `untested`.
2. `createTrainController`:
   - Onboarding state (`tracked_pairs: 2 < 5`): shows calibration callout and button text `"Start Calibration"`.
   - Populated state: renders Top Weak Pairs chips sorted weakest-first, renders 26 QWERTY key buttons, clicking key `'r'` reveals its `'Pairs with R'` tray (`br`, `tr`, `er`), clicking a pair toggles it into Custom selection (switches mode to Custom, caps at 8 selected pairs), toggling `25 words` / `50 words` updates selection, and `Start Drill` calls `onStartDrill({ mode, pairs, words })`.
   - **Review Focus #5:** Clicking `reset stats` once changes label to `"confirm reset?"` without calling `POST /api/train/reset`; calling `resetConfirmState()` (or clicking another control) disarms it; clicking a second time while armed calls `POST /api/train/reset` and re-fetches `/api/train/mastery`; clicking `Start Drill` twice while a start promise is in flight invokes `onStartDrill` only once.
   - `renderDrillResults` renders each `{ pair, hits, misses, accuracy, avg_ms }` pill cleanly and hides the container when empty.
3. Verify `static/index.html` contains `#solo-train-panel`, `#train-drill-banner`, `#result-train-pairs`, and updated `solo-train` hub copy (no `dummy` or `Katana parry QTE` copy left).

- [ ] **Step 2: Run JS tests to verify failure**

Run: `node --test tests/train.test.mjs`
Expected: FAIL (`static/js/train.js` not found).

- [ ] **Step 3: Implement `static/js/train.js`, update `static/index.html`, `static/js/app.js`, `static/js/landing-hero.js`, and `static/styles.css`**

1. Create `static/js/train.js`:
   - Implement `deriveKeyMastery(pairs)` (pure function, easy to test & reason about).
   - Implement `createTrainController({ container, onStartDrill, fetchImpl = fetch })`:
     - Builds/updates `#solo-train-panel` DOM safely using `createElement` / `textContent` (no untrusted `innerHTML`).
     - Supports Top Weak Pairs chips (up to 8), derived 3-row QWERTY keyboard (`q–p`, `a–l`, `z–m`) with clickable key inspector tray (`Pairs with [KEY]`), Auto Weakest / Custom Pairs toggle (up to 8 custom pairs + clear), `25 words` / `50 words` pills, `Start Drill` / `Start Calibration` primary button (guarded against concurrent double-click), and inline 2-click `reset stats` → `confirm reset?` button.
     - Export `renderDrillResults(el, pairSummary)` for the post-drill results strip.
2. Update `static/index.html`:
   - Update `solo-train` hub card copy and `#solo-train-panel` structure.
   - Add `#train-drill-banner` above the typing card (hidden by default) showing active target pairs & word count + `← mastery` button.
   - Add `#result-train-pairs` inside `#results-card` and `#btn-train-board` (`← mastery board`) action button.
3. Wire `static/js/app.js`:
   - Instantiate `train = createTrainController(...)`.
   - Opening Solo → Train calls `openTrainPanel()` → hides typing card/track/results, shows `#solo-train-panel`, calls `train.open()`.
   - Starting a drill calls `POST /api/runs/start` with `{ train_mode: true, train_pairs, train_words }`, configures `createEngine(words, 0, { infinite: false, streakBonus: false, soulsLike: false })`, shows `#train-drill-banner` (hiding `#solo-track-wrap`, streak multiplier pill, and prismatic aura), and focuses typing input.
   - Finishing a Train drill hides Laps, shows total elapsed time, base points + `"Train drill — base points only (excluded from leaderboards)"` note, renders `res.pair_summary` in `#result-train-pairs`, sets primary replay button to `drill again ↻`, and shows `← mastery board` button (which calls `openTrainPanel()` to refresh updated heatmap).
4. Update `static/js/landing-hero.js`:
   - Replace `kind === 'solo-train'` art with a cozy pixel typing dojo desk: glowing mini-keyboard with green/amber/coral mastery keys, warm desk lamp glow, and the player's cat practicing (still distinct pixel signature for `tests/landing-hero.test.mjs`).
5. Add clean Train dashboard, QWERTY heatmap, key-inspector tray, drill banner, and pair-result pill styles in `static/styles.css` covering light mode, `body.dark`, and color-blind theme (`body.cb`) with WCAG AA contrast.

- [ ] **Step 4: Run full verification (Rust + JS tests)**

Run: `cargo test && node --test tests/*.test.mjs`
Expected: PASS (100% of Rust and JS tests pass with zero warnings).

- [ ] **Step 5: Commit**

```bash
git add static/js/train.js static/index.html static/js/app.js static/js/landing-hero.js static/styles.css tests/train.test.mjs tests/landing-hero.test.mjs
git commit -m "feat(train): add Skill Mastery heatmap dashboard, derived QWERTY explorer, and focused pair drills"
```
