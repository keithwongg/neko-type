# Neko Type — Phase 6 Design Specification (Quotes, Coffee-Chat Canvas, Serpentine Journey Trail, Leaderboard & Smart Backspace)

**Date:** 2026-12-16
**Status:** Ready for review
**Delivery Mode:** Local build & test on `http://127.0.0.1:3123` first (no `git push` / Fly.io deploy until explicitly requested).
**Execution Policy:** Planned with Superpowers; implemented with Ponytail (reuse existing `typing-engine.js`, `/api/runs/start`, `/api/runs/finish`, `cat-sprites.js`, and SQLite schema with zero new Rust/JS dependencies).

---

## 1. Book Quotes Mode (`free | quotes | journey`)

### Dataset (`data/quotes.json` + `src/quotes.rs`)
- ~130 curated literary quotes strictly from **public-domain classic books** (pre-1928 worldwide PD: *Pride and Prejudice*, *Alice's Adventures in Wonderland*, *Adventures of Sherlock Holmes*, *Frankenstein*, *The Great Gatsby*, *Moby-Dick*, *The Art of War*, *Meditations*, *Jane Eyre*, *Little Women*, *Dracula*, *The Count of Monte Cristo*, *The Picture of Dorian Gray*, *A Tale of Two Cities*, *The Time Machine*, *Anne of Green Gables*, *Treasure Island*, *The Odyssey*, *Wuthering Heights*, *The Adventures of Huckleberry Finn*).
- Compiled directly into the Rust binary via `include_str!("../data/quotes.json")` (zero extra Dockerfile runtime assets).
- Monkeytype-style schema & length tiers:
  ```json
  { "id": 1, "text": "It is a truth universally acknowledged...", "source": "Pride and Prejudice — Jane Austen", "tier": "short" }
  ```
  - `short`: 8–20 words (~35 quotes)
  - `medium`: 21–42 words (~55 quotes)
  - `long`: 43–85 words (~40 quotes)
  - All texts are pure printable ASCII (`0x20..=0x7e`: uppercase, lowercase, commas, periods, apostrophes, quotation marks, hyphens, semicolons, colons, `?`, `!`) with single spaces — compatible with `typing-engine.js` and `src/runs.rs::is_valid_typed_word` as-is.

### API & Database (`src/runs.rs`, `src/db.rs`)
- Extend `StartRunRequest`:
  - Add `#[serde(default)] quote_length: Option<String>` (`"all" | "short" | "medium" | "long"`).
  - When `quote_length` is `Some(len)`, pick a random matching quote (avoiding immediate repeat when `exclude_quote_id: Option<u32>` is provided), create an untimed `RunRecord` (`duration_secs: 0`, `run_mode: "quote"`, `quote_meta: Some(...)`), and return `StartRunResponse` with optional `quote: Option<QuoteMeta>` (`{ id, source, tier }`).
- Extend `FinishRunResponse`:
  - Include optional `quote: Option<QuoteMeta>` so results display the book & author attribution cleanly.
- Extend `run_history` (`src/db.rs`) with one idempotent column migration:
  - `ALTER TABLE run_history ADD COLUMN mode TEXT;` (ignored if already present, 100% safe on live `/data/neko.db`).
  - Values: `NULL` for Free/Battle timed runs (`30s` / `1m`), `'story'` for Journey chapters, `'quote'` for Book Quotes.
  - `RunHistoryRow` exposes `mode: Option<String>` so Profile chart & test log format `duration_secs === 0` runs cleanly as `solo quote` vs `solo story` (legacy `duration_secs === 0 && mode == null` falls back to `story`).

### UI Flow (`static/index.html`, `static/js/app.js`)
- Solo sub-toggle becomes `free | quotes | journey`.
- When `quotes` is active:
  - Top-right control slot swaps `30s | 1m` for `#quote-length-nav` (`all | short | medium | long`), keeping the two-row header height & alignment locked.
  - Shows `#coffee-stage-wrap` (`360×96` Coffee-Chat canvas) above the typing card.
  - Shows quote attribution (`— Book Title, Author`) in a clean footer line inside the typing card and on `#results-card`.
  - Untimed passage auto-finishes on the exact final character (same `durationSecs === 0` engine path as Journey).

---

## 2. Two-Cats Coffee-Chat Canvas (`static/js/coffee-scene.js`, `360×96`)

- Crisp integer pixel-art canvas (`imageSmoothingEnabled = false`) set inside a cozy milk-tea coffee shop: warm wooden wall paneling, sunny window with slowly drifting clouds, hanging vine plant, and a wooden cafe table in the foreground with two steaming ceramic mugs.
- **Two cats facing each other across the table:**
  - **Left cat (facing right):** player's currently equipped cat (using its exact palette from `cat-sprites.js` plus worn hat & necklace).
  - **Right cat (facing left):** a companion cat selected from the player's other owned cats (cycling cleanly on new quote, or **Latte** if the player only owns Mochi — wearing its own saved hat & necklace if owned).
- **Typing-driven animation (`coffeeScene.hit()`):**
  - **While typing (within ~450 ms of last keystroke):** both cats animate talking in alternating conversational bursts — mouths opening/closing, gentle head nods, lifted animated paws, and crisp pixel speech bubbles popping above the speaking cat (`...`, `♪`, `♥`, `?`, `!`, chat squiggles).
  - **When typing stops:** speech bubbles fade/clear and both cats settle into calm idle breathing/blinking at the table while subtle coffee steam continues drifting.
  - Respects `@media (prefers-reduced-motion: reduce)` by keeping static cozy cafe posture without rapid bubble oscillation.

---

## 3. Serpentine Journey Trail Map (`static/js/journey-scene.js`, `static/index.html`, `static/js/app.js`, `static/styles.css`)

### Header Inline Explorer Cap Preview
- Right at the end of `"Type through 8 cozy pixel worlds with your outfitted cat. Clear Ch. 8 to unlock the exclusive Explorer Cap!"`, render a crisp inline pixel `<canvas id="journey-intro-cap-canvas">` showing `traveler_cap` (`renderAccessoryPreview`) so players immediately recognize the reward.

### Winding Serpentine Path Layout
- Replace the flat 2-column `#journey-chapters-grid` with a **hybrid inline SVG track + real interactive HTML `<button>` medallions** (`#journey-trail-wrap`):
  - **Desktop (3 horizontal rows with curved U-turns, matching reference mockup):**
    - Row 1 (left → right): `[Start: Equipped Cat]` ── `[Ch.1]` ── `[Ch.2]` ──╮ *(right semicircular curve)*
    - Row 2 (right → left): ╭── `[Ch.5]` ── `[Ch.4]` ── `[Ch.3]` ──╯ *(left semicircular curve)*
    - Row 3 (left → right): ╰── `[Ch.6]` ── `[Ch.7]` ── `[Ch.8]` ── `[End: Cap / Flag]`
  - **Mobile (`<= 560px`):** cleanly reflows to 2 stops per serpentine row with the same straight-horizontal + curved U-turn SVG connector (`ResizeObserver` keeps SVG curves aligned seamlessly on resize).
  - **Path visual state:** cleared segments render solid in `var(--accent)`; locked upcoming segments render dashed in `var(--border-soft)` (automatically adapting to Color-Blind mode).

### Iconic Pixel Medallions (`renderJourneyStopIcon` in `static/js/journey-scene.js`)
Each stop features a crisp `40×40` circular badge with an integer-scaled pixel `<canvas>`:
- **Start marker:** player's currently equipped cat (including worn hat & necklace) labeled `Start · <CatName>`.
- **Ch. 1–8 iconic emblems:**
  1. `cafe` — steaming milk-tea / coffee mug
  2. `rooftop` — sunlit terracotta roof & smoking chimney
  3. `bamboo` — sunlit segmented bamboo stalks & leaf
  4. `rain` — red-and-cream striped market umbrella & raindrops
  5. `sakura` — pink cherry blossom tree & drifting petals
  6. `lantern` — glowing red-and-gold festival paper lantern
  7. `cloud` — golden sky-express locomotive on clouds
  8. `castle` — twinkling starlight sky castle spire
- **End marker:**
  - While Ch. 8 is **not cleared**: renders the **Explorer Cap** (`traveler_cap`) with `Reward · Explorer Cap`.
  - Once Ch. 8 is **cleared (cap claimed)**: switches to a crisp **pixel checkered finish-line flag** with `Trail Complete ✓`.
- Every chapter medallion is a real keyboard-accessible `<button>` displaying chapter number, title, earned stars (`★ ★ ☆`), best WPM or first-clear bonus, and lock state (`🔒` when locked). Clicking any unlocked stop launches that chapter immediately.

---

## 4. Global Leaderboard (`ranks` Tab)

### SQLite Schema & Spend Tracking (`src/db.rs`)
- Add index for fast timeframe ranking:
  ```sql
  CREATE INDEX IF NOT EXISTS idx_run_history_time ON run_history (created_at DESC, net_wpm DESC);
  ```
- Add spend ledger table:
  ```sql
  CREATE TABLE IF NOT EXISTS point_spends (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      amount     INTEGER NOT NULL,
      reason     TEXT NOT NULL,
      created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_point_spends_time ON point_spends (created_at DESC, player_id);
  ```
- Record every spend atomically inside the existing transactions in `pull_gacha`, `upgrade_house`, `buy_decor`, and `buy_accessory`.
- One-time idempotent backfill on `Db::init`: if `point_spends` is empty and players exist with deterministic past purchases (house tier upgrades, non-exclusive owned accessories, non-starter owned decor/themes), insert a single `reason = 'legacy'` row per player with `created_at = 0` so `all time` Points Spent reflects existing progress immediately without polluting `weekly` or `daily`.

### API (`GET /api/leaderboard`)
- Query params:
  - `metric`: `wpm` (default) | `tests` | `spent`
  - `period`: `all` (default) | `week` (last 7 UTC days: `(utc_days_now() - 6) * 86_400`) | `day` (today UTC: `utc_days_now() * 86_400`)
- Response (`LeaderboardPayload`):
  - `metric`, `period`, `entries: Vec<LeaderboardEntry>` (Top 50), `me: Option<LeaderboardEntry>` (caller's rank & score even if outside Top 50).
  - `LeaderboardEntry`: `{ rank, nickname, active_cat_id, hat_id, necklace_id, value, secondary, is_you }` — never exposes `player_id`, `sync_code`, or session tokens.
- Ranking rules:
  - `wpm`: `MAX(net_wpm)` per player in timeframe (`net_wpm > 0 AND accuracy >= 50.0`), tie-broken by accuracy DESC then earliest achieved; `secondary` = e.g. `"97.5% acc · 30s"`.
  - `tests`: `COUNT(*)` per player in timeframe, tie-broken by `AVG(net_wpm)` DESC; `secondary` = e.g. `"avg 74.2 wpm"`.
  - `spent`: `SUM(amount)` from `point_spends` in timeframe, tie-broken by `COUNT(*)` DESC; `secondary` = e.g. `"12 purchases"`.

### UI (`static/index.html`, `static/js/leaderboard.js`, `static/js/app.js`, `static/styles.css`)
- Add `ranks` pill to top nav (`solo | battle | ranks | gacha | cats | house | profile`).
- Metric filter pills (`highest wpm | tests | points spent`) + Period filter pills (`all time | weekly | daily`).
- Pinned **"Your Rank"** banner at top + Top 50 ranked rows showing rank medal (`🥇 / 🥈 / 🥉 / #N`), outfitted pixel cat avatar (`renderCatPreview(canvas, catId, { hat_id, necklace_id })` accepting an explicit outfit override so other players' accessories render independently of the local player's wardrobe), nickname (`YOU` tag on caller's row), primary score, and secondary detail.

---

## 5. Smart Backspace to Earlier Wrong Words (`static/js/typing-engine.js`)

- Update `canStepBack()` to scan `0 .. activeIndex - 1`:
  ```js
  function canStepBack() {
    for (let i = activeIndex - 1; i >= 0; i -= 1) {
      if (typed[i] !== words[i]) return true;
    }
    return false;
  }
  ```
- Allows pressing **Backspace** (or **Option/Ctrl + Backspace** word-by-word) from an empty active word to step back across intervening correct words and fix an earlier typo; locks again automatically once all words before `activeIndex` are clean.
- Viewport scroll (`typing-view.js::updateCaret`) already computes `shiftLines` from `activeIndex`, so stepping back onto an earlier scrolled line brings that line cleanly back into view.

---

## 6. Verification Plan (Local Only — No Push/Deploy)

- **Rust (`cargo clippy --all-targets -- -D warnings && cargo test && cargo build`):**
  - Validate `data/quotes.json`: >= 120 unique quotes, all three length tiers (`short`, `medium`, `long`) well-populated, pure printable ASCII, non-empty `source`.
  - Test `/api/runs/start` & `/api/runs/finish` for quotes (`mode = "quote"` stored in `run_history`).
  - Test `point_spends` recording across Gacha, house upgrade, decor, and accessories + `GET /api/leaderboard` across all 9 `(metric × period)` combinations, tie-breaking, privacy (no `player_id` leaked), and `me` rank outside Top 50.
- **JS (`node --test tests/typing-engine.test.mjs`, `node --check static/js/*.js`, DOM ID cross-check):**
  - Unit test Smart Backspace: locks clean prefix, steps back across correct words to fix an earlier mistake, and re-locks once fixed.
  - Unit test quote punctuation/capitalization scoring parity.
- **Visual Pixel Inspection:** Render Coffee-Chat canvas (idle vs talking frames with outfitted cats) and all 8 Journey stop icons + Finish Flag to a scratch PNG and inspect via `read_file`.
- **Live Local Smoke Test:** Restart local daemon on `http://127.0.0.1:3123`, verify `/api/runs/start` (`quote_length`), `/api/leaderboard`, and static JS delivery — **stop before `git push`** so user can test locally first.
