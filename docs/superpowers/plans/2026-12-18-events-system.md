# Events System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a code-defined 1-of-1 seasonal Events subsystem starting with Christmas 2026's **Santa Cat** (`rarity: "event"`, `0.1%` drop), chromatic aura/borders, dismissible in-app & landing banners, separate Event Cat Discovery Dex, Leaderboard winner panel, and atomic 2,000-point race-condition compensation with a native `<dialog>` pop-up.

**Architecture:** `Rarity::Event` lives inside `catalog::CATS` (filtered out of regular Dex/pool/bots/denominator) alongside a static `EVENTS` slice, so all existing cat lookup, wardrobe, house, scene, and backup flows stay shared. SQLite tracks only the single global winner in `event_claims (event_id PRIMARY KEY, cat_id UNIQUE)`. `pull_gacha_with_event` checks eligibility briefly, rolls outside the DB mutex (with a 5-second overlap window when the client saw the event unclaimed), and atomically claims via `INSERT OR IGNORE` inside `TransactionBehavior::Immediate`, crediting `+2,000` points and returning `event_race_loss` on conflict with another player. Live event state rides on existing `GET /api/catalog`, `POST /api/gacha/pull`, and `GET /api/leaderboard` endpoints (zero new routes).

**Tech Stack:** Rust (`axum`, `rusqlite`, `serde`, `rand`), vanilla ES modules (`static/js/*.js`), HTML5 Canvas, plain CSS (`@property --rainbow-angle`, native `<dialog>`), `cargo test`, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-18-events-system-design.md`

## Global Constraints

- Zero new HTTP routes, zero new crates/npm dependencies, zero admin endpoints/UI, zero polling/WebSocket broadcasts.
- `EVENT_RACE_COMPENSATION_POINTS = 2_000`; `EVENT_RACE_WINDOW_SECS = 5`; initial event `xmas-2026` (`"Christmas 2026"`, `"Christmas Event: Santa Cat"`, theme `"christmas"`, `cat_id: "santa"`, `rate_bps: 10`, `active: true`).
- `Rarity::Event` serializes as `"event"`, grants `+12%` house bonus and `2000` dupe refund.
- `NEKO_EVENT_RATE_BPS` override is gated strictly behind `#[cfg(debug_assertions)]` and clamped to `0..=10_000`; unit tests never mutate global env vars or `sleep`.
- Public API payloads expose only winner `nickname` and `claimed_at` (plus `is_you` on `/api/leaderboard`), never `player_id` or `sync_code`.
- All new CSS animations reuse existing `@property --rainbow-angle` / `@keyframes rainbow-spin` and honor the existing `@media (prefers-reduced-motion: reduce)` rule; `.event-banner[hidden]` and `.event-winner-panel[hidden]` explicitly set `display: none`.
- Regular `CAT DISCOVERY DEX` and wardrobe denominators exclude `Rarity::Event` (`29` regular cats).

## Review Focus

1. **Stale `active_cat_id` on backup restore when event cat is owned by another player** — `restore_backup` skips the event cat and resets `players.active_cat_id = 'mochi'` (ensuring `mochi` is in `player_cats`); pinned in Task 2.
2. **Winner or broke player hitting compensation or claim path** — winner cannot trigger `event_race_loss` within 5 s; player with `< 150` pts fails without touching `event_claims`; pinned in Task 2.
3. **5-pull cap & Rare+ guarantee** — `roll_gacha_batch_with_event` returns ≤ 1 `Event` cat per batch even at `10_000` bps and `Event` counts as Rare+; pinned in Task 1.
4. **Lost event slot must not play win FX or show `equip`** — `bestRarity` filters out `event_race_lost`, and the lost reveal card omits the `equip` button; pinned in Task 5.
5. **Hidden banners & release-build env isolation** — `.event-banner[hidden]` overrides `display: flex`, and `NEKO_EVENT_RATE_BPS` is strictly `#[cfg(debug_assertions)]`; pinned in Tasks 1 and 4.

---

### Task 1: Event Catalog, Santa Cat, Roll Weights & Bot Exclusion

**Files:**
- Modify: `src/catalog.rs:4-36`, `src/catalog.rs:368-385`, `src/catalog.rs:565-720`
- Modify: `src/bots.rs:36-41`, `src/bots.rs:180-200`

**Interfaces:**
- Consumes: existing `Rarity`, `CatDef`, `CatPalette`, `CATS`, `GachaRates`, `CatalogPayload`.
- Produces (in `crate::catalog`):
  - `pub const EVENT_RACE_COMPENSATION_POINTS: u32 = 2_000;`
  - `pub const EVENT_RACE_WINDOW_SECS: i64 = 5;`
  - `Rarity::Event`
  - `pub struct EventDef { pub id: &'static str, pub season_label: &'static str, pub title: &'static str, pub theme: &'static str, pub cat_id: &'static str, pub rate_bps: u32, pub active: bool }`
  - `pub const EVENTS: &[EventDef]`
  - `pub fn active_event() -> Option<&'static EventDef>`
  - `pub fn find_event_by_cat(cat_id: &str) -> Option<&'static EventDef>`
  - `pub fn effective_event_rate_bps(event: &EventDef) -> u32`
  - `pub fn gacha_rates_for_event(active_unclaimed: Option<&EventDef>) -> GachaRates`
  - `pub fn rarity_from_roll_with_event(min_rare: bool, event_bps: u32, r: u32) -> Rarity`
  - `pub fn roll_gacha_batch_with_event<R: Rng + ?Sized>(count: u8, event: Option<(&'static EventDef, u32)>, rng: &mut R) -> Vec<&'static CatDef>`

- [ ] **Step 1: Write the failing tests**

Update `catalog::tests` in `src/catalog.rs` to assert `CATS.len() == 30` (10C/8R/6E/4L/1G/1E), `find_cat("santa")` has `Rarity::Event` and `+12%`, `EVENTS` invariants (≤ 1 active, unique IDs, valid `Rarity::Event` `cat_id`, `rate_bps <= 6499`), and add `event_roll_weights_and_batch_cap`:

```rust
#[test]
fn event_roll_weights_and_batch_cap() {
    let ev = active_event().expect("xmas-2026 active");
    assert_eq!(ev.id, "xmas-2026");
    assert_eq!(ev.cat_id, "santa");
    assert_eq!(ev.rate_bps, 10);
    assert_eq!(rarity_from_roll_with_event(false, 10, 0), Rarity::Event);
    assert_eq!(rarity_from_roll_with_event(false, 10, 9), Rarity::Event);
    assert_eq!(rarity_from_roll_with_event(false, 10, 10), Rarity::Common);
    assert_eq!(rarity_from_roll_with_event(false, 10, 6498), Rarity::Common);
    assert_eq!(rarity_from_roll_with_event(false, 10, 6499), Rarity::Rare);
    assert_eq!(rarity_from_roll_with_event(false, 10, 9999), Rarity::God);
    assert_eq!(rarity_from_roll_with_event(false, 10_000, 9999), Rarity::Event);
    assert_eq!(rarity_from_roll_with_event(true, 10, 9), Rarity::Event);
    assert_eq!(rarity_from_roll_with_event(true, 10, 10), Rarity::Rare);
    assert_eq!(rarity_from_roll_with_event(true, 10, 3510), Rarity::God);
    assert_eq!(rarity_from_roll_with_event(true, 10_000, 0), Rarity::Event);

    let r_open = gacha_rates_for_event(Some(ev));
    assert_eq!(r_open.common, 64.89);
    assert_eq!(r_open.event, Some(0.1));
    let r_closed = gacha_rates_for_event(None);
    assert_eq!(r_closed.common, 64.99);
    assert_eq!(r_closed.event, None);

    let mut rng = StdRng::seed_from_u64(42);
    let batch = roll_gacha_batch_with_event(5, Some((ev, 10_000)), &mut rng);
    assert_eq!(batch.iter().filter(|c| c.rarity == Rarity::Event).count(), 1);
    assert_eq!(batch[0].id, "santa");
}
```

In `src/bots.rs`, add an assertion in `bots::tests` passing all non-event/non-legendary/non-god cats except one into `pick_bot_identity` over 50 iterations and asserting `catalog::find_cat(&c).unwrap().rarity != Rarity::Event` (and `!= Rarity::God`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `cargo test catalog::tests bots::tests`
Expected: FAIL (missing `Event`, `active_event`, `rarity_from_roll_with_event`, etc.).

- [ ] **Step 3: Implement catalog types, Santa Cat, rolling logic, and bot filter**

In `src/catalog.rs`:
- Add `EVENT_RACE_COMPENSATION_POINTS = 2_000`, `EVENT_RACE_WINDOW_SECS = 5`, `Rarity::Event` (`house_bonus_pct => 12`, `dupe_refund => EVENT_RACE_COMPENSATION_POINTS`).
- Add `EventDef`, `EVENTS` (`xmas-2026`), `active_event`, `find_event_by_cat`, and `effective_event_rate_bps` (reading `NEKO_EVENT_RATE_BPS` only under `#[cfg(debug_assertions)]`, clamped `0..=10_000`).
- Append `santa` (`"Santa Cat"`, `Rarity::Event`, `house_bonus_pct: 12`, `accessory: Some("santa_hat")`, palette `o: "#3b1d24", f: "#d93848", s: "#a82432", b: "#fffaf5", e: "#ff9eb5", k: "#1f2937", w: "#ffffff"`, trail `["#d93848", "#ffffff", "#38a169", "#ffe169", "#7ee8fa", "#ffafcc"]`) to `CATS`.
- Add `#[serde(skip_serializing_if = "Option::is_none")] pub event: Option<f32>` to `GachaRates` and `gacha_rates_for_event` (using `rate_bps` directly via a tiny `gacha_rates_with_bps` or `effective_event_rate_bps` so `full_catalog()` uses `gacha_rates_for_event(None)`).
- Implement `rarity_from_roll_with_event` (checking `r < event_bps` first for `0..10_000` so `10_000` never underflows; for `min_rare`, returning `Event` when `event_bps >= 10_000`, else slicing `0..(3501 + event_bps)`).
- Implement `roll_gacha_batch_with_event` (capping at ≤ 1 event hit per batch via `hit_event`, pushing `find_cat(ev.cat_id).expect(...)` directly when `Rarity::Event` hits, and keeping `roll_gacha_batch` delegating with `None`).
- In `src/bots.rs:39`, change filter to `!matches!(c.rarity, Rarity::Legendary | Rarity::God | Rarity::Event)`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cargo test catalog::tests bots::tests`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/catalog.rs src/bots.rs
git commit -m "feat(catalog): add Rarity::Event, Santa Cat, event roll weights, and bot exclusion"
```

---

### Task 2: SQLite `event_claims`, Atomic Race Compensation & Backup Guard

**Files:**
- Modify: `src/db.rs:12-15`, `src/db.rs:287-302`, `src/db.rs:343-350`, `src/db.rs:451-550`, `src/db.rs:1241-1325`, `src/db.rs:2065-2096`, `src/db.rs:2350-2361`, `src/db.rs:2860-2875`

**Interfaces:**
- Consumes: Task 1's `catalog` exports.
- Produces (in `crate::db`):
  - `pub struct EventClaimant { pub nickname: String, pub claimed_at: i64, #[serde(skip_serializing_if = "Option::is_none")] pub is_you: Option<bool> }`
  - `pub struct EventStatus { pub id: &'static str, pub season_label: &'static str, pub title: &'static str, pub theme: &'static str, pub cat_id: &'static str, pub rate_pct: f32, pub active: bool, pub claimed_by: Option<EventClaimant> }`
  - `pub struct EventRaceLoss { pub event_id: &'static str, pub cat_id: &'static str, pub cat_name: &'static str, pub winner_nickname: String, pub compensation_points: u32 }`
  - `GachaPullItem.event_race_lost: bool` (`skip_serializing_if = "std::ops::Not::not"`)
  - `GachaPullResponse.event_race_loss: Option<EventRaceLoss>` (`skip_serializing_if = "Option::is_none"`)
  - `LeaderboardPayload.active_event: Option<EventStatus>`
  - `pub fn list_events(&self, viewer_id: Option<&str>, include_is_you: bool) -> Vec<EventStatus>` (omits `is_you` when `include_is_you == false` for `/api/catalog`; sends `Some(winner_id == viewer_id)` when `true` for `/api/leaderboard`).
  - `pub fn active_event_status(&self, viewer_id: Option<&str>, include_is_you: bool) -> Option<EventStatus>`
  - `pub fn pull_gacha_with_event(&self, player_id: &str, count: u8, expected_event_id: Option<&str>) -> Result<GachaPullResponse, &'static str>`
  - Existing `pub fn pull_gacha(&self, player_id: &str, count: u8)` preserved as delegate (`expected_event_id = None`).

- [ ] **Step 1: Write the failing tests**

Add `event_race_condition_grace_window_and_backup_guard` in `src/db.rs` `mod tests`:
- **Concurrent 2-thread race:** open temp/in-memory `Arc<Db>` (note: `Db::open_in_memory()` shares one `Mutex<Connection>`, which is enough because `pull_gacha_inner` releases the mutex before `before_claim`!), create players `p1` (Alice) and `p2` (Bob) with `500` pts each, spawn 2 threads calling `pull_gacha_inner(pid, 1, None, 1_000, Some(10_000), &mut rng, || { barrier.wait(); })` with `Arc::new(Barrier::new(2))`. Assert 1 winner (`event_race_loss.is_none()`, owns `santa`, `total_points == 350`), 1 loser (`event_race_loss.is_some()` with `winner_nickname` = winner's nickname and `compensation_points == 2000`, `pulls[0].event_race_lost == true`, does NOT own `santa`, `total_points == 2350`), and `COUNT(*) FROM event_claims == 1`.
- **5-second grace window:** player `p3` pulls at `now = 1_004` (`expected_event_id = Some("xmas-2026")`, `rate_bps_override = Some(10_000)`) → gets `event_race_loss` & `+2000`; `p4` at `now = 1_004` with `expected_event_id = None` → normal roll (no `event_race_loss`); `p4` at `now = 1_006` with `Some("xmas-2026")` → normal roll; winner at `now = 1_002` with `Some("xmas-2026")` → normal roll (no `event_race_loss`).
- **Same-player double-click:** fresh DB, 2 threads with same `p1` (`1000` pts) syncing on `Barrier(2)` → total 1 `event_claims` row, 1 `is_new == true`, 1 `is_new == false` with `refund_points == 2000`, **neither** has `event_race_loss.is_some()`.
- **Broke player:** fresh DB, `p1` with `100` pts pulls with `Some(10_000)` → `Err("not enough Neko Points")`, `COUNT(*) FROM event_claims == 0`.
- **Backup restore guard:** fresh DB where `p2` already claimed `santa`; restore `p1`'s signed backup containing `santa` as `active_cat_id` → `p1` does NOT get `santa`, `p1.active_cat_id == "mochi"`, `event_claims` still belongs to `p2`. On a second completely empty DB, restore `p2`'s backup containing `santa` → `event_claims` is populated for `p2`.
- **Leaderboard payload:** `get_leaderboard` returns `active_event` with `claimed_by.is_you == Some(true)` for winner, `Some(false)` for other viewer/anonymous, and `claimed_by == None` before claim.

- [ ] **Step 2: Run test to verify it fails**

Run: `cargo test db::tests::event_race_condition`
Expected: FAIL (missing `pull_gacha_inner` / `event_claims` / DTOs).

- [ ] **Step 3: Implement schema, DTOs, `pull_gacha_inner`, queries, and backup guard**

In `src/db.rs`:
- Add `event_claims` `CREATE TABLE IF NOT EXISTS` in `SCHEMA_SQL`.
- Add `EventClaimant`, `EventStatus`, `EventRaceLoss`; extend `GachaPullItem`, `GachaPullResponse`, `LeaderboardPayload`.
- Add `list_events_with_conn(conn, viewer_id, include_is_you)` helper querying `SELECT c.event_id, c.player_id, p.nickname, c.claimed_at FROM event_claims c JOIN players p ON p.id = c.player_id`, exposed via `list_events` and `active_event_status`, and populated into `get_leaderboard`.
- Refactor `pull_gacha` → `pull_gacha_with_event` → `pull_gacha_inner` implementing exact steps 1–4 from spec Section 2 (brief lock to read `event_claims`, unlock, roll outside lock, call `before_claim()`, re-lock + `TransactionBehavior::Immediate`, re-check `points >= cost`, `INSERT OR IGNORE INTO event_claims`, branch on `changed == 1`, `winner_id == player_id`, vs race-lost compensation `2_000`, update points, log `point_spends`, commit).
- Update `restore_backup` to `INSERT OR IGNORE INTO event_claims` for `Rarity::Event` cats, skip the cat when another `player_id` owns the claim, and reset `active_cat_id = 'mochi'` (ensuring `mochi` is inserted) if `data.active_cat_id` was skipped.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cargo test db::tests`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/db.rs
git commit -m "feat(db): add event_claims table, atomic race compensation, and backup guard"
```

---

### Task 3: Wire Live Event State & Pull Params into API Handlers

**Files:**
- Modify: `src/profile.rs:131-136`, `src/profile.rs:274-290`, `src/profile.rs:572-615`

**Interfaces:**
- Consumes: Task 1 `catalog::gacha_rates_for_event`, Task 2 `Db::list_events`, `Db::pull_gacha_with_event`.
- Produces (HTTP JSON contracts):
  - `GET /api/catalog` → `{ ...CatalogPayload, events: EventStatus[] }` with dynamic `gacha.rates`.
  - `POST /api/gacha/pull` ← `{ count: u8, expected_event_id?: string | null }` → `GachaPullResponse`.
  - `GET /api/leaderboard` → `LeaderboardPayload` (already includes `active_event`).

- [ ] **Step 1: Write the failing test**

Extend `profile::tests` in `src/profile.rs` (new test `api_catalog_and_leaderboard_reflect_event_lifecycle`):
- `GET /api/catalog` returns `200`, `events` contains `xmas-2026` with `claimed_by: null`, `gacha.rates.common == 64.89`, `gacha.rates.event == 0.1`.
- Claim `xmas-2026` for player `p1` (via `db.claim_event_for_test` or `pull_gacha_inner` / direct `POST` after giving points? Keep `pull_gacha_inner` `pub(crate)` under `#[cfg(test)]` so `profile::tests` can call it directly without new helper code!).
- `GET /api/catalog` now returns `claimed_by.nickname == "Alice"` (no `player_id` or `sync_code` or `is_you` key), `gacha.rates.common == 64.99`, and `gacha.rates.get("event").is_none()`.
- `GET /api/leaderboard` with `p1`'s cookie returns `active_event.claimed_by.is_you == true`; without cookie returns `false`.
- `POST /api/gacha/pull` accepts `{ "count": 1, "expected_event_id": "xmas-2026" }` and returns `200`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cargo test profile::tests::api_catalog_and_leaderboard_reflect_event_lifecycle`
Expected: FAIL (`events` missing from `/api/catalog`).

- [ ] **Step 3: Update `get_catalog` and `post_gacha_pull`**

In `src/profile.rs`:
- Add `#[derive(Serialize)] pub struct CatalogResponse { #[serde(flatten)] catalog: catalog::CatalogPayload, events: Vec<db::EventStatus> }`.
- Change `get_catalog(State(db): State<Arc<Db>>) -> Json<CatalogResponse>`: load `events = db.list_events(None, false)`, set `catalog.gacha.rates = catalog::gacha_rates_for_event(active_unclaimed)` where `active_unclaimed` is `catalog::active_event()` iff its entry in `events` has `claimed_by.is_none()`.
- Add `#[serde(default)] expected_event_id: Option<String>` to `GachaPullRequest` and pass `req.expected_event_id.as_deref()` to `db.pull_gacha_with_event`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cargo test profile::tests`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/profile.rs
git commit -m "feat(api): expose live events in catalog and forward expected_event_id on gacha pull"
```

---

### Task 4: Santa Cat Sprite, Chromatic Aura/Borders & Banner/Modal CSS

**Files:**
- Modify: `static/js/cat-sprites.js:335-350`, `static/js/cat-sprites.js:540-585`, `static/js/cat-sprites.js:812-830`
- Modify: `static/styles.css:117-122`, `static/styles.css:2080-2090`, `static/styles.css:2304-2425`, `static/styles.css:3955-3970`
- Create: `tests/events-ui.test.mjs`

**Interfaces:**
- Consumes: existing `drawCat`, `renderCatPreview`, `renderCatSilhouette`, `createBongoCat`, `getCatGlowColor`, `applyCatGlow`, `@property --rainbow-angle`, `@keyframes rainbow-spin`.
- Produces: `santa_hat` accessory in runner & Bongo sprites; `event` branch in `getCatGlowColor` / `applyCatGlow` / `drawCat`; CSS classes `.rarity-event`, `.cat-glow-event`, `.fx-event`, `.event-banner`, `.theme-christmas`, `.event-banner-landing`, `.event-winner-panel`, `.event-race-modal`.

- [ ] **Step 1: Write the failing test**

Create `tests/events-ui.test.mjs` asserting:
- `getCatGlowColor({ rarity: 'event' })` returns an `hsl(... 85% 78%)` string (static `195.0` when `prefers-reduced-motion: reduce`).
- `drawCat` with `{ cat: santa }` calls `drawImage` twice with distinct `shadowColor` values (`160°` offset) and restores `shadowBlur === 0`.
- `renderCatPreview` with `santa` sets `cat-glow-event` (not `cat-glow-god` / `cat-glow-legendary`); `renderCatSilhouette` clears it; `createBongoCat` toggles `cat-glow-event` on init and clears on switch to `common`.
- `static/styles.css` has balanced braces, contains `.event-banner[hidden]`, `.rarity-pill.rarity-event`, `.cat-glow-event`, and `.event-race-modal`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/events-ui.test.mjs`
Expected: FAIL (`getCatGlowColor` returns `null` for `event`).

- [ ] **Step 3: Implement `santa_hat`, chrome glow, and CSS**

- In `static/js/cat-sprites.js`:
  - Add `case 'santa_hat':` in `drawRunnerAccessory` (red floppy cap `#d93848` / `#b02432`, white fur brim `#ffffff`, trailing white pom-pom) and matching `case 'santa_hat':` in `drawBongoAccessory`.
  - In `getCatGlowColor(cat, hueOffset = 0)`, add `if (cat.rarity === 'event')` using `reduced ? 195 : ((now * 0.09) % 360)` and `hsl(${((base + hueOffset) % 360).toFixed(1)} 85% 78%)`.
  - In `applyCatGlow`, add `canvas.classList.toggle('cat-glow-event', cat?.rarity === 'event')`.
  - In `drawCat`, compute outer shadow hue offset `cat.rarity === 'god' ? 140 : cat.rarity === 'event' ? 160 : 0`.
- In `static/styles.css`:
  - Hide `#app-event-banner` on `body.is-landing` right alongside `body.is-landing .topbar`.
  - Add `.gacha-machine.fx-event`, `@keyframes gacha-impact-event`, `.gacha-flash-overlay.rarity-event`.
  - Add `.reveal-card.rarity-event`, `.dex-card.rarity-event:not(.is-locked)`, `.cat-detail-stage.rarity-event`, `.event-winner-panel.rarity-event` reusing `--rainbow-angle` / `rainbow-spin` (`3.6s linear infinite`) with liquid-chrome conic gradient (`#e8eef5, #7ee8fa, #ffffff, #d5aaff, #ffafcc, #b8f2e6, #e8eef5`), preserving `border-color: transparent` on `.is-equipped` and `:hover`.
  - Add `.rarity-pill.rarity-event` (holo-silver gradient, `#1e293b`, `::before { content: '❖ '; }`) and `.cat-glow-event` / `@keyframes cat-chrome-glow`.
  - Add `.event-banner` (plus `.event-banner[hidden], .event-winner-panel[hidden] { display: none; }`), `.theme-christmas` (`linear-gradient(135deg, #1b3a32, #254d42)`), `.event-banner-landing`, `.event-banner-close`, `.event-winner-panel` inner layout, `.event-race-modal` + `::backdrop`, and `@media (max-width: 560px)` stacking rules for `.event-banner` and `.event-winner-panel`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/events-ui.test.mjs tests/landing-hero.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add static/js/cat-sprites.js static/styles.css tests/events-ui.test.mjs
git commit -m "feat(ui): add Santa Cat sprite, chromatic event aura/borders, and banner/modal styles"
```

---

### Task 5: Event Banners, Event Dex, Wardrobe Counts, Leaderboard Winner & Race-Loss Modal

**Files:**
- Modify: `static/index.html:11-15`, `static/index.html:77-82`, `static/index.html:548-552`, `static/index.html:594-605`, `static/index.html:958-963`
- Modify: `static/js/app.js:204-279`, `static/js/app.js:1127-1135`
- Modify: `static/js/gacha.js:5`, `static/js/gacha.js:70-85`, `static/js/gacha.js:315-380`, `static/js/gacha.js:458-685`
- Modify: `static/js/cats.js:12`, `static/js/cats.js:72-80`
- Modify: `static/js/leaderboard.js:16-127`

**Interfaces:**
- Consumes: Task 3 HTTP contracts, Task 4 CSS classes & `renderCatPreview` / `getCat`.
- Produces:
  - `createGachaController({ onProfileRefresh, onCatalogRefresh, onEquipCat })` (`onCatalogRefresh` optional callback invoked after pull when an active event exists or `event_race_loss` is returned).
  - DOM elements: `#app-event-banner`, `#landing-event-banner`, `#event-dex-panel`, `#event-dex-count`, `#event-dex-grid`, `#leaderboard-event-winner`, `<dialog id="event-race-modal">`.
  - `localStorage` key `neko_dismissed_event_banners` (JSON string array of `${event.id}:${claimed ? 'claimed' : 'open'}` tokens, wrapped in `try/catch` with in-memory `Set` fallback).

- [ ] **Step 1: Add HTML anchors**

In `static/index.html`:
- Insert `<div id="app-event-banner" class="event-banner" hidden></div>` right above `<header class="topbar">`.
- Insert `<div id="landing-event-banner" class="event-banner event-banner-landing" hidden></div>` inside `#landing-features.landing-body` right before `<div class="landing-intro">`.
- Insert `<div id="leaderboard-event-winner" class="battle-panel event-winner-panel rarity-event" hidden></div>` inside `#leaderboard-root` right above the `NEKO LEADERBOARD` `.battle-panel`.
- Insert `#event-dex-panel` (`.battle-panel` with `EVENT CAT DISCOVERY DEX` badge, `#event-dex-count`, `#event-dex-grid.cat-dex-grid`, initially `hidden`) between `#gacha-machine` and the `CAT DISCOVERY DEX` panel.
- Insert `<dialog id="event-race-modal" class="event-race-modal" aria-labelledby="event-race-title">...</dialog>` right before `</main>` (containing `<canvas id="event-race-canvas" class="cat-preview-canvas">`, `<h3 id="event-race-title">`, `<p id="event-race-body">`, and `<button id="btn-event-race-close" type="button" class="btn-primary">Got it</button>`).

- [ ] **Step 2: Wire `app.js`, `gacha.js`, `cats.js`, and `leaderboard.js`**

- **`static/js/app.js`:**
  - Add `dismissedEventBanners` helpers (read/write `neko_dismissed_event_banners` with `try/catch` + in-memory `Set` fallback).
  - Add `renderEventBanner(el, event, isLanding)` and `renderEventBanners()` following exact copy in spec Section 4 (using `renderCatPreview`, `textContent` for nickname/names — never `innerHTML` for user nicknames!, CTA calling `markWelcomeSeen(); switchNav(event.claimed_by ? 'leaderboard' : 'gacha')`, `×` saving token and re-calling `renderEventBanners()`).
  - Add `refreshCatalog()` fetching `/api/catalog`, updating `catalogData`, re-calling `renderEventBanners()`, and if `profileData` exists calling `gacha.setData`, `cats.setData`, `house.setData`. Call `renderEventBanners()` in `bootstrapCatalogAndProfile()` as soon as `catRes.ok`.
  - Pass `onCatalogRefresh: refreshCatalog` into `createGachaController`.
- **`static/js/gacha.js`:**
  - Set `RARITY_ORDER = { common: 0, rare: 1, epic: 2, legendary: 3, god: 4, event: 5 }`.
  - Add `event` reveal chime (`[523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98, 2093.0, 2637.02]`), dispensed capsule (`['#7ee8fa', '#ffffff']`) + pastel-holo sparkles, confetti burst (`240` particles, chrome-pastel colors), `gacha-flash-overlay.rarity-event`, and `fx-event` cleanup.
  - Append ` · Event ${r.event}%` to `oddsTextEl` only when `r.event != null`.
  - Split `catalog.cats` into `eventCats` (`rarity === 'event'`) and `regularCats` (`rarity !== 'event'`). Render `regularCats` into `dexGridEl` (`${ownedRegular} / ${regularCats.length} discovered`) and `eventCats` into `eventDexGridEl` (`${ownedEvent} / ${eventCats.length} discovered`), showing `1 of 1 · unclaimed`, `Claimed by ${ev.claimed_by.nickname}`, or `Event ended` on locked event cards (using `textContent`).
  - In `doPull`: determine `activeUnclaimed = catalog?.events?.find(e => e.active && !e.claimed_by) ?? null` and `hadActiveEvent = Boolean(catalog?.events?.some(e => e.active))`. Send `{ count, expected_event_id: activeUnclaimed ? activeUnclaimed.id : null }`. Compute `bestRarity` strictly over `data.pulls.filter(item => !item.event_race_lost)`. Refresh profile (and `onCatalogRefresh?.()` when `hadActiveEvent || data.event_race_loss`). After `renderReveal`, if `data.event_race_loss`, populate and open `#event-race-modal` via `showModal()` (also close on backdrop click and `btn-event-race-close`).
  - In `renderReveal`: when `item.event_race_lost`, show badge `CLAIMED · +${item.refund_points.toLocaleString()}` (`tag-bot`), subtitle `Claimed by ${data.event_race_loss?.winner_nickname ?? 'another player'}`, and omit the `equip` button.
- **`static/js/cats.js`:**
  - Set `RARITY_RANK = { event: 5, god: 4, legendary: 3, epic: 2, rare: 1, common: 0 }`.
  - Compute `regularCats`, `ownedRegular`, `ownedEvent`; render `${ownedRegular} / ${regularCats.length} owned${ownedEvent > 0 ? ` (+${ownedEvent} event)` : ''}`.
- **`static/js/leaderboard.js`:**
  - Import `getCat` alongside `renderCatPreview`. Render `#leaderboard-event-winner` from `data.active_event` when `claimed_by` is present (cat sprite, `SEASON EVENT WINNER · ...`, nickname via `textContent`, `you` tag if `claimed_by.is_you`, `Claimed ${cat.name} (1 of 1) · ${utcDate}`); hide otherwise.

- [ ] **Step 3: Extend `tests/events-ui.test.mjs` with HTML anchor & JS syntax checks and run full test suite**

Run:
```bash
cargo test
node --test tests/*.test.mjs
node --check static/js/app.js static/js/gacha.js static/js/cats.js static/js/leaderboard.js static/js/cat-sprites.js
```
Expected: All Rust and JS tests pass with zero errors or syntax failures.

- [ ] **Step 4: Commit**

```bash
git add static/index.html static/js/app.js static/js/gacha.js static/js/cats.js static/js/leaderboard.js tests/events-ui.test.mjs
git commit -m "feat(ui): add event banners, Event Dex, leaderboard winner panel, and race-loss modal"
```
