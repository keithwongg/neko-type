# Neko Type — Phase 10 Design Spec: Duel Polish, Katana Parry QTE, Solo Revamp & Points Rebalance

**Date:** 2026-12-18
**Status:** Draft for user review
**Scope:** Local-first implementation (no auto-push / deploy until explicitly approved)

---

## 1. Goals & Scope

Phase 10 bundles nine closely related gameplay, balance, and UX improvements that share `src/bots.rs`, `src/duel.rs`, `src/rooms.rs`, `src/runs.rs`, `data/spells.txt`, `data/quotes.json`, and the duel/solo frontend modules:

1. **Randomized Easy / Medium / Hard bots** across both **Many** and **1v1** duels (`50–70`, `71–90`, `91–110` WPM equal-chance tiers), preserving a bot's tier across rounds of the same 1v1 duel.
2. **Trim the 1v1 description box** copy in `#duel-mode-card` (removing the redundant inline weapon summary list).
3. **Katana parry anti-cheat** requiring `100%` accuracy, zero server-verified character mismatches, and either finishing the prompt or reaching `≥30 WPM` **and** `≥50%` of the attacker's WPM.
4. **Katana parry QTE (`Space`)** triggered after the 10s round ends (or early finish) and right before contact when a human Katana defender qualifies to parry (randomized `600–1200ms` wind-up + `500ms` `! PRESS SPACE !` window, with stray-typing grace and anti-mash enforcement).
5. **Staff (Wizard) spell prompt rebalance** — keep the 8 non-highlighted words as common words from `data/words.txt`, and make only the 4 highlighted elemental words difficult.
6. **Solo mode tab revamp** — rename visible labels `free` → `speed` and `quotes` → `chat`, and insert `train` before `journey` (`speed | chat | train | journey`).
7. **Solo `train` mode** — practice all 4 weapons in 5 HP 1v1 rounds against a customizable-WPM `DummyBot` that hits back (including triggering the Katana parry QTE), reusing the existing 1v1 duel room engine.
8. **Expand 1v1 short quote bank** from `36` to `100` short quotes (`+64` pure-ASCII original quotes in `data/quotes.json`).
9. **Unified points rebalance** — scale base points strictly by server-verified correct characters typed × accuracy across every mode (fixing short quotes earning the same as 30s tests and long quotes earning half), and credit Solo `train` with base per-round typing points (no win bonus).

### Non-Goals
- No SQLite schema changes (`runs.source` remains `'solo' | 'battle'`; `runs.mode` has no `CHECK` constraint and accepts `'train'`).
- No bot difficulty badge or label in the lobby/arena UI.
- No new QTE sound-effects subsystem (visual flash, draining bar, and existing spark/parry canvas effects only).
- No endless/infinite-HP toggle for Solo `train` (uses standard 5 HP rounds with 1-click rematch).
- No custom weapon selector for `DummyBot` (always uses `Sword` for predictable counter-hits).
- No per-socket `mpsc` refactor of `Room` or one-shot `tokio::spawn` timer tasks.
- No punctuation bonus multiplier on Chat/Journey (`1.0×` uniform rate across all modes).
- No changes to internal Solo API/DB identifiers (`free`, `quotes`, `quote_length`) so existing stats and endpoints stay compatible.

---

## 2. Detailed Design

### 2.1 Randomized Bot Tiers (`src/bots.rs`, `src/rooms.rs`)
- Replace the slot-based `38–88` WPM roll in `new_bot_state` and the flat `46–74` WPM roll in `new_duel_bot_state` with a shared `random_tiered_wpm<R: Rng + ?Sized>(rng: &mut R) -> f64` helper:
  - Tier 0 (**Easy**, 1/3): `50.0..=70.0`
  - Tier 1 (**Medium**, 1/3): `71.0..=90.0`
  - Tier 2 (**Hard**, 1/3): `91.0..=110.0`
  - Because `step_bot`'s existing hesitation (`0.45×` when `sin(elapsed * 0.9 + pause_phase) > 0.88`, ~15.8% of the time) reduces effective speed by `~8.7%` (`BOT_HESITATION_FACTOR ≈ 0.913`), these `base_wpm` ranges land realized averages around `~46–64 / ~65–82 / ~83–100` WPM.
- Add `reset_duel_bot_round<R: Rng + ?Sized>(bot: &mut BotState, rng: &mut R)` which keeps `bot.base_wpm` while resetting `chars_f64 = 0.0` and re-rolling `accuracy` (20% `100.0`, else `93.0..=98.5`), `phase`, `freq`, and `pause_phase`.
  - In `start_countdown_locked` (`src/rooms.rs`), when `inner.is_duel()` and `inner.practice_dummy_wpm.is_none()`:
    - On `inner.round == 1` (fresh match or rematch) or `r.bot.is_none()`: call `bots::new_duel_bot_state(&mut rng)`.
    - On `inner.round > 1`: call `bots::reset_duel_bot_round(bot, &mut rng)` so the bot keeps a consistent difficulty within a match.
- Add `duel_bot_parry_chance(bot: &BotState) -> u8`: `<= 70.0` → `40`, `<= 90.0` → `60`, else `80` (percentage chance a bot Katana defender lands an eligible parry without pausing the room for a QTE).
- Drop the now-unused `slot_idx` parameter (`new_bot_state(rng)`) across its 2 callers in `src/rooms.rs`.
- Add `new_practice_bot_state<R: Rng + ?Sized>(target_wpm: u32, rng: &mut R) -> BotState` setting `base_wpm = f64::from(target_wpm) / BOT_HESITATION_FACTOR` (`0.913`) so a dummy set to e.g. `80 WPM` realizes `~80 WPM` on average after hesitation.

### 2.2 Trim 1v1 Description Box (`static/index.html`)
- In `#duel-mode-card` (`static/index.html:369`), replace the `.duel-mode-rules` paragraph with:
  ```html
  <p class="duel-mode-rules">Face off in ~10s rounds with <strong>4 weapons</strong>. First cat to 0 HP is KO'd.</p>
  ```
- Leave `#entry-weapon-row` and the Multiplayer hub `1v1` card unchanged.

### 2.3 Katana Parry Anti-Cheat & Pure Rules (`src/duel.rs`, `src/rooms.rs`, `static/js/weapons.js`)
- Add constants in `src/duel.rs`:
  - `pub const PARRY_MIN_WPM: u32 = 30;` (at least `25` correct chars incl. spaces in a 10s round)
  - `pub const PARRY_MIN_OPPONENT_PCT: u32 = 50;`
- Extend `FighterState` with three server-computed booleans (keeping `resolve_exchange` pure and stateless):
  - `pub clean_chars: bool` — for humans, `res.chars.incorrect == 0 && res.chars.extra == 0 && res.chars.missed == 0` (closing the gap where `runs::score_run` computes `accuracy` from client-reported `keystrokes`); for bots, `s.accuracy >= 100.0`; for unsubmitted humans, `false`.
  - `pub finished_prompt: bool` — for humans, `completed_words.len() == target_words.len()`; for bots, `cap > 0 && chars >= cap`; for unsubmitted humans, `false`.
  - `pub parry_success: bool` — whether the defender passed the QTE (human) or reflex roll (bot).
- Extract `pub fn pick_duel_winner(a: &FighterState, b: &FighterState) -> Option<(usize, usize)>` from the top of `resolve_exchange`.
- Add `pub fn can_attempt_parry(atk: &FighterState, def: &FighterState) -> bool`:
  ```rust
  def.weapon == Weapon::Katana
      && def.accuracy >= 100.0
      && def.clean_chars
      && (def.finished_prompt
          || (def.wpm >= PARRY_MIN_WPM
              && def.wpm.saturating_mul(100) >= atk.wpm.saturating_mul(PARRY_MIN_OPPONENT_PCT)))
  ```
- In `resolve_exchange`, return `AttackKind::Parry` only when `can_attempt_parry(atk, def) && def.parry_success`.
- Update Katana's summary in `static/js/weapons.js` to:
  `'100% parry (Space QTE, ≥30 wpm) → 5 dmg Iai'`

### 2.4 Duel Parry QTE State Machine & Protocol (`src/rooms.rs`)
- **Chosen approach:** Single `ServerMsg::DuelParryQte` with upfront `delay_ms` + server `Instant` validation (Approach A — zero mid-animation jitter, no extra `tokio::spawn` timers; script inspection of `delay_ms` is accepted on par with auto-typers in a casual web typing game).
- Constants in `src/rooms.rs`:
  - `PARRY_QTE_DELAY_MIN_MS: u64 = 600`
  - `PARRY_QTE_DELAY_MAX_MS: u64 = 1_200`
  - `PARRY_QTE_WINDOW_MS: u64 = 500`
  - `PARRY_QTE_STRAY_GRACE_MS: u64 = 250` (ignores stray trailing `Space` from typing right at the 10s buzzer)
  - `PARRY_QTE_TAIL_GRACE_MS: u64 = 150` (WebSocket round-trip tolerance)
- New `SubmittedScore` fields: `clean_chars: bool`, `finished_prompt: bool`.
- New helper structs in `src/rooms.rs`:
  - `DuelRoundScore { wpm: u32, accuracy: f64, points_preview: u32, lit_elements: Vec<Element>, clean_chars: bool, finished_prompt: bool }`
  - `PendingDuelExchange { active_indices: Vec<usize>, scores: Vec<DuelRoundScore>, f0: FighterState, f1: FighterState, defender_slot: usize }`
- New `Phase` variant:
  ```rust
  DuelParryQte {
      started_at: Instant,
      delay_ms: u64,
      window_ms: u64,
      defender_id: String,
      pending: PendingDuelExchange,
  }
  ```
  - `Phase::as_str` returns `"duel_intermission"` so any concurrent `room_state` broadcast (e.g. a spectator leaving mid-QTE) keeps typing locked without aborting the active QTE overlay.
- WebSocket protocol additions:
  - `ServerMsg::DuelParryQte { round: u32, attacker_id: String, defender_id: String, attacker_weapon: Weapon, lit_elements: Vec<Element>, delay_ms: u64, window_ms: u64 }`
  - `ClientMsg::ParryPress { round: u32 }`
  - `ServerMsg::DuelRoundResult` adds:
    ```rust
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    parry_missed: bool,
    ```
- Flow:
  1. `resolve_duel_round_locked` gathers `scores` for `active_indices` **without** mutating `rounds_scored`, `total_wpm_sum`, `total_acc_sum`, `best_round_wpm`, `total_points_sum`, or `hp` (preventing double-counting).
  2. When `active_indices.len() >= 2`, build `f0`/`f1` (with `parry_success = false`) and call `pick_duel_winner(&f0, &f1)`.
  3. If `Some((wi, li))` and `can_attempt_parry(atk, def)`:
     - If defender racer `is_bot`: roll `rng.gen_range(0..100) < bots::duel_bot_parry_chance(bot)`, set `parry_success`, and call `finish_duel_round_locked` immediately with `parry_missed = false`.
     - Else (human defender): pick `delay_ms` in `600..=1_200`, store `Phase::DuelParryQte { started_at: now, delay_ms, window_ms: 500, defender_id, pending }`, and return `to_json(&ServerMsg::DuelParryQte { ... })`.
  4. Otherwise call `finish_duel_round_locked` immediately with `parry_missed = false`.
  5. On `ClientMsg::ParryPress { round }`:
     - Ignore unless in `Phase::DuelParryQte` with `inner.round == round && defender_id == racer_id`.
     - Compute `elapsed_ms = now.saturating_duration_since(started_at).as_millis() as u64`.
     - If `elapsed_ms < PARRY_QTE_STRAY_GRACE_MS` (`250`): ignore and remain in `Phase::DuelParryQte`.
     - Otherwise extract `pending` and set `parry_ok = elapsed_ms >= delay_ms && elapsed_ms <= delay_ms + window_ms + PARRY_QTE_TAIL_GRACE_MS`, `parry_missed = !parry_ok`, update the defender `FighterState.parry_success`, and call `finish_duel_round_locked` (broadcasting `DuelRoundResult`). Any subsequent press is ignored because `inner.phase` is now `DuelIntermission`.
  6. In `Room::tick` for `Phase::DuelParryQte`:
     - If `connected_humans == 0`, set `action.prune_room = true` and return.
     - If `elapsed_ms > delay_ms + window_ms + PARRY_QTE_TAIL_GRACE_MS`, extract `pending` and call `finish_duel_round_locked` with `parry_success = false`, `parry_missed = true`.
  7. In `leave_room`: include `Phase::DuelParryQte { .. }` in the active-duel forfeit branch so a fighter disconnecting mid-QTE forfeits (`hp = 0`) cleanly; spectators leaving broadcast `room_state_json` without interrupting the QTE.
  8. `finish_duel_round_locked` applies per-round stats once (including `r.total_points_sum`), runs `resolve_exchange`, updates `hp`/`iai_armed`/`hammer_streak`/`rounds_won`/`total_damage`, enters `Phase::DuelIntermission { started_at: now, ko }`, and returns `ServerMsg::DuelRoundResult`.
  9. Add a small internal helper/method or `handle_client_msg` `now` injection only if needed for tests — `rooms.rs` tests already access `room.inner.lock()` directly, so unit tests can set `started_at` relative to `Instant::now()` cleanly with zero API bloat.

### 2.5 QTE Arena Animation & Input (`static/js/duel-arena.js`, `static/js/battle.js`, `static/styles.css`)
- In `duel-arena.js`:
  - Add `triggerParryQte(msg)` storing `qte = { attackerSide, attackerWeapon, litElements, delayMs, windowMs, isDefender, defenderName, t: 0, sent: false }` and `clearParryQte()`.
  - During `qte` (`0 <= tMs < delayMs`):
    - Attacker smoothly approaches from `atkStart` to `atkStrike` (melee) or charges the `chargeOrb` and extends a partial beam toward `guardX` (Staff).
    - Katana defender raises blade into guard stance (`angle: -0.35 * p`).
    - Banner (`#duel-banner`) shows `GET READY…` (defender) or `⚔ <name> PARRYING…` (attacker/spectator).
  - During the reaction window (`delayMs <= tMs <= delayMs + windowMs`):
    - Attacker holds right before contact with subtle tension shake; canvas draws a slight dark vignette, a bright cyan/white `!` telegraph + flash ring at `guardX`, and a crisp horizontal draining timing bar showing remaining fraction `(1 - (tMs - delayMs) / windowMs)`.
    - Defender banner flashes `! PRESS SPACE !` (styled with `.is-parry-qte`); attacker/spectator continues seeing `⚔ <name> PARRYING…`.
  - When `triggerRoundResult(msg)` runs: capture `const fromQte = Boolean(qte); qte = null;`. If `fromQte && attackKind !== 'clash'`, initialize `action.t = Math.max(0, burstTFor(attackKind) - 0.04)` so the clash/hit snaps directly from contact without re-running across the arena.
  - When `msg.parry_missed` is true, prefix the result banner with `MISSED PARRY! · `.
  - Clear `qte` in `clearBanner()` and `reset()`.
- In `battle.js`:
  - Track `activeParryQte = null` (`{ round, receivedAt, isDefender, sent }`).
  - On `duel_parry_qte`: lock typing (`typingHost.lockBattleTyping()` if not spectating), store `activeParryQte`, call `duelArena.triggerParryQte(msg)`.
  - Attach `keydown` on `document` (for `e.code === 'Space' || e.key === ' '`, ignoring `e.repeat`, `ctrlKey`, `metaKey`, `altKey`) and `pointerdown` on `#duel-race-stage` (mobile tap fallback) while `activeParryQte?.isDefender && !activeParryQte.sent`:
    - Always call `e.preventDefault()` on `Space` during an active QTE so the page never scrolls.
    - If `performance.now() - activeParryQte.receivedAt < 250`, do **not** send `parry_press` (client-side mirror of `PARRY_QTE_STRAY_GRACE_MS` so stray typing spaces on higher-RTT links never arrive after 250ms and trigger a whiff).
    - Otherwise mark `activeParryQte.sent = true` and `sendMsg({ type: 'parry_press', round: activeParryQte.round })`.
  - Clear `activeParryQte` on `duel_round_result`, `room_state` (`waiting`, `countdown`, `finished`), `race_results`, `leaveCurrentRoom`, and `exit`.

### 2.6 Staff (Wizard) Spell Prompts (`data/spells.txt`, `src/duel.rs`, `src/rooms.rs`, `static/js/weapons.js`)
- Remove the unused `[filler]` section from `data/spells.txt` and `filler` field from `SpellPool`.
- Tighten the 4 elemental sections (`[fire]`, `[ice]`, `[earth]`, `[air]`) to **16 curated, difficult, ASCII-lowercase words each** (`≥7` chars, distinct across all 4 sections, zero overlap with `data/words.txt`), replacing short/easy words (`ember`, `magma`, `cinder`, `rime`, `gale`, `icicle`, `tremor`, etc.) with genuinely challenging elemental vocabulary (e.g. `pyroclasm`, `conflagrate`, `incandescent`, `cauterize`, `phosphorous`, `combustion`, `cryogenic`, `permafrost`, `sublimation`, `crystalline`, `hoarfrost`, `glaciation`, `lithosphere`, `stalactite`, `subterranean`, `metamorphic`, `quartzite`, `sedimentary`, `stratosphere`, `cumulonimbus`, `turbulence`, `aerodynamic`, `anemometer`, `barometric`).
- Update `SpellPool::generate_prompt<R: Rng + ?Sized>(&self, common_words: &[&str], rng: &mut R)`:
  - Pick the 4 elemental words first (keeping the existing non-adjacent slot layout `1..=2`, `4..=5`, `7..=8`, `10` and `SPELL_WORD_COUNT = 12`).
  - Fill the remaining 8 slots with distinct words sampled from `common_words` (skipping any word colliding with the 4 chosen elemental words).
  - Average length: `8 × 5.34 + 4 × ~10.8 ≈ 86 chars`, matching the `86-char` median short duel quote.
- Pass `word_pool` from `start_countdown_locked` (`src/rooms.rs:517`).
- Update Staff's picker label in `static/js/weapons.js` to `'hard spell words · 4-orb beam'`.

### 2.7 Solo Revamp & `train` Mode (`src/rooms.rs`, `static/index.html`, `static/js/app.js`, `static/js/battle.js`, `static/js/stats.js`, `static/styles.css`)
- **Tab labels & copy (`static/index.html`):**
  - Solo submode bar buttons in order:
    - `data-solo-submode="free"` → visible text **`speed`**
    - `data-solo-submode="quotes"` → visible text **`chat`**
    - `data-solo-submode="train"` → visible text **`train`** *(new, before `journey`)*
    - `data-solo-submode="journey"` → visible text **`journey`**
  - Update the Solo Play-hub card (`static/index.html:218`) and Landing battle tooltip (`static/index.html:98`) to reference Speed, Chat, Train, and Journey.
- **Server practice room (`src/rooms.rs`):**
  - Constants: `PRACTICE_MIN_WPM: u32 = 20`, `PRACTICE_MAX_WPM: u32 = 160`.
  - Add `practice_dummy_wpm: Option<u32>` on `RoomInner`.
  - Add `ClientMsg::StartPractice { name: String, cat_id: String, #[serde(default)] weapon: Option<String>, dummy_wpm: u32 }`.
  - Add `#[serde(default, skip_serializing_if = "std::ops::Not::not")] is_practice: bool` on `ServerMsg::RoomState`.
  - `RoomManager::start_practice` checks `MAX_ACTIVE_ROOMS`, clamps `dummy_wpm` to `20..=160`, creates a private duel room (`is_public = false`, `race_style = "duel"`, `duration_secs = DUEL_ROUND_SECS`, `practice_dummy_wpm = Some(clamped)`), adds the human (`ready = true`), adds `DummyBot` (`weapon = Weapon::Sword`, distinct cat via `bots::pick_bot_identity`, name `"DummyBot"`, `bot = Some(bots::new_practice_bot_state(clamped, &mut rng))`, `ready = true`), and immediately calls `start_countdown_locked` so there is no waiting lobby.
  - In `start_countdown_locked`: when `practice_dummy_wpm` is `Some(wpm)`, always initialize the bot via `bots::new_practice_bot_state(wpm, &mut rng)` (every round keeps the user's chosen WPM, no random tier roll).
  - In `join_private`: reject if `inner.practice_dummy_wpm.is_some()` with `"room not found or expired"`.
  - In `ClientMsg::Rematch`: if `inner.practice_dummy_wpm.is_some()`, reset `inner.round = 0` and call `start_countdown_locked` directly (never landing in `Phase::Waiting`).
  - In `leave_room`: if `connected_humans == 0 && inner.practice_dummy_wpm.is_some()`, prune immediately (`prune_now = true`) even in `Phase::Finished`.
- **Frontend `train` panel (`static/index.html`, `static/js/app.js`, `static/js/battle.js`, `static/styles.css`):**
  - Add `#solo-train-panel` (`.battle-panel`) containing:
    - Heading (`TRAINING DOJO · 1V1 PRACTICE`) and brief 1-line description (practice all 4 weapons & Katana parry QTE against a dummy; earns base typing points with no win bonus).
    - `#train-weapon-grid` (`.weapon-picker-grid`, populated by reusing `battle.js`'s `buildWeaponCards` via a shared `renderWeaponPicker` method on the battle controller, syncing the same `localStorage` weapon preference).
    - Dummy WPM control: `<input id="train-dummy-wpm" type="range" min="20" max="160" step="5" value="60" />` with live readout `#train-dummy-wpm-val` (`60 WPM`, persisted to `localStorage` key `neko_train_dummy_wpm`).
    - `#btn-start-practice` (`start practice`).
  - Expose `enterPractice({ weapon, dummyWpm })` on `createBattleController` and pass an `onExitPractice()` callback from `app.js`:
    - Sends `start_practice`, hides `#solo-train-panel`, shows `#battle-root` (never calls `setUrlPath('/room/...')`).
    - During active practice, the Solo submode bar stays visible; clicking another Solo tab (`speed`, `chat`, `journey`) or any other top-nav tab calls `battle.exit()` and hides `#solo-train-panel`. Clicking `train` while already mid-practice exits back to `#solo-train-panel` so the player can adjust weapon or dummy WPM anytime.
    - On `race_results` when `roomState?.is_practice`: subtitle reads `'1v1 Training · Base typing points earned (no win bonus) · saved automatically'`; buttons show `practice again ↻` (re-launches `start_practice` with current `practiceConfig`) and `← training setup` (calls `leaveCurrentRoom()` → `onExitPractice()`).
  - In `static/js/stats.js` (`lines 311, 351`), map `r.mode === 'train' ? 'train'` and `r.mode === 'quote' ? 'chat'` so training runs don't fall through to `'story'`.

### 2.8 Expand 1v1 Short Quote Bank (`data/quotes.json`, `src/quotes.rs`)
- Append **64** new original, pure-ASCII (`0x20..=0x7e`) cozy/literary quotes with `"tier": "short"`, unique sequential IDs `121..=184`, `65–110` characters, `≥8` words, varied fictional book/essay/journal titles matching the existing style (zero copyrighted excerpts).
- Total `"short"` quotes increases from `36` → `100` (total `data/quotes.json` `120` → `184`).
- Tighten `src/quotes.rs` test assertion from `short >= 30` to `short >= 100` and `quotes.len() >= 184`.

### 2.9 Unified Points Rebalance (`src/runs.rs`, `src/bots.rs`, `src/rooms.rs`)
- Add `pub fn compute_base_points(correct_chars: u32, net_wpm: u32, accuracy: f64) -> u32` in `src/runs.rs`:
  ```rust
  pub fn compute_base_points(correct_chars: u32, net_wpm: u32, accuracy: f64) -> u32 {
      if net_wpm == 0 || accuracy < 50.0 {
          0
      } else {
          ((f64::from(correct_chars) / 2.5) * (accuracy / 100.0))
              .round()
              .max(1.0) as u32
      }
  }
  ```
  - Algebraically equivalent to `net_wpm × (accuracy / 100)` at 30s (`1.0×`) and `× 2.0` at 60s (`2.0×`), while avoiding `net_wpm` rounding drift on long untimed runs and rewarding every mode strictly at `0.4 pts` per server-verified correct character (`× accuracy`).
  - Example at `80 WPM, 100% acc` (`160 pts/min`): Speed 30s = `80`, Speed 1m = `160`, Chat short (~86 ch) = `34` *(was 80)*, Chat medium (~217 ch) = `87` *(was 80)*, Chat long (~406 ch) = `162` *(was 80)*, Journey Ch. 1–8 (252–298 ch) = `101–119` + one-time first-clear bonus.
- Call `runs::compute_base_points(wpm_correct_chars, net_wpm, accuracy)` in `runs::score_run` and `runs::compute_base_points(net_chars as u32, net_wpm, accuracy)` in `bots::finalize_bot_score_with_elapsed`.
- In `src/rooms.rs`:
  - Add `total_points_sum: u32` on `Racer` (reset to `0` when `inner.round == 0` in `start_countdown_locked`).
  - In `finish_duel_round_locked`, add `r.total_points_sum = r.total_points_sum.saturating_add(score.points_preview)` once per resolved round.
  - In `finalize_duel_match_locked`:
    - Use `r.total_points_sum` as `base_pts` (instead of flat `avg_wpm * avg_acc / 100`).
    - Apply `+30` (win, `hp > 0`) / `+10` (`rounds_won > 0`) **only** when `!is_practice` (`inner.practice_dummy_wpm.is_none()`).
    - Pass `source: if is_practice { "solo" } else { "battle" }` and `mode: Some(if is_practice { "train" } else { "duel" })` to `db.credit_run_reward` when `!s.is_bot && s.net_wpm > 0`.

---

## 3. Verification Plan

- **Rust tests (`cargo test`):**
  - `bots`: all 3 random tiers hit within `50..=70`, `71..=90`, `91..=110`; `reset_duel_bot_round` preserves `base_wpm`; `duel_bot_parry_chance` returns `40/60/80`; `new_practice_bot_state` tracks requested WPM.
  - `duel`: `SpellPool` has no `filler`, `≥16` words per element (all `≥7` chars, ASCII lowercase, unique, zero overlap with `words::load_words()`); `generate_prompt` fills 8 slots from common words and 4 non-adjacent tagged slots from elemental buckets; `can_attempt_parry` & `resolve_exchange` reject `<30 WPM`, `<50%` opponent WPM (unless `finished_prompt`), `clean_chars = false`, and `parry_success = false`, and accept eligible + `parry_success = true`.
  - `quotes`: `quotes.len() >= 184`, `short >= 100`, all pure ASCII, unique IDs, `≥8` words, no duplicate text.
  - `runs`: `compute_base_points` matches 30s (`80`), 60s (`160`), short quote (`~34`), medium (`~87`), long (`~162`), `<50%` acc (`0`), and doesn't drift when a short quote takes 10 minutes.
  - `rooms`: `DuelParryQte` enters for eligible human Katana defender (skips for bot defender), ignores stray press `<250ms`, whiffs early press `250..delay_ms` with `parry_missed = true`, succeeds inside `delay_ms..=delay_ms + window_ms + 150`, times out to `parry_missed = true`, ignores wrong sender/round/duplicates, forfeits on disconnect, does not double-count `rounds_scored` or `total_points_sum`; `start_practice` clamps dummy WPM, rejects `join_private`, skips waiting lobby, keeps dummy WPM across rounds, awards `total_points_sum` with **no** `+30/+10` bonus, logs `source = "solo", mode = "train"`, and prunes immediately on leave.
- **JS checks (`node --check static/js/*.js` & `node --test tests/*.test.mjs`):**
  - `duel-weapons.test.mjs`: updated Staff & Katana labels; `triggerParryQte` wind-up + window rendering, `fromQte` impact-snap on `triggerRoundResult`, `MISSED PARRY!` banner prefix, cleanup on `clearBanner`/`reset`.
  - `battle-routing.test.mjs`: `duel_parry_qte` Space dispatch, `e.repeat` & `<250ms` grace suppression, `preventDefault`, cleanup on result/exit; `enterPractice` sends `start_practice`, skips URL push, and returns to setup via `onExitPractice`.
- **Build & local restart:** `cargo build`, commit locally (no push), restart `PORT=3123 ./target/debug/neko-type` daemon, and confirm healthy startup log. (Note: live Chrome DevTools inspection remains unavailable while remote debugging is disabled on the host.)
