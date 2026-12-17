# Phase 9: 1v1 Duel Weapons (5 HP) & Private-Room Ready / Ping / Spectate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduce 1v1 Cat Duel HP from 10 to 5, add 4 selectable weapons (**Sword**, **Staff** with 4-element within-round spell-casting, **Katana** with parry→5-dmg Iai, **Hammer** with 1→2→3 cumulative win streak) with held-weapon pixel art and unique animations, and add private-room Ready toggles, host Ping alerts, and start-without-unready spectating.

**Architecture:** Isolate pure duel rules, `DUEL_MAX_HP = 5`, and the `data/spells.txt` loader/generator into `src/duel.rs`, and keep `Room`'s single `broadcast::Sender<String>` in `src/rooms.rs` (adding optional `spell_words`/`spell_elements` on `RoomState`, `ReadyPing`, and `Racer` weapon/ready/spectate/temp-bot fields). Share pixel-art weapon rendering and element metadata in `static/js/weapons.js` between the 1v1 lobby pickers (`static/js/battle.js`) and arena animations (`static/js/duel-arena.js`), while `static/js/typing-view.js` renders elemental word tags via CSS `::before` and drives a live 4-orb strip.

**Tech Stack:** Rust (`axum 0.8`, `tokio`, `rusqlite`, `serde`, `rand`), zero-build vanilla ES modules, HTML5 Canvas 2D, Node built-in test runner (`node --test`), Docker (Fly.io).

**Spec:** [docs/superpowers/specs/2026-12-18-neko-type-phase9-duel-weapons-lobby-design.md](../specs/2026-12-18-neko-type-phase9-duel-weapons-lobby-design.md)

## Global Constraints

- Keep all changes and commits strictly **local** — do **not** run `git push` or deploy until the user asks.
- Zero new Cargo/npm dependencies and zero build step for frontend JS/CSS.
- Zero SQLite schema or backup format changes; persist chosen weapon in `localStorage` under `'neko_battle_weapon'` (default `'sword'`).
- Public quick-battle rooms stay auto-ready with no ready/ping UI.
- Staff vs non-Staff speed comparison uses pure canonical `net_wpm` with no hidden multiplier.
- All new UI and elemental indicators must preserve `html.cb-mode` contrast, visible keyboard focus rings, and non-color cues (`F / I / E / A` letters + underline/pill text) plus mobile (`<= 560px`) non-overflow.
- `Dockerfile` must copy `data/spells.txt` alongside `data/words.txt` and `data/quotes.json`.
- Always update `tests/battle-routing.test.mjs` mock canvas context if new canvas methods (e.g. `rotate`) are called during battle init, and keep all JS modules valid under `node --check`.

## Review Focus

1. **Spectator disconnects mid-1v1 duel:** Leaving while `spectating == true` during an active duel must **not** set HP to 0 or forfeit the host's match against the `temp_bot`; verified in Task 2 (`duel_private_start_with_unready_spawns_temp_bot_and_cleans_up_on_rematch`).
2. **Host disconnects while waiting and transfers to an unready player:** The promoted host immediately becomes `ready = true` in `Waiting`, and unready spectators never block `Collecting` early resolution; verified in Task 2 (`private_room_ready_ping_and_host_transfer`, `private_many_start_without_unready_spectates_and_excludes_from_rewards`).
3. **Staff frontier word at timeout & parried 4/4 beam / AFK Katana:** `count_lit_elements` must accept `current_word` when `index == completed_words.len()`, reject misspellings, allow Katana @ 100% acc to parry a 4/4 amplified beam for `0 dmg`, and prevent `wpm == 0` Katana from parrying; verified in Task 1 (`spell_orbs_and_combat_matrix`).
4. **Elemental word markup vs `typing-view.js` child-index invariant:** `renderWordState` trims `wEl.children.length` to `target.length` and `updateCaret` indexes `wEl.children[typedLen]`; elemental markers must be CSS `::before` with `data-el`, never child elements, and Smart Backspace fixing a misspelled elemental word must relight its orb; verified in Task 4 (`tests/duel-weapons.test.mjs`).
5. **Spectator silence on `race_ending`, mixed `spellMaxChars` progress, and `PIXEL_FONT` glyph coverage:** Spectators must never call `prepareBattleWords`/`submit`, must not show the `▸ ` prefix on the left fighter, and every character used in floating combat popups (`-0..5`, `PARRY!`, `IAI!`, `SMASH`, `SURGE!`, `BEAM!`, `X`, `DMG`, `CLASH!`, `CRIT!`, `KO!`) must exist in `PIXEL_FONT`; verified in Tasks 3 and 5.

## File Structure

- `data/spells.txt` *(create)* — Embedded lowercase ASCII rare/arcane words split into `[filler]` (~160), `[fire]` (12), `[ice]` (12), `[earth]` (12), `[air]` (12).
- `src/duel.rs` *(create)* — `DUEL_MAX_HP = 5`, `Weapon`, `Element`, `SpellElementTag`, `AttackKind`, `FighterState`, `ExchangeOutcome`, `SpellPool`, `count_lit_elements`, `estimate_bot_lit_elements`, `resolve_exchange`, and unit tests.
- `src/main.rs` *(modify: line 1–10)* — Register `mod duel;`.
- `Dockerfile` *(modify: line 6–8)* — Copy `data/spells.txt`.
- `src/rooms.rs` *(modify)* — Load `SpellPool` in `RoomHub::with_timings`; add weapon/ready/spectate/temp-bot/ping fields and spell prompt fields; implement `SetWeapon`, `SetReady`, `PingPlayer`, `ReadyPing`, per-weapon scoring & clamping, temp-bot backfill, spectator filtering, and integration tests.
- `static/js/weapons.js` *(create)* — `WEAPONS`, `ELEMENTS`, `sanitizeWeapon`, `drawWeapon`, `renderWeaponPreview`.
- `static/js/duel-arena.js` *(modify)* — Expand `PIXEL_FONT`, draw held weapons + auras, animate `slash`, `beam` (normal & amplified), `iai`, `smash`, `parry`, `clash`, support `spellMaxChars`, suppress `▸ ` when spectating, default `max_hp` to `5`, render weapon status pills.
- `static/js/typing-view.js` & `static/js/app.js` *(modify)* — Pass optional `spellElements` through `prepareBattleWords` / `renderWords`, tag `.word-el` via `data-el`, sync `#spell-orb-strip` on render and `syncSnapshot`, clear on `clearBattleTyping` and non-spell runs.
- `static/js/battle.js` *(modify)* — Weapon `localStorage` & picker (entry + waiting room), roster weapon/ready tags + ping button (5s cooldown), ping alert banner, ready toggle, updated start button guards/labels, Staff `spell_words` routing, spectator mode UI/guards, `5 HP` strings.
- `static/index.html` & `static/styles.css` *(modify)* — Markup & responsive/color-blind-safe CSS for weapon pickers, spell orbs, elemental words, fighter status lines, `5 HP` defaults, ready toggle, ping banner, spectator banner.
- `tests/duel-weapons.test.mjs` *(create)* — Node tests for `weapons.js`, `duel-arena.js`, `PIXEL_FONT`, and `typing-view.js` spell orb invariants.
- `tests/battle-routing.test.mjs` *(modify)* — Add `rotate()` on mock ctx; add tests for private-room ready/ping banner, spectator silence on `race_ending`, and Staff `spell_words` selection.

---

### Task 1: Spell Dataset & Pure Duel Combat Module (`src/duel.rs`)

**Files:**
- Create: `data/spells.txt`
- Create: `src/duel.rs`
- Modify: `src/main.rs:1-10`
- Modify: `Dockerfile:6-8`
- Test: `src/duel.rs` (`#[cfg(test)] mod tests`)

**Interfaces:**
- Consumes: `rand::Rng`, `rand::seq::SliceRandom`, `serde::{Deserialize, Serialize}`.
- Produces (from `crate::duel`):
  - `pub const DUEL_MAX_HP: u8 = 5;`
  - `pub const SPELL_WORD_COUNT: usize = 12;`
  - `#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)] #[serde(rename_all = "snake_case")] pub enum Weapon { #[default] Sword, Staff, Katana, Hammer }`
    - `pub fn Weapon::from_opt(raw: Option<&str>) -> Self`
    - `pub fn Weapon::random<R: Rng + ?Sized>(rng: &mut R) -> Self`
    - `pub fn Weapon::as_str(self) -> &'static str`
  - `#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)] #[serde(rename_all = "snake_case")] pub enum Element { Fire, Ice, Earth, Air }`
  - `#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)] #[serde(rename_all = "snake_case")] pub enum AttackKind { Clash, Slash, Beam, Iai, Smash, Parry }`
  - `#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)] pub struct SpellElementTag { pub index: usize, pub element: Element }`
  - `#[derive(Clone, Debug)] pub struct SpellPool { ... }`
    - `pub fn SpellPool::load() -> Self`
    - `pub fn SpellPool::generate_prompt<R: Rng + ?Sized>(&self, rng: &mut R) -> (Vec<String>, Vec<SpellElementTag>)`
  - `pub fn count_lit_elements(spell_words: &[String], tags: &[SpellElementTag], completed_words: &[String], current_word: &str) -> Vec<Element>`
  - `pub fn estimate_bot_lit_elements(spell_words: &[String], tags: &[SpellElementTag], reached_chars: usize, accuracy: f64) -> Vec<Element>`
  - `pub struct FighterState { pub weapon: Weapon, pub hp: u8, pub iai_armed: bool, pub hammer_streak: u8, pub wpm: u32, pub accuracy: f64, pub lit_elements: Vec<Element> }`
  - `pub struct ExchangeOutcome { pub attack_kind: AttackKind, pub winner_idx: Option<usize>, pub loser_idx: Option<usize>, pub damage: u8, pub crit: bool, pub parried: bool, pub amplified: bool, pub lit_elements: Vec<Element>, pub updated_attacker_iai: bool, pub updated_attacker_streak: u8, pub updated_defender_hp: u8, pub updated_defender_iai: bool, pub updated_defender_streak: u8 }`
  - `pub fn resolve_exchange(a: &FighterState, b: &FighterState) -> ExchangeOutcome`

- [ ] **Step 1: Create `data/spells.txt` with unique lowercase ASCII words**

Write `data/spells.txt` with sections `[filler]` (at least 160 uncommon/arcane lowercase ASCII words, 6–10 chars, e.g. `labyrinth`, `ethereal`, `obsidian`, `alchemy`, `chronicle`, `solstice`, `pendulum`, `chimera`, `phantasm`, `grimoire`, ...), `[fire]` (12 words), `[ice]` (12 words), `[earth]` (12 words — no duplicate of `obsidian`), and `[air]` (12 words). Every word must be `a-z` only with zero duplicates across the entire file.

- [ ] **Step 2: Write `src/duel.rs` skeleton & failing unit tests, register `mod duel;` in `src/main.rs`**

Add `mod duel;` at line 4 of `src/main.rs`. Create `src/duel.rs` with the public types/signatures above (stubbing `resolve_exchange`, `count_lit_elements`, `estimate_bot_lit_elements`, `SpellPool::generate_prompt` with `todo!()`) and `#[cfg(test)] mod tests` containing:
- `spell_pool_loads_valid_unique_words_and_generates_non_adjacent_prompt`: asserts `filler.len() >= 150`, each element `>= 12`, all words ASCII lowercase and globally unique; runs `generate_prompt` 50 times with `StdRng::seed_from_u64(7)` asserting `words.len() == 12`, `tags.len() == 4`, tags sorted ascending by `index`, all 4 elements present once, `tags[i+1].index - tags[i].index >= 2`, indices fall in `[1..=2]`, `[4..=5]`, `[7..=8]`, `[10..=10]`, and no duplicate words within a prompt.
- `spell_orbs_and_combat_matrix`:
  - `count_lit_elements`: completed exact match counts; `current_word` exact match at `completed_words.len()` (timeout frontier) counts; partial/misspelled word does not; unreached tag does not.
  - `estimate_bot_lit_elements`: full chars + `98.0%` yields 4; `93.0%` drops 1 (yields 3); `80.0%` drops 2 (yields 2); `0` chars + `50.0%` yields 0 (no underflow).
  - `resolve_exchange`:
    - `Weapon::from_opt(Some("katana")) == Katana`, `from_opt(Some("unknown")) == Sword`, `from_opt(None) == Sword`.
    - Sword win @ `95.0%` → `Slash`, `damage = 1`, `crit = false`, defender `hp = 4`.
    - Sword win @ `100.0%` → `Slash`, `damage = 2`, `crit = true`, defender `hp = 3`.
    - Staff win with `0`, `1`, `2`, `3`, `4` lit elements → `Beam`, damages `1, 1, 2, 2, 3`, `amplified == (len == 4)`.
    - Hammer consecutive wins: streak `0→1` (`1 dmg`), `1→2` (`2 dmg`), `2→3` (`3 dmg`), `3→3` (`3 dmg`), `Smash`, `crit = false` even at `100.0%`; losing resets `hammer_streak = 0`.
    - Katana uncharged win @ `100.0%` → `Slash`, `damage = 1`, `iai_armed = false`.
    - Katana losing @ `100.0%` (`wpm = 40`) against Sword crit, Staff 4/4 beam, Hammer streak 2, and Katana armed Iai → `Parry`, `parried = true`, `damage = 0`, `updated_defender_iai = true`, `updated_attacker_streak = 0`, `updated_attacker_iai = false`.
    - Katana losing @ `100.0%` with `wpm = 0` (AFK) → does **not** parry; takes full damage.
    - Katana armed (`iai_armed = true`) winning @ `100.0%` → `Iai`, `damage = 5`, defender `hp = 0`, `updated_attacker_iai = false`.
    - Katana armed winning @ `99.0%` → `Slash`, `damage = 1`, `updated_attacker_iai = false`.
    - Katana armed losing @ `100.0%` (`wpm = 50`) → `Parry`, `updated_defender_iai = true` (stays armed).
    - Katana armed losing @ `92.0%` → takes damage, `updated_defender_iai = false` (broken).
    - Exact draw (same `wpm` and `accuracy` within `0.04`) → `Clash`, `damage = 0`, both `iai_armed` and `hammer_streak` preserved; `0` vs `0` WPM also `Clash`.

- [ ] **Step 3: Run tests to verify failure**

Run: `cargo test duel::tests`
Expected: FAIL (panics with `not yet implemented`).

- [ ] **Step 4: Implement `src/duel.rs` and update `Dockerfile`**

Implement `SpellPool::load` (using `include_str!("../data/spells.txt")`, asserting section counts and global uniqueness via `HashSet`), `generate_prompt`, `count_lit_elements`, `estimate_bot_lit_elements`, and `resolve_exchange` matching Section 3 of the spec verbatim. Add `COPY data/spells.txt ./data/spells.txt` right after line 7 of `Dockerfile`.

- [ ] **Step 5: Run tests to verify pass and commit**

Run: `cargo test duel::tests`
Expected: `test result: ok. 2 passed; 0 failed` (zero warnings).

```bash
git add data/spells.txt src/duel.rs src/main.rs Dockerfile
git commit -m "feat(duel): add 5 HP constants, 4-weapon combat rules, and spell word pool"
```

---

### Task 2: Room Protocol, Staff Prompts & Private-Room Ready / Ping / Spectate (`src/rooms.rs`)

**Files:**
- Modify: `src/rooms.rs`
- Test: `src/rooms.rs` (`#[cfg(test)] mod tests`)

**Interfaces:**
- Consumes: `crate::duel::{AttackKind, DUEL_MAX_HP, Element, FighterState, SpellElementTag, SpellPool, Weapon, count_lit_elements, estimate_bot_lit_elements, resolve_exchange}`.
- Produces (WebSocket JSON contract over `/ws/rooms`):
  - `ClientMsg`: optional `weapon: Option<String>` on `JoinPublic`, `CreatePrivate`, `JoinPrivate`; plus `SetWeapon { weapon: String }`, `SetReady { ready: bool }`, `PingPlayer { target_id: String }`.
  - `ServerMsg::RoomState`: adds `spell_words: Option<Vec<String>>` and `spell_elements: Option<Vec<SpellElementTag>>` (`skip_serializing_if = "Option::is_none"`).
  - `RacerSummary`: adds `weapon: Weapon`, `iai_armed: bool`, `hammer_streak: u8`, `ready: bool`, `spectating: bool`.
  - `DuelFighterResult`: adds `weapon: Weapon`, `iai_armed: bool`, `hammer_streak: u8`.
  - `ServerMsg::DuelRoundResult`: adds `attack_kind: AttackKind`, `attacker_weapon: Option<Weapon>`, `defender_weapon: Option<Weapon>`, `parried: bool`, `amplified: bool`, `lit_elements: Vec<Element>`.
  - `ServerMsg::ReadyPing { target_id: String, from_name: String }`.

- [ ] **Step 1: Write/update tests in `src/rooms.rs`**

Update existing `duel_1v1_enforces_2p_cap_deals_1_and_2_crit_dmg_and_ends_on_ko` (lines 2030–2160) so `p2` sends `ClientMsg::SetReady { ready: true }` before `StartRace`, HP assertions use `DUEL_MAX_HP` (`5` → `3` → `2` → `0`), and `join_public`/`create_private`/`join_private` + `room.tick` match the new signatures (or pass `&hub.spell_pool`). Also update `private_room_supports_unlimited_players_host_transfer_bots_and_rematch` (lines 1895–1975) if needed (it already has bots/humans — make sure `ids[2..]` ready up or bots satisfy `>= 2` ready; actually it adds 3 bots, so `ready_count >= 2` already holds!).

Add 4 new integration tests in `src/rooms.rs`:
- `duel_weapon_selection_and_staff_spell_scoring`: `p1` sets `staff`, `p2` sets `katana` via `SetWeapon` (verified rejected during `Racing`); `p2` readies up; on start, `RoomState` contains 12 `spell_words` and 4 `spell_elements`; `p1` submits `spell_words` cleanly faster than `p2` (`90%` acc) → `DuelRoundResult` has `attack_kind: "beam"`, `amplified: true`, `damage: 3`, `p2.hp == 2`.
- `private_room_ready_ping_and_host_transfer`: `p1` creates private room (`ready == true`), `p2` and `p3` join (`ready == false`); non-host `PingPlayer` fails; host `PingPlayer` on `p2` succeeds and broadcasts `ready_ping` with `target_id == p2`; immediate second `PingPlayer` on `p2` fails with cooldown error; `p2` sends `SetReady { ready: true }` and ping on ready `p2` fails; `p1` leaves → `host_id` transfers to `p2`; then `p2` leaves → `host_id` transfers to unready `p3` and `p3.ready` becomes `true` automatically.
- `private_many_start_without_unready_spectates_and_excludes_from_rewards`: `p1` (host), `p2` (unready), `p3` (unready) → `StartRace` errors (`need at least 2 ready racers`); `p2` readies up → `StartRace` succeeds with `p3.spectating == true`; `p3`'s `Progress` and `Submit` are ignored; `p1` and `p2` submit during `Collecting` → race finalizes without waiting for `p3`; `standings` has length 2 (excludes `p3`), `p3`'s DB points remain `150`; `Rematch` sets `p3.spectating == false` and `p2.ready == false`, `p1.ready == true`.
- `duel_private_start_with_unready_spawns_temp_bot_and_cleans_up_on_rematch`: `p1` (host) + `p2` (unready) in private 1v1; `StartRace` succeeds, spawns 1 `temp_bot` (`racers.len() == 3`), `p2.spectating == true`; `p2` disconnects mid-duel via `leave_room` → duel stays in `countdown`/`racing` (NOT forfeited!); in a second room without `p2` leaving, host beats `temp_bot` to `Finished`, `standings` has 2 entries (excludes `p2`), `Rematch` removes `temp_bot` (`racers.len() == 2`), sets `p2.spectating == false`, `p2.ready == false`, and restores `hp = 5`.

- [ ] **Step 2: Run tests to verify failure**

Run: `cargo test rooms::tests`
Expected: FAIL (compile errors for missing fields/variants).

- [ ] **Step 3: Implement changes in `src/rooms.rs`**

Apply Section 5 and Section 6 of the spec cleanly:
- Replace local `const DUEL_MAX_HP: u8 = 10;` with `use crate::duel::{...};` and add `const PING_COOLDOWN_SECS: u64 = 5;`.
- Add `spell_pool: SpellPool` to `RoomHub` (loaded in `with_timings`), `spell_words: Vec<String>`, `spell_elements: Vec<SpellElementTag>`, `spell_max_chars: usize` to `RoomInner`, `lit_elements: Vec<Element>` to `SubmittedScore`, and `weapon`, `iai_armed`, `hammer_streak`, `ready`, `spectating`, `temp_bot`, `last_pinged_at` to `Racer`.
- Update `join_public`, `create_private`, `join_private` (and both `handle_socket` match blocks + `add_human_locked`) to accept `weapon: Option<&str>` (keep public test convenience or pass `weapon: Option<&str>` consistently to all 3) and initialize `ready = is_public || is_host`, `spectating = false`, `temp_bot = false`. In `join_private`, check 1v1 capacity with `inner.racers.iter().filter(|r| !r.temp_bot).count() >= DUEL_MAX_RACERS`.
- In `spawn_bot_locked(inner: &mut RoomInner, temp_bot: bool)`: assign `weapon: if inner.is_duel() { Weapon::random(&mut rng) } else { Weapon::Sword }`, `ready: true`, `spectating: false`, `temp_bot`.
- In `start_countdown_locked`: pass `spell_pool: &SpellPool`; reset `iai_armed = false` and `hammer_streak = 0` when `inner.round == 0`; when `inner.is_duel()` and any `!r.spectating` racer has `Weapon::Staff`, populate `spell_words`, `spell_elements`, `spell_max_chars`, else clear them.
- Add `racer_max_chars(inner, r) -> usize` helper returning `inner.spell_max_chars` if `r.weapon == Weapon::Staff && inner.spell_max_chars > 0` else `inner.max_chars`. Use it in `ClientMsg::Progress` and in `Phase::Racing` bot ticking/early-finish (and for Staff bots finishing early, attach `lit_elements` via `estimate_bot_lit_elements`).
- In `ClientMsg::SetWeapon`: allow only in `Phase::Waiting` and `inner.is_duel()`, update `r.weapon = Weapon::from_opt(Some(&weapon))`, broadcast `RoomState`.
- In `ClientMsg::SetReady`: allow only in `!inner.is_public`, `Phase::Waiting`, non-host human; update `r.ready = ready`, broadcast `RoomState`.
- In `ClientMsg::PingPlayer`: validate private host, `Phase::Waiting`, target is connected non-bot non-host with `!r.ready`, enforce `PING_COOLDOWN_SECS = 5` using `last_pinged_at`, broadcast `ServerMsg::ReadyPing { target_id, from_name }`.
- In `ClientMsg::StartRace`: require `inner.racers.len() >= 2`; count `ready_count`; in duel with `ready_count == 1`, call `spawn_bot_locked(&mut inner, true)`; in Many with `ready_count < 2`, return direct error `"need at least 2 ready racers (wait for players to ready up or add a bot)"`; set `r.spectating = !r.ready` for all racers; call `start_countdown_locked`.
- Filter `!r.spectating` in: `Progress`, `Submit` (also score Staff against `&inner.spell_words` and compute `lit_elements` via `count_lit_elements`), `Racing` `all_duel_finished_early` and `RaceTick`, `Collecting` `all_submitted`, `resolve_duel_round_locked` (delegating math to `duel::resolve_exchange` on the first 2 active fighters; note for Staff bots without submission, call `estimate_bot_lit_elements` using `r.chars as usize`), `finalize_race_locked`, and `finalize_duel_match_locked`.
- In `leave_room`: on host transfer, if `matches!(inner.phase, Phase::Waiting { .. })` set promoted host `ready = true`; capture `was_spectator` before the duel-forfeit branch and skip forfeiting when `was_spectator` (broadcasting `RoomState` instead); filter `!r.spectating` in the `Collecting` early-finalize check.
- In `ClientMsg::Rematch`: retain `r.connected || (r.is_bot && !r.temp_bot)`; reset `spectating = false`, `last_pinged_at = None`, `ready = r.is_bot || Some(r.id.as_str()) == inner.host_id.as_deref()`, `iai_armed = false`, `hammer_streak = 0`; clear `spell_words`/`spell_elements`/`spell_max_chars`.
- In `room_state_json`: include `spell_words`/`spell_elements` (`Some(...)` when non-empty during `Countdown | Racing | Collecting`, else `None`) and the 5 new `RacerSummary` fields.

- [ ] **Step 4: Run full Rust test suite and commit**

Run: `cargo test`
Expected: `test result: ok.` (all 36 tests passing, 0 failed, no new warnings).

```bash
git add src/rooms.rs
git commit -m "feat(rooms): wire 5 HP weapons, Staff spell prompts, and ready/ping/spectate"
```

---

### Task 3: Pixel-Art Weapons & 1v1 Duel Arena Animations (`weapons.js` & `duel-arena.js`)

**Files:**
- Create: `static/js/weapons.js`
- Modify: `static/js/duel-arena.js`
- Create: `tests/duel-weapons.test.mjs`

**Interfaces:**
- Consumes: `drawCat`, `getCat`, `poseFrameCount` from `./cat-sprites.js`.
- Produces (from `static/js/weapons.js`):
  - `export const WEAPONS = [{ id, label, summary }, ...]` (`sword`, `staff`, `katana`, `hammer` with exact spec copy from Section 4.1).
  - `export const ELEMENTS = { fire, ice, earth, air }` (each `{ id, label, code, color, core, bg }`, `code` = `'F'|'I'|'E'|'A'`).
  - `export function sanitizeWeapon(raw)` → `'sword' | 'staff' | 'katana' | 'hammer'`.
  - `export function drawWeapon(ctx, weaponId, { x, y, flipX, scale, angle, aura, element, animTime } = {})` (guard `if (angle && ctx.rotate) ctx.rotate(angle);`).
  - `export function renderWeaponPreview(canvas, weaponId)` (sets `canvas.width = 24; canvas.height = 24;` and paints centered weapon sprite).
- Produces (updated from `static/js/duel-arena.js`):
  - `export const PIXEL_FONT` (or validated via exported `hasPixelGlyphs(str)` / `drawDuelFrame`).
  - `drawDuelFrame(ctx, state)` handles `action.attackKind` in `'clash' | 'slash' | 'beam' | 'iai' | 'smash' | 'parry'`, `attackerWeapon`, `defenderWeapon`, `amplified`, `litElements`, `parried`, and `left.weapon`/`iai_armed`/`hammer_streak` (same for `right`).
  - `createDuelArena(canvas, hud)` accepts optional `leftStatusEl`, `rightStatusEl` in `hud`; `setState({ racers, youId, racing, round, maxChars, spellMaxChars })`; `syncHud` defaults `max_hp` to `5`, prefixes `▸ ` only when `l.id === youId`, adds `localChars` only when `l.id === youId`, divides progress by `spellMaxChars` when `f.weapon === 'staff' && spellMaxChars > 0`, sets `.low` pip threshold to `hp <= Math.max(1, Math.floor(maxHp * 0.4))`.

- [ ] **Step 1: Write failing tests in `tests/duel-weapons.test.mjs`**

Create `tests/duel-weapons.test.mjs` with a mock Canvas 2D context (`fillRect`, `save`, `restore`, `translate`, `scale`, `rotate`, `clearRect`, `drawImage`, `createImageData`, `putImageData`, tracking `fillCalls`) and tests:
- `WEAPONS, sanitizeWeapon, and renderWeaponPreview cover all 4 weapons`: asserts 4 IDs (`sword`, `staff`, `katana`, `hammer`), `sanitizeWeapon('bogus') === 'sword'`, `renderWeaponPreview` sets `24×24` and paints pixels for each weapon; `drawWeapon` handles `flipX`, `angle`, `aura: 'iai'`, `aura: 'heat2'`, `element: 'fire'`.
- `PIXEL_FONT covers every glyph used in duel floating combat text`: asserts every character in `'-012345!CRITKOLASHPYMBEGUDNWX '` exists in `PIXEL_FONT`.
- `drawDuelFrame renders all 4 weapons and all 6 attack_kind animations without throwing`: steps `t` across `[0.05, 0.25, 0.36, 0.55, 0.85, 1.2]` for `clash`, `slash` (normal & crit), `beam` (0 lit, 2 lit, 4 lit `amplified: true`), `iai`, `smash` (damage 1, 3), and `parry` (vs `sword` and vs `staff`), for both `attackerSide: 'left'` and `'right'`, plus `iai_armed: true` and `hammer_streak: 2`.
- `createDuelArena spectator HUD omits local arrow and uses spellMaxChars`: calls `setState` with 2 active fighters (`p1` Staff `chars: 50`, `p2` Sword `chars: 40`), `youId: 'p3'`, `maxChars: 80`, `spellMaxChars: 100`; asserts `leftNameEl.textContent === 'Host'` (no `▸ `), `leftHpEl.textContent === '5/5 HP'`, `leftProgEl.style.width === '50%'`, `rightProgEl.style.width === '50%'`; calls `triggerRoundResult` with `parry`, `iai`, `beam` (`amplified: true`), and `smash` (`damage: 2`) and asserts exact banner strings from Section 4.2 and updated `leftStatusEl`/`rightStatusEl` text (`IAI READY`, `×2`).

- [ ] **Step 2: Run test to verify failure**

Run: `node --test tests/duel-weapons.test.mjs`
Expected: FAIL (`ERR_MODULE_NOT_FOUND` for `weapons.js`).

- [ ] **Step 3: Implement `static/js/weapons.js` and update `static/js/duel-arena.js`**

- Create `static/js/weapons.js` with crisp `fillRect` pixel sprites for `sword`, `staff`, `katana`, and `hammer` (matching the spec's Section 4.1 metadata, element colors/codes, `iai` cyan-white glint aura, Hammer amber `heat1`/`heat2` glow, and Staff orb tint).
- Update `static/js/duel-arena.js`:
  - Export `PIXEL_FONT` and add `3x5` bitmaps for `3`, `4`, `5`, `P`, `Y`, `M`, `B`, `E`, `G`, `U`, `D`, `N`, `W`, `X`.
  - Add pixel effect helpers: `drawBeamEffect`, `drawIaiEffect`, `drawSmashShockwave`, `drawParryEffect`.
  - In `drawDuelFrame`, compute per-side weapon offsets/angles and call `drawWeapon` for each living fighter (`!lKo` / `!rKo`). Implement `slash`, `beam`, `iai`, `smash`, `parry` (branching attacker approach on `attackerWeapon === 'staff'` so Staff beams fire and get deflected at the defender's Katana), and `clash` matching Section 4.2 timings & labels (`PARRY!`, `IAI! -5`, `SURGE! -3`, `SMASH! -2`, etc.).
  - Update `createDuelArena` `syncHud`, `setState`, `triggerRoundResult`, `renderFrame` (spark bursts at `t >= 0.34` for melee / `0.28` for beam / `0.36` for parry / `0.44` for iai; note `renderFrame` skips `localChars` when `leftFighter?.id !== youId`). Update banner toggle `is-crit` for `crit || amplified || attackKind === 'iai' || attackKind === 'parry'`.

- [ ] **Step 4: Run JS tests & syntax checks and commit**

Run: `node --check static/js/weapons.js static/js/duel-arena.js && node --test tests/duel-weapons.test.mjs`
Expected: PASS (4/4).

```bash
git add static/js/weapons.js static/js/duel-arena.js tests/duel-weapons.test.mjs
git commit -m "feat(duel): add pixel-art weapons and slash/beam/iai/smash/parry arena animations"
```

---

### Task 4: Spell-Casting Word Highlights & 4-Orb Indicator Strip

**Files:**
- Modify: `static/js/typing-view.js`
- Modify: `static/js/app.js:85-115, 956-1029`
- Modify: `static/index.html:840-848`
- Modify: `static/styles.css` (near `.word-error` / `.quote-source-line`)
- Test: `tests/duel-weapons.test.mjs`

**Interfaces:**
- Consumes: `ELEMENTS` from `./weapons.js`.
- Produces:
  - `createTypingView({ ..., spellOrbStripEl })`:
    - `renderWords(wordList, spellElements = null)` — adds `.word-el.word-el-<element>` and `dataset.el = ELEMENTS[element].code` (or `setAttribute('data-el', code)`) to each tagged `<span class="word">` **without** adding any child element; renders/shows `spellOrbStripEl` when `spellElements?.length > 0`, else hides and clears it.
    - `syncSnapshot(snap, touchedIndices)` — updates `.is-lit` on the 4 orbs and the orb summary text (`${lit}/4 orbs · ${dmg} dmg`, where `dmg = lit >= 4 ? 3 : lit >= 2 ? 2 : 1`) whenever a spell round is active; an orb is lit iff `snap.typed[idx] === words[idx]` for `idx <= snap.activeIndex`.
    - `clearSpellOrbs()` — hides and clears `spellOrbStripEl` and resets internal tag state.
  - `typingHost.prepareBattleWords(words, dur, quoteSource = '', spellElements = null)` and `typingHost.clearBattleTyping()` (which also calls `view.clearSpellOrbs()`).

- [ ] **Step 1: Add failing `typing-view.js` spell-orb test to `tests/duel-weapons.test.mjs`**

Add `createTypingView tags elemental words without extra children and updates orb states on typing and backspace`: mounts 4 words `['alchemy', 'ember', 'solstice', 'glacier']` with `[{ index: 1, element: 'fire' }, { index: 3, element: 'ice' }]`; asserts `wordEls[1].children.length === 'ember'.length` (no extra child span!), `dataset.el === 'F'`, strip `hidden === false`; calls `syncSnapshot` with `typed: ['alchemy', 'embx', '']`, `activeIndex: 2` → 0 orbs lit (`0/4 orbs · 1 dmg`); calls `syncSnapshot` with `typed: ['alchemy', 'ember', 'solstice', 'glacier']`, `activeIndex: 3` (frontier exact match!) → 2 orbs lit (`2/4 orbs · 2 dmg`); calls `renderWords(['plain'])` → `spellOrbStripEl.hidden === true`.

- [ ] **Step 2: Run test to verify failure**

Run: `node --test tests/duel-weapons.test.mjs`
Expected: FAIL (new test fails because `spellOrbStripEl` is not wired yet).

- [ ] **Step 3: Implement `typing-view.js`, `app.js`, `index.html`, and `styles.css` changes**

- In `static/index.html` right above `#quote-source-line` (line 844), add `<div id="spell-orb-strip" class="spell-orb-strip" aria-live="polite" hidden></div>`.
- In `static/js/typing-view.js`: import `ELEMENTS` from `./weapons.js`; accept `spellOrbStripEl` in `els`; track `spellTagMap` (`Map<number, string>`) and `spellTags` (`Array`); update `renderWords(wordList, spellElements = null)` using `wEl.classList.add('word-el', \`word-el-\${el}\`)` and `wEl.dataset.el = ELEMENTS[el].code` (and `wEl.setAttribute('data-el', ELEMENTS[el].code)`) — **zero** extra child elements; add `updateSpellOrbs(typed, activeIndex)` called from `renderWords` (empty typed) and `syncSnapshot`; add and return `clearSpellOrbs()`.
- In `static/js/app.js`: pass `spellOrbStripEl: document.getElementById('spell-orb-strip')` to `createTypingView`; update `typingHost.prepareBattleWords(words, dur, quoteSource = '', spellElements = null)` to forward `spellElements` to `view.renderWords(words, spellElements)`; call `view.clearSpellOrbs()` inside `typingHost.clearBattleTyping()`.
- In `static/styles.css`: style `.word-el` (relative positioning, colored bottom border, tiny `::before` badge with `content: attr(data-el)` positioned cleanly above/leading without shifting `children` indices) and `.spell-orb-strip` / `.spell-orb` / `.spell-orb.is-lit` / `.spell-orb-summary`, with distinct accessible borders in `html.cb-mode`.

- [ ] **Step 4: Run JS tests & syntax checks and commit**

Run: `node --check static/js/typing-view.js static/js/app.js && node --test tests/duel-weapons.test.mjs`
Expected: PASS (5/5).

```bash
git add static/js/typing-view.js static/js/app.js static/index.html static/styles.css tests/duel-weapons.test.mjs
git commit -m "feat(duel): highlight elemental spell words and add live 4-orb strip"
```

---

### Task 5: Battle Lobby Weapon Picker, Ready / Ping / Spectate UI & `5 HP` Copy

**Files:**
- Modify: `static/index.html`
- Modify: `static/styles.css`
- Modify: `static/js/battle.js`
- Modify: `tests/battle-routing.test.mjs`

**Interfaces:**
- Consumes: `WEAPONS`, `sanitizeWeapon`, `renderWeaponPreview` from `./weapons.js`; `typingHost.prepareBattleWords(words, dur, quoteSource, spellElements)`; `typingHost.clearBattleTyping()`; Room WS contract from Task 2.
- Produces: Complete user-facing 1v1 weapon picker (entry + waiting), `5 HP` copy, private-room Ready toggle, host Ping button + alert banner, spectator view/banner, and standings `max_hp` rendering.

- [ ] **Step 1: Add failing tests to `tests/battle-routing.test.mjs`**

Add `rotate() {}` and `remove() {}` to `makeMockEl` (plus a tiny `click()` trigger helper and `setAttribute`/`classList` tracking for `selected`/`hidden`/`data-weapon-id`). Add 3 tests:
- `private room ready toggle and ready_ping banner show only for target and clear on ready`: enters private room as `p2` (host `p1`), receives `room_state` (`waiting`, `p2.ready: false`); asserts `btn-toggle-ready` is visible; emits `ready_ping` targeting `p1` → `battle-ping-banner.hidden === true`; emits `ready_ping` targeting `p2` → `battle-ping-banner.hidden === false` and contains `Host`; clicks `btn-ping-ready` → sends `{ type: 'set_ready', ready: true }`; receives `room_state` with `p2.ready: true` → `battle-ping-banner.hidden === true`.
- `spectator hides typing section, shows spectate banner, and does not submit on race_ending`: enters private room as `p2`, receives `room_state` (`countdown` then `racing`, `p2.spectating: true`, `p1` & `b3` active); asserts `prepareBattleWords` and `startBattleTyping` were NOT called, `battle-spectate-banner.hidden === false`, `duel-left-name` does not start with `▸ `; emits `race_ending` → asserts no `submit` message was sent on the socket.
- `Staff fighter in 1v1 duel loads spell_words and spell_elements instead of short quote words`: enters 1v1 as `p1` (`weapon: 'staff'`), receives `countdown` with `words: ['quote', 'one']`, `spell_words: ['alchemy', 'ember']`, `spell_elements: [{ index: 1, element: 'fire' }]`, `quote_source: 'Book'`; asserts `prepareBattleWords` received `['alchemy', 'ember']`, `''` (empty quote source), and `[{ index: 1, element: 'fire' }]`.

Also update the existing `index.html` assertion in `tests/battle-routing.test.mjs` to assert `index.html` contains no remaining `10 HP` or `10/10 HP` strings and includes `btn-toggle-ready`, `battle-ping-banner`, `battle-spectate-banner`, `entry-weapon-row`, `wait-weapon-row`.

- [ ] **Step 2: Run test to verify failure**

Run: `node --test tests/battle-routing.test.mjs`
Expected: FAIL (missing DOM IDs / behavior).

- [ ] **Step 3: Update `static/index.html`, `static/styles.css`, and `static/js/battle.js`**

- **`static/index.html`:**
  - Replace all `10 HP` / `10/10 HP` strings (lines 98, 223, 292, 300, 368, 455, 463) with `5 HP` / `5/5 HP` (and update line 300/368 short subtitle to mention 4 weapons).
  - Add `#entry-weapon-row` (with `#entry-weapon-grid`) inside `#battle-entry` right after `#duel-mode-card`.
  - Add `#battle-ping-banner` (`role="alert"`, `hidden`, with `#battle-ping-text`, `#btn-ping-ready`, `#btn-ping-dismiss`) at the top of `#battle-waiting` (right below `.waiting-header`).
  - Add `#wait-weapon-row` (with `#wait-weapon-grid`) inside `#battle-waiting` right below `.wait-cat-row`.
  - Add `#guest-ready-controls` (with `#btn-toggle-ready`) inside `#battle-waiting` right above `#host-controls`.
  - Add `#duel-left-status` and `#duel-right-status` (`class="duel-status"`) inside `.duel-fighter-left` and `.duel-fighter-right` right below `.duel-prog-track`.
  - Add `#battle-spectate-banner` (`hidden`, with text `"👁 Spectating — you'll rejoin the lobby when this match ends"` and `#btn-spectate-leave` `"exit room"`) inside `#battle-root` right below `#battle-race-wrap`.
- **`static/js/battle.js`:**
  - Import `WEAPONS`, `sanitizeWeapon`, `renderWeaponPreview` from `./weapons.js`; add `STORAGE_WEAPON = 'neko_battle_weapon'` to `loadProfile`/`saveProfile`.
  - Pass `leftStatusEl` & `rightStatusEl` into `createDuelArena`.
  - Add `buildWeaponCards(container)`, `selectWeapon(id)` (persists, syncs `[data-weapon-id]`, sends `{ type: 'set_weapon', weapon }` if `roomState?.phase === 'waiting' && roomState.race_style === 'duel'`), and toggle `#entry-weapon-row` in `syncStyleSelectionUI` and `#wait-weapon-row` in `renderWaitingRoom`.
  - Include `weapon: profile.weapon` in `join_public`, `create_private`, `join_private`, and `play_again` payloads.
  - Replace hardcoded `10 HP` in `styleLabel` (`'1V1 DUEL · 5 HP'`), `syncQuickButtonText` (`'quick 1v1 duel (5 HP)'`), and `renderResults` (`${s.hp}/${maxHp} HP` where `maxHp = roomState?.racers?.[0]?.max_hp || 5`).
  - Add `isLocalSpectating(state = roomState)` helper and `promptForLocal(state)` helper (returns `{ words: state.spell_words, quoteSource: '', spellElements: state.spell_elements }` when `state.race_style === 'duel'`, local racer has `weapon === 'staff'`, and `state.spell_words?.length > 0`, else `{ words: state.words, quoteSource: state.quote_source || '', spellElements: null }`). Include `me?.weapon` in `wordsKeyFor(state)`.
  - In `renderWaitingRoom`:
    - Hide `#battle-spectate-banner`.
    - In public rooms: hide `#guest-ready-controls` and `#battle-ping-banner`.
    - In private rooms: show `#guest-ready-controls` when `!isHost`, update `#btn-toggle-ready` (`✓ ready` / `ready up`, `aria-pressed`), hide `#battle-ping-banner` when `me?.ready`; compute `readyCount` and `unreadyCount`; update `startRaceBtn` disabled state and text per Section 5.3; update `roomStatusEl` to show ready counts.
    - On each roster card: in duel mode append `<em class="tag tag-weapon">${r.weapon}</em>`; in private mode for connected non-host humans append `<em class="tag tag-ready">ready</em>` or `<em class="tag tag-unready">not ready</em>`, and when `isHost && !r.ready && r.connected && !r.is_bot` append a `ping` button (respecting 5s `pingCooldownUntil` Map and scheduling a re-enable timeout, sending `{ type: 'ping_player', target_id: r.id }`).
  - Handle `case 'ready_ping':` in `handleServerMsg` (show `#battle-ping-banner` only when `msg.target_id === youId && roomState?.phase === 'waiting' && !roomState.racers.find(r => r.id === youId)?.ready`).
  - Wire `#btn-toggle-ready`, `#btn-ping-ready`, `#btn-ping-dismiss`, and `#btn-spectate-leave` (`leaveCurrentRoom`). Hide `#battle-ping-banner` in `showSubView` whenever `view !== 'waiting'` and hide `#battle-spectate-banner` whenever `view !== 'race'`; also clear both banners and `pingCooldownUntil` in `leaveCurrentRoom`, `exit`, and socket `close`.
  - In `syncActiveRaceTrackState`: filter `const activeRacers = state.racers.filter((r) => !r.spectating);` and pass `spellMaxChars: state.spell_words?.length ? wordsCharCount(state.spell_words) : 0` to `duelArena.setState`.
  - In `renderCountdown`, `renderRacing`, `renderDuelIntermission`: if `isLocalSpectating(state)`, call `typingHost.clearBattleTyping()`, show `#battle-spectate-banner`, skip `prepareBattleWords` / `startBattleTyping` / progress timer (still reset `duelArena` on round 1 or clear banner on later rounds when round key changes!). If not spectating, hide `#battle-spectate-banner` and pass `promptForLocal(state)` to `prepareBattleWords`.
  - In `submitFinalWords`: return early if `isLocalSpectating()`.
- **`static/styles.css`:**
  - Style `.weapon-picker-grid` (4-col desktop, 2-col `<= 560px`), `.weapon-card` (`.selected` highlight, matching `.style-card-compact`), `.weapon-preview-canvas` (`32×32` pixelated), `.duel-status` & `.duel-status-pill` (`.is-iai`, `.is-hammer`), `.tag-weapon`, `.tag-ready`, `.tag-unready`, `.btn-ping`, `.ping-banner`, `.guest-ready-controls`, and `.spectate-banner`, all using theme CSS variables so `html.cb-mode` adapts cleanly.

- [ ] **Step 4: Run full verification suite, rebuild & restart local server, and commit locally**

Run:
```bash
set -e
cargo test
cargo build
for f in static/js/*.js; do node --check "$f"; done
node --test tests/*.test.mjs
! grep -rnE '10 HP|10/10' static/
node -e "const css = require('fs').readFileSync('static/styles.css','utf8'); let d=0; for (const c of css) { if (c==='{') d++; else if (c==='}') d--; if (d<0) process.exit(1); } if (d!==0) process.exit(1); console.log('CSS OK');"
```
Expected: all Rust tests pass, `cargo build` succeeds, all JS files syntax-valid, all JS tests pass, zero leftover `10 HP` / `10/10` strings in `static/`, `CSS OK`.

Restart the local server daemon on port `3123` (`PORT=3123 ./target/debug/neko-type`) so the user can test immediately at `http://127.0.0.1:3123`.

Commit locally (**do not push**):
```bash
git add static/index.html static/styles.css static/js/battle.js tests/battle-routing.test.mjs
git commit -m "feat(battle): add weapon picker, ready/ping/spectate UI, and 5 HP duel copy"
```
