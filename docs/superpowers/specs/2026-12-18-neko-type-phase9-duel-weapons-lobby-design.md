# Neko Type — Phase 9 Design Spec: 1v1 Duel Weapons (5 HP) & Private-Room Ready / Ping / Spectate

**Date:** 2026-12-18
**Status:** Draft for user review
**Scope:** Local-first implementation (no auto-push / deploy until explicitly approved)

---

## 1. Goals & Scope

Two multiplayer upgrades are delivered together in Phase 9 because they share `src/rooms.rs`, `static/js/battle.js`, `static/index.html`, and the room WebSocket protocol:

1. **Part A — 1v1 Duel Overhaul (5 HP + 4 Weapons):**
   - Lower 1v1 duel health from `10 HP` to `5 HP` so matches finish crisply.
   - Add four selectable weapons (**Sword**, **Staff**, **Katana**, **Hammer**) with distinct mechanics, per-weapon prompt handling for Staff, held-weapon pixel sprites, and unique attack/parry animations.
   - Staff switches its holder to **spell-casting mode** (lowercase, less-common words with 4 elemental tags: `fire`, `ice`, `earth`, `air`) compared straight up on canonical `net_wpm` against normal-quote opponents.
2. **Part B — Private-Room Ready, Ping & Spectate:**
   - In private rooms (both **1v1** and **Many**), invited players join as not ready and toggle a **Ready** button.
   - The host sees everyone's ready status and can **ping** unready humans (with a server-enforced 5-second per-target cooldown), displaying a dismissible alert banner to the pinged player.
   - The host can start without unready players; unready players remain in the room as **spectators** until the match finishes, then return to the waiting room on rematch.

### Non-Goals
- No SQLite schema changes or cross-device sync for equipped weapons (weapon preference is saved in `localStorage`, defaulting to `sword`, matching existing multiplayer preferences).
- No ready/ping flow in public quick-battle rooms (no host; existing 15s auto-start timer stays unchanged).
- No spectator slots beyond the existing private-1v1 lobby cap of 2 non-temporary racers.
- No per-socket `mpsc` refactor of `Room` (retain the existing single `broadcast::Sender<String>`).
- No hidden WPM multiplier for Staff.

---

## 2. Architecture & File Boundaries (Approach A)

Because `src/rooms.rs` is already ~2,160 lines, duel combat logic and weapon sprite definitions are isolated into two small focused modules following existing repository patterns (`src/words.rs` / `static/js/cat-sprites.js`):

| File | Responsibility |
| --- | --- |
| `data/spells.txt` *(new)* | Embedded lowercase ASCII rare/arcane word pool (~160 filler words + 12 thematic words each for `fire`, `ice`, `earth`, `air`). |
| `src/duel.rs` *(new)* | `DUEL_MAX_HP = 5`, `Weapon`, `Element`, `SpellElementTag`, `AttackKind`, `ExchangeInput`, `ExchangeOutcome`, `SpellPool` loader & 12-word round prompt generator, canonical `lit_elements` counter, bot orb estimator, and pure `resolve_exchange`. |
| `src/main.rs` | Register `mod duel;` (while `RoomHub::with_timings` loads `SpellPool::load()` alongside `words::load_words()` and `quotes::load_quotes()`). |
| `Dockerfile` | Add `COPY data/spells.txt ./data/spells.txt` beside `words.txt` and `quotes.json`. |
| `src/rooms.rs` | Store weapon/duel state and lobby ready/spectate/ping state on `Racer`; generate/score per-weapon `spell_words` when Staff is present; add WS messages (`SetWeapon`, `SetReady`, `PingPlayer`, `ReadyPing`); enforce ready/temp-bot start rules, spectator filtering, host-transfer auto-ready, spectator-safe `leave_room`, and rematch reset. |
| `static/js/weapons.js` *(new)* | `WEAPONS` metadata, `ELEMENTS` metadata/colors/tags (`F`, `I`, `E`, `A`), `sanitizeWeapon`, `drawWeapon(ctx, weaponId, opts)`, and `renderWeaponPreview(canvas, weaponId)`. |
| `static/js/duel-arena.js` | Draw held weapons on both cats, animate `slash`, `beam` (normal & 4/4 amplified), `iai`, `smash`, `parry`, and `clash`; support `spellMaxChars` per-fighter progress bars; suppress `▸ ` prefix when spectating; update HUD for `max_hp` (5) and status badges (`IAI READY`, Hammer `×1`/`×2`). |
| `static/js/typing-view.js` & `static/js/app.js` | Accept optional `spellElements` in `prepareBattleWords`; mark the 4 elemental `<span class="word">` nodes with accessible classes/labels and update the live 4-orb indicator strip as words are typed or edited. |
| `static/js/battle.js` | Persist weapon in `localStorage`; render/wire the 4-card weapon picker (1v1 entry & waiting room) and weapon tags on roster cards; route Staff players to `spell_words` & `spell_elements`; render Ready toggle, host Ping buttons (with 5s disabled feedback), ping alert banner, updated start button labels/guards, and spectator mode during countdown/racing/intermission; replace hardcoded `/10 HP` in standings with `max_hp`. |
| `static/index.html` & `static/styles.css` | Markup and styles (compatible with `html.cb-mode` and mobile `<= 560px`) for weapon pickers, spell orb strip, elemental word highlights, fighter weapon status tags, `5/5 HP` defaults, ready toggle, ping alert banner, and spectator banner. |
| `tests/duel-weapons.test.mjs` *(new)* | Node smoke tests exercising `drawWeapon`, `drawDuelFrame` across all 4 weapons & 6 `attack_kind` states (plus `amplified`), and spectator `setState`. |

---

## 3. Part A — 1v1 Duel Combat Rules & Spell-Casting

### 3.1 Weapons & Per-Fighter State

- `DUEL_MAX_HP: u8 = 5` (imported/shared from `src/duel.rs`).
- `Weapon` serializes as `"sword" | "staff" | "katana" | "hammer"`; unknown/missing values sanitize to `Weapon::Sword`.
- Per-racer fields on `Racer`:
  - `weapon: Weapon` (preserved across rematch; bots receive a random weapon on spawn).
  - `iai_armed: bool` (reset to `false` on match start and rematch).
  - `hammer_streak: u8` (reset to `0` on match start and rematch; clamped to `0..=3`).
- Players may change their weapon on the 1v1 entry screen (sent in `JoinPublic` / `CreatePrivate` / `JoinPrivate`) and in `Phase::Waiting` via `ClientMsg::SetWeapon { weapon }`. `SetWeapon` is ignored/rejected outside `Phase::Waiting` or outside duel rooms.

### 3.2 Canonical Round Resolution (`duel::resolve_exchange`)

Round winner determination stays identical to Phase 7:
- Compare canonical `net_wpm` between the two active (`!spectating`) fighters.
- If `w0 == 0 && w1 == 0`: **Draw**.
- Else if `w0 != w1`: higher `net_wpm` wins.
- Else if `(a0 - a1).abs() >= 0.05`: higher `accuracy` wins.
- Else: **Draw**.

Staff and non-Staff fighters are compared on pure `net_wpm` with no hidden multiplier.

Given two active fighters (indices `wi` = winner/attacker, `li` = loser/defender on non-draw):

1. **Draw:**
   - `attack_kind = Clash`, `damage = 0`, `crit = false`, `parried = false`, `amplified = false`.
   - Both fighters' `iai_armed` and `hammer_streak` remain unchanged.
2. **Defending Katana Parry:**
   - Triggers when `loser.weapon == Katana && loser_acc >= 100.0 && loser_wpm > 0`.
   - Blocks **any** incoming weapon (including Sword crit, Hammer smash, Staff beam, and Katana 5-dmg Iai slash).
   - `attack_kind = Parry`, `damage = 0`, `crit = false`, `parried = true`, `amplified = false`.
   - `loser.iai_armed = true`.
   - If `winner.weapon == Hammer`: `winner.hammer_streak = 0`.
   - If `winner.weapon == Katana`: `winner.iai_armed = false` (spent on the blocked swing).
   - `winner.rounds_won` is **not** incremented on a parried swing (no damage dealt); `total_damage` adds `0`.
3. **Attack Lands (`!parried`):**
   - **Sword:**
     - `crit = winner_acc >= 100.0 && winner_wpm > 0`.
     - `damage = if crit { 2 } else { 1 }`.
     - `attack_kind = Slash`.
   - **Katana:**
     - If `winner.iai_armed && winner_acc >= 100.0 && winner_wpm > 0`:
       - `damage = 5`, `attack_kind = Iai`, `crit = false`.
     - Else (uncharged win, even at 100% acc, or armed win at `< 100%` acc):
       - `damage = 1`, `attack_kind = Slash`, `crit = false`.
     - Always set `winner.iai_armed = false` after attacking.
   - **Hammer:**
     - `winner.hammer_streak = (winner.hammer_streak + 1).min(3)`.
     - `damage = winner.hammer_streak` (`1`, `2`, or `3`; no separate 100% crit).
     - `attack_kind = Smash`.
   - **Staff:**
     - Damage is determined by `winner_lit_elements.len()` (0..=4):
       - `0` or `1` → `1 dmg`
       - `2` or `3` → `2 dmg`
       - `4` → `3 dmg` (`amplified = true`)
     - `attack_kind = Beam`, `crit = false`.
   - Apply damage: `loser.hp = loser.hp.saturating_sub(damage)`.
   - Increment `winner.rounds_won += 1` and `winner.total_damage += u32::from(damage)`.
   - Reset loser momentum/charge: `loser.hammer_streak = 0`, `loser.iai_armed = false` (getting hit at `< 100%` clears an armed Iai).
   - `ko = loser.hp == 0`.

### 3.3 Spell-Casting Dataset & Prompt Generation (`data/spells.txt`)

- File format uses simple section headers (lines starting with `#` or blank ignored):
  - `[filler]` — ~160 lowercase ASCII less-common/arcane words (6–10 chars, e.g. `labyrinth`, `ethereal`, `obsidian`, `alchemy`, `chronicle`, `solstice`, `pendulum`, `chimera`).
  - `[fire]` — 12 lowercase ASCII fire words (e.g. `pyroclasm`, `cinder`, `inferno`, `ember`, `scorch`, `magma`, ...).
  - `[ice]` — 12 lowercase ASCII ice words (e.g. `glacier`, `permafrost`, `blizzard`, `icicle`, `frostbite`, `rime`, ...).
  - `[earth]` — 12 lowercase ASCII earth words (e.g. `monolith`, `basalt`, `tectonic`, `quartzite`, `granite`, `tremor`, ...).
  - `[air]` — 12 lowercase ASCII air words (e.g. `zephyr`, `tempest`, `cyclone`, `vortex`, `gale`, `squall`, ...).
- `SpellPool::load()` validates ASCII lowercase, non-empty, no cross-section duplicates, and minimum counts (verified in unit tests).
- Generated in `start_countdown_locked` **only** when `inner.is_duel()` and at least one `!r.spectating` racer holds `Weapon::Staff`:
  - Total length: **12 words** (~95–108 chars including spaces, matching the ~14.5-word / ~90-char short quotes for a 10-second round).
  - Shuffle `[Fire, Ice, Earth, Air]` and place them at 4 non-adjacent 0-based indices chosen one per bucket: `[1..=2]`, `[4..=5]`, `[7..=8]`, `[10]` (guaranteed `>= 2` apart).
  - Fill the remaining 8 slots with distinct random `[filler]` words.
  - Store `inner.spell_words`, `inner.spell_elements: Vec<SpellElementTag>` (sorted by `index`), and `inner.spell_max_chars = inner.spell_words.iter().map(|w| w.len() + 1).sum()`. When no active Staff fighter is present, clear them to empty / `0`.
- **Canonical Orb Counting (`duel::count_lit_elements`):**
  - On `ClientMsg::Submit` for a Staff fighter, score via `runs::score_run(&inner.spell_words, inner.duration_secs, &req)`.
  - For each `SpellElementTag { index, element }` in `inner.spell_elements`, the element is **lit** if:
    - `req.completed_words.get(index).map(String::as_str) == Some(spell_words[index].as_str())`, **or**
    - `index == req.completed_words.len() && req.current_word == spell_words[index]` (handles the clock expiring right on the final letter before pressing Space).
  - Fixing a typo with Smart Backspace before submitting counts as clean; skipping a misspelled elemental word leaves it unlit.
  - Store `lit_elements: Vec<Element>` on `SubmittedScore` (empty for non-Staff).
- **Staff Bot & Progress Clamping:**
  - In `ClientMsg::Progress` and duel bot early-finish ticks, use `inner.spell_max_chars` when `r.weapon == Weapon::Staff && inner.spell_max_chars > 0`, otherwise `inner.max_chars`.
  - When finalizing a Staff bot without a human submission, `duel::estimate_bot_lit_elements(spell_words, spell_elements, reached_chars, accuracy)` counts tags whose word ends at `<= reached_chars`, then drops `0` tags if `accuracy >= 97.0`, `1` if `90.0..97.0`, or `2` if `< 90.0` (clamped at `0`).

---

## 4. Part A — Pixel-Art Weapons, Animations & UI

### 4.1 `static/js/weapons.js`
- `WEAPONS`: ordered array of `{ id, label, summary }`:
  - `sword` — **Sword** — `1 dmg · 2 dmg @ 100%`
  - `staff` — **Staff** — `rare words · 4-orb beam`
  - `katana` — **Katana** — `100% parry → 5 dmg Iai`
  - `hammer` — **Hammer** — `1→2→3 dmg win streak`
- `ELEMENTS`: `{ fire, ice, earth, air }` with `{ label, code: 'F'|'I'|'E'|'A', color, core, bg }` (high-contrast tints plus letter codes for color-blind accessibility).
- `drawWeapon(ctx, weaponId, { x, y, flipX = false, scale = 1, angle = 0, aura = null, element = null })`: crisp pixel-art drawing anchored at the hilt/grip using `fillRect` with `imageSmoothingEnabled = false`.
  - `aura === 'iai'` draws a pulsing cyan-white glint on Katana.
  - `aura === 'heat1' | 'heat2'` draws warm amber/orange sparks on Hammer (`hammer_streak` 1 or 2+).
  - `element` tints the Staff crystal orb (default arcane violet `#b980ff`).
- `renderWeaponPreview(canvas, weaponId)`: draws a centered `24×24` logical preview for the 4-card weapon picker.

### 4.2 `static/js/duel-arena.js`
- Always draw each living fighter's held weapon anchored to their front paw (matching `flipX`, bounce, and lunge/arc offset), plus an optional guard/swing rotation `angle`.
- `action` state extended with `attackKind`, `attackerWeapon`, `defenderWeapon`, `parried`, `amplified`, `litElements`.
- Animations (all fitting cleanly inside the existing `DUEL_INTERMISSION_MS = 2_400` window):
  - **`slash`**: existing lunge-and-slash (`crit` adds golden double-slash starburst).
  - **`beam`**: attacker stays planted, tilts staff forward, charges a growing orb (`t: 0..0.28`), then fires a long horizontal pixel beam from staff tip across the arena into the defender (`t: 0.28..0.72`) with defender blink/recoil and trailing sparks. Color uses arcane violet (0 lit), last lit element (1–3 lit), or a thicker pulsing **4-band beam** (fire/ice/earth/air) when `amplified` (`4/4`).
  - **`iai`**: attacker drops into brief tense crouch with white hilt glint (`t: 0..0.26`), dashes instantaneously through to behind the defender leaving 3 fading pixel afterimages (`t: 0.26..0.44`), flashes a brief dark-indigo slice backdrop with a full-width razor cyan-white horizontal slash across the defender (`t: 0.44..0.68`), then defender knocks back / KO (`t: 0.68..1.0`).
  - **`smash`**: attacker leaps in a high parabolic arc toward the defender (`t: 0..0.38`), slams the hammer downward at `t = 0.38` with expanding ground shockwave pixels, dust burst, and brief canvas shake scaled by `damage` (`1`, `2`, `3`).
  - **`parry`**: attacker approaches via their weapon's motion (`beam` if `attackerWeapon === 'staff'`, else melee lunge); at contact (`t = 0.36`), defender snaps Katana to an upright diagonal guard with an expanding white-gold parry ring and sparks, cutting off/deflecting the beam or recoiling the attacker for `0 dmg`, and activating the defender's `iai_armed` aura.
  - **`clash`**: existing draw clash animation.
- Round result banner copy:
  - `clash`: `ROUND <n>: CLASH! 0 DMG`
  - `parry`: `PARRY! <defender> blocked · IAI ARMED!`
  - `iai`: `IAI SLASH! <winner> deals 5 dmg · KO!` (or omit `· KO!` if not KO)
  - `beam`: `ELEMENTAL SURGE (4/4)! <winner> deals 3 dmg` (when `amplified`), else `BEAM (<k>/4)! <winner> deals <d> dmg`
  - `smash`: `SMASH ×<d>! <winner> deals <d> dmg`
  - `slash`: existing `CRIT! 100% ACC · <winner> deals 2 dmg` or `<winner> deals 1 dmg` (with ` · KO!` when `ko`).
- HUD updates:
  - `setState` accepts `spellMaxChars` alongside `maxChars`; each fighter's progress bar divides by `spellMaxChars` when `f.weapon === 'staff'` else `maxChars`.
  - Default `max_hp` is `5` (HTML placeholders updated from `10/10 HP` to `5/5 HP`, and `battle.js` standings read `roomState?.racers?.[0]?.max_hp || 5` instead of hardcoded `/10 HP`).
  - Prefix `▸ ` on `leftNameEl` only when `leftFighter.id === youId` (not when spectating).
  - Compact status line under each fighter's progress bar showing weapon label + `IAI READY` pill (when `iai_armed`) or Hammer streak pill (`×1`, `×2`, `MAX` for `hammer_streak` 1, 2, 3 — where next win deals `min(hammer_streak + 1, 3)`).
  - `syncHud` and `triggerRoundResult` update `weapon`, `iai_armed`, and `hammer_streak` from `RoomState` and `DuelRoundResult.fighters`.

### 4.3 Weapon Picker & Spell Typing UI
- **Weapon Picker:** 4 compact buttons (`.weapon-card`, matching `.style-card-compact` and `html.cb-mode` borders/focus rings) with canvas preview, label, and 1-line summary. Rendered in two places:
  1. `#entry-weapon-row` inside `#battle-entry` (visible only when `style === 'duel'`).
  2. `#wait-weapon-row` inside `#battle-waiting` (visible only when `state.race_style === 'duel'`).
  - Selecting a weapon updates `localStorage` (`neko_battle_weapon`), syncs both pickers, and—if currently in a waiting room—sends `SetWeapon`.
  - 1v1 roster cards append `<em class="tag tag-weapon"><weapon></em>`.
- **Spell Orb Strip & Word Highlights:**
  - Add `<div id="spell-orb-strip" class="spell-orb-strip" aria-live="polite" hidden></div>` right beside `#quote-source-line` inside `#typing-section`.
  - `typingHost.prepareBattleWords(words, dur, quoteSource = '', spellElements = null)` passes `spellElements` to `typing-view.js` (`mount`).
  - In `typing-view.js`, add `.word-el.word-el-<element>` and `data-el="<F|I|E|A>"` to each tagged `<span class="word">` (rendered with a subtle colored bottom border + tiny corner badge so it stays readable in `html.cb-mode`).
  - On each render/input sync during a spell round, compute which of the 4 tagged words currently match cleanly (completed word matches, or active word at `index === completed.length` matches full target) and toggle `.is-lit` on the 4 orbs (`F`, `I`, `E`, `A`) plus summary count `k/4 orbs · <1|2|3> dmg`. Clear/hide on any non-spell round.

---

## 5. Part B — Private-Room Ready, Ping & Spectate

### 5.1 Racer Lifecycle & Ready Rules (`src/rooms.rs`)
Add to `Racer`:
- `ready: bool`
- `spectating: bool`
- `temp_bot: bool`
- `last_pinged_at: Option<Instant>`

Initialization & transitions:
- **Public room (`join_public`):** `ready = true`, `spectating = false`, `temp_bot = false`.
- **Private room host (`create_private`, or `join_private` when `host_id` is `None`):** `ready = true`.
- **Private room non-host (`join_private` when `host_id` is `Some`):** `ready = false`, `spectating = false`.
- **Bots (`spawn_bot_locked` / `spawn_temp_bot_locked`):** `ready = true`, `spectating = false`, `temp_bot = false` (or `true` for 1v1 start backfill).
- **Host disconnect (`leave_room`):** Promote the next oldest connected non-bot human to `host_id` and set their `ready = true` when in `Phase::Waiting` (if promoted mid-match, they become `ready = true` on `Rematch`).
- **`ClientMsg::SetReady { ready }`:**
  - Allowed only when `!inner.is_public`, `Phase::Waiting`, and sender is a non-host human (host is always ready).
  - Sets `r.ready = ready` and broadcasts `RoomState`.
- **Private 1v1 room capacity check (`join_private`):**
  - Count `inner.racers.iter().filter(|r| !r.temp_bot).count() >= DUEL_MAX_RACERS` so a temporary backfill bot from a finished match never blocks a real player slot.

### 5.2 Host Ping
- Constant `PING_COOLDOWN_SECS: u64 = 5`.
- **`ClientMsg::PingPlayer { target_id }`:**
  - Requires `!inner.is_public`, `host_id == Some(racer_id)`, and `Phase::Waiting`.
  - Target must exist in `inner.racers`, be `!is_bot`, `connected`, `Some(target.id) != host_id`, and `!ready`.
  - If `target.last_pinged_at` is within 5 seconds of `now`, return direct `Error { message: "Wait a few seconds before pinging again." }`.
  - Set `target.last_pinged_at = Some(now)` and broadcast `ServerMsg::ReadyPing { target_id, from_name }`.
- **Client handling (`battle.js`):**
  - On `ReadyPing`, if `msg.target_id === youId && roomState?.phase === 'waiting'`, show `#battle-ping-banner` (`role="alert"`) inside `#battle-waiting` with `🔔 <from_name> pinged you — click Ready to join!`, a `ready now` button (sends `SetReady { ready: true }`), and a `×` dismiss button.
  - Auto-hide `#battle-ping-banner` when `me.ready` becomes `true`, when leaving `waiting`, or when exiting the room.
  - On the host's roster card, unready connected non-host humans show a `ping` button; clicking sets a local 5-second `pingCooldownUntil` entry (`Map<racerId, number>`) that disables the button as `pinged!` (cleared when the player readies up or leaves).

### 5.3 Start Without Unready & Spectating
- **`ClientMsg::StartRace` (private host, `Phase::Waiting`):**
  - Require `inner.racers.len() >= 2` (preserves existing empty-room error `"need at least 2 racers (invite a friend or add a bot)"`).
  - `ready_count = inner.racers.iter().filter(|r| r.ready && (r.is_bot || r.connected)).count()`.
  - If `inner.is_duel()`:
    - If `ready_count < 1`: reject (defensive; host is always ready).
    - If `ready_count == 1`: spawn **1** `temp_bot = true` bot opponent (with random weapon, `ready = true`) so the host can duel immediately while the unready human spectates.
  - Else (`Many`):
    - If `ready_count < 2`: return direct error `"need at least 2 ready racers (wait for players to ready up or add a bot)"`.
  - Set `r.spectating = !r.ready` for all racers in `inner.racers`, then call `start_countdown_locked`.
- **Spectator isolation in `src/rooms.rs`:**
  - `ClientMsg::Progress` and `ClientMsg::Submit`: ignore immediately if the sender has `r.spectating`.
  - `RaceTick`: include only `!r.spectating` racers.
  - `Racing` & `Collecting` early-finish `all_done` checks (and `leave_room` `Collecting` check): filter `!r.spectating`.
  - `leave_room` during an active duel (`Countdown | Racing | Collecting | DuelIntermission`): if the leaving racer had `spectating == true`, do **not** zero their HP or finalize/forfeit the duel—just mark `connected = false` (or prune room if 0 connected humans remain) and broadcast `RoomState`.
  - `resolve_duel_round_locked`: collect active fighter indices (`!r.spectating`), resolve using the first 2 active fighters, and emit `fighters` only for those active fighters.
  - `finalize_race_locked` & `finalize_duel_match_locked`: compute `standings`, award points, and persist DB run history strictly for `!r.spectating` racers.
- **Spectator UI (`battle.js` & `index.html`):**
  - `isSpectating = Boolean(me?.spectating)`.
  - During `countdown`, `racing`, and `duel_intermission`:
    - When `isSpectating`: do not call `prepareBattleWords` / `startBattleTyping` / focus input / emit `progress` / `submit`; hide `#typing-section` (and `#results-card`); show `#battle-spectate-banner` with `"👁 Spectating — you'll rejoin the lobby when this match ends"` and an `exit room` button.
    - Pass `state.racers.filter((r) => !r.spectating)` to `duelArena.setState`, `nyanTrack.setState`, and `ovalBattleTrack.setBattleState`.
  - During `finished`: spectators see `#battle-results` with final standings and either `"Waiting for host to start rematch…"` (non-host) or `rematch ↻` (if host transferred to them mid-match).
- **`ClientMsg::Rematch`:**
  - Retain `r.connected || (r.is_bot && !r.temp_bot)` (removes temporary 1v1 backfill bots and disconnected humans).
  - Reset `spectating = false`, `last_pinged_at = None`, `ready = r.is_bot || Some(r.id.as_str()) == inner.host_id.as_deref()`, plus existing stats and `iai_armed = false`, `hammer_streak = 0`.
- **Waiting-room controls (`battle.js`):**
  - Non-host in a private room sees a `#btn-toggle-ready` button (`ready up` / `✓ ready`).
  - Roster tags in private rooms append `ready` (`.tag-ready`) or `not ready` (`.tag-unready`) for connected non-host humans.
  - Host `start` button labels:
    - 1v1: disabled if `racers.length < 2`; `start vs bot (1 spectating)` when `readyCount === 1`; `start 1v1 duel` when `readyCount >= 2`.
    - Many: disabled if `readyCount < 2`; `start battle (<ready>/<total> ready)` when `unreadyCount > 0`, else `start battle`.

---

## 6. Wire Protocol Changes (Additive / Backward-Safe)

- **`ClientMsg`:**
  - `JoinPublic`, `CreatePrivate`, `JoinPrivate`: add `#[serde(default)] weapon: Option<String>`.
  - `SetWeapon { weapon: String }`
  - `SetReady { ready: bool }`
  - `PingPlayer { target_id: String }`
- **`RacerSummary`:**
  - `weapon: Weapon`, `iai_armed: bool`, `hammer_streak: u8`, `ready: bool`, `spectating: bool`.
- **`ServerMsg::RoomState`:**
  - `#[serde(skip_serializing_if = "Option::is_none")] spell_words: Option<Vec<String>>`
  - `#[serde(skip_serializing_if = "Option::is_none")] spell_elements: Option<Vec<SpellElementTag>>`
- **`DuelFighterResult`:**
  - `weapon: Weapon`, `iai_armed: bool`, `hammer_streak: u8`.
- **`ServerMsg::DuelRoundResult`:**
  - `attack_kind: AttackKind`, `attacker_weapon: Option<Weapon>`, `defender_weapon: Option<Weapon>`, `parried: bool`, `amplified: bool`, `lit_elements: Vec<Element>`.
- **`ServerMsg::ReadyPing`:**
  - `target_id: String`, `from_name: String`.

---

## 7. Verification Plan

1. **Rust unit tests (`src/duel.rs`):**
   - `SpellPool::load()` validates ASCII lowercase, no duplicates, and section sizes.
   - `generate_spell_prompt()` produces 12 words, 4 distinct elements, non-adjacent indices in the expected buckets.
   - `count_lit_elements()` matches completed words, matches `current_word` at the exact frontier (timeout), and rejects misspelled/unreached words.
   - `estimate_bot_lit_elements()` scales with reached chars and accuracy without underflow.
   - `resolve_exchange()` covers: Sword (`1` / `2`), Staff (`1` for 0–1, `2` for 2–3, `3` + `amplified` for 4), Hammer (`1 → 2 → 3 → 3`, reset on loss, reset on being parried), Katana uncharged (`1` even at 100%), Katana parry (`0 dmg` against Sword/Beam/Hammer/Iai, arms `iai_armed`, spends attacker's `iai_armed`, AFK 0 WPM cannot parry), Katana armed (`5` + `Iai` at 100%, `1` + `Slash` at `< 100%`, double parry keeps `iai_armed`, taking hit at `< 100%` clears `iai_armed`), and exact draw (no state changes).
2. **Rust room integration tests (`src/rooms.rs`):**
   - Update existing `duel_1v1_...` test for `DUEL_MAX_HP = 5`.
   - `SetWeapon` updates weapon in waiting room and rejects during racing; Staff duel emits `spell_words` + `spell_elements` and scores against `spell_words`.
   - `SetReady` toggles non-host ready state; host & bots default ready; host transfer auto-readies new host.
   - `PingPlayer` enforces host-only, target-must-be-unready, emits `ready_ping`, and enforces 5s cooldown.
   - Many private start with `< 2` ready errors; with `>= 2` ready starts and marks unready players `spectating` (ignores their `Progress`/`Submit`, excludes from standings/DB rewards, restores on `Rematch`).
   - 1v1 private start with 1 unready friend spawns `temp_bot`, duel resolves between host and `temp_bot`, spectator leaving mid-duel does **not** forfeit the duel, and `Rematch` removes `temp_bot` and restores the friend.
3. **JS tests & syntax checks:**
   - `node --check static/js/*.js`
   - `tests/duel-weapons.test.mjs`: `drawWeapon`, `renderWeaponPreview`, `drawDuelFrame` across all 4 weapons and all 6 `attack_kind` animations (including `beam` with `amplified: true` and `parry` against both melee and `staff`), plus spectator `setState`.
   - `node --test tests/*.test.mjs` (all suites passing).
4. **Local build & run:**
   - `cargo test`, `cargo build`, balanced CSS braces check, and restart local server on port `3123`. Keep all commits strictly local until the user asks to push.
