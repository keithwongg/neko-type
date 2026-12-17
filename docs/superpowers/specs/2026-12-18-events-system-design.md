# Events System & Limited-Edition Event Cats — Design Spec

**Date:** 2026-12-18
**Status:** Approved in conversation; awaiting written-spec review
**Repo:** `neko-type` (single-binary Rust `axum` + bundled SQLite backend, zero-build vanilla ES modules + HTML5 Canvas + CSS frontend, single Fly.io machine with persistent SQLite volume)

---

## 1. Goal & Scope

Add a seasonal **Events** subsystem that lets the repository owner post limited-edition **1-of-1** event cats, starting with the **Christmas 2026** event featuring **Santa Cat** (`rarity: "event"`).

### Included
- Code-defined event catalog in `src/catalog.rs` (add an entry and push to deploy) backed by a single `event_claims` SQLite table enforcing one global winner per event and per event cat.
- New `Rarity::Event` tier (`"event"`), **Santa Cat** sprite (`santa_hat` accessory in runner and Bongo Cat views), and a **cool chromatic / holographic** border and aura distinct from Legendary (gold) and God (rainbow).
- Gacha pool integration: while an active event is unclaimed, its `rate_bps` (default `10` = `0.1%`, configurable per event) is shaved from the Common bucket (`64.99% → 64.89%`) so Rare, Epic, Legendary, and God odds stay unchanged. Once claimed, rates revert to `64.99%` Common.
- Atomic claim handling plus a race-condition compensation flow: if a second player also rolls the event cat just after the first player claims it (either in-flight concurrency or within a 5-second overlap window while their client still showed it unclaimed), the second player does **not** receive the cat, receives **+2,000 Neko Points** compensation atomically, and sees a native `<dialog>` pop-up explaining the timing difference.
- Two dismissible event banners (in-app top banner across all authenticated/app screens, and landing-page banner directly below the scroll-down hero and above `WELCOME TO NEKO TYPE`), switching from an unclaimed call-to-action to a celebratory `"Claimed by <nickname>!"` announcement once won.
- Separate **Event Cat Discovery Dex** panel on the Gacha page (between the Gacha machine and `CAT DISCOVERY DEX`), excluding `event` cats from the regular Dex and regular owned-count denominator.
- Current-season **Event Winner** panel directly above `NEKO LEADERBOARD`, hidden until the active event is claimed.
- Automated Rust + JS verification tests (including a multi-threaded `std::sync::Barrier` concurrent race test) and a debug-only (`#[cfg(debug_assertions)]`) drop-rate override for manual browser testing of the race condition.

### Out of Scope
- Runtime admin UI or admin HTTP endpoints (events are managed in `src/catalog.rs` via git).
- Separate event-only gacha machine or currency.
- Multi-season Hall of Fame history on the Leaderboard (only the current active event's winner is shown; all past and current event cats remain listed in the Event Cat Discovery Dex).
- Scheduled start/end cron jobs or automatic wall-clock activation (toggling `active: bool` in `EVENTS` controls visibility; past `event_claims` stay intact).
- Push notifications or WebSocket broadcasts of event claims (clients refresh `/api/catalog` on boot and after gacha pulls while an active event exists, and `/api/leaderboard` on opening the Leaderboard tab).

---

## 2. Architecture & Data Model

### Approach
Keep `Rarity::Event` inside `catalog::CATS` rather than creating a parallel cat catalog so `find_cat`, `CAT_ROSTER`, outfits, Cat House, battle/duel scenes, leaderboard avatars, and backup validation all reuse existing paths. Filter `rarity != Rarity::Event` for the regular Discovery Dex, regular pull pool, and regular wardrobe denominator.

### Catalog (`src/catalog.rs`)
- **Constants:**
  - `pub const EVENT_RACE_COMPENSATION_POINTS: u32 = 2_000;`
  - `pub const EVENT_RACE_WINDOW_SECS: i64 = 5;`
- **Rarity enum:** Add `Rarity::Event` (serializes as `"event"` via `#[serde(rename_all = "lowercase")]`):
  - `house_bonus_pct(Rarity::Event) -> 12` (Legendary is `6`, God is `10`).
  - `dupe_refund(Rarity::Event) -> EVENT_RACE_COMPENSATION_POINTS` (`2000`).
- **Event definition:**
  ```rust
  #[derive(Clone, Copy, Debug, Serialize)]
  pub struct EventDef {
      pub id: &'static str,
      pub season_label: &'static str,
      pub title: &'static str,
      pub theme: &'static str,
      pub cat_id: &'static str,
      pub rate_bps: u32, // basis points out of 10_000 (10 = 0.1%)
      pub active: bool,
  }
  ```
- **Initial event (`EVENTS`):**
  ```rust
  pub const EVENTS: &[EventDef] = &[EventDef {
      id: "xmas-2026",
      season_label: "Christmas 2026",
      title: "Christmas Event: Santa Cat",
      theme: "christmas",
      cat_id: "santa",
      rate_bps: 10,
      active: true,
  }];
  ```
- **Helpers:**
  - `pub fn active_event() -> Option<&'static EventDef>` returns the first entry with `active == true`.
  - `pub fn find_event_by_cat(cat_id: &str) -> Option<&'static EventDef>`.
  - `pub fn effective_event_rate_bps(event: &EventDef) -> u32`: returns `event.rate_bps` in release builds; under `#[cfg(debug_assertions)]`, if env var `NEKO_EVENT_RATE_BPS` parses as `u32`, returns it clamped to `0..=10_000`.
- **Santa Cat (`CATS` entry, 30 total: 29 regular + 1 event):**
  - `id: "santa"`, `name: "Santa Cat"`, `rarity: Rarity::Event`, `house_bonus_pct: 12`, `accessory: Some("santa_hat")`.
  - `palette: CatPalette { o: "#3b1d24", f: "#d93848", s: "#a82432", b: "#fffaf5", e: "#ff9eb5", k: "#1f2937", w: "#ffffff" }`.
  - `trail: ["#d93848", "#ffffff", "#38a169", "#ffe169", "#7ee8fa", "#ffafcc"]`.
- **GachaRates:**
  - Add `#[serde(skip_serializing_if = "Option::is_none")] pub event: Option<f32>`.
  - Add `pub fn gacha_rates_for_event(active_unclaimed: Option<&EventDef>) -> GachaRates`:
    - When `None`: `common: 64.99, rare: 25.0, epic: 8.5, legendary: 1.5, god: 0.01, event: None`.
    - When `Some(ev)`: `let bps = effective_event_rate_bps(ev);` → `common: (6499u32.saturating_sub(bps)) as f32 / 100.0`, `rare: 25.0`, `epic: 8.5`, `legendary: 1.5`, `god: 0.01`, `event: Some(bps as f32 / 100.0)`.
    - For `rate_bps = 10`, this yields `common: 64.89` and `event: Some(0.1)`.
- **Rolling (`roll_gacha_batch_with_event`):**
  - `pub fn rarity_from_roll_with_event(min_rare: bool, event_bps: u32, r: u32) -> Rarity`:
    - Normal (`r` in `0..10_000`):
      - `r < event_bps` → `Rarity::Event`
      - `r < 6499` → `Rarity::Common` (width `6499 - event_bps`)
      - `r < 8999` → `Rarity::Rare` (2,500)
      - `r < 9849` → `Rarity::Epic` (850)
      - `r < 9999` → `Rarity::Legendary` (150)
      - `9999` → `Rarity::God` (1)
      - Note: checking `r < event_bps` first handles the debug override `event_bps = 10_000` (100% Event) without integer underflow while keeping exact bucket widths for `0 <= event_bps <= 6499`.
    - Guaranteed Rare+ (`min_rare == true`):
      - If `event_bps >= 10_000` → `Rarity::Event`.
      - Otherwise `r` in `0..(3501 + event_bps)`: `0..event_bps` → `Event`, next `2500` → `Rare`, next `850` → `Epic`, next `150` → `Legendary`, last `1` → `God`.
  - `pub fn roll_gacha_batch_with_event<R: Rng + ?Sized>(count: u8, event: Option<(&'static EventDef, u32)>, rng: &mut R) -> Vec<&'static CatDef>`:
    - Caps at **at most 1** `Rarity::Event` hit per batch (`hit_event` flag sets `event_bps = 0` for remaining slots in the same 5-pull so a player cannot self-race).
    - When `Rarity::Event` is rolled, pushes `find_cat(ev.cat_id).expect(...)` directly (so multiple past event cats in `CATS` are never picked by an active event roll).
    - `Rarity::Event` counts as Rare+ for the 5-pull guarantee (`rarity != Rarity::Common`).
    - Existing `roll_gacha_batch(count, rng)` delegates with `None`.
- **Bots (`src/bots.rs`):**
  - Exclude `Rarity::Event`: `!matches!(c.rarity, Rarity::Legendary | Rarity::God | Rarity::Event)`.
- **Catalog invariants (enforced in unit test):**
  - `CATS.len() == 30` (29 regular: 10C / 8R / 6E / 4L / 1G, plus 1 Event).
  - At most 1 entry in `EVENTS` has `active == true`.
  - Every `EventDef.cat_id` resolves in `CATS` with `rarity == Rarity::Event`.
  - Every `EventDef.rate_bps <= 6499` and `EventDef.id` values are unique.

### Database (`src/db.rs`)
Add one table to `SCHEMA_SQL`:
```sql
CREATE TABLE IF NOT EXISTS event_claims (
    event_id   TEXT PRIMARY KEY,
    cat_id     TEXT NOT NULL UNIQUE,
    player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    claimed_at INTEGER NOT NULL
);
```
No migration of existing tables is required; `CREATE TABLE IF NOT EXISTS` runs on `Db::open`.

### Atomic Claim & Race-Condition Flow (`src/db.rs`)
- Keep `pub fn pull_gacha(&self, player_id: &str, count: u8)` delegating to `pull_gacha_with_event(player_id, count, None)`.
- `pub fn pull_gacha_with_event(&self, player_id: &str, count: u8, expected_event_id: Option<&str>) -> Result<GachaPullResponse, &'static str>` delegates to an internal `pull_gacha_inner` that accepts injectable `now: i64`, `rate_bps_override: Option<u32>`, `rng: &mut R`, and `before_claim: F` (so unit tests can test the 5-second grace window and 2-thread `std::sync::Barrier` race deterministically without mutating global env vars or sleeping).
- Execution order:
  1. Validate `count` (`1` → 150 pts, `5` → 675 pts, else `"count must be 1 or 5"`).
  2. Read `catalog::active_event()`. Under a brief `self.conn.lock()`, query `event_claims` for `ev.id` (returning `Option<(String, i64)>` = `(player_id, claimed_at)`), then **release the lock**.
     - `eligible_event = Some((ev, effective_event_rate_bps(ev)))` iff:
       - claim is `None`, **or**
       - claim is `Some((winner_id, claimed_at))` where `winner_id != player_id`, `now.saturating_sub(claimed_at) <= EVENT_RACE_WINDOW_SECS` (`5`), and `expected_event_id == Some(ev.id)`.
     - Otherwise `eligible_event = None`.
  3. **Outside the mutex:** call `catalog::roll_gacha_batch_with_event(count, eligible_event, &mut rng)`. Invoke `before_claim()`.
  4. **Acquire `self.conn.lock()` and open `TransactionBehavior::Immediate`:**
     - Re-read `points` for `player_id`; if `points < cost`, return `Err("not enough Neko Points")` (rolled batch is discarded, `event_claims` untouched).
     - For each `cat` in `rolled`:
       - If `cat.rarity == Rarity::Event`:
         - Look up `ev = eligible_event.unwrap().0`.
         - Run `INSERT OR IGNORE INTO event_claims (event_id, cat_id, player_id, claimed_at) VALUES (?1, ?2, ?3, ?4)`.
         - If `changed == 1` (**won**): insert into `player_cats` (`count = 1, in_house = 0`), push `GachaPullItem { cat_id, name, rarity, is_new: true, refund_points: 0, event_race_lost: false }`.
         - If `changed == 0` (**already claimed**): query `SELECT c.player_id, p.nickname FROM event_claims c JOIN players p ON p.id = c.player_id WHERE c.event_id = ?1`.
           - If `winner_player_id == player_id` (same player double-clicked concurrently): increment `player_cats.count`, add `cat.rarity.dupe_refund()` to `total_refund`, push `GachaPullItem { ..., is_new: false, refund_points: dupe, event_race_lost: false }` (do **not** set `event_race_loss`).
           - Otherwise (another player won): do **not** insert into `player_cats`; add `EVENT_RACE_COMPENSATION_POINTS` (`2_000`) to `total_refund`; push `GachaPullItem { ..., is_new: false, refund_points: 2000, event_race_lost: true }`; set `event_race_loss = Some(EventRaceLoss { event_id: ev.id, cat_id: cat.id, cat_name: cat.name, winner_nickname, compensation_points: 2000 })`.
       - Else (regular cat): unchanged existing `player_cats` insert/dupe-refund logic with `event_race_lost: false`.
     - Update `players.points = points - cost + total_refund`, insert `point_spends` (`amount = cost, reason = 'gacha'`), commit.
- **Abuse check:** Even if a client sends a forged `expected_event_id` for the full 5-second window after a claim, the expected payout is `0.001 × 2,000 = 2 pts` per `150 pt` pull, strictly unprofitable, bounded to 5 seconds, and blocked for the winner.

### Backup Restore Guard (`src/db.rs`)
In `restore_backup`:
- For each `cat` in `data.cats` whose `catalog::find_cat` has `rarity == Rarity::Event`:
  - Find its `EventDef` via `find_event_by_cat`. Run `INSERT OR IGNORE INTO event_claims (event_id, cat_id, player_id, claimed_at) VALUES (?1, ?2, ?3, ?4)` (using `cat.discovered_at`).
  - Query `SELECT player_id FROM event_claims WHERE cat_id = ?1`. If `owner_id != data.player_id`, skip inserting this cat into `player_cats`.
- Before the `if !inserted_active` fallback, if `data.active_cat_id` was skipped as an event cat owned by another player, update `players.active_cat_id = 'mochi'` and ensure `'mochi'` is present in `player_cats` (`in_house = 1`).
- Also ensure `player_cats` count cap in `validate_backup` remains `catalog::CATS.len()` (30).

---

## 3. API Contracts (Zero New Routes)

### Shared DTOs (`src/db.rs`)
```rust
#[derive(Clone, Debug, Serialize)]
pub struct EventClaimant {
    pub nickname: String,
    pub claimed_at: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_you: Option<bool>,
}

#[derive(Clone, Debug, Serialize)]
pub struct EventStatus {
    pub id: &'static str,
    pub season_label: &'static str,
    pub title: &'static str,
    pub theme: &'static str,
    pub cat_id: &'static str,
    pub rate_pct: f32,
    pub active: bool,
    pub claimed_by: Option<EventClaimant>,
}

#[derive(Clone, Debug, Serialize)]
pub struct EventRaceLoss {
    pub event_id: &'static str,
    pub cat_id: &'static str,
    pub cat_name: &'static str,
    pub winner_nickname: String,
    pub compensation_points: u32,
}
```
Only public fields (`nickname`, `claimed_at`) are exposed — never `player_id` or `sync_code`.

### Endpoints (`src/profile.rs`)
1. **`GET /api/catalog`** — inject `State(db): State<Arc<Db>>`.
   - Returns `CatalogResponse { #[serde(flatten)] catalog: CatalogPayload, events: Vec<EventStatus> }`.
   - `events` includes every entry in `EVENTS` with live `claimed_by` from `event_claims JOIN players` (`is_you: None`) and `rate_pct = effective_event_rate_bps(ev) as f32 / 100.0`.
   - `catalog.gacha.rates` is populated via `gacha_rates_for_event(active_unclaimed)` (`active` entry where `claimed_by.is_none()`).
2. **`POST /api/gacha/pull`** — request `GachaPullRequest { count: u8, expected_event_id: Option<String> }`.
   - `GachaPullItem` adds `#[serde(skip_serializing_if = "std::ops::Not::not")] pub event_race_lost: bool`.
   - `GachaPullResponse` adds `#[serde(skip_serializing_if = "Option::is_none")] pub event_race_loss: Option<EventRaceLoss>`.
3. **`GET /api/leaderboard`** — `LeaderboardPayload` adds `pub active_event: Option<EventStatus>` where `claimed_by.is_you` is `Some(winner_id == viewer_id)` when a viewer session cookie is present (else `Some(false)`).

### Frontend Freshness
- `app.js` adds `refreshCatalog()` (fetches `/api/catalog`, updates `catalogData`, re-calls `gacha.setData`, `cats.setData`, `house.setData`, and `renderEventBanners()`).
- After `POST /api/gacha/pull` succeeds in `gacha.js`, if an active event was present before the pull (or `event_race_loss` is returned), call `onCatalogRefresh()` alongside `onProfileRefresh()` so banners, odds, and Event Dex update immediately without polling.
- `leaderboard.js` already fetches `/api/leaderboard` whenever the tab is shown and renders `#leaderboard-event-winner` directly from `data.active_event`.

---

## 4. UI & Visual Design

### Event Banners (`static/index.html`, `static/js/app.js`, `static/styles.css`)
- **Mount points:**
  1. `#app-event-banner` (`class="event-banner" hidden`): inside `<main class="shell">`, directly **above** `<header class="topbar">`. Hidden on `body.is-landing` (same selector group as `body.is-landing .topbar`).
  2. `#landing-event-banner` (`class="event-banner event-banner-landing" hidden`): inside `#landing-features.landing-body`, directly **before** `<div class="landing-intro">` (right below the `scroll down` hero stage and above `WELCOME TO NEKO TYPE`).
- **Shared renderer:** `renderEventBanner(el, event, { isLanding, onAction, onDismiss })` called for both containers from `renderEventBanners()`.
  - If there is no active event (`events.find(e => e.active)`) or the dismissal key is stored, set `el.hidden = true` and return.
  - Apply `class="event-banner theme-${event.theme}${isLanding ? ' event-banner-landing' : ''}${event.claimed_by ? ' is-claimed' : ''}"`.
  - Render the event cat (`renderCatPreview(canvas, event.cat_id)` — displays Santa Cat with its chromatic aura).
  - **Unclaimed state (`!event.claimed_by`):**
    - Eyebrow badge: `${event.season_label.toUpperCase()} · 1 OF 1 EVENT`
    - Headline: `${cat.name} is here!`
    - Body copy: `Only 1 player can ever own ${cat.name} (${event.rate_pct}% drop). Earn Neko Points and roll Gacha before someone claims it!`
    - CTA button: `play & roll →` on landing (marks welcome seen and opens the `gacha` view); `go to gacha →` in-app (navigates to `gacha`).
  - **Claimed state (`event.claimed_by`):**
    - Eyebrow badge: `${event.season_label.toUpperCase()} · CLAIMED`
    - Headline: `${cat.name} was claimed by ${event.claimed_by.nickname}!`
    - Body copy: `This season's 1-of-1 event cat has found its owner. Check the leaderboard to celebrate!`
    - CTA button: `view winner →` (enters/navigates to `leaderboard`).
  - **Close button:** `<button type="button" class="event-banner-close" aria-label="Dismiss event banner">×</button>`.
- **Dismissal storage:** Key `neko_dismissed_event_banners` (JSON array of strings) in `localStorage`, wrapped in `try/catch` with an in-memory `Set` fallback when `localStorage` is unavailable.
  - Dismissal token: `${event.id}:${event.claimed_by ? 'claimed' : 'open'}`.
  - Closing either banner records that token and hides both banners across tabs/reloads. When the event transitions from `open` → `claimed` (or a new event `id` is posted), the new token is unseen so the banner displays once and can be dismissed again.

### Event Cat Discovery Dex & Wardrobe (`static/index.html`, `static/js/gacha.js`, `static/js/cats.js`)
- **Gacha page:**
  - Odds line appends ` · Event ${r.event}%` only when `r.event != null`.
  - Add a new `.battle-panel` (`#event-dex-panel`) directly **between** `#gacha-machine` and the existing `CAT DISCOVERY DEX` panel:
    - Header: badge `EVENT CAT DISCOVERY DEX` + `<span id="event-dex-count" class="field-label">0 / 1 discovered</span>`.
    - Grid `#event-dex-grid` (`class="cat-dex-grid"`). Hidden if `eventCats.length === 0`.
    - Lists all `catalog.cats.filter(c => c.rarity === 'event')`.
    - Owned card (winner): revealed `renderCatPreview`, `rarity-event` chromatic border, cat name, `+${cat.house_bonus_pct}% house · 1 of 1`, `equip`/`equipped` button.
    - Unowned card: `is-locked` `renderCatSilhouette` (`???`), `❖ EVENT` pill, subtitle `1 of 1 · unclaimed` or `Claimed by ${ev.claimed_by.nickname}` (or `Event ended` if `!ev.active && !ev.claimed_by`).
  - Regular `CAT DISCOVERY DEX` filters `catalog.cats.filter(c => c.rarity !== 'event')` and counts only owned non-event cats (`X / 29 discovered`).
  - When calling `POST /api/gacha/pull`, pass `expected_event_id: activeUnclaimed ? activeUnclaimed.id : null`.
- **Cats & Wardrobe (`cats.js`):**
  - `RARITY_RANK = { event: 5, god: 4, legendary: 3, epic: 2, rare: 1, common: 0 }`.
  - Owned counter displays `${ownedRegular} / ${totalRegular} owned` (or `${ownedRegular} / ${totalRegular} owned (+${ownedEvent} event)` when `ownedEvent > 0`), so non-winners are not permanently capped at `29 / 30`.
  - Dressing-room detail view works identically; `.cat-detail-stage.rarity-event` gets the chromatic border and `#cat-detail-canvas` gets `.cat-glow-event`.

### Leaderboard Winner Section (`static/index.html`, `static/js/leaderboard.js`)
- Add `#leaderboard-event-winner` (`class="battle-panel event-winner-panel rarity-event" hidden`) inside `#leaderboard-root`, directly **above** the `NEKO LEADERBOARD` panel.
- Hidden whenever `!data.active_event || !data.active_event.claimed_by`.
- When populated, renders:
  - `renderCatPreview` for `active_event.cat_id` (Santa Cat with chromatic aura).
  - Badge: `SEASON EVENT WINNER · ${active_event.season_label.toUpperCase()}`.
  - Winner nickname (plus `<span class="tag tag-you">you</span>` if `claimed_by.is_you`).
  - Subtitle: `Claimed ${cat.name} (1 of 1) · ${formattedUtcDate}` (via `new Date(claimed_at * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })`).

### Santa Cat Art, Chromatic Style & Gacha FX (`static/js/cat-sprites.js`, `static/styles.css`, `static/js/gacha.js`)
- **`santa_hat` accessory (`cat-sprites.js`):**
  - `drawRunnerAccessory`: red floppy cap + white brim + trailing white pom-pom at rows `0..2`, cols `8..13`.
  - `drawBongoAccessory`: matching red cap + white brim + white pom-pom on top of the tilted Bongo dome.
- **Chromatic / holographic palette (distinct from Legendary gold `#f5b82e` and God neon rainbow):**
  - Stops: `#e8eef5`, `#7ee8fa`, `#ffffff`, `#d5aaff`, `#ffafcc`, `#b8f2e6`, `#e8eef5`.
  - **Border:** Reuses existing `@property --rainbow-angle` and `@keyframes rainbow-spin` (`3.6s linear infinite`) on `.reveal-card.rarity-event`, `.dex-card.rarity-event:not(.is-locked)`, `.cat-detail-stage.rarity-event`, `.event-winner-panel.rarity-event`, and `.event-banner` (`3px solid transparent`, `padding-box` fill + `conic-gradient` `border-box`). Preserves `border-color: transparent` on `.is-equipped` and `:hover`.
  - **Pill:** `.rarity-pill.rarity-event` — `linear-gradient(90deg, #e8eef5, #d6f6fd, #efe0ff, #ffe0ec, #d8f8f0)`, text `#1e293b`, prefix `::before { content: '❖ '; }`.
  - **Aura:**
    - `applyCatGlow` toggles `.cat-glow-event` for `cat?.rarity === 'event'`.
    - `.cat-glow-event` uses dual-layer pearlescent `drop-shadow` cycling smoothly across `#7ee8fa`, `#ffffff`, `#ff9ec6`, `#c7a6ff`, `#98f5e1` (static fallback base filter; automatically frozen by existing `prefers-reduced-motion` rule).
    - `getCatGlowColor(cat, hueOffset)` keeps `god` at `hsl(hue 95% 60%)` (`* 0.15` speed, static `320` on reduced motion) and adds `event` at `hsl(hue 85% 78%)` (`* 0.09` slower liquid-chrome drift, static `195` on reduced motion). In `drawCat`, the outer pass offsets hue by `140°` for `god` and `160°` for `event`.
- **Banner theme:**
  - `.event-banner` base: horizontal flex (`gap: 14px`, `align-items: center`, `padding: 10px 14px`, `border-radius: 12px`), neutral cool-slate background fallback `#23293a` with light text `#f8fafc` and chromatic border. Always include `.event-banner[hidden], .event-winner-panel[hidden] { display: none; }` so `el.hidden = true` beats `display: flex`.
  - `.event-banner.theme-christmas`: `linear-gradient(135deg, #1b3a32, #254d42)` background with subtle warm-gold/snow accent styling on the CTA button.
  - Stacks cleanly on `max-width: 560px` with the `×` button pinned top-right.
- **Gacha reveal FX & Race-Loss Pop-up:**
  - `RARITY_ORDER.event = 5`.
  - Compute `bestRarity` across `data.pulls.filter(item => !item.event_race_lost)` so losing the race does **not** trigger the event win fanfare/confetti/flash.
  - Winning `event` triggers chromatic capsule (`['#7ee8fa', '#ffffff']`) + holo sparkles, celebratory fanfare (reuse grand fanfare with high sparkle notes `[1567.98, 2093.0, 2637.02]`), `fx-event`, `gacha-flash-overlay.rarity-event`, and pastel-holo confetti burst (`240` particles).
  - Reveal card for `item.event_race_lost === true`: badge `CLAIMED · +2,000` (`tag-bot`), cat preview, `Santa Cat`, subtitle `Claimed by ${data.event_race_loss.winner_nickname}`, **no `equip` button**.
  - Native `<dialog id="event-race-modal" class="event-race-modal">` in `static/index.html`:
    - Opened via `modal.showModal()` when `data.event_race_loss` is present (after `renderReveal`).
    - Renders Santa Cat canvas (`renderCatPreview`), heading `So close — ${cat_name} was just claimed!`, body `${winner_nickname} claimed ${cat_name} slightly earlier due to unfortunate timing differences. As compensation, +2,000 Neko Points have been added to your balance!`, and a `"Got it"` primary button (`modal.close()`). Clicking backdrop or pressing Escape also closes safely because the 2,000 pts are already committed server-side.

---

## 5. Verification & Manual Race-Condition Testing

### Automated Tests
- **Rust (`cargo test`):**
  1. `catalog`: 30 total cats (29 regular + 1 event), `EVENTS` invariants (≤ 1 active, unique IDs, valid `Rarity::Event` `cat_id`, `rate_bps <= 6499`), exact `rarity_from_roll_with_event` boundaries with `event_bps = 0`, `10`, and `10_000` (normal + `min_rare`), `roll_gacha_batch_with_event` yields ≤ 1 event cat in a 5-pull even at `event_bps = 10_000`, `gacha_rates_for_event` returns `64.89` + `Some(0.1)` when active and `64.99` + `None` when claimed.
  2. `bots`: never picks `Rarity::Event`.
  3. `db` concurrent race test: two threads spawn against the same `Arc<Db>` (WAL-enabled SQLite) with a `std::sync::Barrier(2)` inside `before_claim`, both rolling `santa` (`event_bps = 10_000`). Assert: exactly 1 winner owns `santa` with `event_race_loss.is_none()` and `points = start - 150`; exactly 1 loser does **not** own `santa`, receives `event_race_loss.is_some()` naming the winner with `compensation_points == 2000`, `pulls[0].event_race_lost == true`, and `points = start - 150 + 2000`; `event_claims` has exactly 1 row.
  4. `db` grace window & edge cases:
     - Second player calling `pull_gacha_with_event` within 5 s **with** matching `expected_event_id` gets compensation (at `10_000` bps); **without** `expected_event_id` or after 5 s gets a regular roll.
     - Same player double-clicking concurrently (`Barrier(2)` with same `player_id`) gets 1 `santa` + 1 dupe refund with `event_race_loss.is_none()`.
     - Winner cannot trigger compensation within 5 s.
     - Broke player (`points < 150`) does not claim `event_claims`.
     - Backup restore re-populates `event_claims` for the winner on a fresh DB, and skips `santa` (resetting `active_cat_id` to `mochi` if needed) when `event_claims` belongs to another player.
  5. `profile` API tests: `GET /api/catalog` includes `events` and shifts `common` to `64.89` + `event: 0.1` before claim, then omits `event` and restores `64.99` after claim; `GET /api/leaderboard` includes `active_event` with `is_you: true` for the winner and `false` for another viewer.
- **JS (`node --test tests/*.test.mjs`):**
  - Existing 15 tests continue passing.
  - Add a small test covering `getCatGlowColor`, `applyCatGlow` (`cat-glow-event`), and `drawCat` / `createBongoCat` with `santa_hat`.

### Manual Browser Testing (Race Condition)
Because `NEKO_EVENT_RATE_BPS` is gated behind `#[cfg(debug_assertions)]`, it only works in `cargo run` (debug builds) and is compiled out of `cargo build --release` (`Dockerfile`).

1. Start an isolated local server with a 100% event drop rate:
   ```bash
   rm -f data/neko-preview.db*
   NEKO_DB_PATH=data/neko-preview.db NEKO_EVENT_RATE_BPS=10000 cargo run
   ```
2. Open `http://127.0.0.1:3000` in **Window A** (normal) and **Window B** (incognito) so they get two distinct guest sessions (each starts with 150 welcome Neko Points — enough for one `1×` pull).
3. Verify the **landing banner** appears below `scroll down` and above `WELCOME TO NEKO TYPE` in both windows.
4. Enter **Gacha** in both windows (do **not** refresh Window B after step 5).
5. Click **`roll 1× (150 pts)`** in **Window A** → Window A wins **Santa Cat**, shows the chromatic burst, and flips its banner to `"Santa Cat was claimed by Neko!"`.
6. Within **5 seconds**, click **`roll 1× (150 pts)`** in **Window B** → Window B sees the **race-loss pop-up**, receives **`+2,000` Neko Points** (balance `2,000`), and its reveal card shows `CLAIMED · +2,000` with no `equip` button.
7. Check **Leaderboard** in both windows to confirm the new `SEASON EVENT WINNER · CHRISTMAS 2026` panel above `NEKO LEADERBOARD` (with `you` tag in Window A only), and dismiss a banner (`×`) to confirm it stays hidden across reloads.
