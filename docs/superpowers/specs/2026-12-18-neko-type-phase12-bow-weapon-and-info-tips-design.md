# Neko Type Phase 12 — Bow Weapon & Weapon Info Tooltips Design

**Date:** 2026-12-18
**Status:** Draft for review (local-only until user requests push/deploy)
**Base commit:** `912fc5a` (supersedes the unpushed Phase 11 Book/orb commits `e57deaa..912fc5a` and removes the legacy Staff/spell subsystem cleanly without rewriting `origin/main` history)

---

## 1. Problem & Goal

Both the original **Staff** and the Phase 11 **Book** elemental-orb weapon proved hard to balance cleanly on a `5 HP` / `10s` duel bar (and added a separate spell-word pool, orb state, and UI strip). Meanwhile, the 4 weapon cards in Solo Train, 1v1 Entry, and the Waiting Room only show terse one-line summaries that don't explain exact rules and triggers.

### Agreed outcome & constraints
- **Remove Book / Staff entirely** — including `data/spells.txt`, `Dockerfile`'s `COPY data/spells.txt`, `SpellPool`, `Element`, orbs, Ice shield, Earth heal, Air tailwind, beam animations, and `#spell-orb-strip`.
- **Replace with Bow (`Weapon::Bow`, wire `"bow"`):**
  - Uses the **same short quotes** as Sword, Katana, and Hammer (no special spell prompt).
  - Normal winning hit deals **`1 dmg`** and applies **Mark** to the opponent for **the very next round only**.
  - Hitting a **Marked** opponent deals **`2 dmg`** — or **`3 dmg`** at **100% accuracy** — and **consumes Mark** without re-applying it on the same shot.
  - Mark **expires** automatically if the very next round is a loss, Clash, or Katana Parry (and Katana Parry prevents applying a new Mark).
  - Accept legacy `"staff"` and `"book"` (ASCII case-insensitive) as aliases mapping to `Bow` in `Weapon::from_opt` and `sanitizeWeapon` so existing `localStorage` picks stay valid.
- **Verbose weapon descriptions via per-card info (`i`) icon:** Reuse the landing page's `.card-info-btn` pattern on every weapon card across all 3 pickers (Solo Train, 1v1 Entry, Waiting Room), showing a clear, full-width tooltip below the 4-card grid explaining how each of the 4 weapons works.
- **Scope guardrails:** Keep `DUEL_MAX_HP = 5`, `DUEL_ROUND_SECS = 10`, and Sword, Katana, and Hammer combat rules unchanged. No DB schema changes or new dependencies. All canvas rendering remains `fillRect`-only (no `arc`, `stroke`, or `beginPath`). Keep all commits local-only until asked to push/deploy; restart `http://127.0.0.1:3123` (leaving any sibling server on port `3000` untouched unless asked).

---

## 2. Rust Combat Rules, Wire Contract & Removal

### 2.1 Full removal of Staff / Book / spells / orbs
- Delete `data/spells.txt`.
- Remove `COPY data/spells.txt ./data/spells.txt` from `Dockerfile` (line 8).
- Remove from `src/duel.rs`: `RAW_SPELLS`, `SPELL_WORD_COUNT`, `ALL_ORBS_MASK`, `AIR_WPM_BONUS_PCT`, `AIR_WPM_BONUS_MIN`, `CANONICAL_ELEMENTS`, `Element`, `SpellElementTag`, `SpellPool`, `elements_to_mask`, `mask_to_elements`, `count_lit_elements`, `estimate_bot_lit_elements`, `merged_orbs`, `effective_wpm`, `AttackKind::Beam`, and the unused `HashSet` / `SliceRandom` imports.
- Remove from `src/rooms.rs`:
  - `spell_pool: Arc<SpellPool>` on `RoomHub` and the `spell_pool` parameter from `Room::tick`, `start_countdown_locked`, and `spawn_ticker`.
  - `spell_words`, `spell_elements`, `spell_max_chars` from `RoomInner` and `ServerMsg::RoomState`.
  - `racer_max_chars` helper (replace direct uses with `inner.max_chars`).
  - `lit_elements` from `SubmittedScore`, `DuelRoundScore`, `ServerMsg::DuelParryQte`, and `ServerMsg::DuelRoundResult`.
  - `orb_mask`, `shield` from `Racer`.
  - `orbs`, `shield`, `healed`, `shield_blocked`, `amplified` from `RacerSummary`, `DuelFighterResult`, and `ServerMsg::DuelRoundResult`.

### 2.2 `Weapon::Bow`, `AttackKind::Arrow` & `marked` state
- `src/duel.rs`:
  - `Weapon`: `#[default] Sword, Bow, Katana, Hammer` (`#[serde(rename_all = "snake_case")]`).
    - `Weapon::from_opt(raw)`: `"bow" | "staff" | "book"` (ASCII case-insensitive) → `Weapon::Bow`; `"katana"` → `Katana`; `"hammer"` → `Hammer`; anything else → `Sword`.
    - `Weapon::as_str`: `Self::Bow => "bow"`.
    - `Weapon::random`: `0..4` (`Sword`, `Bow`, `Katana`, `Hammer`).
  - `AttackKind`: `Clash, Slash, Arrow, Iai, Smash, Parry`.
  - `FighterState`:
    ```rust
    pub struct FighterState {
        pub weapon: Weapon,
        pub hp: u8,
        pub iai_armed: bool,
        pub hammer_streak: u8,
        pub marked: bool,
        pub wpm: u32,
        pub accuracy: f64,
        pub clean_chars: bool,
        pub finished_prompt: bool,
        pub parry_success: bool,
    }
    ```
  - `FighterOutcome`:
    ```rust
    pub struct FighterOutcome {
        pub hp: u8,
        pub iai_armed: bool,
        pub hammer_streak: u8,
        pub marked: bool,
    }
    ```
  - `ExchangeOutcome`:
    ```rust
    pub struct ExchangeOutcome {
        pub attack_kind: AttackKind,
        pub winner_idx: Option<usize>,
        pub loser_idx: Option<usize>,
        pub damage: u8,
        pub crit: bool,
        pub parried: bool,
        pub marked_hit: bool,
        pub fighters: [FighterOutcome; 2],
    }
    ```
- `src/rooms.rs`:
  - Add `marked: bool` on `Racer` (initialized/reset to `false` at `Racer` creation for humans and bots, round-1 reset in `start_countdown_locked`, and `ClientMsg::Rematch`).
  - Add `marked: bool` on `RacerSummary` and `DuelFighterResult`.
  - Add `#[serde(skip_serializing_if = "std::ops::Not::not")] marked_hit: bool` on `ServerMsg::DuelRoundResult`. (The client reads `loser.marked` from `msg.fighters` to know whether a fresh Mark was applied.)
  - In `finish_duel_round_locked`, copy `hp`, `iai_armed`, `hammer_streak`, and `marked` from `out.fighters[0..2]` onto `inner.racers[active_indices[0..2]]` unconditionally (including on Clash).

### 2.3 Exact round-resolution rules (`src/duel.rs`)
1. `pick_duel_winner(a, b)` compares raw `a.wpm` vs `b.wpm` (returning `None` on `0` vs `0`, tiebreaking on `(a.accuracy - b.accuracy).abs() >= 0.05`, else `None`).
2. Initialize `fighters[i]` from `inputs[i]` with **`marked: false`** for both `0` and `1` — any Mark from the previous round expires automatically unless explicitly set below.
3. **Clash (`None`):** return `AttackKind::Clash`, `damage = 0`, `fighters` with both `marked = false`, preserving `iai_armed` and `hammer_streak`.
4. **Katana Parry (`can_attempt_parry(atk, def) && def.parry_success`):** `AttackKind::Parry`, `damage = 0`, `parried = true`, `fighters[wi].iai_armed = false`, `fighters[wi].hammer_streak = 0` if `Hammer`, `fighters[li].iai_armed = true`. Both `marked` stay `false` (existing Mark expires; no new Mark is applied).
5. **Hit (`!parried`):**
   - `Weapon::Bow`:
     - If `def.marked` (from the input snapshot): `marked_hit = true`, `crit = atk.accuracy >= 100.0 && atk.wpm > 0`, `damage = if crit { 3 } else { 2 }`, `fighters[li].marked = false` (Mark consumed, not re-applied).
     - Else: `damage = 1`, `fighters[li].marked = true` (applies Mark for the very next round only; `crit` stays `false` even at 100% accuracy).
     - `attack_kind = AttackKind::Arrow`.
   - `Weapon::Sword`, `Weapon::Katana`, `Weapon::Hammer`: unchanged (and `fighters[li].marked` stays `false`).
   - Apply `fighters[li].hp = def.hp.saturating_sub(damage)`, `fighters[li].iai_armed = false`, `fighters[li].hammer_streak = 0`.
6. **Note on `Bow vs Bow` mirror:** Because `marked` is stored per racer and defaults to `false` each round, if P1 hits P2 (R1: `P2.marked = true`) and P2 wins R2, P1 is unmarked (`P2` deals `1 dmg`, sets `P1.marked = true`) while `P2.marked` expires to `false`.

### 2.4 5 HP balance check
- **Bow vs Sword:** Sword deals `2 + 2 + 1 = 5` (3 wins, two @ 100%) or `1 × 5` (5 wins below 100%). Bow deals `1 + 3 + 1 = 5` (3 wins, one @ 100% on the Marked round) or `1 + 2 + 1 + 2 = 6` (4 wins below 100%). Bow rewards timing a clean 100% round after setting up Mark; Sword rewards steady 100% accuracy on single wins without needing back-to-back rounds.
- **Bow vs Hammer:** Hammer deals `1 + 2 + 3 = 6` (3 consecutive wins at any accuracy). Bow hits harder on a 2-win burst (`1 + 3 = 4` vs Hammer `1 + 2 = 3`) if the second shot is 100%, while Hammer still finishes faster without needing 100% accuracy (3 wins vs 4).
- **Bow vs Katana:** Katana can parry the Marked payoff round (blocking `2–3 dmg`, clearing Mark, and arming `5 dmg` Iai) or parry the opener (preventing Mark entirely).

---

## 3. Bow Visuals, Weapon Info Tooltips & Frontend Cleanup

### 3.1 Frontend Staff/Book/spell removal
- `static/index.html`: remove `<div id="spell-orb-strip" ...>` (line 941); update line 358 to `Cat Duel · 5 HP · ~10s rounds · Sword, Bow, Katana &amp; Hammer`.
- `static/styles.css`: remove `.word-el*`, `.spell-orb*` (lines ~873–936), `.duel-status-pill.is-shield`, and `.duel-status-pill.is-surge`.
- `static/js/weapons.js`: remove `ELEMENT_ORDER` and `ELEMENTS`.
- `static/js/duel-arena.js`: remove `ORB_ARC_OFFSETS`, `normalizeOrbs`, `drawBeamEffect`, `drawOrbArc`, `drawIceShield`, `localOrbs`, `setLocalOrbs`, `healPopups`, `spellMaxChars`, `fighterMaxChars`, `shieldBlocked`, `amplified`, and `litElements`. Update `drawChargeOrb` to accept `{ cx, cy, progress, color = '#7cf7ff', core = '#e6fbff' }` (used by Katana's Iai wind-up and optionally Bow's Marked draw glint).
- `static/js/typing-view.js`: remove `ELEMENTS`/`ELEMENT_ORDER` import, `spellOrbStripEl`, `spellTags`, `bankedOrbSet`, `currentLitOrbs`, `spellOrbEls`, `spellSummaryEl`, `clearSpellOrbs`, `updateSpellOrbs`, `getLitSpellElements`, and extra params on `renderWords(wordList)`.
- `static/js/app.js`: remove `spellOrbStripEl` option, `spellElements`/`bankedOrbs` params from `prepareBattleWords(words, dur, quoteSource = '')`, `view.clearSpellOrbs()`, and `litOrbs` from both `battleCallbacks.onProgress` calls.
- `static/js/battle.js`: simplify `promptForLocal(state)` to always return `{ words: state.words || [], quoteSource: state.quote_source || '' }`; remove `spellMaxChars` from `duelArena.setState` and `setLocalOrbs` calls from `ensureRoundLoaded` and `onProgress`.

### 3.2 Bow sprite, arrow animation, reticle & HUD
- **`static/js/weapons.js`:**
  - Replace `'staff'` entry with `id: 'bow'`, `label: 'Bow'`, `summary: '1 dmg + Mark · 2–3 next'`, and add `description` on all 4 `WEAPONS` entries (exact copy in §3.3).
  - `sanitizeWeapon(raw)`: map `'staff'` and `'book'` → `'bow'`; return `'sword'` if not in `WEAPON_IDS`.
  - `drawWeapon(ctx, 'bow', opts)` (`fillRect`-only): curved wooden recurve bow (`#2d1a10` outline, `#754624` / `#9c6234` limbs, `#e6b036` gold grip wrap), taut silver/cream bowstring (`#e2e8f0`), and nocked arrow (wooden shaft, `#f1f5f9` steel tip, `#ff5d5d` crimson fletching). When `aura === 'aim'`, render a pulsing gold/crimson sparkle glint (`#ffe48f` / `#ff5d5d`) around the arrowhead.
  - `renderWeaponPreview`: anchor `{ x: 10, y: 16 }` for `'bow'`.
- **`static/js/duel-arena.js` (`fillRect`-only):**
  - `weaponAuraFor(fighter, opponent)`: return `'aim'` when `sanitizeWeapon(fighter.weapon) === 'bow' && Boolean(opponent?.marked)`.
  - `drawMarkReticle(ctx, cx, cy, animTime)`: pulsing crimson (`#ff4d5a`) and gold (`#ffe05c`) target brackets/crosshair (4 corner pixels, 4 axis ticks, pulsing center pip) drawn at `(catX + 16, catY - 12 + bob)` above any non-KO fighter with `fighter.marked === true`.
  - `drawArrowEffect(ctx, { fromX, toX, y, progress, markedHit, crit })`: fast horizontal pixel arrow flying from `fromX` to `toX` (facing right or left via `dir = Math.sign(toX - fromX) || 1`). Standard: `#85522d` shaft, `#f1f5f9` tip, `#ff5d5d` fletching. `markedHit`: glowing `#ff5d5d` / `#ffbe3b` shaft + fading trail bars. `markedHit && crit`: bright `#ffe05c` / `#ffffff` piercing shaft + longer flare trail.
  - `burstTFor('arrow') = 0.30`.
  - `drawDuelFrame` `kind === 'arrow'`:
    - `t < 0.20`: bow draw-back (`angle: -0.25 * p`), plus pulsing `chargeOrb` (`#ffe05c` / `#ff5d5d`) on `tipX` when `action.markedHit`.
    - `0.20 <= t < 0.30`: arrow zips from `tipX` to defender (`hitX`).
    - `0.30 <= t < 0.80`: impact flash, recoil (heavier on `markedHit` / `crit`), and floating text: `BULLSEYE! -3` (`#ffe05c`) when `markedHit && crit`, `MARK! -2` (`#ff9f1c`) when `markedHit`, else `-1` (`#ff7b89`).
    - `t >= 0.80`: settle & `KO!` if `action.ko`.
  - `kind === 'parry'` and `qte` branches: replace `isStaffAtk` with `isBowAtk = attackerWeapon === 'bow'`, animating the bow draw-back and arrow flying to `guardX` (deflected with `PARRY!` sparks on parry).
  - `renderStatusHtml` & `syncHud`: store `marked: Boolean(f.marked)` on `leftFighter` / `rightFighter` in `setState` and `triggerRoundResult`; include `l?.marked` / `r?.marked` in `syncHud`'s `lastHudKey`; append `<span class="duel-status-pill is-marked">MARKED</span>` when `f.marked`. Add `.duel-status-pill.is-marked { background: #ff6b7a; color: #1b1124; }` in `static/styles.css`.
  - `triggerRoundResult` banner for `arrow` (setting `markedHit: Boolean(msg.marked_hit)` on `action`):
    - `msg.marked_hit && msg.crit`: `MARKED CRIT! ${wName} deals ${msg.damage} dmg${koTag}`
    - `msg.marked_hit`: `MARKED SHOT! ${wName} deals ${msg.damage} dmg${koTag}`
    - unmarked: `ARROW! ${wName} deals ${msg.damage} dmg${loser?.marked && !msg.ko ? ' · MARKED!' : ''}${koTag}`
    - Mark `big = Boolean(msg.crit || msg.marked_hit || attackKind === 'iai' || attackKind === 'parry')`.
  - Impact sparks in `renderFrame` for `k === 'arrow'`: gold/white on `crit`, orange/crimson on `markedHit`, crimson/cream on normal shot.

### 3.3 Verbose weapon descriptions & per-card info (`i`) tooltips
- **`WEAPONS` copy (`static/js/weapons.js`):**
  - **Sword** (`summary: '1 dmg · 2 dmg @ 100%'`):
    `"Reliable precision blade. Win a round to deal 1 dmg, or hit 100% accuracy on a winning round for a 2 dmg CRIT. Best for consistent typists who stay clean under pressure."`
  - **Bow** (`summary: '1 dmg + Mark · 2–3 next'`):
    `"Setup-and-punish ranged weapon. A normal winning hit deals 1 dmg and Marks your opponent for the very next round only. Win again while they're Marked to consume Mark for 2 dmg — or 3 dmg at 100% accuracy. Mark expires if you lose, clash, or get parried."`
  - **Katana** (`summary: 'Parry QTE → 5 dmg Iai'`):
    `"High-risk counter blade. Normal wins deal 1 dmg. If you lose a round with 100% accuracy (finishing the prompt, or typing ≥30 WPM and ≥50% of your opponent's WPM), press Space during the parry window to block all damage and arm Iai. Your next win at 100% accuracy unleashes a 5 dmg one-shot (99% or less deals 1 dmg and spends Iai)."`
  - **Hammer** (`summary: '1→2→3 dmg win streak'`):
    `"Pure momentum brawler. Consecutive round wins ramp your damage from 1 to 2 to 3 dmg (capped at 3) regardless of accuracy — no 100% crit required. Losing a round or getting parried resets your streak back to 0."`
- **Picker markup & behavior (`static/js/battle.js`, `static/styles.css`):**
  - Inside `buildWeaponCards(container)` (which populates all 3 grids: `#train-weapon-grid`, `#entry-weapon-grid`, `#wait-weapon-grid`), derive a unique prefix from `container.id || 'weapons'` so `tipId = `${prefix}-tip-${w.id}`` stays unique across pickers.
  - Render each card as:
    ```html
    <div class="weapon-card-wrap">
      <button type="button" class="weapon-card" data-weapon-id="bow">…</button>
      <div class="weapon-card-info">
        <button type="button" class="card-info-btn weapon-info-btn" aria-label="How to use Bow" aria-expanded="false" aria-controls="…" aria-describedby="…">
          <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.5" r="1.4" fill="currentColor"/><path d="M12 11.5v5.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>
        </button>
        <p id="…" class="weapon-card-tip" role="tooltip"><strong>Bow:</strong> …</p>
      </div>
    </div>
    ```
  - Clicking `.weapon-info-btn` calls `e.stopPropagation()`, closes any other open `.weapon-card-info`, and toggles `.is-open` + `aria-expanded` on itself without calling `selectWeapon`.
  - Register a single controller-scoped document `click` listener (closing open `.weapon-card-info` when `!e.target?.closest?.('.weapon-card-info')`) and `keydown` listener (closing on `Escape` and blurring `.weapon-info-btn` if focused).
  - CSS (`static/styles.css`): set `position: relative` on `.weapon-picker-grid`. Give `.weapon-card-wrap` `display: grid; grid-template: 1fr / 1fr;` (no `position: relative`), with `.weapon-card` spanning `grid-area: 1 / 1; width: 100%; height: 100%;` and `.weapon-card-info` placed at `grid-area: 1 / 1; align-self: start; justify-self: end; margin: 4px 4px 0 0; z-index: 2; position: static;`. Style `.weapon-info-btn` at `20px × 20px` (with the existing `.card-info-btn::after` `-6px` hit-area expansion) so it never overlaps the centered weapon preview canvas. Because `.weapon-card-wrap` and `.weapon-card-info` are `position: static`, `.weapon-card-tip` (`position: absolute; top: calc(100% + 6px); left: 0; right: 0; z-index: 25; text-align: left;`) anchors to `.weapon-picker-grid` and spans the full width of the picker row with pure CSS hover (`@media (hover: hover) and (pointer: fine)`), `.is-open`, and `:focus-visible`.

---

## 4. Error Handling & Edge Cases

- **Legacy saved weapon IDs:** `'staff'` and `'book'` map to `'bow'` / `Weapon::Bow` in both `Weapon::from_opt` and `sanitizeWeapon`; unknown strings default to `'sword'`.
- **Unmarked 100% Bow hit:** `crit` MUST stay `false` and `damage` MUST stay `1` (the `3 dmg` bonus applies only when `def.marked` is `true`).
- **Mark 1-round expiry:** Loss, Clash, and Katana Parry all clear `marked` to `false` on both fighters; `finish_duel_round_locked` writes back both fighters unconditionally so Clash does not leave a stale `marked = true`.
- **Bow vs Katana parry:** Parrying a `1 dmg` Bow hit leaves Katana unmarked (`marked = false`); parrying a `2–3 dmg` Marked Bow hit blocks all damage and clears the existing Mark (`marked = false`).
- **KO on Bow hit:** If an unmarked Bow hit drops the defender to `0 HP`, the banner omits `· MARKED!` (shows `· KO!`), and `drawDuelFrame` skips the reticle once `koRevealT` flips `lKo`/`rKo` to `true`.
- **Multiple weapon pickers in DOM:** Using `${container.id}-tip-${w.id}` guarantees unique `id` / `aria-controls` / `aria-describedby` across Solo Train, 1v1 Entry, and Waiting Room. Also selecting a weapon closes any open weapon info tooltip, and `battle.exit()` / `showSubView` clears open tooltips.
- **No hover-trap on touch:** Hover CSS sits strictly inside `@media (hover: hover) and (pointer: fine)`; touch devices toggle strictly on click/tap.
- **No nested `<button>`:** `.weapon-card` and `.weapon-info-btn` are siblings inside `.weapon-card-wrap`.

---

## 5. Testing & Verification Plan (TDD)

1. **`src/duel.rs`:**
   - `Weapon::from_opt` maps `"bow"`, `"staff"`, `"book"` (case-insensitive) to `Weapon::Bow`, unknown/`None` to `Weapon::Sword`.
   - Bow combat matrix: unmarked win (95% and 100% acc) → `AttackKind::Arrow`, `damage = 1`, `crit = false`, `marked_hit = false`, `fighters[li].marked = true`; marked win (95%) → `damage = 2`, `crit = false`, `marked_hit = true`, `fighters[li].marked = false`; marked win (100%) → `damage = 3`, `crit = true`, `marked_hit = true`, `fighters[li].marked = false`; Mark expires on loss, Clash, and Katana parry; Katana parry prevents applying new Mark; Bow vs Bow mirror flips Mark cleanly without leaking; Sword/Katana/Hammer unchanged.
2. **`src/rooms.rs`:**
   - Multi-round duel test: `SetWeapon("bow")` (and `"staff"`/`"book"` alias), Round 1 hit sets `marked: true` in `DuelRoundResult` and `RoomState` (no `spell_words`/`spell_elements`), Round 2 win at 100% deals `3 dmg` with `marked_hit: true` and `marked: false`, Round 3 re-marks and Round 4 Clash clears `marked: false`, `Rematch` resets `marked: false`.
   - Update existing `room.tick` / `start_countdown_locked` calls in tests to drop `&hub.spell_pool` and remove obsolete spell/orb tests.
3. **`tests/duel-weapons.test.mjs`:**
   - `WEAPONS` ids are `['sword', 'bow', 'katana', 'hammer']`, all 4 have non-empty `summary` and `description` (`description.length > summary.length`), `sanitizeWeapon('staff') === 'bow'`, `sanitizeWeapon('book') === 'bow'`, `weaponLabel('bow') === 'Bow'`.
   - `drawWeapon` renders Bow (`fillRect`-only) with distinct `aura: 'aim'` output.
   - `drawDuelFrame` renders `arrow` (normal, `markedHit`, `markedHit && crit`), `parry` vs Bow, `qte` vs Bow, `drawMarkReticle` when `marked: true`, and `MARKED` pill / `syncHud` cache invalidation / all 3 `arrow` banners (including KO omitting `· MARKED!`).
   - `static/index.html` contains `Sword, Bow, Katana &amp; Hammer` and omits `spell-orb-strip`; `static/styles.css` defines `.duel-status-pill.is-marked` and `.weapon-card-tip` and omits `.spell-orb` / `.word-el`.
   - Remove obsolete `#spell-orb-strip` / `ELEMENTS` / orb tests.
4. **`tests/battle-routing.test.mjs`:**
   - Bow fighter loads standard short `words` (no `spell_words`), and the waiting-room roster displays `Bow` (including when given the legacy `'staff'` id).
   - Per-card `.weapon-info-btn`: 4 info buttons with unique `aria-controls` matching tooltip `id`s; clicking `i` opens `.is-open`, updates `aria-expanded="true"`, closes other open tips, and does NOT call `set_weapon` or change selected weapon; `Escape` and outside-click close it.
5. **Local verification gates:**
   - `cargo test`
   - `cargo build`
   - `node --check static/js/*.js`
   - `node --test tests/*.test.mjs`
   - Leftover audit: `rg -n -i "spells\.txt|SpellPool|spell_words|spell_elements|spell-orb|word-el|drawOrbArc|drawBeamEffect" src/ static/ tests/ Dockerfile` returns 0 matches.
   - Restart local server on `http://127.0.0.1:3123` (local-only, no `git push`).
