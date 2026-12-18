# Phase 11 — Book Weapon & Persistent Elemental Orbs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the 1v1 Staff weapon into **Book** with a floating pixel-art open spellbook sprite, a Defect-style 4-orb arc floating above the cat on `#duel-canvas`, persistent cross-round elemental orbs with distinct effects (Fire `+1 dmg`, Ice `shield`, Earth `+1 hp`, Air `+12% wpm`, 4/4 `3 dmg` Surge), missing-first prompt ordering, and a compact effect legend above the typing words.

**Architecture:** `src/duel.rs` owns pure combat resolution, canonical 4-bit orb mask helpers (`orb_mask: u8`, `shield: u8`), missing-first prompt sorting, Air tailwind in `pick_duel_winner`, and symmetric `fighters: [FighterOutcome; 2]` updates. `src/rooms.rs` persists `orb_mask`/`shield` on `Racer`, serializes `orbs: Vec<Element>`, `shield`, `healed`, and `shield_blocked`, feeds active Book owned-orb counts into `SpellPool::generate_prompt`, writes back both fighters unconditionally (including on Clash), and resets on round 1 / `Rematch`. On the client, `weapons.js` supplies the `Book` label/alias, `ELEMENT_ORDER`, `effect` labels, and `fillRect`-only open-book sprite; `duel-arena.js` renders the floating 4-orb arc, Ice barrier, `BLOCKED!`/`+1` popups, and `SHIELD`/`SURGE READY` pills; `typing-view.js`, `app.js`, and `battle.js` wire banked and live-typed orbs into both `#spell-orb-strip` and `duelArena.setLocalOrbs`.

**Tech Stack:** Rust (`axum 0.8`, `tokio`, `serde`, `rand`), zero-build vanilla ES modules, HTML5 Canvas 2D (`fillRect`-only pixel art), Node built-in test runner (`node --test`).

**Spec:** [2026-12-18-neko-type-phase11-book-weapon-orbs-design.md](../specs/2026-12-18-neko-type-phase11-book-weapon-orbs-design.md)

## Global Constraints

- Internal weapon ID stays `'staff'` (`Weapon::Staff`); display label is `'Book'`; `'book'` (case-insensitive) maps to `'staff'` / `Weapon::Staff` as an alias.
- Keep `DUEL_MAX_HP = 5`, `DUEL_ROUND_SECS = 10`, and `SPELL_WORD_COUNT = 12` (8 common + 4 non-adjacent hard words from `data/spells.txt` at slots `[1..=2, 4..=5, 7..=8, 10]`).
- Exact final word match (`typed == target`, backspace allowed) via `count_lit_elements` defines an accurate elemental word.
- Do not change Sword, Katana, or Hammer combat rules, DB schema, `ClientMsg::Progress`, `ServerMsg::RaceTick`, or crate/JS dependencies.
- All canvas drawing in `weapons.js` and `duel-arena.js` must be `fillRect`-only (no `arc`, `stroke`, or `beginPath`) so mock canvas tests and pixel-art style stay intact.
- Preserve unrelated unstaged working-tree edits (`src/catalog.rs`, `src/db.rs`, `static/js/cats.js`, `gacha.js`, `house.js`, `leaderboard.js`, `static/styles.css` lines 4265+, `tests/events-ui.test.mjs`); stage only this plan's files/hunks (for `static/styles.css`, stage only the new duel-pill hunk without modifying or staging lines 4265+).
- Keep all commits local-only; do not `git push` or deploy.

## Review Focus

1. **Air tailwind at `0 WPM` and against Katana parry threshold:** A Book fighter holding Air with `wpm == 0` must have `effective_wpm == 0` (never beating a `1–5 WPM` opponent via the `+6` min); a `90 WPM` Book with Air (`100` effective) must still allow a `45 WPM` Katana (`≥50%` of real `90`) to parry. *(Pinned in Task 1 `src/duel.rs`.)*
2. **Earth heal on lethal hit and repeat Ice/Earth before 4/4 Surge:** Knocking a Book fighter to `0 HP` in the same round they light Earth must NOT revive them to `1 HP`; re-typing an already-held Earth or Ice orb on a later round before Surge must NOT heal or restore shield; Ice while `shield == 1` must clamp to `1`. *(Pinned in Task 1 `src/duel.rs`.)*
3. **Clash persistence and QTE agreement with Air tailwind:** A Clash (including one created by Air boosting Book to tie) must still persist new `orbs`, `shield`, and Earth `hp` on both racers; when Air flips a narrow Book loss into a win against a `100%` Katana, `Phase::DuelParryQte` must trigger (and pass the merged orb list in `lit_elements`). *(Pinned in Task 1 `src/rooms.rs`.)*
4. **Shield-blocked `0 dmg` hits, `Smash` banner text, Katana parry on 4/4 vs `<4`, and spectator isolation:** A `1 dmg` hit blocked to `0` must keep its real `attack_kind` (not `clash`), render `BLOCKED!` instead of `-0`, increment `rounds_won`, and a shield-blocked `Smash` must render `SMASH! <name> deals <dmg> dmg` (never `SMASH ×0!`). Katana parry clears 4/4 Surge (`orb_mask = 0`) while keeping `<4` orbs. Spectator view must NOT merge `localOrbs` onto a non-local fighter's arc. *(Pinned in Task 1 `src/duel.rs`/`src/rooms.rs`, Task 3 `tests/duel-weapons.test.mjs`.)*
5. **Backspace on newly typed orb vs banked orb, plus stale `localOrbs` cleanup:** Backspacing a newly typed elemental word removes it from `getLitSpellElements()` and the live arc preview while leaving already-banked orbs lit; `setState({ racing: false })`, `triggerRoundResult`, and `reset()` clear `localOrbs`; unknown/duplicate entries in `orbs` or `localOrbs` are ignored/deduplicated. *(Pinned in Task 3 & Task 4 `tests/duel-weapons.test.mjs`.)*

## File Structure

- `src/duel.rs` — Canonical element constants/mask helpers, `"book"` alias, missing-first `SpellPool::generate_prompt`, `FighterOutcome`, `effective_wpm`, Approach A `resolve_exchange`, and unit tests.
- `src/rooms.rs` — `Racer.{orb_mask, shield}`, `RacerSummary`/`DuelFighterResult`/`DuelRoundResult` wire fields, `owned_counts` prompt input, merged QTE `lit_elements`, unconditional 2-fighter write-back, round-1/`Rematch` resets, and multi-round integration test.
- `static/js/weapons.js` — `Book` label & summary, `'book'` → `'staff'` alias, `ELEMENT_ORDER`, `ELEMENTS[*].effect`, `fillRect`-only floating open-book sprite (with `surge` aura), preview anchor.
- `static/index.html` — Update 1v1 hub card subtitle to `Sword, Book, Katana & Hammer`.
- `static/js/duel-arena.js` — `PIXEL_FONT` `'F'`/`'+'`, `weaponAuraFor` `'surge'`, `drawOrbArc`, Ice shield barrier & shatter sparks, `BLOCKED!` text, `healPopups` (`+1`), `SHIELD`/`SURGE READY` pills, updated banner & `syncHud` key, `setLocalOrbs`.
- `static/styles.css` — `.duel-status-pill.is-shield` and `.duel-status-pill.is-surge` styles (adjacent to line 560).
- `static/js/typing-view.js` — `renderWords(wordList, spellElements, bankedOrbs)`, canonical `F/I/E/A` `#spell-orb-strip` chips with effect labels, `.is-banked`/`.is-lit`, updated summary, `getLitSpellElements()`.
- `static/js/app.js` — Forward `bankedOrbs` in `prepareBattleWords`; attach `litOrbs: view.getLitSpellElements()` to `battleCallbacks.onProgress`.
- `static/js/battle.js` — Return `bankedOrbs` from `promptForLocal`, pass to `prepareBattleWords`, clear `duelArena.setLocalOrbs([])` on prompt load, forward `litOrbs` on `onProgress`.
- `tests/duel-weapons.test.mjs`, `tests/battle-routing.test.mjs` — Frontend unit & controller tests.

---

### Task 1: Rust Duel Engine & Room Persistence

**Files:**
- Modify: `src/duel.rs:7-62`, `src/duel.rs:132-179`, `src/duel.rs:238-392`, `src/duel.rs:399-657`
- Modify: `src/rooms.rs:15-19`, `src/rooms.rs:130-140`, `src/rooms.rs:283-322`, `src/rooms.rs:385-401`, `src/rooms.rs:498-510`, `src/rooms.rs:554-588`, `src/rooms.rs:666-674`, `src/rooms.rs:874-942`, `src/rooms.rs:1006-1083`, `src/rooms.rs:2206-2216`, `src/rooms.rs:2422-2430`, `src/rooms.rs:2949-3020`

**Interfaces:**
- Produces (Rust):
  - `pub const CANONICAL_ELEMENTS: [Element; 4]` (`[Fire, Ice, Earth, Air]`), `ALL_ORBS_MASK: u8` (`0b1111`), `AIR_WPM_BONUS_PCT: u32` (`12`), `AIR_WPM_BONUS_MIN: u32` (`6`)
  - `Element::bit(self) -> u8` (`1, 2, 4, 8`), `Element::slot(self) -> usize` (`0..=3`)
  - `elements_to_mask(&[Element]) -> u8`, `mask_to_elements(u8) -> Vec<Element>`
  - `SpellPool::generate_prompt(&self, common_words: &[&str], owned_counts: [u8; 4], rng: &mut R) -> (Vec<String>, Vec<SpellElementTag>)`
  - `FighterState` gains `pub orb_mask: u8`, `pub shield: u8`
  - `FighterOutcome { pub hp: u8, pub iai_armed: bool, pub hammer_streak: u8, pub orb_mask: u8, pub shield: u8, pub healed: bool }`
  - `ExchangeOutcome` replaces `updated_attacker_*`/`updated_defender_*` with `pub fighters: [FighterOutcome; 2]` and adds `pub shield_blocked: bool`
  - `effective_wpm(&FighterState) -> u32`
- Produces (JSON wire, consumed by Tasks 3–4):
  - `RacerSummary`: adds `orbs: ["fire"|"ice"|"earth"|"air", ...]`, `shield: 0|1`
  - `DuelFighterResult`: adds `orbs`, `shield`, optional `healed: true`
  - `ServerMsg::DuelRoundResult`: adds optional `shield_blocked: true`; `lit_elements` is the Book attacker's merged orb list (`0..=4`) powering the attack
  - `ServerMsg::DuelParryQte`: `lit_elements` is the Book attacker's merged orb list

- [ ] **Step 1: Write failing tests in `src/duel.rs` and `src/rooms.rs`**

In `src/duel.rs`:
- Update `fighter(...)` to include `orb_mask: 0, shield: 0`, update existing `generate_prompt` test calls to pass `[0; 4]`, and update `spell_orbs_and_combat_matrix` assertions from `updated_attacker_*`/`updated_defender_*` to `fighters[wi]`/`fighters[li]` plus the new `Weapon::from_opt(Some("Book")) == Weapon::Staff` check and Book matrix (0 orbs → `1 dmg`; Fire → `2 dmg`; Ice/Earth/Air without Fire → `1 dmg`; 4/4 → `3 dmg`, `amplified == true`, `fighters[0].orb_mask == 0`, `lit_elements.len() == 4`).
- Add `spell_prompt_orders_missing_elements_first` testing `owned_counts = [1, 0, 1, 0]` (first two tags are `{Ice, Earth}` in any order, last two are `{Fire, Air}`) and `[2, 1, 0, 1]` (tag 0 is `Earth`, tag 3 is `Fire`) across 16 seeds while asserting non-adjacent slots.
- Add `book_elements_effects_and_edge_cases` testing:
  - Fire `+1 dmg` while held (`orb_mask = Fire.bit()`) persists until Surge; losing preserves orbs.
  - Ice on first channel sets `shield = 1` before damage: blocks Sword `1 → 0` (`shield_blocked == true`, `attack_kind == Slash`, `hp == 5`, `shield == 0`), blocks Sword crit `2 → 1` (`hp == 4`), blocks Iai `5 → 4` (`hp == 1`), does NOT stack past `1` when already `shield == 1`, and re-typing already-held Ice with `shield == 0` does NOT grant a second shield.
  - Earth on first channel heals `+1` after damage when `0 < hp < 5` (on win, loss, and Clash, `healed == true`), does NOT heal above `5` (`healed == false`), does NOT revive when hit drops `hp` to `0` (`healed == false`, `hp == 0`), and re-typing already-held Earth does NOT heal again.
  - Air adds `max(6, floor(wpm * 12 / 100))` when `wpm > 0` (`40 → 46`, `90 → 100`), returns `0` when `wpm == 0` (losing to Sword `1 WPM`), and leaves `can_attempt_parry` checking raw `atk.wpm` (`90 WPM` Book w/ Air vs `45 WPM` Katana `100%` → `true`).
  - 4/4 Surge stays armed (`ALL_ORBS_MASK`) on loss and Clash; Katana parry clears 4/4 Surge (`orb_mask == 0`) while keeping `<4` orbs (`Fire | Ice` stays `Fire | Ice`).
  - Clash preserves newly lit `orb_mask`, `shield`, and Earth `hp`.

In `src/rooms.rs`:
- Add `book_orbs_persist_order_missing_trigger_air_qte_and_reset_on_rematch` covering:
  - Round 1: Book (`SetWeapon("book")`, 100% alias check) vs Katana; Book hits first 2 elemental words (or seed `spell_words`/`spell_elements` cleanly in test after countdown), loses WPM (`rounds_won == 0`), keeps those 2 orbs in `DuelRoundResult.fighters[0].orbs` and `RoomState` for Round 2.
  - Round 2 prompt puts the 2 missing elements in the first 2 `spell_elements` slots; Book with `Ice` blocks `1 dmg` (`shield_blocked: true`, `damage: 0`, attacker `rounds_won` incremented); Earth heals `+1` (`healed: true`).
  - Air-boosted Book (`60 WPM` + Air `= 67`) vs `65 WPM` Katana (`100%`, `clean_chars`) enters `Phase::DuelParryQte` with merged `lit_elements` in the QTE payload.
  - Clash with Air (`60 + 7 = 67` vs `67`) writes back Book's newly lit `orb_mask`, `shield`, and `hp`.
  - After KO + `Rematch`, both `orb_mask` and `shield` are `0` (`orbs: []`, `shield: 0`).

- [ ] **Step 2: Run targeted Rust tests to verify RED**

Run: `cargo test -- spell_prompt_orders_missing book_elements_effects book_orbs_persist`
Expected: FAIL to compile (`orb_mask` field missing / `generate_prompt` argument mismatch / `fighters` field missing).

- [ ] **Step 3: Implement Task 1 in `src/duel.rs` and `src/rooms.rs`**

In `src/duel.rs`:
- Add constants `CANONICAL_ELEMENTS`, `ALL_ORBS_MASK`, `AIR_WPM_BONUS_PCT`, `AIR_WPM_BONUS_MIN`, `Element::{bit, slot}`, `elements_to_mask`, `mask_to_elements`, and `"book"` alias in `Weapon::from_opt`.
- Update `SpellPool::generate_prompt` to take `owned_counts: [u8; 4]` and run `elements.shuffle(rng); elements.sort_by_key(|el| owned_counts[el.slot()]);`.
- Add `orb_mask: u8` and `shield: u8` to `FighterState`, add `FighterOutcome`, update `ExchangeOutcome` (`fighters: [FighterOutcome; 2]`, `shield_blocked: bool`), implement `merged_orbs` and `effective_wpm`, update `pick_duel_winner` to compare `effective_wpm`, and implement the 5-step resolution order from Spec §2.4 in `resolve_exchange`.

In `src/rooms.rs`:
- Import `elements_to_mask`, `mask_to_elements`, `CANONICAL_ELEMENTS` from `crate::duel`.
- Add `orb_mask: u8` and `shield: u8` to `Racer` (init/reset to `0` at all 5 sites: lines ~557, ~669, ~2210, ~2425, and struct def ~135).
- Add `orbs: Vec<Element>` and `shield: u8` to `RacerSummary` and `DuelFighterResult`, `#[serde(skip_serializing_if = "std::ops::Not::not")] pub healed: bool` to `DuelFighterResult`, and `#[serde(skip_serializing_if = "std::ops::Not::not")] shield_blocked: bool` to `ServerMsg::DuelRoundResult`.
- In `start_countdown_locked`, compute `owned_counts: [u8; 4]` across active `!spectating && weapon == Weapon::Staff` racers and pass it to `spell_pool.generate_prompt`.
- In the duel evaluation function, populate `FighterState.{orb_mask, shield}`; for `ServerMsg::DuelParryQte`, pass merged orbs `mask_to_elements(atk.orb_mask | elements_to_mask(&atk.lit_elements))` when `attacker_weapon == Weapon::Staff`.
- In `finish_duel_round_locked`, record `shield_blocked = out.shield_blocked`, store `healed = [out.fighters[0].healed, out.fighters[1].healed]`, write back `hp`, `iai_armed`, `hammer_streak`, `orb_mask`, and `shield` for both `0..2` unconditionally (outside `if let Some((wi, li))`), and keep `rounds_won += 1` / `total_damage += u32::from(out.damage)` when `!out.parried`.

- [ ] **Step 4: Run targeted Rust tests to verify GREEN**

Run: `cargo test -- duel:: rooms::`
Expected: PASS, 0 failures, 0 warnings in `src/duel.rs` and `src/rooms.rs`.

- [ ] **Step 5: Commit Task 1**

```bash
git add src/duel.rs src/rooms.rs
git commit -m "feat(duel): implement Book persistent elemental orbs and combat rules"
```

---

### Task 2: Book Weapon Metadata, Alias, Sprite & Hub Copy

**Files:**
- Modify: `static/js/weapons.js:1-25`, `static/js/weapons.js:70-92`, `static/js/weapons.js:156-158`
- Modify: `static/index.html:358`
- Test: `tests/duel-weapons.test.mjs:96-125`, `tests/duel-weapons.test.mjs:367-378`

**Interfaces:**
- Produces (JS):
  - `ELEMENT_ORDER = ['fire', 'ice', 'earth', 'air']` exported from `static/js/weapons.js`
  - `ELEMENTS[id].effect` (`'+1 dmg'`, `'shield'`, `'+1 hp'`, `'+12% wpm'`)
  - `WEAPONS` entry `id: 'staff'` with `label: 'Book'`, `summary: 'F:+1 dmg · I:shield · E:+1 hp · A:+12% wpm · 4/4:3 dmg'`
  - `sanitizeWeapon('book') === 'staff'` (case-insensitive)
  - `drawWeapon(ctx, 'staff', { x, y, flipX, scale, angle, aura, element, animTime })` accepts `aura: 'surge'` and draws `fillRect`-only open spellbook

- [ ] **Step 1: Write failing assertions in `tests/duel-weapons.test.mjs`**

Update lines ~99–118 and ~370 in `tests/duel-weapons.test.mjs` to assert:
- `ELEMENT_ORDER` equals `['fire', 'ice', 'earth', 'air']` and `ELEMENTS.fire.effect === '+1 dmg'`, `ice === 'shield'`, `earth === '+1 hp'`, `air === '+12% wpm'`.
- `WEAPONS.find((w) => w.id === 'staff')` has `label: 'Book'` and `summary: 'F:+1 dmg · I:shield · E:+1 hp · A:+12% wpm · 4/4:3 dmg'`.
- `sanitizeWeapon('book') === 'staff'` and `sanitizeWeapon('BOOK') === 'staff'`.
- `weaponLabel('staff') === 'Book'` and `weaponLabel('book') === 'Book'`.
- `drawWeapon(cv, 'staff', { x: 10, y: 10, aura: 'surge', animTime: 0.4 })` records distinct `fillRect` draw signatures from `aura: null`, and includes the violet book cover color `#4c2a85` and cream page `#fff6e5` (not only wooden staff shaft `#85522d`).
- `static/index.html` contains `Sword, Book, Katana &amp; Hammer` (and no `Sword, Staff, Katana`).

- [ ] **Step 2: Run JS weapon tests to verify RED**

Run: `node --test tests/duel-weapons.test.mjs`
Expected: FAIL (`Staff` !== `Book`, `sanitizeWeapon('book')` === `'sword'`, `ELEMENT_ORDER` undefined).

- [ ] **Step 3: Implement Task 2 in `static/js/weapons.js` and `static/index.html`**

- Update `WEAPONS`, export `ELEMENT_ORDER`, add `effect` on each `ELEMENTS` entry, map `'book'` → `'staff'` in `sanitizeWeapon`.
- Replace `id === 'staff'` sprite in `drawWeapon` with the `fillRect`-only floating open spellbook (Spec §3.1: `#4c2a85`/`#2a164d` cover, `#e6b036`/`#ffe48f` gold trim/spine, `#fff6e5`/`#dfd2ba` open pages, subtle ink pixels, pulsing glowing rune tinted by `element` or `#a86bff`, and pulsing golden-white pixel sparkle pixels when `aura === 'surge'`).
- Set `renderWeaponPreview` anchor for `id === 'staff'` to `{ x: 12, y: 15 }`.
- Update `static/index.html:358` from `Staff` to `Book`.

- [ ] **Step 4: Run JS syntax check and weapon tests to verify GREEN**

Run: `node --check static/js/weapons.js && node --test tests/duel-weapons.test.mjs`
Expected: PASS (0 failures).

- [ ] **Step 5: Commit Task 2**

```bash
git add static/js/weapons.js static/index.html tests/duel-weapons.test.mjs
git commit -m "feat(weapons): replace Staff label and sprite with floating pixel-art Book"
```

---

### Task 3: Duel Canvas Orb Arc, Ice Shield, Earth Heal FX & HUD

**Files:**
- Modify: `static/js/duel-arena.js:1-46`, `static/js/duel-arena.js:310-345`, `static/js/duel-arena.js:465-675`, `static/js/duel-arena.js:780-868`, `static/js/duel-arena.js:974-1063`, `static/js/duel-arena.js:1112-1331`
- Modify: `static/styles.css:558-562` (stage only this hunk!)
- Test: `tests/duel-weapons.test.mjs`

**Interfaces:**
- Consumes: `ELEMENT_ORDER`, `ELEMENTS`, `drawWeapon`, `sanitizeWeapon`, `weaponLabel` from `static/js/weapons.js`; wire fields `orbs`, `shield`, `healed`, `shield_blocked` from Task 1.
- Produces (JS):
  - `drawDuelFrame(ctx, { ..., leftLiveOrbs = [], healPopups = [] })` (optional fields, backwards-compatible)
  - `createDuelArena(...).setLocalOrbs(orbs)` (normalizes to deduplicated array of valid element ids in `ELEMENTS`)

- [ ] **Step 1: Write failing tests in `tests/duel-weapons.test.mjs`**

Add tests in `tests/duel-weapons.test.mjs` verifying:
- `drawDuelFrame` draws distinct `fillRect` signatures for a Book cat with `orbs: []` (4 dim unlit rings) vs `orbs: ['fire', 'ice']` (includes `ELEMENTS.fire.color` and `ELEMENTS.ice.color`) vs `leftLiveOrbs: ['earth']` (includes `ELEMENTS.earth.color`), ignores unknown/duplicate element ids, and does not leak `leftLiveOrbs` when `right` is a Sword cat or when `racing: false` / spectator in `createDuelArena`.
- `drawDuelFrame` draws cyan Ice shield (`#2cb8ff` / `#7cf7ff`) when `left.shield === 1` (and not when `0`), skips `BLOCKED!` miss by rendering `BLOCKED!` (distinct cyan `fillRect` glyphs via `drawPixelText`) when `action.shieldBlocked && action.damage === 0` across `slash` and `beam` without throwing, and draws `healPopups` (`+1` in `#6ad476`).
- `createDuelArena`:
  - `renderStatusHtml` includes `SHIELD` when `shield: 1`, `SURGE READY` when `orbs.length === 4`, and `Book` label; `syncHud` updates when only `orbs` or `shield` changes.
  - `setLocalOrbs(['fire'])` keeps banked `['ice']` lit, drops `'fire'` on `setLocalOrbs([])`, and clears on `triggerRoundResult`, `setState({ racing: false })`, and `reset()`.
  - `triggerRoundResult` with `attack_kind: 'slash', damage: 0, shield_blocked: true` and `fighters: [..., { name: 'Mage', healed: true, ... }]` keeps the slash hit banner (NOT `CLASH!`), appends ` · SHIELD` and ` · Mage +1 HP`; with `attack_kind: 'smash', damage: 0, shield_blocked: true` renders `SMASH! Bot deals 0 dmg · SHIELD` (not `SMASH ×0!`); with `attack_kind: 'clash'` and `healed: true` appends ` · Mage +1 HP`.
  - Verify `static/styles.css` defines `.duel-status-pill.is-shield` and `.duel-status-pill.is-surge`.

- [ ] **Step 2: Run JS weapon tests to verify RED**

Run: `node --test tests/duel-weapons.test.mjs`
Expected: FAIL (`setLocalOrbs is not a function` / missing `SHIELD` pill / banner mismatch).

- [ ] **Step 3: Implement Task 3 in `static/js/duel-arena.js` and `static/styles.css`**

In `static/js/duel-arena.js`:
- Import `ELEMENT_ORDER` from `./weapons.js`.
- Add `3×5` bitmaps for `'F'` (`['111', '1..', '11.', '1..', '1..']`) and `'+'` (`['...', '.1.', '111', '.1.', '...']`) to `PIXEL_FONT`.
- Update `weaponAuraFor(fighter)` to return `'surge'` when `sanitizeWeapon(fighter.weapon) === 'staff' && (fighter.orbs?.length || 0) >= 4`.
- Add `normalizeOrbs(list)` helper (returns deduplicated valid element ids from `ELEMENTS`).
- Add `drawOrbArc(ctx, cx, cy, bankedOrbs, liveOrbs, animTime)` and `drawIceShield(ctx, x, y, animTime)` (`fillRect`-only, matching Spec §3.2 coordinates and colors), called inside `drawLeft` and `drawRight` when `!ko` (`leftLiveOrbs` passed only to `drawLeft`).
- Add `blocked = Boolean(action.shieldBlocked && action.damage === 0)` handling across `beam`, `iai`, `smash`, and `slash` hit branches in `drawDuelFrame` (skip defender `blink` flash when `blocked`; show `BLOCKED!` in `#7cf7ff` instead of `-0`). For `smash` when `action.shieldBlocked && action.damage > 0`, show `SMASH! -${action.damage}` instead of `SMASH X${power}`.
- Render `healPopups` (`+1` in `#6ad476` drifting upward from `(catBaseX + 16, STAGE_Y - 18 - p * 14)`).
- In `createDuelArena`, track `localOrbs = []` and `healPopups = []`, persist normalized `orbs` and `shield` on `leftFighter`/`rightFighter` in `setState` and `triggerRoundResult`, include `orbs.join(',')` and `shield` in `syncHud`'s `lastHudKey`, render `SHIELD` and `SURGE READY` pills in `renderStatusHtml`, spawn cyan sparks on `shieldBlocked` burst and green sparks + `healPopups` entries on `f.healed`, update banner formatting per Spec §3.2, pass `leftLiveOrbs: racing && lIsYou ? localOrbs : []` and `healPopups` into `drawDuelFrame`, clear `localOrbs` when `!racing` / in `triggerRoundResult` / in `reset()` (and clear `healPopups` in `reset()`), and expose `setLocalOrbs`.

In `static/styles.css`:
- Add `.duel-status-pill.is-shield` (`background: #5ccbff;`) and `.duel-status-pill.is-surge` (`background: linear-gradient(90deg, #ff7a5c, #ffd15c, #6ad476, #5ccbff);`) right after `.duel-status-pill.is-hammer` (line 560).

- [ ] **Step 4: Run JS syntax check and weapon tests to verify GREEN**

Run: `node --check static/js/duel-arena.js && node --test tests/duel-weapons.test.mjs`
Expected: PASS (0 failures).

- [ ] **Step 5: Commit Task 3 (staging ONLY our CSS hunk)**

Build the clean patched `static/styles.css` blob from `HEAD:static/styles.css` + only our 8-line hunk near line 560 and stage it via `git hash-object` + `git update-index --cacheinfo` (without touching the unrelated lines 4265+ in the working tree), then verify `git diff --cached --stat` shows only `static/js/duel-arena.js`, `static/styles.css` (`~8 insertions`), and `tests/duel-weapons.test.mjs`, and commit:
```bash
git commit -m "feat(duel-arena): render floating elemental orb arc, ice shield, and heal FX"
```

---

### Task 4: Compact Effect Legend & Live/Banked Orb Wiring

**Files:**
- Modify: `static/js/typing-view.js:1-20`, `static/js/typing-view.js:99-182`, `static/js/typing-view.js:390-403`
- Modify: `static/js/app.js:945-952`, `static/js/app.js:1078-1097`, `static/js/app.js:1408-1415`
- Modify: `static/js/battle.js:212-226`, `static/js/battle.js:805-816`, `static/js/battle.js:856-866`
- Test: `tests/duel-weapons.test.mjs:289-360`, `tests/battle-routing.test.mjs:302-350`

**Interfaces:**
- Consumes: `ELEMENT_ORDER`, `ELEMENTS` from `static/js/weapons.js` (Task 2); `duelArena.setLocalOrbs(orbs)` from `static/js/duel-arena.js` (Task 3).
- Produces (JS):
  - `view.renderWords(wordList, spellElements = null, bankedOrbs = null)`
  - `view.getLitSpellElements() -> string[]`
  - `typingHost.prepareBattleWords(words, dur, quoteSource = '', spellElements = null, bankedOrbs = null)`
  - `battleCallbacks.onProgress({ trackChars, liveWpm, remainingSecs, litOrbs })`

- [ ] **Step 1: Write failing tests in `tests/duel-weapons.test.mjs` and `tests/battle-routing.test.mjs`**

In `tests/duel-weapons.test.mjs`:
- Update `createTypingView` test (lines 289–360) to verify:
  - 4 chips render in canonical order `['F +1 dmg', 'I shield', 'E +1 hp', 'A +12% wpm']` even when `spellElements` only lists a subset or is in shuffled order.
  - Passing `bankedOrbs = ['air', 'unknown']` lights `A` immediately with `.is-banked` and `.is-lit`, summary `'1/4 · 1 dmg'`, and `getLitSpellElements()` returns `[]`.
  - Typing `ember` and `glacier` lights `F` and `I` (3/4 total with `F` → `'3/4 · 2 dmg'`), `getLitSpellElements()` returns `['fire', 'ice']`.
  - Backspacing `ember` to `embe` removes `fire` from `getLitSpellElements()` (`['ice']`), drops summary to `'2/4 · 1 dmg'`, while banked `A` stays `.is-lit` and `.is-banked`.
  - Reaching 4/4 (e.g., `bankedOrbs = ['earth', 'air']` + typing `fire` and `ice`) sets summary `'4/4 SURGE READY!'`.
  - `renderWords(['plain'])` hides `#spell-orb-strip` and resets `getLitSpellElements()` to `[]`.

In `tests/battle-routing.test.mjs`:
- Update the `Staff fighter in 1v1 duel` test (lines 302–349) to include `orbs: ['earth', 'air']` on `p1`, assert `calls[0][4]` equals `['earth', 'air']`, transition to `racing`, capture the `startBattleTyping` callback, invoke `onProgress({ trackChars: 12, liveWpm: 60, remainingSecs: 8, litOrbs: ['fire'] })`, and verify no exception plus a second `sword` fighter receives `null` for `bankedOrbs`.
- Also assert `static/js/app.js` forwards `bankedOrbs` in `prepareBattleWords` and passes `litOrbs: view.getLitSpellElements()` in `battleCallbacks.onProgress` (both call sites).

- [ ] **Step 2: Run JS tests to verify RED**

Run: `node --test tests/duel-weapons.test.mjs tests/battle-routing.test.mjs`
Expected: FAIL (old `'0/4 orbs · 1 dmg'` text, `getLitSpellElements is not a function`, `calls[0][4]` undefined).

- [ ] **Step 3: Implement Task 4 in `static/js/typing-view.js`, `static/js/app.js`, and `static/js/battle.js`**

- **`static/js/typing-view.js`:** Import `ELEMENT_ORDER` from `./weapons.js`. Track `bankedOrbSet = new Set()`, `currentLitOrbs = []`, and `spellOrbEls` keyed by element id (`'fire'|'ice'|'earth'|'air'`). Update `clearSpellOrbs()` to reset both. Update `renderWords(wordList, spellElements = null, bankedOrbs = null)` to render the 4 chips in `ELEMENT_ORDER` with text `${meta.code} ${meta.effect}` when `spellOrbStripEl && validTags.length > 0`, and populate `bankedOrbSet` with valid ids even if `spellOrbStripEl` is absent. Update `updateSpellOrbs(typed, activeIndex)` to compute `currentLitOrbs` (deduplicated, even when `spellOrbStripEl` is absent), toggle `.is-banked` and `.is-lit`, and set summary (`total >= 4 ? '4/4 SURGE READY!' : hasFire ? '${total}/4 · 2 dmg' : '${total}/4 · 1 dmg'`). Export `getLitSpellElements: () => [...currentLitOrbs]`.
- **`static/js/app.js`:** Add `bankedOrbs = null` to `prepareBattleWords` and pass it to `view.renderWords`. Add `litOrbs: view.getLitSpellElements()` to both `battleCallbacks.onProgress({...})` calls (lines ~946 and ~1409).
- **`static/js/battle.js`:** Return `bankedOrbs: Array.isArray(me?.orbs) ? me.orbs : []` in `promptForLocal` for Book (`null` otherwise). In `ensureRoundLoaded`, reset `duelArena.setLocalOrbs([])` when loading a duel round (on both spectator and active branches when `key !== lastLoadedWordsKey`) and pass `prompt.bankedOrbs` to `typingHost.prepareBattleWords`. In `renderRacing`'s `onProgress`, call `if (Array.isArray(litOrbs)) duelArena.setLocalOrbs(litOrbs)` when `activeRaceStyle === 'duel'`.

- [ ] **Step 4: Run JS syntax check and full JS test suite to verify GREEN**

Run: `node --check static/js/*.js && node --test tests/*.test.mjs`
Expected: PASS (all phase 11 tests green; report if unrelated `tests/events-ui.test.mjs` has pre-existing failure).

- [ ] **Step 5: Commit Task 4**

```bash
git add static/js/typing-view.js static/js/app.js static/js/battle.js tests/duel-weapons.test.mjs tests/battle-routing.test.mjs
git commit -m "feat(typing): wire Book banked and live elemental orbs into legend and duel arena"
```

---

### Final Verification & Local Restart (After Final Review)

1. Run `cargo test` and `cargo build` (note any pre-existing failure in unrelated dirty files `src/catalog.rs`/`src/db.rs` if present).
2. Run `node --check static/js/*.js` and `node --test tests/*.test.mjs`.
3. Dispatch a fresh `pro` code reviewer against `review-package` (`1339642~1..HEAD`), re-grade findings, apply ONE TDD fix pass for any Critical/Important findings, and re-run verification.
4. Kill running daemon `task-3356` and restart `PORT=3123 ./target/debug/neko-type` so the user can test locally at http://127.0.0.1:3123.
5. Delete this plan's `.superpowers/sdd/` workspace. Do NOT `git push`.
