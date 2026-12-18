# Phase 12 — Bow Weapon & Weapon Info Tooltips Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Completely remove the Book/Staff weapon and its spell-word/orb subsystem, replace it with **Bow** (`1 dmg` + 1-round `Mark`, `2 dmg` vs Marked, `3 dmg` vs Marked at 100% accuracy, consuming Mark) with a flying pixel-art arrow and floating target reticle, and add per-card info (`i`) tooltips with fuller usage descriptions for all 4 weapons across every weapon picker.

**Architecture:** `src/duel.rs` drops `SpellPool`, `Element`, `AttackKind::Beam`, orbs, shield, heal, and Air tailwind in favor of `Weapon::Bow` (`"bow"`, aliasing `"staff"`/`"book"`), `AttackKind::Arrow`, `marked: bool`, and `marked_hit: bool` — expiring all Marks by default each round and writing back symmetric `fighters: [FighterOutcome; 2]`. `src/rooms.rs` strips `spell_pool`, `spell_words`/`spell_elements`/`spell_max_chars`, `lit_elements`, and orb/shield fields, persisting only `marked: bool` (reset on init, round 1, and `Rematch`, cleared unconditionally on Clash). On the frontend, `weapons.js` removes `ELEMENTS`/`ELEMENT_ORDER` and adds the `fillRect`-only Bow sprite (with `aim` aura), legacy aliases, and `description` copy on all 4 `WEAPONS`; `duel-arena.js` replaces beam/orb/shield/heal FX with `drawArrowEffect`, `drawMarkReticle`, `MARKED` HUD pill, and Bow parry/QTE animations; `typing-view.js`, `app.js`, and `battle.js` remove spell-strip plumbing; `battle.js` and `styles.css` reuse `.card-info-btn` via a CSS grid overlay on `.weapon-card-wrap` so full-width tooltips anchor cleanly below `.weapon-picker-grid`.

**Tech Stack:** Rust (`axum 0.8`, `tokio`, `serde`, `rand`), zero-build vanilla ES modules, HTML5 Canvas 2D (`fillRect`-only pixel art), Node built-in test runner (`node --test`).

**Spec:** [2026-12-18-neko-type-phase12-bow-weapon-and-info-tips-design.md](../specs/2026-12-18-neko-type-phase12-bow-weapon-and-info-tips-design.md)

## Global Constraints

- Internal & wire weapon ID is `'bow'` (`Weapon::Bow`); legacy `'staff'` and `'book'` (ASCII case-insensitive) alias to `'bow'` / `Weapon::Bow` in `Weapon::from_opt` and `sanitizeWeapon`; unknown strings default to `'sword'`.
- Keep `DUEL_MAX_HP = 5`, `DUEL_ROUND_SECS = 10`, and Sword, Katana, and Hammer combat rules unchanged. Bow uses the same short quotes as all other weapons.
- Delete `data/spells.txt` and remove `COPY data/spells.txt ./data/spells.txt` from `Dockerfile` (line 8).
- Zero DB schema changes and zero new Rust/JS dependencies.
- All canvas rendering in `weapons.js` and `duel-arena.js` must remain `fillRect`-only (no `arc`, `stroke`, or `beginPath`).
- No nested `<button>` elements inside weapon cards; tooltip `id`s must be unique across `#train-weapon-grid`, `#entry-weapon-grid`, and `#wait-weapon-grid`; hover display stays inside `@media (hover: hover) and (pointer: fine)`.
- Keep all commits strictly local-only on `main` (do NOT `git push` or rewrite `origin/main` history). Restart `http://127.0.0.1:3123` at the end; leave any sibling server on port `3000` untouched.

## Review Focus

1. **Unmarked 100% Bow hit must NOT crit:** A Bow winning with `100%` accuracy against an *unmarked* defender must deal `1 dmg`, `crit: false`, `marked_hit: false`, and set `fighters[li].marked = true` (the `3 dmg` crit only triggers when `def.marked` is `true`). *(Pinned in Task 1 `src/duel.rs`.)*
2. **Mark 1-round expiry on loss, Clash, Katana parry, and `Bow vs Bow` mirror:** A Mark applied in Round 1 must expire to `false` if Round 2 is a loss, Clash, or Katana parry (and parrying an unmarked Bow shot must NOT apply Mark); in a `Bow vs Bow` mirror, P2 winning Round 2 clears P2's own Mark and marks P1 without boosting P2's shot. *(Pinned in Task 1 `src/duel.rs` & `src/rooms.rs`.)*
3. **Katana Iai wind-up & Bow QTE/parry without `ELEMENTS`:** Removing `ELEMENTS` from `weapons.js` must not break `drawChargeOrb` during Katana's Iai wind-up (`duel-arena.js`), and Bow attacks parried by Katana or entering `DuelParryQte` must render an arrow toward `guardX` (not a melee dash or undefined beam). *(Pinned in Task 3 `tests/duel-weapons.test.mjs`.)*
4. **KO on unmarked Bow hit & `aim` aura scoping:** An unmarked Bow shot dropping the defender to `0 HP` must omit `· MARKED!` from the banner (`ARROW! <name> deals 1 dmg · KO!`) and hide `drawMarkReticle` once `lKo`/`rKo` is true; `weaponAuraFor(fighter, opponent)` must return `'aim'` only when the fighter is Bow and the opponent is marked (never when the Bow fighter itself is marked). *(Pinned in Task 3 `tests/duel-weapons.test.mjs`.)*
5. **Info (`i`) button click isolation, multi-picker unique IDs, and cleanup:** Clicking `.weapon-info-btn` must open its tooltip and update `aria-expanded` WITHOUT calling `selectWeapon` or sending `set_weapon`; opening a second tip (even in another picker) must close the first; selecting a weapon, pressing `Escape`, or clicking outside must close open tips; `buildWeaponCards` called across multiple containers must generate distinct `tipId`s; no leftover `spells.txt`/`SpellPool`/`spell-orb` references remain anywhere. *(Pinned in Task 4 `tests/battle-routing.test.mjs` & Final Verification.)*

## File Structure

- Delete: `data/spells.txt`
- Modify: `Dockerfile` — Remove `COPY data/spells.txt ./data/spells.txt`.
- Modify: `src/duel.rs` — Remove spell/orb/element code; replace `Weapon::Staff`/`AttackKind::Beam` with `Weapon::Bow`/`AttackKind::Arrow`; add `marked` & `marked_hit`; restore raw-WPM `pick_duel_winner`; unit tests.
- Modify: `src/rooms.rs` — Remove `spell_pool`, `spell_words`/`spell_elements`/`spell_max_chars`, `racer_max_chars`, `lit_elements`, `orb_mask`/`shield`/`orbs`/`healed`/`shield_blocked`/`amplified`; add `marked: bool` and `marked_hit: bool`; multi-round integration test & updated test calls.
- Modify: `static/js/weapons.js` — Remove `ELEMENT_ORDER`/`ELEMENTS`; replace `'staff'` with `'bow'` (aliasing `'staff'`/`'book'`); add `description` on all 4 `WEAPONS`; draw `fillRect`-only recurve Bow sprite (with `aim` aura) & preview anchor `{ x: 10, y: 16 }`.
- Modify: `static/index.html` — Update line 358 to `Sword, Bow, Katana &amp; Hammer`; remove `#spell-orb-strip` (line 941).
- Modify: `static/js/duel-arena.js` — Remove beam/orb/shield/heal/spellMaxChars code; decouple `drawChargeOrb` from `ELEMENTS`; add `drawArrowEffect`, `drawMarkReticle`, `aim` aura, `arrow` animation/QTE/parry, `MARKED` pill & cache key, `arrow` banners, `marked_hit`.
- Modify: `static/js/typing-view.js` — Remove `ELEMENTS` import and all spell-word/orb-strip state & methods; revert `renderWords(wordList)`.
- Modify: `static/js/app.js` — Remove `spellOrbStripEl`, `spellElements`/`bankedOrbs`, `clearSpellOrbs`, and `litOrbs`.
- Modify: `static/js/battle.js` — Remove spell prompt/orb forwarding; wrap each weapon card in `.weapon-card-wrap` with sibling `.weapon-card-info` (`.card-info-btn.weapon-info-btn` + `.weapon-card-tip`) and toggle/outside-click/`Escape`/select-weapon close handlers.
- Modify: `static/styles.css` — Remove `.word-el*`, `.spell-orb*`, `.is-shield`, `.is-surge`; add `.duel-status-pill.is-marked`, `.weapon-picker-grid { position: relative }`, `.weapon-card-wrap`, `.weapon-card-info`, `.weapon-info-btn`, `.weapon-card-tip`.
- Modify: `tests/duel-weapons.test.mjs`, `tests/battle-routing.test.mjs` — Replace Staff/Book/orb tests with Bow & weapon info-tooltip tests.

---

### Task 1: Rust `Weapon::Bow`, `AttackKind::Arrow`, `marked` State & Spell Removal

**Files:**
- Delete: `data/spells.txt`
- Modify: `Dockerfile:8`
- Modify: `src/duel.rs:1-899`
- Modify: `src/rooms.rs` (all `spell_*` / `orb_mask` / `shield` / `healed` / `amplified` / `lit_elements` / `racer_max_chars` sites listed in Spec §§2.1–2.2, plus tests)

**Interfaces:**
- Produces (Rust):
  - `Weapon::{Sword, Bow, Katana, Hammer}` (`from_opt` accepts `"bow"|"staff"|"book"` → `Bow`; `as_str()` returns `"bow"`)
  - `AttackKind::{Clash, Slash, Arrow, Iai, Smash, Parry}`
  - `FighterState { weapon, hp, iai_armed, hammer_streak, marked: bool, wpm, accuracy, clean_chars, finished_prompt, parry_success }`
  - `FighterOutcome { hp: u8, iai_armed: bool, hammer_streak: u8, marked: bool }`
  - `ExchangeOutcome { attack_kind, winner_idx, loser_idx, damage, crit, parried, marked_hit: bool, fighters: [FighterOutcome; 2] }`
  - `pick_duel_winner(&FighterState, &FighterState) -> Option<(usize, usize)>` (raw WPM comparison)
  - `Room::tick(&self, now, word_pool, quote_pool, countdown_secs, collect_grace_ms, db)` (drops `spell_pool`)
  - `start_countdown_locked(inner, now, word_pool, quote_pool, countdown_total)` (drops `spell_pool`)
- Produces (JSON wire, consumed by Tasks 3–4):
  - `RacerSummary`: replaces `orbs`/`shield` with `marked: bool`
  - `DuelFighterResult`: replaces `orbs`/`shield`/`healed` with `marked: bool`
  - `ServerMsg::RoomState`: removes `spell_words`, `spell_elements`
  - `ServerMsg::DuelParryQte`: removes `lit_elements`
  - `ServerMsg::DuelRoundResult`: removes `shield_blocked`, `amplified`, `lit_elements`; adds optional `marked_hit: true`

- [ ] **Step 1: Write failing Bow tests in `src/duel.rs` and `src/rooms.rs`**

In `src/duel.rs`:
- Update `fighter(...)` to take `marked: false` (dropping `orb_mask`, `shield`, `lit_elements`).
- Remove `spell_pool_loads_valid_unique_words_and_generates_non_adjacent_prompt`, `spell_prompt_orders_missing_elements_first`, and `book_elements_effects_and_edge_cases`.
- Update `combat_matrix` (renamed from `spell_orbs_and_combat_matrix`) to drop `count_lit_elements`/`estimate_bot_lit_elements`/`Staff` assertions and verify `Weapon::from_opt` for `"bow"`, `"staff"`, `"book"`, `"BOOK"` → `Weapon::Bow`, plus `"unknown"`/`None` → `Weapon::Sword`, `Weapon::Bow.as_str() == "bow"`, and `Katana` parry vs `Bow` (both unmarked and marked).
- Add `bow_mark_damage_and_expiry_rules` asserting:
  - Unmarked win @ 95% and @ 100% → `Arrow`, `damage == 1`, `crit == false`, `marked_hit == false`, `fighters[1].marked == true`, `fighters[0].marked == false`.
  - Marked win @ 95% → `Arrow`, `damage == 2`, `crit == false`, `marked_hit == true`, `fighters[1].marked == false` (consumed, not re-applied).
  - Marked win @ 100% → `Arrow`, `damage == 3`, `crit == true`, `marked_hit == true`, `fighters[1].marked == false`.
  - Mark expires on Bow loss, on Clash (both `fighters[0].marked` and `fighters[1].marked` become `false`), and on Katana parry (and parrying an unmarked Bow shot leaves `fighters[1].marked == false`).
  - `Bow vs Bow` mirror: P1 wins R1 (`P2.marked == true`), then P2 wins R2 (`P1.marked` was `false`) → P2 deals `1 dmg`, `P1.marked == true`, `P2.marked == false`.
  - Unchanged Sword/Katana/Hammer still pass in `combat_matrix`.

In `src/rooms.rs`:
- Update all `room.tick(...)` and `start_countdown_locked(...)` calls in tests to drop `&hub.spell_pool`, and drop `lit_elements` / `spell_words` / `spell_elements` from `submit_ignores_duplicate_and_does_not_lock_on_invalid_payload` and `duel_parry_qte_*`.
- Replace `duel_weapon_selection_and_staff_spell_scoring` and `book_orbs_persist_order_missing_trigger_air_qte_and_reset_on_rematch` with `bow_mark_persists_one_round_crits_for_3_expires_on_clash_and_resets_on_rematch`:
  - `create_private(..., Some("staff"), ...)` and `SetWeapon("book")` both resolve to `Weapon::Bow`; `StartRace` emits `room_state` with NO `"spell_words"` / `"spell_elements"` and `"marked": false`.
  - Round 1: Bow beats Sword (unmarked, 100% acc) → `attack_kind: "arrow"`, `damage: 1`, `crit: false`, `fighters[1].marked == true`, `hp == 4`; Round 2 `room_state` keeps `racers[1].marked == true` and `SetWeapon` rejected during `Racing`.
  - Round 2: Bow beats Sword @ 100% acc → `damage: 3`, `crit: true`, `marked_hit: true`, `fighters[1].marked == false`, `hp == 1`.
  - Round 3: Set Sword `hp = 4`, Bow beats Sword @ 90% → `damage: 1`, `fighters[1].marked == true`; Round 4: exact Clash → `attack_kind: "clash"`, `fighters[1].marked == false` persisted on `Racer`.
  - Force `Phase::Finished { empty_since: None }` with `racers[1].marked = true`, run `ClientMsg::Rematch` → `racers[1].marked == false`.

- [ ] **Step 2: Run targeted Rust tests to verify RED**

Run: `cargo test -- bow_mark combat_matrix`
Expected: FAIL to compile (`Weapon::Bow` / `AttackKind::Arrow` / `marked` / `marked_hit` not found).

- [ ] **Step 3: Implement Task 1 in `data/spells.txt`, `Dockerfile`, `src/duel.rs`, and `src/rooms.rs`**

- Delete `data/spells.txt` (`git rm data/spells.txt`) and delete line 8 (`COPY data/spells.txt ./data/spells.txt`) from `Dockerfile`.
- Update `src/duel.rs` per Spec §§2.1–2.3 (remove all spell/orb/element/air code & unused imports; swap `Staff`→`Bow`, `Beam`→`Arrow`; add `marked` & `marked_hit`; default `fighters[i].marked = false` each round; apply Bow `1`/`2`/`3` logic; raw WPM in `pick_duel_winner`).
- Update `src/rooms.rs` per Spec §§2.1–2.2 (remove `spell_pool`, `spell_words`/`spell_elements`/`spell_max_chars`, `racer_max_chars`, `lit_elements`, `orb_mask`/`shield`/`orbs`/`healed`/`shield_blocked`/`amplified`; add `marked: bool` initialized/reset to `false` at all 5 sites and `marked_hit: bool` on `DuelRoundResult`; keep unconditional 2-fighter write-back in `finish_duel_round_locked`).

- [ ] **Step 4: Run full Rust test suite to verify GREEN**

Run: `cargo test --quiet`
Expected: PASS, 0 failures, 0 warnings in `src/duel.rs` and `src/rooms.rs`.

- [ ] **Step 5: Commit Task 1**

```bash
git add -u data/spells.txt && git add Dockerfile src/duel.rs src/rooms.rs
git commit -m "feat(duel): replace Book/Staff and spell pool with Bow and Mark mechanics"
```

---

### Task 2: `weapons.js` Bow Sprite, Aliases, Descriptions & `index.html` Cleanup

**Files:**
- Modify: `static/js/weapons.js:1-190`
- Modify: `static/index.html:358`, `static/index.html:941`
- Test: `tests/duel-weapons.test.mjs`

**Interfaces:**
- Produces (JS):
  - `WEAPONS`: 4 entries with `id` in `['sword', 'bow', 'katana', 'hammer']`, each having `{ id, label, summary, description }` (exact copy from Spec §3.3)
  - `sanitizeWeapon(raw)`: `'bow' | 'staff' | 'book'` (case-insensitive) → `'bow'`; unknown → `'sword'`
  - `weaponLabel(raw)`: returns `'Bow'` for `'bow'`, `'staff'`, `'book'`
  - `drawWeapon(ctx, 'bow', { x, y, flipX, scale, angle, aura, animTime })`: `fillRect`-only recurve bow + nocked arrow, accepts `aura: 'aim'`
  - Removed exports: `ELEMENT_ORDER`, `ELEMENTS`

- [ ] **Step 1: Write failing assertions in `tests/duel-weapons.test.mjs`**

Update the `WEAPONS, sanitizeWeapon, and renderWeaponPreview` test and HTML assertion in `tests/duel-weapons.test.mjs` to assert:
- `WEAPONS.map((w) => w.id)` equals `['sword', 'bow', 'katana', 'hammer']`.
- `'ELEMENTS' in mod === false` and `'ELEMENT_ORDER' in mod === false`.
- Every weapon in `WEAPONS` has non-empty `summary` and `description` with `w.description.length > w.summary.length`; exact `label` (`'Bow'`) and `summary` strings from Spec §3.3 (`'1 dmg · 2 dmg @ 100%'`, `'1 dmg + Mark · 2–3 next'`, `'Parry QTE → 5 dmg Iai'`, `'1→2→3 dmg win streak'`).
- `sanitizeWeapon('bow') === 'bow'`, `sanitizeWeapon('staff') === 'bow'`, `sanitizeWeapon('Book') === 'bow'`, `weaponLabel('staff') === 'Bow'`.
- `drawWeapon` for `'bow'` records wood `#754624` and steel `#f1f5f9` pixels (and no `#4c2a85` book cover), and `aura: 'aim'` yields distinct `fills` from `aura: null`.
- `static/index.html` contains `Sword, Bow, Katana &amp; Hammer` and does NOT contain `spell-orb-strip` or `Sword, Book` or `Sword, Staff`.

- [ ] **Step 2: Run JS weapon tests to verify RED**

Run: `node --test tests/duel-weapons.test.mjs`
Expected: FAIL (`['sword', 'staff', ...]` !== `['sword', 'bow', ...]`).

- [ ] **Step 3: Implement Task 2 in `static/js/weapons.js` and `static/index.html`**

- Remove `ELEMENT_ORDER` and `ELEMENTS`, update `WEAPONS` with the exact `summary` and `description` strings from Spec §3.3, update `sanitizeWeapon` (`'staff'`/`'book'` → `'bow'`), replace `id === 'staff'` in `drawWeapon` with the `fillRect`-only recurve bow + nocked arrow + `aura === 'aim'` arrowhead glint (Spec §3.2), drop unused `element` option, and set preview anchor `{ x: 10, y: 16 }` for `'bow'`.
- Update `static/index.html:358` to `Sword, Bow, Katana &amp; Hammer` and delete line 941 (`<div id="spell-orb-strip" ...>`).

- [ ] **Step 4: Run JS syntax check and targeted weapon test**

Run: `node --check static/js/weapons.js && node --test --test-name-pattern="WEAPONS, sanitizeWeapon" tests/duel-weapons.test.mjs`
Expected: PASS (1/1). *(Other tests in `duel-weapons.test.mjs` import `duel-arena.js`/`typing-view.js`, which are updated in Tasks 3–4.)*

- [ ] **Step 5: Commit Task 2**

```bash
git add static/js/weapons.js static/index.html tests/duel-weapons.test.mjs
git commit -m "feat(weapons): replace Book with Bow sprite, legacy aliases, and verbose descriptions"
```

---

### Task 3: `duel-arena.js` Arrow Animation, Mark Reticle, HUD & Orb/Beam Removal

**Files:**
- Modify: `static/js/duel-arena.js`
- Modify: `static/styles.css:558-570`
- Test: `tests/duel-weapons.test.mjs`

**Interfaces:**
- Consumes: `drawWeapon`, `sanitizeWeapon`, `weaponLabel` from `static/js/weapons.js` (Task 2); wire fields `marked`, `marked_hit`, `attack_kind: 'arrow'` (Task 1).
- Produces (JS):
  - `drawDuelFrame(ctx, { animTime, left, right, racing, leftBounce, leftProgress, rightProgress, action, qte, sparks })` (drops `leftLiveOrbs`, `healPopups`)
  - `createDuelArena(canvas, hud)` handle (drops `setLocalOrbs`; `setState` drops `spellMaxChars`)

- [ ] **Step 1: Write failing tests in `tests/duel-weapons.test.mjs`**

- Update `drawDuelFrame renders all 4 weapons and all 6 attack_kind animations` and `PIXEL_FONT` test (`'BULLSEYE!MARK-012345...'`), replacing `staff`/`beam` with `bow`/`arrow` (normal, `markedHit`, `markedHit && crit`, and `parry` vs `bow`).
- Update `createDuelArena` spectator HUD and QTE tests to drop `spellMaxChars`, `lit_elements`, `amplified`, and `staff` → `bow`.
- Replace the Book orb arc test with `drawDuelFrame and createDuelArena render Bow arrow, aim aura, Mark reticle, MARKED pill, and banners`:
  - `drawDuelFrame` draws `#ff4d5a` reticle when `right.marked === true` (and not when `false`, and not when `right.hp === 0` after KO reveal).
  - Bow `left` gets distinct `fills` (`aim` aura) when `right.marked === true` vs `false`, and does NOT trigger `aim` when only `left.marked === true`.
  - `arrow` (`t = 0.25` in-flight and `t = 0.50` impact) produces distinct `fills` for normal (`1 dmg`), `markedHit` (`2 dmg`), and `markedHit && crit` (`3 dmg`).
  - Katana `iai` (`t = 0.15`) wind-up still renders `#7cf7ff` `drawChargeOrb` without throwing, and `qte` with `attackerWeapon: 'bow'` (`t = 0.65`) renders an arrow toward `guardX`.
  - `createDuelArena`: `setLocalOrbs` is `undefined`; `rightStatusEl.innerHTML` includes `MARKED` when `right.marked === true` and updates when only `marked` changes; banners match:
    - `ARROW! Archer deals 1 dmg · MARKED!` (unmarked, non-KO)
    - `ARROW! Archer deals 1 dmg · KO!` (unmarked, KO — no `· MARKED!`)
    - `MARKED SHOT! Archer deals 2 dmg` (`marked_hit: true, crit: false`)
    - `MARKED CRIT! Archer deals 3 dmg` (`marked_hit: true, crit: true`)
  - `static/styles.css` includes `.duel-status-pill.is-marked` and omits `.is-shield` / `.is-surge`.

- [ ] **Step 2: Run `duel-weapons.test.mjs` to verify RED**

Run: `node --test --test-name-pattern="PIXEL_FONT|drawDuelFrame|createDuelArena|parry QTE" tests/duel-weapons.test.mjs`
Expected: FAIL (SyntaxError importing removed `ELEMENT_ORDER` / missing `MARKED`).

- [ ] **Step 3: Implement Task 3 in `static/js/duel-arena.js` and `static/styles.css`**

In `static/js/duel-arena.js`:
- Drop `ELEMENT_ORDER`/`ELEMENTS` import.
- Remove `drawBeamEffect`, `ORB_ARC_OFFSETS`, `normalizeOrbs`, `drawOrbArc`, `drawIceShield`, `localOrbs`, `setLocalOrbs`, `healPopups`, `spellMaxChars`, `fighterMaxChars`, `lWeaponEl`/`rWeaponEl`, `shieldBlocked`, `amplified`, `litElements`.
- Update `drawChargeOrb(ctx, { cx, cy, progress, color = '#7cf7ff', core = '#e6fbff' })` (Katana Iai call uses the `#7cf7ff` / `#e6fbff` defaults, matching Katana's Iai aura).
- Update `weaponAuraFor(fighter, opponent)` to return `'aim'` when `sanitizeWeapon(fighter.weapon) === 'bow' && Boolean(opponent?.marked)`.
- Add `drawMarkReticle` and `drawArrowEffect` (`fillRect`-only, per Spec §3.2).
- Update `burstTFor('arrow') = 0.30`, shake `startT`, `koRevealT` (`0.36` for `arrow`), `kind === 'arrow'` animation branch (`-1`, `MARK! -2`, `BULLSEYE! -3`), `kind === 'parry'` (`isBowAtk`), and `qte` (`isBowAtk`).
- Simplify `slash`, `smash`, and `iai` branches (remove `blocked` / `shieldBlocked` handling).
- Call `drawMarkReticle` in `drawLeft`/`drawRight` when `!ko && fighter.marked`.
- Track `marked: Boolean(f.marked)` in `setState`/`triggerRoundResult`, include in `syncHud`'s `lastHudKey`, render `<span class="duel-status-pill is-marked">MARKED</span>`, update `renderFrame` spark colors for `arrow`, and update `triggerRoundResult` banner for `arrow` per Spec §3.2.

In `static/styles.css`:
- Replace `.duel-status-pill.is-shield` and `.duel-status-pill.is-surge` with `.duel-status-pill.is-marked { background: #ff6b7a; color: #1b1124; }`.

- [ ] **Step 4: Run JS syntax check and targeted tests to verify GREEN**

Run: `node --check static/js/duel-arena.js && node --test --test-name-pattern="WEAPONS|PIXEL_FONT|drawDuelFrame|createDuelArena|parry QTE" tests/duel-weapons.test.mjs`
Expected: PASS (0 failures).

- [ ] **Step 5: Commit Task 3**

```bash
git add static/js/duel-arena.js static/styles.css tests/duel-weapons.test.mjs
git commit -m "feat(duel-arena): add Bow arrow animation, Mark reticle, and remove orb/beam FX"
```

---

### Task 4: Per-Card Weapon Info (`i`) Tooltips & Typing/Battle Spell Cleanup

**Files:**
- Modify: `static/js/typing-view.js`
- Modify: `static/js/app.js`
- Modify: `static/js/battle.js`
- Modify: `static/styles.css:873-940`, `static/styles.css:1502-1565`
- Test: `tests/duel-weapons.test.mjs`, `tests/battle-routing.test.mjs`

**Interfaces:**
- Consumes: `WEAPONS` (`{ id, label, summary, description }`), `sanitizeWeapon`, `weaponLabel`, `renderWeaponPreview` from `static/js/weapons.js` (Task 2); simplified `duelArena` from `static/js/duel-arena.js` (Task 3).
- Produces (JS):
  - `view.renderWords(wordList)` (drops `spellElements`, `bankedOrbs`; drops `clearSpellOrbs`, `getLitSpellElements`)
  - `typingHost.prepareBattleWords(words, dur, quoteSource = '')`
  - `battleCallbacks.onProgress({ trackChars, liveWpm, remainingSecs })`
  - `buildWeaponCards(container)` wraps each weapon in `.weapon-card-wrap` containing `.weapon-card` + `.weapon-card-info` (`.card-info-btn.weapon-info-btn` + `.weapon-card-tip`).

- [ ] **Step 1: Write failing tests in `tests/duel-weapons.test.mjs` and `tests/battle-routing.test.mjs`**

In `tests/duel-weapons.test.mjs`:
- Replace the `#spell-orb-strip` `createTypingView` test with `createTypingView renders plain words without spell orb methods` verifying `renderWords(['hello', 'world'])` creates exact letter spans and `view.clearSpellOrbs === undefined` / `view.getLitSpellElements === undefined`.

In `tests/battle-routing.test.mjs`:
- Replace the `Staff fighter in 1v1 duel loads spell_words...` test with `Bow fighter uses standard short words, displays Bow in roster, and weapon info buttons toggle without selecting`:
  - In `waiting`, `p1` with `weapon: 'bow'` (and legacy `'staff'` checked too) renders `<em class="tag tag-weapon">Bow</em>` in `#battle-roster`.
  - In `countdown`, `prepareBattleWords` receives `['quote', 'one']` and `'Book'` (standard `words` & `quote_source`, only 3 args, no `spell_words`).
  - Inspect `#entry-weapon-grid` and `#wait-weapon-grid`: each has 4 `.weapon-info-btn` elements whose `aria-controls` match distinct tooltip `id`s containing each weapon's `description`; buttons are NOT nested inside `.weapon-card`.
  - Clicking Bow's `.weapon-info-btn` adds `.is-open` to its `.weapon-card-info`, sets `aria-expanded="true"`, and does NOT send `set_weapon` or mark Bow's `.weapon-card` as `selected`.
  - Clicking Katana's `.weapon-info-btn` opens Katana's tip and closes Bow's (`aria-expanded="false"`).
  - Pressing `Escape` (and in a second open, clicking an outside element on `document`) closes the open tip.
  - Selecting a weapon closes any open tip.
- Drop obsolete `lit_elements` fields from the remaining `battle-routing.test.mjs` test fixtures.
- Assert `static/styles.css` defines `.weapon-card-tip` and `.weapon-card-wrap`, and omits `.spell-orb` and `.word-el`.
- Assert `static/js/app.js` no longer mentions `spellOrbStripEl`, `clearSpellOrbs`, or `getLitSpellElements`.

- [ ] **Step 2: Run JS tests to verify RED**

Run: `node --test tests/duel-weapons.test.mjs tests/battle-routing.test.mjs`
Expected: FAIL (missing `.weapon-info-btn`, `typing-view.js` importing removed `ELEMENT_ORDER`).

- [ ] **Step 3: Implement Task 4 in `static/js/typing-view.js`, `static/js/app.js`, `static/js/battle.js`, and `static/styles.css`**

- **`static/js/typing-view.js`:** Remove `ELEMENT_ORDER`/`ELEMENTS` import and `spellOrbStripEl`, `spellTags`, `bankedOrbSet`, `currentLitOrbs`, `spellOrbEls`, `spellSummaryEl`, `clearSpellOrbs`, `updateSpellOrbs`, `getLitSpellElements`; simplify `renderWords(wordList)` and `syncSnapshot`.
- **`static/js/app.js`:** Remove `spellOrbStripEl`, `spellElements`/`bankedOrbs` in `prepareBattleWords`, `view.clearSpellOrbs()`, and `litOrbs` in both `battleCallbacks.onProgress` calls.
- **`static/js/battle.js`:**
  - Simplify `promptForLocal` to `{ words: state.words || [], quoteSource: state.quote_source || '' }`.
  - Remove `spellMaxChars` from `syncActiveRaceTrackState`, `setLocalOrbs` from `ensureRoundLoaded`/`onProgress`, and extra args from `prepareBattleWords`.
  - Update `buildWeaponCards(container)` to track `weaponInfos` (pruning old nodes from the same `container` if re-rendered) and build `<div class="weapon-card-wrap">` with sibling `<button class="weapon-card">` and `<div class="weapon-card-info">` (`.card-info-btn.weapon-info-btn` reusing the landing-page `i` SVG + `<p id="${prefix}-tip-${w.id}" class="weapon-card-tip" role="tooltip"><strong>${w.label}:</strong> ${w.description}</p>`).
  - Add `closeWeaponInfos(except = null)` helper called when toggling a tip, inside `selectWeapon`, inside `showSubView`, inside `exit`, on document `click` (when `!e.target?.closest?.('.weapon-card-info')`), and on document `keydown` `Escape` (blurring `.weapon-info-btn` if focused).
- **`static/styles.css`:**
  - Delete `.word-el*` and `.spell-orb*` (lines ~873–940).
  - Add `position: relative` on `.weapon-picker-grid`, and add `.weapon-card-wrap` (`display: grid; grid-template: 1fr / 1fr`), `.weapon-card` (`grid-area: 1 / 1; width: 100%; height: 100%`), `.weapon-card-info` (`grid-area: 1 / 1; align-self: start; justify-self: end; margin: 4px 4px 0 0; z-index: 2; position: static`), `.weapon-info-btn` (`width: 20px; height: 20px`), `.weapon-card-tip` (matching `.landing-card-tip` look, `position: absolute; top: calc(100% + 6px); left: 0; right: 0; z-index: 25; text-align: left`), open/focus selectors, and `@media (hover: hover) and (pointer: fine)` hover selector.

- [ ] **Step 4: Run JS syntax check and full JS test suite to verify GREEN**

Run: `for f in static/js/*.js; do node --check "$f" || exit 1; done && node --test tests/*.test.mjs`
Expected: PASS (0 failures across all test files).

- [ ] **Step 5: Commit Task 4**

```bash
git add static/js/typing-view.js static/js/app.js static/js/battle.js static/styles.css tests/duel-weapons.test.mjs tests/battle-routing.test.mjs
git commit -m "feat(weapons): add per-card weapon info tooltips and remove spell-strip wiring"
```

---

### Final Verification & Local Restart (After Final Review)

1. Run `cargo test --quiet` and `cargo build`.
2. Run `for f in static/js/*.js; do node --check "$f" || exit 1; done && node --test tests/*.test.mjs`.
3. Run leftover audit: `rg -n -i "spells\.txt|SpellPool|spell_words|spell_elements|spell-orb|word-el|drawOrbArc|drawBeamEffect|orb_mask|shield_blocked" src/ static/ tests/ Dockerfile` — expect exit 1 (0 matches).
4. Dispatch a fresh `pro` code reviewer against `review-package` (`345466f..HEAD`, or `<plan-commit>..HEAD`), re-grade findings, apply ONE TDD fix pass for any Critical/Important findings, and re-run verification.
5. Kill running daemon `task-3651` and restart `PORT=3123 ./target/debug/neko-type` (verify `GET http://127.0.0.1:3123/api/health` returns `200`). Leave any sibling port `3000` server untouched.
6. Delete this plan's `.superpowers/sdd/` workspace. Do NOT `git push`.
