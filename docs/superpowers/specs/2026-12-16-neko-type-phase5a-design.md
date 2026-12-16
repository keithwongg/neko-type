# Neko Type — Phase 5A Design Specification (Harder Gacha, 28-Cat Roster, Capu Legendary & Per-Rarity FX/Sound)

**Date:** 2026-12-16
**Status:** Draft for review
**Scope:** Rebalance Gacha difficulty (rates, costs, refunds, welcome points), expand the cat catalog from 16 to 28 procedural pixel cats including a Bugcat-Capoo-palette-inspired Legendary (**Capu**) with custom bugcat pixel frames, and add per-rarity visual effects plus zero-dependency Web Audio sound effects with a mute toggle.
**Prerequisites:** Builds directly on Phases 1–4; precedes Phase 5B (`Cats` wardrobe & per-cat stats) and Phase 5C (Solo Journey / Story).
**Execution policy:** Planned with Superpowers; implemented with Ponytail (zero audio/particle libraries, backwards-compatible saves, minimal clean diff).

---

## 1. Gacha Economy Rebalance (`src/catalog.rs`, `src/db.rs`)

| Parameter | Previous | Phase 5A |
|---|---|---|
| Single pull (`1×`) | `100 pts` | **`150 pts`** |
| Multi pull (`5×`, slot 5 Rare+ guaranteed) | `450 pts` | **`675 pts`** (10% bundle discount) |
| Common rate | `55%` | **`65.0%`** (`650 / 1000`) |
| Rare rate | `30%` | **`25.0%`** (`250 / 1000`) |
| Epic rate | `12%` | **`8.5%`** (`85 / 1000`) |
| Legendary rate | `3%` | **`1.5%`** (`15 / 1000`) |
| Dupe refunds (C / R / E / L) | `25 / 45 / 75 / 120` | **`35 / 65 / 110 / 200`** |
| New guest starter points | `100 pts` | **`150 pts`** (allows 1 immediate welcome roll) |

- **Exact 1,000-bucket sampling (`src/catalog.rs::roll_rarity`):**
  - Standard roll: `r = rng.gen_range(0..1000)` → `< 650` Common, `< 900` Rare, `< 985` Epic, else Legendary.
  - 5× slot-5 Rare+ guarantee: `r = rng.gen_range(0..350)` → `< 250` Rare, `< 335` Epic, else Legendary (preserves exact proportional odds `250 : 85 : 15`).
- **`GachaRates` payload (`src/catalog.rs`):** Change fields from `u8` to `f32` (`65.0`, `25.0`, `8.5`, `1.5`) so the UI renders live rates directly from `/api/catalog`.
- **Database compatibility (`src/db.rs`):** No schema migration required; existing player balances and owned cats remain untouched. New guests created via `create_guest()` start with `150` points (update both SQL `DEFAULT 150` in `CREATE TABLE IF NOT EXISTS players` and the explicit `INSERT` literal).

---

## 2. Expanded 28-Cat Roster (`src/catalog.rs`, `static/js/cat-sprites.js`)

All 16 existing cat IDs remain unchanged. **12 new cats** bring the catalog to **28 cats (10 Common · 8 Rare · 6 Epic · 4 Legendary)**:

### +4 Common (`+1%` house bonus, no built-in accessory)
1. **`tofu` — Tofu:** Warm ivory fur (`#f7f3e8`), soft beige shadow (`#dfd5c0`), espresso outline.
2. **`ash` — Ash:** Cool misty silver (`#9aa4b2`), slate stripes (`#677280`), pale belly (`#edf2f7`).
3. **`cinnamon` — Cinnamon:** Rich russet-cinnamon (`#b85d38`), mahogany stripes (`#7d351b`), cream belly.
4. **`tux` — Tux:** Sleek charcoal-black (`#2c2f36`), ink shadow (`#16181d`), crisp white chest & paws.

### +3 Rare (`+2%` house bonus, signature pixel accessory)
5. **`honey` — Honey:** Golden amber (`#f2b84b`), warm honey stripes (`#c9831e`), `antenna` (tiny cute bee-bobble headband).
6. **`mint` — Mint:** Pastel spearmint (`#98e2c6`), seafoam stripes (`#5fb899`), `bow` (pastel pink hair bow).
7. **`peach` — Peach:** Soft peach-coral (`#f7a88f`), warm coral stripes (`#d97762`), `petal` (tiny blossom above ear).

### +3 Epic (`+4%` house bonus, signature pixel accessory)
8. **`boba` — Boba:** Milk-tea caramel (`#c99c6b`), dark tapioca spots (`#4a3222`), `straw` (mini boba cup/straw topper).
9. **`kitsune` — Kitsune:** Pure snowy white (`#fffaf5`) with vermilion spirit markings (`#e0483e`), `mask` (mini fox festival mask on forehead).
10. **`sushi` — Sushi:** Salmon-orange (`#ff7f5c`), nori-dark stripes (`#26322b`), rice-white belly, `headband` (sushi chef headband).

### +2 Legendary (`+6%` house bonus, signature styling)
11. **`capu` — Capu** *(Bugcat-Capoo color tribute)*:
    - Palette: bright sky-cyan body (`#56ccf2`), crisp white belly (`#ffffff`), darker teal-blue back stripes (`#2f9ec8`), dark charcoal outline (`#2c3038`), rosy pink mouth/inner-ear accent (`#ff6b81`), and a cyan-rainbow sparkle trail.
    - **Custom 16×12 bugcat pixel frames (`static/js/cat-sprites.js`):** Dedicated chubby loaf silhouette with 3 pairs of tiny stubby cyan feet, dorsal teal stripes, and happy open pink smile (`idle`, `run`, `sprint`), plus a tiny floating sparkle accessory (`sparkle`). Renders cleanly on the Solo track, Battle tracks, Cat House, Cat Dex, and palette-matched Bongo Cat!
12. **`phoenix` — Phoenix:** Blazing crimson-orange (`#e84838`), sunlit gold accent (`#ffd166`), glowing gold eyes, `flame` (flickering pixel flame crest), fiery trail.

---

## 3. Per-Rarity Gacha Visual Effects & Web Audio SFX (`static/js/gacha.js`, `static/index.html`, `static/styles.css`)

### Audio Engine (Pure Web Audio API — zero external sound files)
- Lazily creates a single `AudioContext` on first user click (satisfies browser autoplay policy).
- Small **sound toggle pill** (`🔊 sfx` / `🔇 muted`) in the Gacha machine header, persisted in `localStorage` (`neko_gacha_muted`).
- Synthesized sounds:
  - **Crank ratchet ticks:** Short filtered wood/click pulses synchronized with each 90ms crank turn while tumbling.
  - **Common reveal:** Soft warm marimba-like pop (single `C5 → E5` gentle sine/triangle chirp).
  - **Rare reveal:** Bright sparkling 2-note chime (`E5 → B5` with glassy harmonic overtone).
  - **Epic reveal:** Punchy rising 4-note synth arpeggio (`C5 → E5 → G5 → C6`) with warm shimmer tail.
  - **Legendary reveal:** Grand 6-note celebratory fanfare (`C5 → E5 → G5 → B5 → C6 → E6` + warm bass chord swell).

### Per-Rarity Visual Effects (triggered on highest pulled rarity in a 1× or 5× batch)
- **Common:** Crisp soft card fade-in + dispensed coral capsule.
- **Rare:** Sky-blue radial glow pulse on `#gacha-machine` + ~28 crisp sky-blue/white pixel stars bursting from the machine + Rare card shimmer border.
- **Epic:** Vibrant violet-purple screen-flash overlay + brief impact shake on `#gacha-machine` + ~60 purple/lavender/gold pixel sparkles bursting out + Epic card pop animation.
- **Legendary:** Dramatic warm golden flash overlay + impact shake + **140-particle pixel confetti explosion** + golden machine pixel sparkles + `legendary-pop` card animation.

*(Reuses one unified lightweight canvas burst helper parameterized by rarity instead of duplicating separate particle loops.)*

---

## 4. Verification Plan
- **Rust (`cargo clippy --all-targets -- -D warnings && cargo test`):**
  - Update catalog & DB unit tests for 28 cats (`10C / 8R / 6E / 4L`), exact `150`/`675` costs, updated dupe refunds, `150` starter points, 5× Rare+ guarantee across 500 RNG seeds, and non-zero Legendary hits over large sample.
- **Visual Sprite Check:** Render **Capu** (`idle`, `run`, `sprint` frames) and the new accessories to a magnified scratch PNG and visually inspect via `read_file` before committing.
- **JS & Live Checks:** `node --test tests/typing-engine.test.mjs`, `node --check static/js/*.js`, and verify live `GET /api/catalog` & UI on `http://127.0.0.1:3123` before pushing to `main` (triggering GitHub Actions → Fly.io deploy).
