# Neko Type — Phase 5B Design Specification (`Cats` Wardrobe Tab, Purchasable Hats & Necklaces & Per-Cat Stats)

**Date:** 2026-12-16
**Status:** Draft for review
**Scope:** Dedicated `cats` navigation tab listing all owned cats, interactive Cat Dressing Room with animated pixel preview, 14 unlock-once purchasable pixel accessories (8 hats + 6 necklaces) rendered across Solo, Battle, Bongo Cat, Cat House, and Profile, plus per-cat typing statistics aggregated directly from `run_history`.
**Prerequisites:** Builds directly on Phase 5A (28-cat catalog); precedes Phase 5C (Solo Journey / Story).
**Execution policy:** Planned with Superpowers; implemented with Ponytail (zero external dependencies, idempotent SQLite migrations, zero duplicate stats storage, minimal clean diff).

---

## 1. Accessory Catalog (`src/catalog.rs`)

Unlock-once wardrobe model: buying an accessory unlocks it permanently for the player and lets them equip it on any (or multiple) owned cats freely.

```rust
pub struct AccessoryDef {
    pub id: &'static str,
    pub name: &'static str,
    pub slot: &'static str, // "hat" | "necklace"
    pub cost: u32,
}
```

### 8 Hats (`slot = "hat"`)
| ID | Name | Cost | Visual Style |
|---|---|---|---|
| `beanie` | Cozy Beanie | `80 pts` | Ribbed terracotta-knit beanie with pom-pom |
| `beret` | Cafe Beret | `100 pts` | Slanted espresso-berry French beret |
| `straw_hat` | Sun Straw Hat | `120 pts` | Golden brimmed straw hat with red band |
| `party_hat` | Party Cone | `120 pts` | Festive striped cone with yellow pom |
| `top_hat` | Dapper Top Hat | `160 pts` | Tall charcoal top hat with gold ribbon |
| `witch_hat` | Starry Witch Hat | `200 pts` | Pointed violet witch hat with gold buckle |
| `chef_hat` | Bakery Chef Hat | `220 pts` | Puffy white toque chef hat |
| `royal_crown` | Mini Gold Crown | `320 pts` | Jeweled gold crown with ruby center |

### 6 Necklaces (`slot = "necklace"`)
| ID | Name | Cost | Visual Style |
|---|---|---|---|
| `red_collar` | Classic Collar | `70 pts` | Crisp crimson collar band |
| `bell_collar` | Golden Bell | `100 pts` | Crimson collar with hanging gold pixel bell |
| `bowtie` | Cozy Bowtie | `120 pts` | Crimson/coral pixel bowtie under chin |
| `scarf_neck` | Knit Scarf | `150 pts` | Striped cozy winter scarf with trailing end |
| `pearl_necklace` | Pearl Strand | `220 pts` | Gleaming ivory pearl necklace |
| `star_pendant` | Starlight Pendant | `280 pts` | Indigo cord with glowing gold pixel star |

- Exposed in `CatalogPayload.accessories: &'static [AccessoryDef]`.

---

## 2. Database & API (`src/db.rs`, `src/profile.rs`, `src/rooms.rs`, `src/main.rs`)

### Idempotent Schema Migrations (`src/db.rs`)
```sql
CREATE TABLE IF NOT EXISTS player_accessories (
    player_id    TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    accessory_id TEXT NOT NULL,
    purchased_at INTEGER NOT NULL,
    PRIMARY KEY (player_id, accessory_id)
);
```
And in `Db::init` (idempotent on pre-existing DBs):
```sql
ALTER TABLE player_cats ADD COLUMN hat_id TEXT;
ALTER TABLE player_cats ADD COLUMN necklace_id TEXT;
```

### Payload Extensions
- `OwnedCat` adds `hat_id: Option<String>`, `necklace_id: Option<String>`.
- `ProfilePayload` adds `owned_accessories: Vec<String>`.
- `CatStatsRow { runs: u32, avg_wpm: f64, best_wpm: u32, avg_accuracy: f64 }` returned as `HashMap<String, CatStatsRow>` from `Db::get_cat_stats(player_id)`:
  ```sql
  SELECT cat_id, COUNT(*), COALESCE(AVG(net_wpm), 0.0), COALESCE(MAX(net_wpm), 0), COALESCE(AVG(accuracy), 0.0)
  FROM run_history
  WHERE player_id = ?1
  GROUP BY cat_id
  ```

### Endpoints (`src/profile.rs`, `src/main.rs`)
- `POST /api/cats/buy-accessory` (`{ accessory_id: String }`)
  - Validates `catalog::find_accessory`, rejects already-owned (`"already owned"`), checks points (`"not enough points"`), deducts points and inserts into `player_accessories` in one `Immediate` transaction, returns `{ total_points }`.
- `POST /api/cats/outfit` (`{ cat_id: String, hat_id: Option<String>, necklace_id: Option<String> }`)
  - Validates player owns `cat_id`.
  - For each `Some(acc_id)`: validates accessory exists in catalog, matches expected slot (`"hat"` or `"necklace"`), and exists in `player_accessories` for this player.
  - Updates `player_cats.hat_id` and `player_cats.necklace_id`, returns `{ ok: true }`.
- `GET /api/cats/stats`
  - Returns `HashMap<String, CatStatsRow>` keyed by `cat_id`.

### Multiplayer Outfit Sync (`src/rooms.rs`)
- Look up the authenticated player's equipped `hat_id` & `necklace_id` for their chosen `cat_id` in `Db` on room join / `SetCat` (bots default to `None`).
- Include optional `hat_id` / `necklace_id` on `RacerInfo` so opponents see your dressed-up cat on both Nyan Cat and Running Track battle canvases.

---

## 3. Pixel-Art Rendering & Layering (`static/js/cat-sprites.js`)

- `hydrateProfileOutfits(ownedCats)` stores a `Map<catId, { hat_id, necklace_id }>` and clears `spriteCache` / `bongoCache` whenever outfits change so Solo, Battle, Bongo Cat, Cat House, Profile, and Gacha previews automatically pick up new outfits with zero plumbing duplication.
- Explicit `{ hat_id, necklace_id }` override parameter on `drawCat` / `renderCatPreview` supports both live dressing previews and opponent cats in multiplayer rooms.
- **Layering rule:**
  - If `hat_id` is equipped: draw custom pixel hat instead of the cat's built-in headgear (keeps sprites crisp and uncluttered); if `hat_id` is `null`, draw the cat's built-in signature `accessory` as before.
  - If `necklace_id` is equipped: draw pixel necklace at the neck anchor (slightly adjusted for Capu's chubby silhouette so it sits right beneath Capu's pink smile!) — stacks cleanly with any hat or signature accessory.
  - Bongo Cat also draws custom hats on top of the head dome and necklaces along the lower chest above the keyboard!
- `renderAccessoryPreview(canvas, accessoryId)` renders a crisp standalone `16×12` preview icon for each hat & necklace card in the Dressing Room wardrobe.

---

## 4. `Cats` Tab & Dressing Room UI (`static/index.html`, `static/js/cats.js`, `static/js/app.js`, `static/styles.css`)

- Add `cats` button to top nav (`solo | battle | gacha | cats | house | profile`).
- **Grid View (`#cats-grid-view`):**
  - Header showing `MY CATS` badge + `N / 28 owned` + quick link hint to Gacha.
  - Responsive 4-column card grid (2 columns on mobile) for all owned cats: live outfitted preview canvas, rarity pill, `equipped` / `house` tags, cat name, and quick stats line (`X tests · Y avg wpm`). Clicking any card opens the Dressing Room for that cat.
- **Cat Detail / Dressing Room (`#cats-detail-view`):**
  - Top bar: `← all cats` back button + rarity badge + `equip as active cat` (or `✓ equipped`) button.
  - Hero row: large `4×` animated preview stage (`96×72` crisp pixel canvas running a gentle idle/walk preview of that cat in its current outfit!) beside cat title, house bonus (`+X%`), copies owned (`×N`), and a **4-box Per-Cat Stats strip** (`Tests`, `Avg WPM`, `Best WPM`, `Avg Acc`).
  - **Hats Wardrobe** (`None (default)` + 8 hat cards with pixel icon preview, name, `equipped` / `wear` / `buy · X pts` button).
  - **Necklaces Wardrobe** (`None` + 6 necklace cards with pixel icon preview, name, `equipped` / `wear` / `buy · X pts` button).
  - Buying a locked accessory immediately deducts points, refreshes profile, and **auto-equips** it onto the currently inspected cat for snappy one-click customization!

---

## 5. Verification Plan
- **Rust (`cargo clippy --all-targets -- -D warnings && cargo test`):**
  - Test accessory catalog (`8 hats + 6 necklaces = 14`), atomic purchase & duplicate rejection, slot-mismatch rejection (rejecting a necklace in `hat_id` and vice versa), unowned accessory rejection, saving/clearing per-cat outfits, and per-cat `GROUP BY cat_id` stats aggregation over `run_history`.
- **Visual Sprite Check:** Render a magnified scratch PNG showing Mochi & Capu wearing several hats + necklaces and visually inspect via `read_file` before committing.
- **JS & Live Checks:** `node --test tests/typing-engine.test.mjs`, `node --check static/js/*.js`, DOM ID check, live local smoke test on `http://127.0.0.1:3123`, and push to `main` (triggering GitHub Actions → Fly.io deploy).
