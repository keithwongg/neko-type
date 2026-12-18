# Stealth Mode, Normal Dark Mode & Color-Blind Compliance — Design Spec

**Date:** 2026-12-18
**Status:** Approved in conversation; awaiting written-spec review
**Repo:** `neko-type` (single-binary Rust `axum` + bundled SQLite backend, zero-build vanilla ES modules + HTML5 Canvas + plain CSS frontend)

---

## 1. Goal & Scope

Let players type and grind Neko Points quietly while working, add a dark mode to the normal Neko Type UI, ensure every theme pair meets WCAG AA contrast and supports the existing Color-Blind (`cb-mode`) toggle, and expand the shared word/quote banks with natural work-related vocabulary.

### Included
- **Normal Neko Dark Mode (`html.dark-mode`)**: Warm espresso/cocoa palette (default remains Light milk-tea), toggled via a sun/moon pill next to `CB` in both the topbar and landing header, persisted in `localStorage` (`neko_dark_mode`). Pixel-art `<canvas>` scenes remain untouched; the QR code container stays `#ffffff` for camera scanning.
- **Dark + Color-Blind Mode (`html.dark-mode.cb-mode`)**: High-contrast Okabe-Ito Blue / Vermilion dark palette (Protanopia, Deuteranopia & Tritanopia safe) with a reversed dark-to-bright heatmap ramp and all existing non-color cues.
- **Stealth Mode (4 workplace-inspired skins)**: Full-viewport disguise shell (`#stealth-shell`, sibling of `<main class="shell">`) reusing the canonical `#typing-stage`, `#typing-input`, `createTypingView`, and `/api/runs/*` endpoints (zero new HTTP routes):
  1. **VS Code** (Dark+)
  2. **Excel** (Light)
  3. **ChatGPT** (Dark)
  4. **Claude** (Dark)
  - *Visual hygiene:* Clean, recognizable **inspired** workplace chrome with simple generic geometric inline SVGs — no copied third-party brand logos and no fake login/credential forms.
- **Full `cb-mode` support across all 4 stealth skins**: Accessible inside Stealth via a discreet `Contrast: off / on` item in the corner switcher, synced with `neko_cb_mode` / `html.cb-mode`.
- **Supported Stealth modes**: Solo **Speed** (`30s` / `1m`), **Quotes** (`all / short / medium / long`), and **Journey** (`1..8`). Entering from any other view moves cleanly to an idle Solo `Speed 30s` test and restores the prior view on exit.
- **Strict mid-run guard**: Entering Stealth, exiting Stealth, switching skins, and switching modes are blocked while a run is actively running (`engine.getSnapshot(now).status === 'running'`, `finishing === true`, or an active battle/practice typing round is in progress). Allowed only while idle or finished.
- **Entry, exit, persistence & tab cloaking**: Subtle topbar menu pill (`#btn-stealth-menu` beside `CB` / `?`) + `Alt+Shift+S` hotkey (ignored mid-run); persisted in `localStorage` (`neko_stealth_active`, `neko_stealth_skin`); early inline `<head>` bootstrap script preventing flash of the normal milk-tea UI on reload; cloaked `<title>` and generic geometric SVG data-URI favicon.
- **Discreet stats, errors & results**: Zero game words (`Neko`, `WPM`, `points`, `stars`) inside Stealth; muted spellcheck-style error underlines (plus strikethrough on extra letters); native-looking status-strip stats; no results chart; finished runs stay calmly on the completed text until the player triggers the next run manually (`Tab + Enter` or the skin's subtle Send/Refresh button).
- **Expanded shared prompt banks**: Add `60` distinct lowercase ASCII work-related words to `data/words.txt` (`304 → 364`) and `24` original work-flavored pure-ASCII quotes (`12 short`, `6 medium`, `6 long`, `184 → 208`) to `data/quotes.json`, shared across both normal and stealth modes.
- **Automated verification**: Existing `cargo test` (`words::tests` & `quotes::tests`), `cargo check --release`, and a new `tests/stealth-and-theme.test.mjs` covering WCAG AA contrast ratios (`≥ 4.5:1`) parsed from the actual CSS tokens, zero-game-word formatting, skin sanitization, mid-run blocking, and DOM reparenting.

### Out of Scope
- Stealth skins for Solo **Train** (1v1 practice dojo), Multiplayer **Battle**, **House**, **Cats**, **Gacha**, **Profile**, or **Leaderboard**.
- Separate stealth-only word pools, unranked stealth code-snippet modes, or backend route changes.
- Auto-starting the next test after completion.
- Per-skin light/dark toggles inside Stealth (fixed defaults: VS Code Dark+, Excel Light, ChatGPT Dark, Claude Dark).
- Automatic OS `prefers-color-scheme` default for normal Neko dark mode (defaults to Light until toggled).

---

## 2. Theme Tokens, Dark Mode & Color-Blind Matrix

All foreground/background token pairs below are verified to meet **WCAG AA (`≥ 4.5:1`)** for normal text (also asserted automatically in `tests/stealth-and-theme.test.mjs`).

### Normal Dark Mode (`html.dark-mode` in `static/styles.css`)
- **Core tokens:**
  - `--bg: #19130f`, `--dot: #2c221b`, `--surface: #251d17`, `--surface-2: #31261e`
  - `--border: #6d5847`, `--border-soft: #433429`, `--shadow: #0d0907`
  - `--text: #f3eadf` (`13.9:1` on `--surface`), `--subtle: #c6b6a4` (`8.4:1`), `--muted: #a2907e` (`5.4:1`)
  - `--accent: #f09352` (`7.1:1`), `--accent-hover: #f5a66e`, `--accent-soft: #3a271a`
  - `--error: #ff8b82` (`7.3:1`), `--error-bg: #3e1f1d`, `--error-extra: #19130f`, `--error-extra-bg: #ff8b82`, `--word-error-bg: rgba(255, 139, 130, 0.14)`
  - `--points: #6fd08c` (`8.7:1`), `--points-soft: #1c3123`, `--focus-ring: #6ec6ff`
- **Button ink:** Filled accent controls (`html.dark-mode .btn-primary`, `.nav-play-btn`, `.mode-pill.active`, `.btn-dex-equip:hover:not(:disabled)`) use dark ink `#19130f` (`7.1:1` on `#f09352`).
- **Hardcoded light-surface overrides in `html.dark-mode`:**
  - Heatmap `.hm-0..4` and `.hm-swatch.hm-0..4`: `#2e241c`, `#5c3318`, `#8f4a1f`, `#c76829`, `#ff9b42`.
  - `.reveal-card.rarity-rare` (`#182536`), `.rarity-epic` (`#261b36`), `.rarity-legendary` (`#332814`), `.rarity-god` (`--god-card-bg: #261d30`), `.rarity-event` (`--event-card-bg: #182730`).
  - `.rarity-pill.rarity-common` (`#3b3027` / `#f3eadf`), `.rarity-rare` (`#1b314d` / `#bfdbfe`), `.rarity-epic` (`#321f4d` / `#e9d5ff`), `.rarity-legendary` (`#423112` / `#fde68a`), `.rarity-god` (`linear-gradient(90deg, #4a1f2c, #4a3a18, #193d29, #18374a, #361f4d)` / `#f8fafc`), `.rarity-event` (`linear-gradient(90deg, #273240, #163a47, #33234a, #472033, #173d36)` / `#f8fafc`).
  - Keep the private-room QR SVG wrapper `#ffffff` with dark `#1a120b` quiet zone so phones scan reliably.
  - Pixel-art `<canvas>` scenes (`track-canvas`, `house-canvas`, `race-canvas`, `duel-canvas`, `landing-hero-canvas`, etc.) are unchanged.
- **Toggles:** Add `#btn-toggle-dark` (`class="meta-pill dark-pill"`) in `.topbar-meta` beside `#btn-toggle-cb`, and `#btn-landing-dark` in `.landing-topbar-actions` beside `#btn-landing-cb`. Mirror `applyCbMode()` in `static/js/app.js` with `applyDarkMode(enabled)` (`localStorage` key `neko_dark_mode`, `'1'` / `'0'`, `aria-pressed`, `aria-label`, and concise sun/moon icon).

### Dark + Color-Blind Mode (`html.dark-mode.cb-mode` in `static/styles.css`)
- **Core tokens (Okabe-Ito Blue / Vermilion on dark):**
  - `--bg: #10131a`, `--dot: #202736`, `--surface: #181c24`, `--surface-2: #222836`
  - `--border: #cbd5e1`, `--border-soft: #475569`, `--shadow: #05070a`
  - `--text: #f8fafc` (`16.3:1`), `--subtle: #cbd5e1` (`11.5:1`), `--muted: #9aa6b8` (`6.9:1`)
  - `--accent: #ff9f43` (`8.4:1`), `--accent-hover: #ffb266`, `--accent-soft: #382514`
  - `--error: #6ec6ff` (`9.1:1`), `--error-bg: #162e45`, `--error-extra: #10131a`, `--error-extra-bg: #6ec6ff`, `--word-error-bg: rgba(110, 198, 255, 0.16)`
  - `--points: #56d8e8` (`10.1:1`), `--points-soft: #133138`, `--focus-ring: #ff9f43`
- **Button ink:** `#10131a` on `--accent` (`8.4:1`).
- **Reversed CB heatmap ramp (dark = empty, bright ice-blue = max):**
  - `.hm-0`: `#1f2937`, `.hm-1`: `#1e3a5f`, `.hm-2`: `#1d5fa7`, `.hm-3`: `#3898ec`, `.hm-4`: `#7dd3fc`.
- **Chart / caret:** inherits `html.cb-mode .caret { width: 4px; }`, `.chart-acc-line { opacity: 0.95; stroke-width: 2; }`.

### Stealth Skin Tokens & CB Overrides (`static/stealth.css`)
| Skin | Canvas / Surface | Typed text | Untyped muted | Error (std) | Error (`cb-mode`) | Accent / Bar (std → `cb-mode`) |
| --- | --- | --- | --- | --- | --- | --- |
| `vscode` (Dark+) | `#1e1e1e` / `#252526` | `#d4d4d4` (`11.3:1`) | `#8c8c8c` (`5.0:1`) | `#f48771` (`6.8:1`) | `#6ec6ff` (`8.9:1`) | `#005fb8` (`6.3:1` white text) → `#005fb8` (focus `#ff9f43`) |
| `excel` (Light) | `#ffffff` / `#f3f2f1` | `#1f2328` (`15.8:1`) | `#656d76` (`5.3:1`) | `#b42318` (`6.6:1`) | `#0b4ab8` (`7.8:1`) | `#217346` (`5.8:1` white text) → `#0b4ab8` (`7.8:1`) |
| `chatgpt` (Dark) | `#212121` / `#2f2f2f` | `#ececec` (`13.6:1`) | `#9b9b9b` (`5.8:1`) | `#f28b82` (`5.6:1` on `#2f2f2f`) | `#6ec6ff` (`7.1:1`) | `#e5e5e5` (`#171717` ink) → `#ff9f43` (`#10131a` ink) |
| `claude` (Dark) | `#262624` / `#30302e` | `#eceae4` (`12.6:1`) | `#a3a095` (`5.8:1`) | `#f28b82` (`5.5:1` on `#30302e`) | `#6ec6ff` (`7.0:1`) | `#d97757` (`#18120f` ink) → `#ff9f43` (`#10131a` ink) |

- Every stealth skin applies **non-color error cues** regardless of `cb-mode`: `.letter.incorrect` uses `text-decoration: underline wavy` (`underline dotted` in Excel); `.letter.extra` uses `text-decoration: underline line-through`. In `html.cb-mode`, caret width widens to `4px`, `.letter.incorrect` gets `var(--error-bg)` backing + crisp `2px` underline, and Excel's green header/selection/sheet-tab accent flips to `#0b4ab8`.

### No-Flash `<head>` Bootstrap (`static/index.html`)
Place a small inline `<script>` inside `<head>` right after `<link rel="icon">` (and before `<body>`):
- Wrapped in `try { ... } catch {}`.
- Reads `neko_dark_mode` (`'1'` → adds `dark-mode` to `document.documentElement`).
- Reads `neko_cb_mode` (`'1'` → adds `cb-mode` to `document.documentElement`).
- Reads `neko_stealth_active` (`'1'`) and `neko_stealth_skin` (validated against `['vscode', 'excel', 'chatgpt', 'claude']`, defaulting to `'vscode'`): sets `document.documentElement.dataset.stealth = skin`, sets `document.title` (`notes-30.ts — workspace` for `vscode`, `Q4_Tracker.xlsx` for `excel`, `New chat` for `chatgpt`/`claude`), and swaps `<link rel="icon">` `href` to the matching generic geometric SVG data URI.
- Combined with `html[data-stealth] .shell { display: none !important; }` and per-skin `html[data-stealth="..."]` background rules in `<link rel="stylesheet" href="/stealth.css">` (loaded in `<head>`), reloading never flashes the milk-tea cat UI or paw favicon.

---

## 3. Architecture, State Machine & Lifecycle

### Approach: Shared `#stealth-shell` + `#typing-stage` Reparenting
- Add `<section id="stealth-shell" class="stealth-shell" hidden></section>` directly inside `<body>` as a sibling of `<main class="shell">`.
- New module `static/js/stealth.js` manages shell DOM rendering, tab `<title>` / favicon cloaking, skin templates, corner switcher, and status formatting.
- New stylesheet `static/stealth.css` holds all stealth layout and token rules (keeping `static/styles.css` focused).
- `static/js/typing-view.js`:
  - Expose `syncLayout()` calling `measureLineHeight(); updateCaret(currentActiveIndex, currentTypedLen, false);`.
  - Update the `window` `resize` listener guard from `if (typingSectionEl.hidden) return;` to `if (stageEl.parentElement === typingSectionEl && typingSectionEl.hidden) return;` so reparented stealth views still realign on window resize.
- On entering Stealth (or switching skin), `stealth.js` records `stageHomeParent` (`#typing-section`) and `stageHomeNextSibling` once, then moves `#typing-stage` into the active skin's `.stealth-typing-slot` via `slot.appendChild(stageEl)`. All existing `inputEl` listeners and `createTypingView` closures remain intact. Call `requestAnimationFrame(() => view.syncLayout())` after every mount/switch/exit so `lineHeight`, caret transform, and viewport scroll offset immediately match the new font size.
- On exit, `stealth.js` restores `stageEl` back before `stageHomeNextSibling` inside `stageHomeParent`.
- **`Tab + Enter` inside Stealth:** Because `#restart-btn` lives inside hidden `.shell`, `stealth.js` attaches a keydown handler: when Stealth is active and `Tab` is pressed while `document.activeElement === inputEl`, call `e.preventDefault()` and focus the active skin's `.stealth-restart-btn` so pressing `Enter` restarts the run (matching normal mode; restarting resets the engine to `idle`, while toggling Stealth/skin/mode remains blocked mid-run).

### Mid-Run Guard
In `static/js/app.js`, define:
```js
function isStealthBlocked() {
  if (finishing) return true;
  if (engine && engine.getSnapshot(performance.now()).status === 'running') return true;
  if (isBattleTypingMode() && !battleTypingLocked) return true;
  return false;
}
```
- Synced via `syncStealthLock()` whenever a run starts, ticks to finish, resets, or switches modes:
  - Disables `#btn-stealth-menu` (`disabled = blocked`) and closes its popover if open.
  - Calls `stealth.setLocked(blocked)` which sets `disabled` on all mode nav buttons, skin switcher buttons, quote-length chip, and Exit inside `#stealth-shell`.
  - `Alt+Shift+S` (`e.altKey && e.shiftKey && e.code === 'KeyS'`) checks `if (isStealthBlocked()) return;` and calls `e.preventDefault()` when toggling.

### Entry, Exit & Reload Restoration
- **Storage keys (`localStorage`, `try/catch` guarded):**
  - `neko_stealth_active`: `'1'` or `'0'`
  - `neko_stealth_skin`: `'vscode' | 'excel' | 'chatgpt' | 'claude'` (default `'vscode'`)
- **Normal-mode entry:** `#btn-stealth-menu` in `.topbar-meta` (compact monochrome icon/label `work` with `aria-haspopup="menu"`, `aria-expanded`) opens a small popover with `VS Code`, `Excel`, `ChatGPT`, `Claude` (closes on outside click or `Escape`). Clicking a skin persists both keys and calls `enterStealth(skin)`. `Alt+Shift+S` toggles into the persisted last skin (or exits if already active).
- **Mode normalization on `enterStealth(skin)`:**
  - Save `prevView = { navMode, soloSubMode, chapterId: activeStoryChapter?.id ?? null }`.
  - Stop all background canvas loops (`track.stop()`, `coffeeScene.stop()`, `journeyScene.stop()`, `landingHero.stop()`).
  - If already on `navMode === 'solo'` with `soloSubMode === 'free' | 'quotes'` (idle or finished) or `soloSubMode === 'journey'` with an active chapter (`!journeyMapPanel.hidden` is false), keep that exact run/prompt.
  - If on the Journey chapter map, call `startJourneyChapter(highestUnlockedChapter())`.
  - Otherwise (Landing, House, Cats, Gacha, Profile, Leaderboard, Play hub, Battle, or Train), call `markWelcomeSeen()`, navigate internally to idle Solo `Speed 30s` (leaving any non-active battle cleanly via `switchNav('solo')` + `free`), and keep background canvases stopped while Stealth is active (guard `track.start()` / `coffeeScene.start()` / `journeyScene.start()` with `if (!stealth.isActive())`).
- **Reload restoration:** On `bootstrapCatalogAndProfile()` (including inside the offline `catch` fallback so a slow/failed boot never leaves a blank screen), if `document.documentElement.dataset.stealth` was set by the `<head>` script, call `enterStealth(skin, { fromReload: true })` (sets `prevView = { navMode: 'house', soloSubMode: 'free', chapterId: null }`, loads idle Solo `Speed 30s`, mounts `#stealth-shell`, never flashes `.shell`).
- **Exit (`exitStealth()`):**
  - Clear `neko_stealth_active` (`'0'`), `delete document.documentElement.dataset.stealth`, restore `document.title = 'Neko Type'` and favicon `/favicon.svg`.
  - Restore `#typing-stage` back into `#typing-section`, hide `#stealth-shell`.
  - Restore `prevView` (and if on Solo `free`/`quotes`/active `journey` chapter, call the matching scene `.start()` and `requestAnimationFrame(() => view.syncLayout())`).

### In-Stealth Mode Switching, Corner Switcher & Status Strip
- **Modes exposed in every skin's native nav** (computed from current `catalogData.story_chapters` and `profileData.story_progress`):
  - `speed-30`, `speed-60`, `quotes`, and `journey-1`…`journey-8` (locked chapters rendered with `disabled` and muted text + `[locked]` / `·` non-color indicator).
  - While on `quotes`, a tiny clickable chip in the status/toolbar cycles `all → short → medium → long → all` (label: `all` / `s` / `m` / `l`).
- **Corner switcher** (bottom-right status bar on VS Code & Excel; bottom-left sidebar footer on ChatGPT & Claude):
  - Trigger label: `code ▾` / `sheet ▾` / `gpt ▾` / `claude ▾` (no mention of `"stealth"` or `"game"`).
  - Upward popover items: `VS Code`, `Excel`, `ChatGPT`, `Claude`, `Contrast: off` / `Contrast: on` (calls existing `toggleCbMode()` and refreshes favicon for Excel/Claude), `Exit`. Closes on outside click or `Escape`.
- **Status strip (`formatStealthStatus(skin, state)`):**
  - Must **never** contain `/neko|wpm|point|star/i`.
  - Timer formatted as `MM:SS` (`00:30` for Speed; elapsed `MM:SS` for Quotes/Journey).
  - When `phase === 'finished'` and `story` is present:
    - `vscode`: `doc-${story.chapter_id} · ${story.stars}/3 · +${lastDelta} (${totalPoints.toLocaleString()})`
    - `excel`: `doc-${story.chapter_id}  ${story.stars}/3  SUM: ${totalPoints.toLocaleString()} (+${lastDelta})`
    - `chatgpt` / `claude`: `doc-${story.chapter_id} · ${story.stars}/3 · ${totalPoints.toLocaleString()} (+${lastDelta})`
  - Otherwise (idle / running / finished Speed or Quotes):
    - Append ` · +${lastDelta}` (or ` (+${lastDelta})`) only when `phase === 'finished'` and `lastDelta != null`.
    - `vscode`: `${time} · ${wpm} · ${acc}%${delta} (${pts})` (idle omits `wpm`/`acc`: `${time} · ${pts}`)
    - `excel`: `${time}  AVG: ${wpm}  ${acc}%  SUM: ${pts}${delta}` (idle: `${time}  SUM: ${pts}`)
    - `chatgpt` / `claude`: `${time} · ${wpm} · ${acc}% · ${pts}${delta}` (idle: `${time} · ${pts}`)
  - When finished on Journey, clicking the subtle reload/send button advances to `nextUnlockedChapterId` if newly/already available and `<= 8`, otherwise replays the current chapter; on Speed/Quotes it starts a fresh run.
  - For Excel's `fx` formula bar, `updateStatus` also receives `activeLine` (the active word + next few words from `engine` snapshot, defaulting to the cell label `Q4 notes`) and sets it via `textContent`.

---

## 4. The 4 Skin Layouts & Tab Cloaking

All inline icons are simple generic 16×16 geometric SVGs (no copied third-party brand assets). All user/dynamic strings use `textContent` (never `innerHTML`).

1. **VS Code (`vscode`, Dark+):**
   - `44px` left activity bar (`#333333`, 3 decorative monochrome icons).
   - `210px` explorer sidebar (`#252526`): `WORKSPACE` heading, `notes-30.ts`, `notes-60.ts`, `brief.md`, collapsible/static `docs` group containing `doc-1.md`…`doc-8.md`. Active file: `#37373d` fill + `2px` left `#005fb8` (`#ff9f43` in `cb-mode`) border.
   - Main pane (`#1e1e1e`): `35px` tab strip (`#252526`, active `#1e1e1e` tab with filename + subtle `.stealth-restart-btn` `↻`), `22px` breadcrumb (`workspace › <filename>`), editor body with `44px` monospace line-number gutter (`1..18`, `#858585`), dimmed header lines (`// workspace draft`, `/**`), `.stealth-typing-slot` (`14px` `var(--font-mono)`, `line-height: 1.8`, height for 4 visible lines), and dimmed closing lines (`*/`, `export const updated = true;`).
   - `24px` bottom status bar (`#005fb8`, white text `6.3:1`): left `main`, right status text, quote-length chip (when on Quotes), `UTF-8`, and `code ▾`.
   - Cloaked title: `<filename> — workspace`; favicon: `#005fb8` rounded square with white `<>` chevron.

2. **Excel (`excel`, Light):**
   - `32px` top bar (`#217346`, `#0b4ab8` in `cb-mode`, white text): generic 2×2 grid SVG + `Q4_Tracker.xlsx` + `Saved`.
   - `28px` ribbon strip (`#f3f2f1`): muted static labels `File`, `Home`, `Insert`, `Data`, `Review`, `View`.
   - `28px` formula bar (`#ffffff`, bottom `#e1dfdd` border): cell ref box `C6`, italic `fx`, mirrored active-line `<span>`, subtle `.stealth-restart-btn` `↻`.
   - Spreadsheet grid (`#ffffff`, `#e1dfdd` 1px cell borders): column letters `A..H`, row numbers `1..18`, faint `aria-hidden` static placeholder rows (dates, quarter labels, muted `Done` / `Open` — outside `C6:G9`), and merged `Notes` cell (`C6:G9`) outlined with `2px solid var(--stealth-accent)` hosting `.stealth-typing-slot` (`13.5px` system sans-serif, `line-height: 1.65`, 3–4 visible lines).
   - `28px` bottom bar (`#f3f2f1`): scrollable sheet tabs (`Summary`, `Tracker`, `Notes`, `Ref1`…`Ref8` with `title` tooltips; active tab `#ffffff`, bold, `3px` bottom accent border) + status text + quote-length chip + `sheet ▾`.
   - Cloaked title: `Q4_Tracker.xlsx`; favicon: `#217346` (`#0b4ab8` in `cb-mode`) rounded square with white 2×2 grid.

3. **ChatGPT (`chatgpt`, Dark) & Claude (`claude`, Dark)** — one shared `renderChatSkin(root, opts)` builder:
   - `230px` left sidebar (`#171717` / `#1f1f1d`): top `New chat` button (triggers `onRestart` when not blocked), `Recent` nav list (`Sprint notes 30`, `Sprint notes 60`, `Draft review`, `Brief 1`…`8`; active item highlighted with pill background + `3px` left accent border), bottom footer holding `gpt ▾` / `claude ▾`.
   - Main pane (`#212121` / `#262624`): `44px` slim header with subtle model label (`Workspace 4o` / `Sonnet 4`), centered `max-width: 720px` flex column with **1 short static filler turn** (`"Summarize the upcoming sprint notes and open items."` / `"Sure — paste or draft your notes below and I'll tighten the wording."`), pinned rounded composer card (`#2f2f2f` / `#30302e`, `border-radius: 20px` / `16px`, `1px solid` muted border) hosting `.stealth-typing-slot` (`15px` system sans / clean sans-serif, `line-height: 1.65`, 3–4 visible lines) and a bottom composer row with decorative `+` button, quote-length chip (when on Quotes), and circular `.stealth-restart-btn` (`↑` arrow), plus a centered `12px` muted status caption directly beneath.
   - Cloaked title: `New chat` (both); favicons: `#171717` circle with minimal white rounded chat dot (`chatgpt`); `#262624` rounded square with minimal `#d97757` (`#ff9f43` in `cb-mode`) 4-point asterisk (`claude`).

- **Responsive (`max-width: 720px`):**
  - VS Code hides the `44px` activity bar and turns the explorer into a slim horizontal scrollable file bar above the editor.
  - ChatGPT/Claude collapses the `230px` sidebar into a slim horizontal scrollable bar at the top (with the corner switcher pinned right).
  - Excel keeps the scrollable grid and bottom sheet tabs horizontally scrollable.

---

## 5. Expanded Shared Word & Quote Banks

- **`data/words.txt`:** Append `60` distinct, natural work-related ASCII lowercase words (deduplicated against the existing `304` lines, so total `364` lines): e.g. `agenda`, `align`, `audit`, `backlog`, `budget`, `client`, `commit`, `config`, `confirm`, `context`, `deadline`, `deliver`, `deploy`, `digest`, `draft`, `editor`, `email`, `export`, `feature`, `feedback`, `filter`, `folder`, `format`, `handoff`, `impact`, `import`, `inbox`, `index`, `invoice`, `issue`, `launch`, `layout`, `ledger`, `margin`, `meeting`, `memo`, `merge`, `metric`, `module`, `notes`, `notify`, `output`, `owner`, `packet`, `patch`, `policy`, `portal`, `prefix`, `priority`, `profile`, `project`, `prompt`, `quarter`, `queue`, `release`, `report`, `request`, `review`, `roadmap`, `schedule`, `schema`, `scope`, `script`, `section`, `server`, `sprint`, `status`, `summary`, `target`, `ticket`, `timeline`, `update`, `vendor`, `verify`, `version`, `weekly`, `workflow` (taking exactly 60 that are not already present).
- **`data/quotes.json`:** Append `24` original work-flavored pure-ASCII passages (`12 short` strictly `60..=120` chars, `6 medium`, `6 long`, IDs `185..=208`, `≥ 8` words each, unique case-insensitive normalized text, printable ASCII `0x20..=0x7e`, sources matching the existing essay style such as `"Engineering Weekly Notes"`, `"Product Briefings"`, `"Design Review Handbook"`, `"Team Operations Manual"`).
- No changes to `src/words.rs`, `src/quotes.rs`, `src/runs.rs`, or `src/db.rs` are required; both files are embedded at compile time via `include_str!`.

---

## 6. Verification Plan

- **Rust:**
  - `cargo test` (pins `words::tests::loads_valid_word_pool_and_generates_batches_without_adjacent_repeats` and `quotes::tests::embedded_quotes_dataset_is_valid_pure_ascii_and_tiered`, validating every added word and quote).
  - `cargo check --release` (0 warnings, 0 errors).
- **JS (`tests/stealth-and-theme.test.mjs` + `node --test tests/*.test.mjs`):**
  1. **Automated WCAG AA contrast test:** Parse the actual hex tokens from `static/styles.css` and `static/stealth.css` and assert contrast ratio `≥ 4.5:1` for every foreground/background pair across normal Dark, Dark CB, filled Dark/Dark-CB primary button ink, and all 4 stealth skins (standard and `cb-mode`), plus verify the QR box stays `#ffffff`.
  2. **Pure `stealth.js` checks:** `sanitizeStealthSkin` falls back to `'vscode'` for unknown values; `getStealthMeta` returns expected titles and inline SVG data URIs (no `http://`/`https://` URLs, no `neko`); `formatStealthStatus` returns clean strings matching `!/neko|wpm|point|star/i` across idle, running, finished, and Journey clear for all 4 skins.
  3. **Reparenting & mid-run block smoke test:** Mock DOM verifying `enter()` moves `#typing-stage` into `#stealth-shell`, `setSkin()` switches cleanly across all 4 skins while keeping `#typing-stage` inside `#stealth-shell`, `exit()` restores `#typing-stage` before its original sibling inside `#typing-section`, and `setLocked(true)` disables mode/skin/exit controls.
  4. **HTML & CSS integrity:** `static/index.html` contains `#stealth-shell` outside `.shell`, `#btn-toggle-dark`, `#btn-landing-dark`, `#btn-stealth-menu`, `stealth.css`, and the `<head>` no-flash bootstrap reading `neko_stealth_active` / `neko_dark_mode` / `neko_cb_mode`; both `styles.css` and `stealth.css` have balanced `{` / `}` braces.
- **Syntax:** `node --check static/js/stealth.js static/js/app.js static/js/typing-view.js`.
