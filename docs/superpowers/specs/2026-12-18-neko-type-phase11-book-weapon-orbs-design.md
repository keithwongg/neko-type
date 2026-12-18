# Neko Type Phase 11 — Book Weapon & Persistent Elemental Orbs Design

**Date:** 2026-12-18
**Status:** Draft for review (local-only until user requests push/deploy)
**Base commit:** `fd4c0aa`

---

## 1. Problem & Goal

The existing **Staff** weapon (`Weapon::Staff`) in 1v1 Cat Duels (`5 HP`, `10s` rounds) feels frustrating and flat for three reasons:
1. **Identical elements:** `resolve_exchange` in `src/duel.rs` only counts how many of the 4 elemental words were typed (`0–1 → 1 dmg`, `2–3 → 2 dmg`, `4 → 3 dmg`). Fire, Ice, Earth, and Air have no individual identity.
2. **All-or-nothing WPM check:** Rare ~9-char words from `data/spells.txt` slow down typing compared to an opponent on familiar short quotes. Losing a round by 1 WPM discards every orb typed that round with zero payoff.
3. **Unreachable 4/4 below ~95–100 WPM:** The 12-word prompt (~83 chars) puts the 4th elemental word at index `10` (~char 78). At 60–80 WPM in 10 seconds, a typist only reaches ~50–67 chars (2–3 orbs).

### Agreed outcome & constraints
- Replace **Staff** with **Book** (display label and floating pixel-art open spellbook sprite).
- Keep the internal weapon ID `'staff'` (`Weapon::Staff`) so saved `localStorage` picks and existing wire records stay valid; also accept `'book'` as an alias in `Weapon::from_opt` and `sanitizeWeapon`.
- Float glowing pixel-art elemental **orbs in a 4-slot arc above the Book cat** on `#duel-canvas` (inspired by *Slay the Spire*'s Defect), popping in live as each elemental word is completed accurately.
- **Persistent across rounds:** Lit orbs carry over across rounds until the fighter collects all 4 unique elements and fires **Elemental Surge** (or gets Surge parried by Katana), clearing all 4.
- **Accuracy rule:** Exact final word match (`typed == target`, backspace allowed) — server-verified via the existing `count_lit_elements` helper, rewarding typo correction on hard words.
- **Distinct element effects (Approach A — Utility on Channel, Burst on Win):** Each element has its own effect, with defensive/tempo help triggering even on losing rounds while *damage* still requires winning WPM, keeping `5 HP` duels balanced against Sword, Katana, and Hammer.
- **Scope guardrails:** Keep `DUEL_MAX_HP = 5`, `DUEL_ROUND_SECS = 10`, and `SPELL_WORD_COUNT = 12` (8 common + 4 non-adjacent hard words from `data/spells.txt`). Do not modify Sword, Katana, or Hammer rules, DB schema, or dependencies. Keep all changes local until explicitly asked to push/deploy.

---

## 2. Combat Rules & Data Flow (Rust)

### 2.1 Canonical elements & bitmask helpers (`src/duel.rs`)
Add compact canonical helpers on `Element` (preserving existing `snake_case` serialization):
- `pub const CANONICAL_ELEMENTS: [Element; 4] = [Element::Fire, Element::Ice, Element::Earth, Element::Air];`
- `pub const ALL_ORBS_MASK: u8 = 0b1111;`
- `pub const AIR_WPM_BONUS_PCT: u32 = 12;`
- `pub const AIR_WPM_BONUS_MIN: u32 = 6;`
- `Element::bit(self) -> u8` (`Fire = 1`, `Ice = 2`, `Earth = 4`, `Air = 8`) and `Element::slot(self) -> usize` (`0..=3`).
- `pub fn elements_to_mask(elems: &[Element]) -> u8`
- `pub fn mask_to_elements(mask: u8) -> Vec<Element>` — returns deduplicated elements in canonical order `[Fire, Ice, Earth, Air]`.

`Weapon::from_opt` accepts both `"staff"` and `"book"` (ASCII case-insensitive) as `Weapon::Staff`.

### 2.2 Persistent state & wire contract (`src/duel.rs`, `src/rooms.rs`)
- **`Racer` (internal):** add `orb_mask: u8` and `shield: u8` (`0` or `1`).
- **`FighterState`:** add `pub orb_mask: u8` and `pub shield: u8`.
- **`FighterOutcome` (new struct in `src/duel.rs`):**
  ```rust
  #[derive(Clone, Copy, Debug, PartialEq, Eq)]
  pub struct FighterOutcome {
      pub hp: u8,
      pub iai_armed: bool,
      pub hammer_streak: u8,
      pub orb_mask: u8,
      pub shield: u8,
      pub healed: bool,
  }
  ```
- **`ExchangeOutcome`:** replace the asymmetric `updated_attacker_*` / `updated_defender_*` fields with `pub fighters: [FighterOutcome; 2]` (indexed `0` for `a`, `1` for `b`) and add `pub shield_blocked: bool`. This ensures `finish_duel_round_locked` applies both fighters' updated `hp`, `orb_mask`, and `shield` uniformly on **Clash** as well as Win/Loss/Parry.
- **`RacerSummary` & `DuelFighterResult`:** add:
  - `orbs: Vec<Element>` (produced via `mask_to_elements(r.orb_mask)`).
  - `shield: u8` (`0` or `1`).
  - `healed: bool` (on `DuelFighterResult` only, `#[serde(skip_serializing_if = "std::ops::Not::not")]`).
- **`ServerMsg::DuelRoundResult`:** add `#[serde(skip_serializing_if = "std::ops::Not::not")] shield_blocked: bool`.
- **`lit_elements` semantics on `DuelParryQte` and `DuelRoundResult`:** For a `Weapon::Staff` attacker, `lit_elements` holds `mask_to_elements(attacker_merged_mask)` (the full `0..=4` set of banked + newly typed orbs powering that attack), even when a 4/4 Surge subsequently clears the attacker's persisted `orb_mask` back to `0`. This keeps beam colors, QTE wind-up, and `BEAM (k/4)!` / `ELEMENTAL SURGE (4/4)!` banners aligned with the actual attack.
- **State resets:** Reset `orb_mask = 0` and `shield = 0` everywhere `iai_armed` and `hammer_streak` are initialized or cleared (`Racer` creation, round-1 start in `start_countdown_locked`, and `ClientMsg::Rematch`).
- **Deliberate omission (Ponytail):** Do not alter `ClientMsg::Progress` or `ServerMsg::RaceTick` for mid-round opponent orbs. The local player sees their own orbs update on every keystroke; both fighters' persisted/newly earned orbs sync on `RoomState` and `DuelRoundResult`.

### 2.3 Missing-first prompt ordering (`SpellPool::generate_prompt`)
Keep `SPELL_WORD_COUNT = 12` with non-adjacent elemental slots `[1..=2, 4..=5, 7..=8, 10]` and shared `inner.spell_words` across the room.
- Update `SpellPool::generate_prompt` to accept `owned_counts: [u8; 4]` (indexed by `Element::slot()`).
- Order the 4 elements via:
  ```rust
  let mut elements = CANONICAL_ELEMENTS;
  elements.shuffle(rng);
  elements.sort_by_key(|el| owned_counts[el.slot()]);
  ```
  Because `sort_by_key` is stable, ties stay uniformly shuffled while less-owned elements always fill earlier slots:
  - Non-mirror (1 active Book fighter): missing elements always land first, so 60–80 WPM typists reliably complete 4/4 in ~2 rounds.
  - Mirror (2 active Book fighters): elements missing for *both* come first, then missing for *one*, then owned by *both* — identical shared prompt for both fighters, no RNG deadlock.
- In `src/rooms.rs`, compute `owned_counts` across active (`!r.spectating && r.weapon == Weapon::Staff`) racers immediately before calling `generate_prompt`.

### 2.4 Exact round-resolution order (`src/duel.rs`)
Let `merged_orbs(f)` return `(f.orb_mask | elements_to_mask(&f.lit_elements)) & ALL_ORBS_MASK` when `f.weapon == Weapon::Staff`, and `0` otherwise.

1. **Merge orbs (both fighters):** For `f` in `[a, b]`, compute `merged = merged_orbs(f)` and `newly_lit = merged & !f.orb_mask`. Initialize `out[i]` with `f.hp`, `f.iai_armed`, `f.hammer_streak`, `orb_mask = merged`, `shield = f.shield.min(1)`, `healed = false`.
2. **Ice — shield before damage (both fighters):** If `newly_lit & Element::Ice.bit() != 0`, set `out[i].shield = 1` (capped at `1`; persists across rounds until consumed by an incoming hit). Lighting Ice on a losing round immediately guards that round's hit.
3. **Air — effective WPM & winner (`effective_wpm`, `pick_duel_winner`):**
   - `pub fn effective_wpm(f: &FighterState) -> u32`: if `f.weapon == Weapon::Staff && f.wpm > 0 && merged_orbs(f) & Element::Air.bit() != 0`, return `f.wpm.saturating_add((f.wpm * AIR_WPM_BONUS_PCT / 100).max(AIR_WPM_BONUS_MIN))`; else `f.wpm`.
   - `pick_duel_winner` compares `effective_wpm(a)` vs `effective_wpm(b)`, keeping the existing `0.05` accuracy tiebreak and `Clash` on `0` vs `0` or exact tie. Displayed/saved `net_wpm` in `DuelFighterResult` and `Standing` remains raw `sc.wpm`.
   - `can_attempt_parry` continues to compare against real `atk.wpm` (no hidden threshold shift for Katana defenders).
   - Both the Katana QTE branch in `src/rooms.rs` and `resolve_exchange` call `pick_duel_winner(a, b)`, so they always agree on the winner.
4. **Exchange (skipped on Clash):** Given `Some((wi, li))` with `(atk, def)`:
   - **Katana Parry (`can_attempt_parry(atk, def) && def.parry_success`):** `attack_kind = Parry`, `damage = 0`, `parried = true`, `out[wi].iai_armed = false`, `out[li].iai_armed = true`, `out[wi].hammer_streak = 0` if `Hammer`. If `atk.weapon == Weapon::Staff && out[wi].orb_mask == ALL_ORBS_MASK`, clear `out[wi].orb_mask = 0` (Surge countered); otherwise keep `out[wi].orb_mask`. Defender's `shield` is untouched.
   - **Hit:** Compute `(attack_kind, raw_damage, crit, amplified)`:
     - `Weapon::Staff`:
       - `out[wi].orb_mask == ALL_ORBS_MASK` → `(Beam, 3, false, true)` and clear `out[wi].orb_mask = 0`.
       - `out[wi].orb_mask & Element::Fire.bit() != 0` → `(Beam, 2, false, false)`.
       - otherwise → `(Beam, 1, false, false)`.
     - `Weapon::Sword`, `Weapon::Katana`, `Weapon::Hammer`: unchanged.
   - **Shield absorb:** If `out[li].shield > 0 && raw_damage > 0`, set `damage = raw_damage - 1`, `out[li].shield = 0`, `shield_blocked = true`; else `damage = raw_damage`, `shield_blocked = false`.
   - **Apply damage & defender debuff resets:** `out[li].hp = out[li].hp.saturating_sub(damage)`, `out[li].iai_armed = false`, `out[li].hammer_streak = 0`.
   - In `finish_duel_round_locked`, when `!out.parried`, increment `rounds_won += 1` and `total_damage += u32::from(out.damage)` even if `shield_blocked` reduced a `1 dmg` hit to `0` (the attacker still won the WPM race).
5. **Earth — heal after damage if alive (both fighters, including Clash/loss/parry):** For `i` in `0..2`, if `newly_lit[i] & Element::Earth.bit() != 0 && out[i].hp > 0 && out[i].hp < DUEL_MAX_HP`, set `out[i].hp += 1` and `out[i].healed = true`.
6. **Write-back (`finish_duel_round_locked`):** Copy `hp`, `iai_armed`, `hammer_streak`, `orb_mask`, and `shield` from `out.fighters[0..2]` onto `inner.racers[active_indices[0..2]]` unconditionally (even when `winner_idx` is `None`), and populate `DuelFighterResult.healed` from `out.fighters[slot].healed`.

### 2.5 5 HP balance check
- **50 WPM Book (~42 on spells) vs 100 WPM Sword:** Book never wins WPM (`42 + 6 = 48 < 100`), so Sword takes `0` dmg. Book absorbs `1` dmg via Ice and heals `1` HP via Earth once per cycle (4/4 stays armed without clearing, so no repeat Ice/Earth); Sword wins `5–0` in ~4 rounds (with normal crits) or vs Hammer `1→2→3` in 4 rounds.
- **80 WPM Book (~70 on spells) vs 80 WPM Sword:** Book typically earns 2 orbs in R1 (surviving via Ice/Earth), triggers Air (`70 → 78`) + 4/4 in R2, and trades into a `3 dmg` Surge on win — 3–5 rounds, roughly even.
- **Fast Book (95+ WPM) winning R1 (Fire + 2 orbs = `2 dmg`) and R2 (Surge = `3 dmg`):** `2 + 3 = 5` KO in 2 wins (matching Katana's 2-round parry → Iai ceiling, and gated behind beating the opponent twice on rare words with clean elemental words). Without Fire on R1, it is a 3-win KO (`1 + 3 + 1`).

---

## 3. Visuals, UI & Client Wiring (Frontend)

### 3.1 Book label, alias & sprite (`static/js/weapons.js`, `static/index.html`)
- Update `WEAPONS` entry for `id: 'staff'`:
  - `label: 'Book'`
  - `summary: 'F:+1 dmg · I:shield · E:+1 hp · A:+12% wpm · 4/4:3 dmg'`
- Update `sanitizeWeapon(raw)` to map `'book'` → `'staff'` before validating against `WEAPON_IDS`.
- Update `static/index.html` 1v1 hub subtitle (`Sword, Book, Katana & Hammer`).
- Export `ELEMENT_ORDER = ['fire', 'ice', 'earth', 'air']` (reused by `duel-arena.js` and `typing-view.js`) and add short `effect` strings on `ELEMENTS` (`'+1 dmg'`, `'shield'`, `'+1 hp'`, `'+12% wpm'`).
- Replace the `id === 'staff'` branch of `drawWeapon` with a `fillRect`-only **floating open spellbook**: violet/indigo cover (`#4c2a85` / `#2a164d`), gold trim/spine (`#e6b036` / `#ffe48f`), tilted cream open pages (`#fff6e5` / `#dfd2ba`), subtle ink lines, and a glowing hovering rune pixel above the spine tinted by `element` (default `#a86bff`, pulsing with `animTime`). When `aura === 'surge'`, add a soft pulsing golden-white pixel sparkle halo.
- Update `renderWeaponPreview` anchor for `id === 'staff'` to `{ x: 12, y: 15 }` (centered in `24×24`).

### 3.2 Canvas orb arc, shield & heal FX (`static/js/duel-arena.js`)
- Keep all drawing **`fillRect`-only** (compatible with mock canvas tests — no `arc`, `stroke`, or `beginPath`).
- Add `3×5` bitmaps for `'F'` and `'+'` to `PIXEL_FONT`.
- Update `weaponAuraFor(fighter)`: return `'surge'` when `sanitizeWeapon(fighter.weapon) === 'staff' && (fighter.orbs?.length || 0) >= 4`.
- **`drawOrbArc(ctx, cx, cy, bankedSet, liveSet, animTime)`:**
  - Drawn for each non-KO fighter whose weapon is `'staff'` (both left and right cats), with `cx = catX + 16`, `cy = catY - 2`.
  - Four fixed canonical slots in `ELEMENT_ORDER` (`fire`, `ice`, `earth`, `air`) at offsets `(-18, -4)`, `(-7, -14)`, `(+7, -14)`, `(+18, -4)`, each bobbing vertically by `Math.round(Math.sin(animTime * 3.8 + i * 1.4))`.
  - **Unlit:** faint `7×7` hollow pixel ring (`rgba(255, 255, 255, 0.24)` edges, 4 `fillRect` bars).
  - **Lit (in `bankedSet` or `liveSet`):** soft `9×9` translucent halo (`globalAlpha` 0.28, brighter 0.48 when `liveSet`-only or at 4/4 Surge), `7×7` dark outline (`#1b1124`), `5×5` element `color`, `2×2` top-left `core` highlight, plus `1×` `drawPixelText` letter (`F`, `I`, `E`, `A`) at `(ox + 4, oy + 4)` (corner badge, readable for color-blind players).
  - For the local player during `racing`, merge `localOrbs` as `liveSet` with persisted `fighter.orbs` as `bankedSet`; for opponents/spectators or outside `racing`, `liveSet` is empty.
- **Ice Shield visual & shatter FX:**
  - When `!ko && (fighter.shield || 0) > 0`, draw a translucent cyan vertical barrier (`#2cb8ff` / `#7cf7ff`) at `lx + 30, ly + 4` (left) or `rx, ry + 4` (right), `2×20` px with subtle alpha pulse.
  - On `triggerRoundResult`, store `shieldBlocked: Boolean(msg.shield_blocked)` on `action`. When the burst fires and `shieldBlocked` is true, spawn 8 cyan ice-shard sparks on the defender. Across all hit branches (`slash`, `beam`, `smash`, `iai`), when `action.shieldBlocked && action.damage === 0`, skip the defender's `blink` hit-tint and display `BLOCKED!` in `#7cf7ff` instead of `-0`.
- **Earth Heal visual:**
  - Maintain a small `healPopups` array (`{ side, t, duration: 0.9 }`) drawn via `drawPixelText` as `+1` in `#6ad476` drifting upward from the healed cat's head (so it never collides with or replaces the primary damage `floatingText`).
  - On `triggerRoundResult`, for each fighter `f` with `f.healed`, push a heal popup and spawn 8 green sparkle pixels.
- **HUD status pills & banner (`syncHud`, `renderStatusHtml`, `triggerRoundResult`):**
  - Store `orbs` (array of element strings, default `[]`) and `shield` (`0` or `1`) on `leftFighter` / `rightFighter` in `setState` and `triggerRoundResult`, and include both in `syncHud`'s `lastHudKey` cache key.
  - In `renderStatusHtml`, add `<span class="duel-status-pill is-shield">SHIELD</span>` when `f.shield > 0`, and `<span class="duel-status-pill is-surge">SURGE READY</span>` when `w === 'staff' && (f.orbs?.length || 0) >= 4`. Style both in `static/styles.css` alongside `.is-iai` / `.is-hammer`.
  - Append ` · SHIELD` to the hit banner when `msg.shield_blocked` is true, and append ` · ${f.name} +1 HP` for each fighter in `msg.fighters` with `f.healed === true` (including on Clash). For `smash`, display `SMASH! ${wName} deals ${msg.damage} dmg` when `msg.shield_blocked` is true (avoiding `SMASH ×0!` or misleading `SMASH ×1!` on a blocked `×2` hit).
- **New method & lifecycle:**
  - Export `setLocalOrbs(orbs)` on the `createDuelArena` handle (stores a normalized array of element ids).
  - Clear `localOrbs = []` when `!racing` in `setState`, in `triggerRoundResult`, and in `reset()`. Clear `healPopups = []` in `reset()`.

### 3.3 Compact effect legend & typing wiring (`typing-view.js`, `app.js`, `battle.js`)
- **`static/js/typing-view.js`:**
  - Update `renderWords(wordList, spellElements = null, bankedOrbs = null)` (optional 3rd param, backwards-compatible). Store `bankedOrbSet` (normalized `Set` of valid element ids) and `currentLitOrbs` (`[]`).
  - When `spellOrbStripEl && validTags.length > 0`, render the 4 chips in canonical `ELEMENT_ORDER` (matching the canvas orb arc left-to-right), each showing `${meta.code} ${meta.effect}` (e.g. `F +1 dmg`, `I shield`, `E +1 hp`, `A +12% wpm`), plus `.spell-orb-summary`.
  - In `updateSpellOrbs(typed, activeIndex)`, compute `currentLitOrbs` (unique element ids whose prompt word is reached and matches `typed[tag.index] === target`), toggle `.is-banked` (in `bankedOrbSet`) and `.is-lit` (in `bankedOrbSet` or `currentLitOrbs`), and update `.spell-orb-summary` using the union size `total`:
    - `total >= 4` → `4/4 SURGE READY!`
    - `hasFire` → `${total}/4 · 2 dmg`
    - else → `${total}/4 · 1 dmg`
  - Expose `getLitSpellElements()` returning a shallow copy of `currentLitOrbs` (empty when not on a spell prompt; cleared in `clearSpellOrbs()`).
- **`static/js/app.js`:**
  - Update `prepareBattleWords(words, dur, quoteSource = '', spellElements = null, bankedOrbs = null)` to forward `bankedOrbs` to `view.renderWords`.
  - Include `litOrbs: view.getLitSpellElements()` in both `battleCallbacks.onProgress(...)` payloads (and read `litOrbs` in `battle.js`).
- **`static/js/battle.js`:**
  - In `promptForLocal(state)`, also return `bankedOrbs: Array.isArray(me?.orbs) ? me.orbs : []` for a Book fighter (`null` otherwise), and pass it to `typingHost.prepareBattleWords`.
  - Reset `duelArena.setLocalOrbs([])` whenever preparing a new round's prompt (or when `promptForLocal` is not a spell prompt).
  - In `onProgress`, call `duelArena.setLocalOrbs(litOrbs)` when `activeRaceStyle === 'duel'`.

---

## 4. Error Handling & Edge Cases

- **Unknown/corrupt client weapon strings:** `Weapon::from_opt` and `sanitizeWeapon` accept `'staff'` and `'book'` and default anything else to `'sword'`.
- **Air tailwind at 0 WPM:** `effective_wpm` returns `0` when `f.wpm == 0`, so an idle Book cat with Air held cannot beat an opponent who typed 1–5 WPM.
- **Ice shield when already at 1:** `shield` is clamped to `1` (never stacks to `2`).
- **Earth heal on lethal hit:** Applied strictly after damage subtraction only when `hp > 0`, so Earth cannot resurrect a cat knocked to `0 HP`.
- **Katana QTE + Air tailwind:** Both QTE eligibility and `resolve_exchange` call `pick_duel_winner`, so the defender never enters a QTE for a round they would actually win.
- **Clash with new orbs / Ice / Earth:** Both fighters' `hp`, `orb_mask`, and `shield` are written back unconditionally even when `winner_idx` is `None`.
- **Missing optional fields in legacy/test JSON:** JS defaults `f.orbs || []`, `f.shield || 0`, `Boolean(f.healed)`, and `Boolean(msg.shield_blocked)`.
- **Backspace while typing:** Backspacing a newly typed elemental word removes it from `currentLitOrbs` (and drops the live preview orb on the canvas), while orbs already in `bankedOrbSet` / `fighter.orbs` remain lit.

---

## 5. Testing & Verification Plan (TDD)

1. **`src/duel.rs` unit tests:**
   - `Weapon::from_opt` maps `"staff"` and `"book"` (case-insensitive) to `Weapon::Staff`.
   - `SpellPool::generate_prompt` orders missing elements ahead of owned elements for both single-Book (`[1, 0, 1, 0]`) and mirror (`[2, 1, 0, 1]`) counts while keeping non-adjacent slots.
   - `resolve_exchange` + `pick_duel_winner` matrix: Fire `+1` dmg on win; Ice grants `shield = 1` before damage (blocks `1 → 0`, `2 → 1`, Iai `5 → 4`, never stacks past `1`); Earth heals `+1` on win/loss/clash when `0 < hp < 5`, does not heal above `5`, does not revive at `0`; Air adds `max(6, floor(wpm * 12 / 100))` when `wpm > 0` and stays `0` at `wpm == 0` (while `can_attempt_parry` uses raw `atk.wpm`); 4/4 Surge deals `3 dmg`, sets `amplified = true`, emits all 4 in `lit_elements`, and clears `orb_mask = 0`; 4/4 Surge stays armed on loss/clash; Katana parry clears 4/4 Surge (`orb_mask = 0`) and preserves `< 4` orbs; Clash writes back `orbs`, `shield`, and `hp`.
2. **`src/rooms.rs` integration tests:**
   - Multi-round duel persists `orbs` and `shield` in `RoomState` and `DuelRoundResult`, triggers `healed` / `shield_blocked`, orders Round 2's missing elements first, honors Air tailwind in the Katana QTE gate, preserves orb/shield/heal updates on Clash, and resets `orbs` and `shield` on `Rematch`.
3. **`tests/duel-weapons.test.mjs`:**
   - `WEAPONS` exposes `Book` label and updated summary for `id: 'staff'`; `sanitizeWeapon('book') === 'staff'`.
   - `drawWeapon` renders the Book sprite (including `aura: 'surge'`) with `fillRect`-only canvas calls.
   - `drawDuelFrame` draws the 4-slot orb arc, live `setLocalOrbs` toggle (keeping banked orbs locked), cyan Ice Shield barrier, `BLOCKED!` text when `shield_blocked && damage === 0`, and green `+1` heal popup when `f.healed`.
   - `renderStatusHtml` / `syncHud` renders `SHIELD` and `SURGE READY` pills; banner appends shield/heal tags and avoids `SMASH ×0!`.
   - `createTypingView` renders `#spell-orb-strip` in canonical `F/I/E/A` order with effect labels, preserves `bankedOrbs` on backspace, and returns `getLitSpellElements()`.
4. **`tests/battle-routing.test.mjs`:**
   - Book fighter forwards `me.orbs` as `bankedOrbs` into `prepareBattleWords` and routes `litOrbs` updates cleanly.
5. **Local verification gates:**
   - `cargo test`
   - `cargo build`
   - `node --check static/js/*.js`
   - `node --test tests/*.test.mjs`
   - Restart local server (`PORT=3123 ./target/debug/neko-type`) after build; keep git commits **local-only** (no push/deploy).
