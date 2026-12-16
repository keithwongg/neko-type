# Neko Type — Phase 5C Design Specification (Solo Journey / "The Neko Trail")

**Date:** 2026-12-16
**Status:** Draft for review
**Scope:** An 8-chapter Solo Journey story mode inside the `solo` tab (`free | journey` switch), with original cozy cat-adventure story passages, untimed passage completion, themed side-scrolling `360×96` pixel-art worlds, 1–3 star ratings, progressive chapter unlocking, one-time first-clear Neko Point bonuses, and an exclusive Chapter 8 wardrobe hat (`traveler_cap` — Explorer Cap).
**Prerequisites:** Builds directly on Phase 5A (28 cats) and Phase 5B (`Cats` wardrobe & accessories).
**Execution policy:** Planned with Superpowers; implemented with Ponytail (reuses `typing-engine.js`, `/api/runs/start`, `/api/runs/finish`, and `run_history` with minimal clean diff).

---

## 1. Story Chapters & Exclusive Reward (`src/catalog.rs`)

### Exclusive Wardrobe Hat (`ACCESSORIES`)
Add one unlock-only hat to `ACCESSORIES`:
- `AccessoryDef { id: "traveler_cap", name: "Explorer Cap", slot: "hat", cost: 0, exclusive: true }`
  - `buy_accessory` rejects `exclusive == true` items (`"unlock this item in Solo Journey"`).
  - Unlocked automatically into `player_accessories` upon clearing Chapter 8 (`>= 1★`).
  - Rendered on standard cats, Capu, Bongo Cat, and standalone wardrobe previews (cozy olive-tan adventurer cap with brass goggles strap); shows `Journey Ch. 8 reward` in the `Cats` wardrobe while locked.

### 8 Handcrafted Chapters (`STORY_CHAPTERS`)
```rust
pub struct StoryChapterDef {
    pub id: u8,
    pub title: &'static str,
    pub subtitle: &'static str,
    pub theme: &'static str, // "cafe" | "rooftop" | "bamboo" | "rain" | "sakura" | "lantern" | "cloud" | "castle"
    pub passage: &'static str,
    pub star2_wpm: u32,
    pub star2_acc: f64,
    pub star3_wpm: u32,
    pub star3_acc: f64,
    pub first_clear_bonus: u32,
    pub reward_accessory: Option<&'static str>,
}
```

| Ch. | Title | Theme | 2★ Goal | 3★ Goal | First-Clear Bonus |
|---|---|---|---|---|---|
| 1 | Milk-Tea Cafe Morning | `cafe` | 30 WPM · 88% | 45 WPM · 92% | `+80 pts` |
| 2 | Sunlit Rooftop Dash | `rooftop` | 35 WPM · 89% | 50 WPM · 93% | `+100 pts` |
| 3 | Bamboo Tea Garden | `bamboo` | 40 WPM · 90% | 58 WPM · 94% | `+120 pts` |
| 4 | Rainy Alley Fish Market | `rain` | 45 WPM · 91% | 65 WPM · 94% | `+140 pts` |
| 5 | Sakura Riverbank Breeze | `sakura` | 50 WPM · 92% | 72 WPM · 95% | `+160 pts` |
| 6 | Lantern Night Market | `lantern` | 55 WPM · 92% | 78 WPM · 95% | `+180 pts` |
| 7 | Cloud Express Station | `cloud` | 60 WPM · 93% | 85 WPM · 96% | `+220 pts` |
| 8 | Starlight Sky Castle | `castle` | 68 WPM · 94% | 92 WPM · 96% | `+300 pts` + `traveler_cap` |

- **Passages:** Each chapter has a warm, readable 38–52 word lowercase story passage telling a connected journey starring your cat (no uppercase/shift friction, clean ASCII words separated by single spaces).
- **Star Rules:**
  - Clearing requires completing all words of the passage with `accuracy >= 75.0%` and `net_wpm >= 1` (`1★`).
  - `2★`: meets `star2_wpm` AND `star2_acc`.
  - `3★`: meets `star3_wpm` AND `star3_acc`.
  - Below `75%` accuracy or incomplete passage → `0★` (does not clear or unlock next chapter; prompt to try again).
- Exposed in `CatalogPayload.story_chapters: &'static [StoryChapterDef]`.

---

## 2. Database & API (`src/db.rs`, `src/runs.rs`)

### Schema Addition (`src/db.rs`)
```sql
CREATE TABLE IF NOT EXISTS player_story (
    player_id    TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    chapter_id   INTEGER NOT NULL,
    best_stars   INTEGER NOT NULL DEFAULT 1,
    best_wpm     INTEGER NOT NULL DEFAULT 0,
    completed_at INTEGER NOT NULL,
    PRIMARY KEY (player_id, chapter_id)
);
```
- `ProfilePayload` adds `story_progress: Vec<StoryProgressRow>` (`{ chapter_id: u8, best_stars: u8, best_wpm: u32 }`).
- `Db::is_chapter_unlocked(player_id, chapter_id) -> bool`: true when `chapter_id == 1` OR `player_story` contains `chapter_id - 1`.
- `Db::record_story_clear(player_id, chapter_id, stars, net_wpm, first_clear_bonus, reward_accessory) -> StoryClearOutcome`:
  - Inside an `Immediate` transaction: checks whether `chapter_id` already exists in `player_story`.
  - If first clear: inserts `(player_id, chapter_id, stars, net_wpm, now)`, credits `first_clear_bonus` points to `players.points`, and if `reward_accessory` is `Some(acc_id)`, inserts `INSERT OR IGNORE INTO player_accessories`.
  - If replay: updates `best_stars = MAX(best_stars, ?)` and `best_wpm = MAX(best_wpm, ?)` (no duplicate first-clear bonus).
  - Returns `{ cleared: true, first_clear, stars, bonus_points, unlocked_accessory }`.

### Reusing `/api/runs/start` & `/api/runs/finish` (`src/runs.rs`)
- `StartRunRequest` adds `#[serde(default)] story_chapter: Option<u8>` (and `duration_secs` defaults to `0` when `story_chapter` is `Some`).
  - When `story_chapter = Some(ch)`: verifies `catalog::find_story_chapter(ch)` and `db.is_chapter_unlocked(&pid, ch)` (returns `400 Bad Request` if locked), stores the passage words in `RunRecord` with `duration_secs = 0` and `story_chapter = Some(ch)`.
- `FinishRunRequest` / `score_run`:
  - For story runs (`duration_secs == 0`), validates `completed_words.len() <= words.len()`, computes canonical `net_wpm` / `raw_wpm` from `elapsed_ms` (clamped to `>= 1000ms`), and awards base typing points (`net_wpm * accuracy / 100`).
  - If all words completed (`completed_words.len() == words.len()`) and `accuracy >= 75.0`: computes `stars` (`1..=3`), runs `db.record_story_clear(...)`, credits normal typing reward + daily streak + `run_history` (stored with `source = 'solo'` and `duration_secs = 0` so Profile stats & heatmap count Journey tests too!).
  - `FinishRunResponse` adds optional `story: Option<StoryFinishSummary>` (`{ chapter_id, cleared, first_clear, stars, bonus_points, unlocked_accessory, next_chapter_id }`).

---

## 3. Untimed Story Passage Support in `typing-engine.js`

- Extend `createEngine(words, durationSecs)`:
  - When `durationSecs === 0` (passage mode):
    - `tick(nowMs)` tracks elapsed seconds (`remainingMs = 0`, `elapsedSecs = floor(elapsedMs / 1000)`) and never times out.
    - In `handleChar(ch, nowMs)`: if `activeIndex === words.length - 1` AND `typed[activeIndex] === words[activeIndex]` (user just typed the exact final character of the final word!), immediately mark `activeIndex = words.length`, finish the run, and return `{ accepted: true, error: false, finished: true }` so the chapter completes seamlessly without requiring an extra trailing space!
    - Pressing Space on the last word still works if the last word had a typo.
  - Add unit tests in `tests/typing-engine.test.mjs` covering untimed passage completion on the exact final character and elapsed-time WPM scoring.

---

## 4. Themed Side-Scrolling Pixel Scenery & Solo Journey UI (`static/js/journey-scene.js`, `static/js/app.js`, `static/index.html`, `static/styles.css`)

- **Solo Sub-Toggle (`free` | `journey`):**
  - Clean segmented toggle above the Solo stage (`#solo-submode-bar`). Switching to `journey` hides `30s | 1m` and opens the Chapter Trail Map (`#journey-map-panel`).
- **Chapter Trail Map (`#journey-map-panel`):**
  - Progress summary badge (`X / 8 chapters · Y / 24 ★`), plus an 8-card trail grid showing chapter number, title, theme color swatch, earned stars (`★ ★ ☆`), best WPM, reward pill, and lock/play button.
- **Themed Side-Scrolling Pixel World (`static/js/journey-scene.js`, `360×96`):**
  - Renders each of the 8 chapter themes procedurally with crisp integer pixel art (`imageSmoothingEnabled = false`):
    1. `cafe`: cream wall, cafe window, warm wooden counter, rising coffee steam wisps.
    2. `rooftop`: sunset sky, terracotta roof tiles, drifting chimney smoke & distant skyline.
    3. `bamboo`: sunlit matcha sky, tall segmented bamboo stalks & drifting bamboo leaves.
    4. `rain`: cozy twilight slate sky, glowing market stalls & diagonal falling pixel rain.
    5. `sakura`: soft pink sky, riverbank blossoms & drifting pixel sakura petals.
    6. `lantern`: indigo night sky, strung glowing red/gold festival lanterns & warm reflections.
    7. `cloud`: pastel sunset sky, layered pixel clouds & floating golden sky-rail tracks.
    8. `castle`: deep starlight cosmos, twinkling stars & glowing pixel sky-castle spires ahead.
  - Active outfitted cat runs smoothly from start signpost (`x = 24`) to finish landmark (`x = 324`) proportionally to passage completion (`0% → 100%`), with a crisp top-left chapter badge (`CH. 1 · MILK-TEA CAFE · 45%`).
- **Journey Results Enhancements:**
  - Reuses the clean `#results-card`, showing earned stars (`★ ★ ★`), first-clear bonus & exclusive `Explorer Cap` unlock note, plus `next chapter →` and `all chapters` buttons alongside `replay chapter ↻`.

---

## 5. Verification Plan
- **Rust (`cargo clippy --all-targets -- -D warnings && cargo test`):**
  - Test 8 chapters in catalog, `traveler_cap` exclusive rejection in `buy_accessory`, locked-chapter rejection on `/api/runs/start`, star calculation (`0★` low acc, `1★` clear, `2★`, `3★`), one-time first-clear bonus (no double-award on replay), Ch. 8 auto-unlock of `traveler_cap`, and `story_progress` on `ProfilePayload`.
- **JS (`node --test tests/typing-engine.test.mjs`, `node --check static/js/*.js`):**
  - Add unit test verifying untimed story passage auto-finishes on the final character of the final word and matches canonical WPM scoring.
- **Visual Scenery Check:** Render sample themed Journey backdrops (`cafe`, `sakura`, `lantern`, `castle`) with an outfitted cat to a scratch PNG and inspect via `read_file`.
- **Live Check:** Restart local server, smoke-test `/api/catalog` & `/api/runs/start` with `story_chapter: 1`, commit & push to `main` (triggering GitHub Actions → Fly.io deploy).
