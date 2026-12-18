# Stealth Mode, Normal Dark Mode & Color-Blind Compliance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a 4-skin workplace Stealth Mode (`vscode`, `excel`, `chatgpt`, `claude`) with strict mid-run locking and tab cloaking, add a Light-default warm espresso Dark Mode (`html.dark-mode`) to the normal UI, ensure full WCAG AA (`≥ 4.5:1`) and Color-Blind (`html.cb-mode`) compliance across all themes and stealth skins, and expand the shared word (`304 → 364`) and quote (`184 → 208`) banks.

**Architecture:** Normal Dark and Dark+CB themes live as CSS custom-property blocks immediately after `html.cb-mode` in `static/styles.css`, toggled via `applyDarkMode` in `static/js/app.js`. Stealth Mode renders a full-viewport `#stealth-shell` sibling of `<main class="shell">` styled by `static/stealth.css` and driven by `static/js/stealth.js`, reparenting the canonical `#typing-stage` into the active skin's `.stealth-typing-slot` so all existing typing listeners, `createTypingView` closures, and `/api/runs/*` endpoints work unchanged. An inline `<head>` bootstrap script applies persisted theme/stealth classes, cloaked `<title>`, and generic geometric SVG favicon before first paint.

**Tech Stack:** Zero-build vanilla ES modules, plain CSS custom properties, HTML5 Canvas, Rust `axum` + SQLite (`include_str!` data files, zero backend route changes), `node:test`, and `cargo test`.

**Spec:** `docs/superpowers/specs/2026-12-18-stealth-and-dark-mode-design.md`

## Global Constraints

- Zero new HTTP endpoints, dependencies, or Rust source edits; `data/words.txt` and `data/quotes.json` are embedded via `include_str!`.
- Default normal theme remains Light (`html.dark-mode` is opt-in only; no `prefers-color-scheme` default). Pixel-art `<canvas>` scenes remain untouched; `.qr-box` keeps `#ffffff` background with `#1a120b` quiet-zone border in dark mode.
- Every primary foreground/background token pair must meet WCAG AA (`≥ 4.5:1`), asserted by parsing actual hex tokens from `static/styles.css` and `static/stealth.css` in `tests/stealth-and-theme.test.mjs`.
- Note on existing CSS class name: `static/js/typing-view.js` renders character spans with `.ch`, `.ch.correct`, `.ch.incorrect`, `.ch.extra`, `.ch.missed` (and `.word.word-error`), not `.letter`. Target `.ch*` and `.word.word-error` in `static/stealth.css`.
- Visual hygiene & security: use only simple generic 16×16 geometric inline SVGs (no third-party copyrighted brand logos, no fake login forms); set all dynamic text with `textContent` / `createElement` (never `innerHTML`).
- Zero game words inside Stealth Mode: status strip, labels, corner switcher, and tab cloak metadata must match `!/neko|wpm|point|star/i`. Never display `"stealth"` or `"game"` inside `#stealth-shell`.
- `localStorage` keys (all reads/writes wrapped in `try/catch`): `neko_dark_mode` (`'1'`/`'0'`), `neko_cb_mode` (existing), `neko_stealth_active` (`'1'`/`'0'`), `neko_stealth_skin` (`'vscode' | 'excel' | 'chatgpt' | 'claude'`, default `'vscode'`).
- Keep changes minimal (`ponytail` discipline); mark any deliberate shortcut with a `ponytail:` comment.
- **Parallel-session hygiene:** Unrelated unstaged edits exist in the workspace (`README.md`, `static/index.html`, `static/js/app.js`, `static/js/duel-arena.js`, `static/js/gacha.js`, `static/styles.css`, `tests/duel-weapons.test.mjs`, `tests/gacha-sync-prompt.test.mjs`). NEVER revert or touch them. Run `git status -s` before committing and stage only our exact files/hunks (use `git add -p` on shared files if unrelated hunks remain unstaged). Do not push (`git push`) unless the user asks.

## Review Focus

1. **Corrupt `localStorage` or storage `SecurityError`:** Unknown `neko_stealth_skin` values (`'notion'`, `''`, `null`, `'__proto__'`) must coerce to `'vscode'`, and every storage access in `<head>` and `app.js` must tolerate thrown exceptions. *(Pinned in Tasks 4 & 5.)*
2. **Game-word leak or XSS in Stealth copy/metadata:** `formatStealthStatus` across all 4 skins and phases (idle, running, finished, Journey clear, `0` pts, `null`/`0` delta, `offline`) must match `!/neko|wpm|point|star/i`; `getStealthMeta` must never contain `neko` or `http(s)://`; Excel `fx` bar and status must render `<img onerror=1>` as literal text. *(Pinned in Task 5.)*
3. **Unreadable filled buttons, active pills, or CB accents:** `html.dark-mode` filled accent ink (`#19130f` on `#f09352`), `html.dark-mode.cb-mode` filled accent ink (`#10131a` on `#ff9f43`), `html.dark-mode.cb-mode .cb-pill.active` (`#10131a` on `#6ec6ff`), `.qr-box` staying `#ffffff` with `#1a120b` border, and Excel flipping `#217346 → #0b4ab8` in both CSS and favicon under `cb-mode`. *(Pinned in Tasks 2, 4 & 5.)*
4. **Mid-run switching/exit, `Tab + Enter`, reparenting order & resize:** `isStealthBlockedState` must return `true` when `finishing`, `engineStatus === 'running'`, or `isBattleTyping && !battleTypingLocked`; `setLocked(true)` disables mode/skin/quote-chip/Exit/`New chat` (`[data-stealth-lock]`) while keeping `.stealth-restart-btn` enabled for `Tab + Enter`; `exit()` restores `#typing-stage` immediately before its original `nextSibling` (`#quote-source-line`) even after switching across all 4 skins; `typing-view.js` `resize` must realign when `stageEl` is reparented out of a hidden `#typing-section`. *(Pinned in Tasks 3 & 5.)*
5. **Missing `accuracy` on `getSnapshot`, offline reload, `/room/CODE`, & locked Journey chapters:** `typing-engine.js`'s `getSnapshot()` omits `accuracy` (`app.js` reads `engine.getLocalResult().accuracy` while running and canonical/fallback result when finished); reloading with `neko_stealth_active='1'` when offline or on `/room/CODE` mounts `#stealth-shell` without flashing `.shell` (saving `roomCode` in `prevView` and showing discreet `offline` status when `/api/runs/start` fails); locked Journey chapters render `disabled` with non-color `[locked]` indicator and do not invoke `onSelectMode`. *(Pinned in Tasks 5 & 6.)*

## File Map

| File | Action | Responsibility |
| --- | --- | --- |
| `data/words.txt` | Modify | Append 60 deduplicated lowercase ASCII work-related words (`304 → 364`). |
| `data/quotes.json` | Modify | Append 24 original pure-ASCII work-flavored quotes (IDs `185..=208`, `184 → 208`). |
| `static/styles.css` | Modify | Add `html.dark-mode` and `html.dark-mode.cb-mode` tokens, button-ink/pill/heatmap/rarity/QR overrides right after line 59. |
| `static/index.html` | Modify | Add `/stealth.css` link, inline `<head>` no-flash bootstrap, `#btn-toggle-dark`, `#btn-landing-dark`, `#btn-stealth-menu` popover, and `#stealth-shell` sibling after `</main>`. |
| `static/js/typing-view.js` | Modify | Expose `syncLayout()` and guard `resize` with `stageEl.parentElement === typingSectionEl && typingSectionEl.hidden`. |
| `static/stealth.css` | Create | Full-viewport `#stealth-shell`, no-flash `html[data-stealth]` hide/bg rules, 4 skin layouts, `cb-mode` overrides, muted `.ch*` error cues, `max-width: 720px` responsive rules. |
| `static/js/stealth.js` | Create | Pure helpers (`STEALTH_SKINS`, `sanitizeStealthSkin`, `isStealthBlockedState`, `getStealthMeta`, `formatStealthStatus`) and `createStealthController` (reparenting, 4 skins with shared `renderChatSkin`, corner switcher, `Tab` redirect, cloaking). |
| `static/js/app.js` | Modify | Wire `applyDarkMode`/`toggleDarkMode`, stealth lifecycle, mid-run lock, `Alt+Shift+S`, topbar popover, scene `.start()` guards, status updates, and reload restoration. |
| `tests/stealth-and-theme.test.mjs` | Create | Automated WCAG AA contrast, CSS brace balance, HTML anchor, `typing-view` sync/resize, pure `stealth.js` helper, and mock-DOM reparenting/lock/XSS/Tab tests. |

---

### Task 1: Expand Shared Word & Quote Banks

**Files:**
- Modify: `data/words.txt` (currently 304 lines)
- Modify: `data/quotes.json` (currently 184 entries, max `id` 184)

**Interfaces:**
- Consumes: `src/words.rs` (`is_ascii_lowercase`, `>= 200` words) and `src/quotes.rs` (printable ASCII `0x20..=0x7e`, unique `id`, unique whitespace-normalized lowercase `text`, non-empty `source`, `>= 8` words, `short` strictly `60..=120` chars, `tier` in `short|medium|long`).
- Produces: `data/words.txt` with 364 distinct lowercase ASCII words; `data/quotes.json` with 208 quotes (`112 short`, `50 medium`, `46 long`, IDs `185..=208`).

- [ ] **Step 1: Verify baseline counts fail the new target assertions**

Run:
```bash
node -e "const fs=require('fs'),a=require('assert').strict; const w=fs.readFileSync('data/words.txt','utf8').trim().split(/\r?\n/); const q=JSON.parse(fs.readFileSync('data/quotes.json','utf8')); a.equal(w.length,364); a.equal(q.length,208);"
```
Expected: FAIL (`AssertionError: Expected values to be strictly equal: 304 !== 364`).

- [ ] **Step 2: Append the 60 deduplicated work-related words to `data/words.txt`**

Append these exact 60 lowercase ASCII words (one per line, trailing newline, already verified absent from the existing 304 lines):
`agenda`, `align`, `audit`, `backlog`, `budget`, `client`, `commit`, `config`, `confirm`, `context`, `deadline`, `deliver`, `deploy`, `digest`, `draft`, `editor`, `email`, `export`, `feature`, `feedback`, `filter`, `folder`, `format`, `handoff`, `impact`, `import`, `inbox`, `index`, `invoice`, `issue`, `launch`, `layout`, `ledger`, `margin`, `meeting`, `memo`, `merge`, `metric`, `module`, `notes`, `notify`, `output`, `owner`, `packet`, `patch`, `policy`, `portal`, `prefix`, `priority`, `profile`, `project`, `prompt`, `quarter`, `queue`, `release`, `report`, `request`, `review`, `roadmap`, `schedule`.

- [ ] **Step 3: Append 24 original pure-ASCII work-flavored quotes to `data/quotes.json`**

Match the existing JSON indentation and `{ "id", "tier", "source", "text" }` schema:
- IDs `185..=196` (`12` entries): `tier: "short"`, length strictly `60..=120` chars, `>= 8` words.
- IDs `197..=202` (`6` entries): `tier: "medium"`, length `175..=255` chars (matching existing `177..=254` range).
- IDs `203..=208` (`6` entries): `tier: "long"`, length `340..=470` chars (matching existing `340..=468` range).
- Use calm, natural workplace/craft prose (no curly quotes or em-dashes — bytes `0x20..=0x7e` only) and varied essay-style sources (`"Engineering Weekly Notes"`, `"Product Briefings"`, `"Design Review Handbook"`, `"Team Operations Manual"`).

- [ ] **Step 4: Run Rust word/quote tests and exact count/uniqueness check**

Run:
```bash
cargo test -- words::tests quotes::tests && node -e "const fs=require('fs'),a=require('assert').strict; const w=fs.readFileSync('data/words.txt','utf8').trim().split(/\r?\n/); a.equal(w.length,364); a.equal(new Set(w).size,364); a.ok(w.every(x=>/^[a-z]+$/.test(x))); const q=JSON.parse(fs.readFileSync('data/quotes.json','utf8')); a.equal(q.length,208); a.equal(q.filter(x=>x.tier==='short').length,112); a.equal(q.filter(x=>x.tier==='medium').length,50); a.equal(q.filter(x=>x.tier==='long').length,46); a.equal(Math.max(...q.map(x=>x.id)),208); console.log('OK 364 words, 208 quotes');"
```
Expected: Both Rust tests PASS (`2 passed; 0 failed`) and `OK 364 words, 208 quotes`.

- [ ] **Step 5: Commit**

```bash
git status -s
git add data/words.txt data/quotes.json
git commit -m "feat(data): expand shared word and quote banks with work vocabulary"
```

---

### Task 2: Normal Dark Mode & Dark Color-Blind Theme + Toggle Buttons

**Files:**
- Modify: `static/styles.css:59-61`
- Modify: `static/index.html:21-24` and `static/index.html:55-58`
- Modify: `static/js/app.js:15-18`, `56-82`, `1545-1570`
- Create: `tests/stealth-and-theme.test.mjs`

**Interfaces:**
- Consumes: Existing `html.cb-mode` (`static/styles.css:27-59`), `applyCbMode` (`static/js/app.js:1545-1569`), `.meta-pill` / `.cb-pill`.
- Produces: CSS selectors `html.dark-mode` and `html.dark-mode.cb-mode` in `static/styles.css`; buttons `#btn-toggle-dark` (`.topbar-meta`) and `#btn-landing-dark` (`.landing-topbar-actions`); `STORAGE_DARK_MODE = 'neko_dark_mode'` and `applyDarkMode(enabled)` / `toggleDarkMode()` in `static/js/app.js`; reusable CSS-block parser + WCAG contrast helpers in `tests/stealth-and-theme.test.mjs`.

- [ ] **Step 1: Write the failing theme contrast & DOM anchor tests in `tests/stealth-and-theme.test.mjs`**

Create `tests/stealth-and-theme.test.mjs` using `node:test`, `node:assert/strict`, and `node:fs` with helpers `hexLuminance(hex)`, `contrastRatio(fg, bg)`, `extractRuleBody(css, selector)` (matches `selector { ... }` outside comments), `extractVars(body)` (parses `--name: #hex`), and `assertBalancedBraces(css, label)`. Add tests:
- `'styles.css dark-mode and dark-mode.cb-mode meet WCAG AA and keep QR white'`:
  - Assert balanced braces on `static/styles.css`.
  - Parse `html.dark-mode` and assert `contrastRatio(v[fg], v[bg]) >= 4.5` for `['--text','--surface']`, `['--text','--bg']`, `['--subtle','--surface']`, `['--muted','--surface']`, `['--accent','--surface']`, `['--error','--surface']`, `['--error-extra','--error-extra-bg']`, `['--points','--surface']`, plus filled accent button ink `contrastRatio('#19130f', v['--accent']) >= 4.5`.
  - Parse `html.dark-mode.cb-mode` and assert `>= 4.5` for the same pairs, plus `contrastRatio('#10131a', v['--accent']) >= 4.5` and `contrastRatio('#10131a', v['--error']) >= 4.5` (used by `.cb-pill.active`).
  - Assert `static/styles.css` contains `html.dark-mode .qr-box` with `#ffffff` and `#1a120b`, `html.dark-mode.cb-mode .cb-pill.active` setting `#10131a` (or `var(--error-extra)`), `html.dark-mode` button-ink override (`#19130f`), `html.dark-mode.cb-mode` button-ink override (`#10131a`), and reversed heatmap ramp `.hm-0` `#1f2937` through `.hm-4` `#7dd3fc`.
- `'index.html includes dark mode toggle buttons'`:
  - Assert `static/index.html` contains `id="btn-toggle-dark"` and `id="btn-landing-dark"` with `aria-pressed="false"`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/stealth-and-theme.test.mjs`
Expected: FAIL (`html.dark-mode` rule not found and toggle IDs missing).

- [ ] **Step 3: Add `html.dark-mode` and `html.dark-mode.cb-mode` blocks to `static/styles.css` immediately after line 59**

Insert **after** `html.cb-mode` (preserving cascade: `:root` → `html.cb-mode` → `html.dark-mode` → `html.dark-mode.cb-mode`; keep away from line 4426+ parallel-session edits):
- Copy every exact hex token verbatim from Spec Section 2 (`html.dark-mode` and `html.dark-mode.cb-mode`).
- Filled accent button ink:
  - `html.dark-mode .btn-primary, html.dark-mode .nav-play-btn, html.dark-mode .mode-pill.active, html.dark-mode .btn-dex-equip:hover:not(:disabled) { color: #19130f; }`
  - `html.dark-mode.cb-mode .btn-primary, html.dark-mode.cb-mode .nav-play-btn, html.dark-mode.cb-mode .mode-pill.active, html.dark-mode.cb-mode .btn-dex-equip:hover:not(:disabled) { color: #10131a; }`
  - `html.dark-mode .dark-pill.active { background: var(--accent-soft); border-color: var(--accent); color: var(--text); }`
  - `html.dark-mode.cb-mode .cb-pill.active { color: #10131a; }`
- Hardcoded light-surface overrides in `html.dark-mode`:
  - `.hm-0..4` and `.hm-swatch.hm-0..4` (`#2e241c`, `#5c3318`, `#8f4a1f`, `#c76829`, `#ff9b42`, both `fill` and `background`).
  - `.reveal-card.rarity-rare` (`#182536`), `.rarity-epic` (`#261b36`), `.rarity-legendary` (`#332814`), `.rarity-god` (`--god-card-bg: #261d30`), `.rarity-event` (`--event-card-bg: #182730`).
  - `.rarity-pill.rarity-common|rare|epic|legendary|god|event` with the exact Spec Section 2 dark backgrounds, gradients, and ink colors.
  - `html.dark-mode .qr-box { background: #ffffff; color: #1a120b; border-color: #1a120b; }`.
- Reversed CB heatmap ramp in `html.dark-mode.cb-mode .hm-0..4` (and `.hm-swatch.hm-0..4`): `#1f2937`, `#1e3a5f`, `#1d5fa7`, `#3898ec`, `#7dd3fc`.

- [ ] **Step 4: Add `#btn-toggle-dark` & `#btn-landing-dark` in `static/index.html` and `applyDarkMode` in `static/js/app.js`**

- In `static/index.html`:
  - Insert `<button id="btn-toggle-dark" type="button" class="meta-pill dark-pill" aria-pressed="false" aria-label="Dark mode" title="Toggle Dark Mode">☾</button>` beside `#btn-toggle-cb` (line 22).
  - Insert `<button id="btn-landing-dark" type="button" class="meta-pill dark-pill" aria-pressed="false" aria-label="Dark mode" title="Toggle Dark Mode">☾</button>` beside `#btn-landing-cb` (line 56).
- In `static/js/app.js`:
  - Add `const STORAGE_DARK_MODE = 'neko_dark_mode';` beside `STORAGE_CB_MODE` (line 16).
  - Query `darkToggleBtn = document.getElementById('btn-toggle-dark')` and `landingDarkBtn = document.getElementById('btn-landing-dark')` beside `cbToggleBtn` / `landingCbBtn`.
  - Add `applyDarkMode(enabled)` right after `applyCbMode` (line 1569): toggles `document.documentElement.classList.toggle('dark-mode', enabled)`, updates `active`, `aria-pressed`, `textContent` (`enabled ? '☀' : '☾'`), `title` (`Dark Mode: ON (click to disable)` / `Toggle Dark Mode`) on `[darkToggleBtn, landingDarkBtn]`, writes `STORAGE_DARK_MODE` inside `try/catch`.
  - Initialize with `try { applyDarkMode(localStorage.getItem(STORAGE_DARK_MODE) === '1'); } catch { applyDarkMode(false); }` and wire `toggleDarkMode` to both buttons' `click` listeners.

- [ ] **Step 5: Run tests & syntax check**

Run: `node --test tests/stealth-and-theme.test.mjs && node --check static/js/app.js`
Expected: PASS (2 tests passed, 0 syntax errors).

- [ ] **Step 6: Commit**

```bash
git status -s
# Stage ONLY our hunks in static/styles.css, static/index.html, static/js/app.js (use git add -p if unrelated hunks remain) plus tests/stealth-and-theme.test.mjs
git add tests/stealth-and-theme.test.mjs
git add -p static/styles.css static/index.html static/js/app.js
git commit -m "feat(theme): add normal dark mode and dark color-blind palette"
```

---

### Task 3: Reparent-Safe `typing-view.js` `syncLayout` & Resize Guard

**Files:**
- Modify: `static/js/typing-view.js:412-429`
- Test: `tests/stealth-and-theme.test.mjs`

**Interfaces:**
- Consumes: Internal `measureLineHeight()`, `updateCaret(currentActiveIndex, currentTypedLen, false)`, `stageEl`, `typingSectionEl` in `static/js/typing-view.js`.
- Produces: `view.syncLayout()` on the object returned by `createTypingView(els)`; `window` `resize` handler skipping only when `stageEl.parentElement === typingSectionEl && typingSectionEl.hidden`.

- [ ] **Step 1: Add failing `typing-view.js` syncLayout & reparent-resize test to `tests/stealth-and-theme.test.mjs`**

Add test `'typing-view syncLayout realigns caret and resize runs when stageEl is reparented'`:
- Temporarily stub `globalThis.window` (capturing `resize` listener, `matchMedia: () => ({ matches: false })`), `globalThis.document` (`createElement` producing minimal element stubs with `children`, `style`, `classList`, `className`, `appendChild`, `replaceChildren`, `getBoundingClientRect`), `globalThis.getComputedStyle` (returning configurable `lineHeight`), `globalThis.requestAnimationFrame` / `cancelAnimationFrame`.
- Dynamically import `../static/js/typing-view.js`, instantiate `createTypingView(...)` with `stageEl.parentElement = typingSectionEl`, call `view.renderWords(['hello', 'world'])`.
- Assert `typeof view.syncLayout === 'function'`.
- Set `typingSectionEl.hidden = true` (still parent of `stageEl`), update mock `wordEls` `offsetTop` / `getBoundingClientRect` to simulate a new font size, fire `resize`, assert `caretEl.style.transform` did **not** change.
- Reparent `stageEl.parentElement = stealthSlot` (while `typingSectionEl.hidden` stays `true`), advance cursor via `view.syncSnapshot` or call `view.syncLayout()`, fire `resize`, assert `caretEl.style.transform` updated to match the new rect.
- Also assert `view.syncLayout()` updates immediately on call without `resize`, and restore originals in `finally`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/stealth-and-theme.test.mjs`
Expected: FAIL (`view.syncLayout` is `undefined`).

- [ ] **Step 3: Add `syncLayout()` and update the `resize` guard in `static/js/typing-view.js`**

At lines 412–428:
- Define `function syncLayout() { measureLineHeight(); updateCaret(currentActiveIndex, currentTypedLen, false); }`.
- Change line 413 from `if (typingSectionEl.hidden) return;` to `if (stageEl.parentElement === typingSectionEl && typingSectionEl.hidden) return;` and call `syncLayout()`.
- Add `syncLayout` to the returned object.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/stealth-and-theme.test.mjs && node --check static/js/typing-view.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add static/js/typing-view.js tests/stealth-and-theme.test.mjs
git commit -m "feat(typing-view): expose syncLayout and guard resize for reparented stage"
```

---

### Task 4: Stealth Stylesheet, No-Flash `<head>` Bootstrap & HTML Anchors

**Files:**
- Create: `static/stealth.css`
- Modify: `static/index.html:7-9`, `21-25`, `1024-1028`
- Test: `tests/stealth-and-theme.test.mjs`

**Interfaces:**
- Consumes: `html[data-stealth="vscode|excel|chatgpt|claude"]`, `html.cb-mode`, `.ch` / `.ch.correct` / `.ch.incorrect` / `.ch.extra` / `.ch.missed`, `.word.word-error`, `.typing-stage`, `.words-viewport`, `.words-inner`, `.caret`, `.focus-overlay`.
- Produces:
  - `static/stealth.css` loaded in `<head>` right after `/styles.css`.
  - Inline `<head>` script setting `dark-mode`, `cb-mode`, `dataset.stealth`, initial `<title>`, and geometric SVG `<link rel="icon">` before first paint.
  - `#stealth-menu-wrap`, `#btn-stealth-menu` (`.meta-pill.stealth-menu-pill`, label `work`, `aria-haspopup="menu"`, `aria-expanded="false"`), and `#stealth-menu-popover` (`role="menu"`, `hidden`) with 4 buttons (`data-stealth-skin="vscode|excel|chatgpt|claude"`) inside `.topbar-meta`.
  - `<section id="stealth-shell" class="stealth-shell" hidden></section>` directly after `</main>` and before `<script type="module" src="/js/app.js"></script>`.

- [ ] **Step 1: Add failing Stealth CSS contrast & HTML anchor tests to `tests/stealth-and-theme.test.mjs`**

Add tests:
- `'stealth.css meets WCAG AA across all 4 skins (standard and cb-mode) and has balanced braces'`:
  - Read `static/stealth.css`, assert balanced braces.
  - For each of `vscode`, `excel`, `chatgpt`, `claude`, parse `html[data-stealth="<skin>"] #stealth-shell` and assert `contrastRatio >= 4.5` for `--text`, `--muted`, and `--error` against the typing background (`--surface-2` `#2f2f2f`/`#30302e` for `chatgpt`/`claude`, `--surface` for `vscode`/`excel`), plus `--stealth-accent-ink`/`--stealth-accent` (and `#ffffff` on VS Code `#005fb8` and Excel `#217346`).
  - Parse `html.cb-mode[data-stealth="<skin>"] #stealth-shell` and assert `--error` against that typing background `>= 4.5`, `--error-extra`/`--error-extra-bg >= 4.5`, `--stealth-accent-ink`/`--stealth-accent >= 4.5`, and Excel's `--stealth-accent === '#0b4ab8'`.
  - Assert `static/stealth.css` contains `html[data-stealth] .shell`, `display: none !important`, `.ch.incorrect`, `.ch.extra`, `underline wavy`, `underline dotted`, `line-through`, `html.cb-mode #stealth-shell .caret` with `width: 4px`, and `@media (max-width: 720px)`.
  - Assert `static/stealth.css` does not contain `.letter.incorrect` or `.letter.extra` (preventing selector typo against `.ch`).
- `'index.html includes stealth.css, no-flash head bootstrap, menu popover, and sibling #stealth-shell'`:
  - Assert `<link rel="stylesheet" href="/stealth.css" />` appears inside `<head>` after `/styles.css`.
  - Assert inline `<script>` inside `<head>` contains `try`, `neko_dark_mode`, `neko_cb_mode`, `neko_stealth_active`, `neko_stealth_skin`, `dataset.stealth`, `notes-30.ts`, `Q4_Tracker.xlsx`, `New chat`, and `data:image/svg+xml`.
  - Assert `id="btn-stealth-menu"`, `id="stealth-menu-popover"`, and all 4 `data-stealth-skin` buttons (`vscode`, `excel`, `chatgpt`, `claude`) exist.
  - Assert `id="stealth-shell"` appears **after** `</main>` and **before** `src="/js/app.js"`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/stealth-and-theme.test.mjs`
Expected: FAIL (`ENOENT: static/stealth.css`).

- [ ] **Step 3: Create `static/stealth.css`**

Implement cleanly using exact hex values from Spec Sections 2 and 4:
- **No-flash shell & body reset:**
  - `html[data-stealth] .shell { display: none !important; }`
  - Per-skin `html[data-stealth="<skin>"], html[data-stealth="<skin>"] body { background-color: <canvas>; background-image: none; overflow: hidden; }` (`#1e1e1e`, `#ffffff`, `#212121`, `#262624`).
  - `#stealth-shell { position: fixed; inset: 0; z-index: 900; display: flex; flex-direction: column; overflow: hidden; background: var(--stealth-canvas); color: var(--text); }` (preserving `[hidden] { display: none !important; }`).
- **Normal-mode topbar popover styles:** `.stealth-menu-wrap { position: relative; }`, `.stealth-menu-popover` dropdown aligned right with `var(--surface)` / `var(--border)` / `var(--shadow)` matching `.meta-pill` aesthetics (plus `.stealth-menu-item` hover/focus-visible).
- **Per-skin token blocks (`html[data-stealth="<skin>"] #stealth-shell`) and `html.cb-mode[data-stealth="<skin>"] #stealth-shell`:**
  - Set `--stealth-canvas`, `--stealth-chrome`, `--stealth-border`, `--stealth-accent`, `--stealth-accent-ink`, `--surface`, `--surface-2`, `--text`, `--muted`, `--subtle`, `--error`, `--error-bg`, `--error-extra`, `--error-extra-bg`, `--focus-ring`, `--accent` matching Spec Section 2's table verbatim:
    - `vscode`: canvas `#1e1e1e`, chrome `#252526`, text `#d4d4d4`, muted `#8c8c8c`, error `#f48771` (`cb`: `#6ec6ff`, `--error-bg: #162e45`, `--error-extra: #10131a`, `--error-extra-bg: #6ec6ff`), accent `#005fb8`, ink `#ffffff`, focus `#6ec6ff` (`cb`: `#ff9f43`).
    - `excel`: canvas `#ffffff`, chrome `#f3f2f1`, text `#1f2328`, muted `#656d76`, error `#b42318` (`cb`: `#0b4ab8`, `--error-bg: #dbeafe`, `--error-extra: #ffffff`, `--error-extra-bg: #0b4ab8`), accent `#217346` (`cb`: `#0b4ab8`), ink `#ffffff`, focus `#0b4ab8` (`cb`: `#bf4e00`).
    - `chatgpt`: canvas `#212121`, chrome `#171717`, `--surface: #212121`, `--surface-2: #2f2f2f`, text `#ececec`, muted `#9b9b9b`, error `#f28b82` (`cb`: `#6ec6ff`, `--error-bg: #162e45`, `--error-extra: #10131a`, `--error-extra-bg: #6ec6ff`), accent `#e5e5e5` / ink `#171717` (`cb`: `#ff9f43` / `#10131a`), focus `#6ec6ff` (`cb`: `#ff9f43`).
    - `claude`: canvas `#262624`, chrome `#1f1f1d`, `--surface: #262624`, `--surface-2: #30302e`, text `#eceae4`, muted `#a3a095`, error `#f28b82` (`cb`: `#6ec6ff`, `--error-bg: #162e45`, `--error-extra: #10131a`, `--error-extra-bg: #6ec6ff`), accent `#d97757` / ink `#18120f` (`cb`: `#ff9f43` / `#10131a`), focus `#6ec6ff` (`cb`: `#ff9f43`).
- **Reparented `.typing-stage` overrides inside `#stealth-shell`:**
  - Strip box-shadow/pill error styles: `#stealth-shell .word.word-error { border-bottom-color: transparent; background: transparent; }`, `#stealth-shell .ch.incorrect { background: transparent; box-shadow: none; color: var(--error); text-decoration: underline wavy var(--error); text-underline-offset: 3px; }`, `html[data-stealth="excel"] #stealth-shell .ch.incorrect { text-decoration-style: dotted; }`, `#stealth-shell .ch.extra { background: transparent; color: var(--error); text-decoration: underline line-through var(--error); }`, `#stealth-shell .ch.missed { box-shadow: none; color: var(--error); text-decoration: underline dotted var(--error); }`.
  - In `html.cb-mode`: `html.cb-mode #stealth-shell .caret { width: 4px; }`, `html.cb-mode #stealth-shell .ch.incorrect { background: var(--error-bg); text-decoration-thickness: 2px; }`, `html.cb-mode #stealth-shell .ch.extra { background: var(--error-extra-bg); color: var(--error-extra); }`.
  - Subtle caret (`width: 2px; height: 1.25em; background: var(--stealth-caret, var(--text));`) and quiet `.focus-overlay` (`font-size: 12px; opacity: 0.72; background: transparent; border: none; box-shadow: none; backdrop-filter: none;`).
  - Disable default blur jitter or keep subtle opacity (`opacity: 0.65; filter: none;`) on `#stealth-shell .typing-stage.is-blurred .words-viewport`.
  - Typing font/viewport sizing per skin matching Spec Section 4 (`vscode`: `14px` `var(--font-mono)`, `line-height: 1.8`, height `calc(4 * 14px * 1.8)`; `excel`: `13.5px` system-ui sans, `line-height: 1.65`, height `calc(4 * 13.5px * 1.65)`; `chatgpt`/`claude`: `15px` system-ui sans, `line-height: 1.65`, height `calc(4 * 15px * 1.65)`).
- **4 Skin layouts + corner switcher:** Implement the exact class layouts matching Task 5's DOM classes (`.sv-*` for VS Code, `.sx-*` for Excel with CSS grid `A..H` × `1..18` and merged `C6:G9` spanning `grid-column: 4 / 9; grid-row: 7 / 11;` with `2px solid var(--stealth-accent)`, `.sc-*` for shared ChatGPT/Claude with `border-radius: 20px` for `chatgpt` and `16px` for `claude`, `.stealth-switcher` / `.stealth-switcher-menu` upward popover, muted/disabled locked nav states).
- **Responsive `@media (max-width: 720px)`:** VS Code hides `.sv-activity` and turns `.sv-explorer` into a horizontal scrollable bar above the editor; ChatGPT/Claude collapses `.sc-sidebar` into a horizontal scrollable top bar with `.stealth-switcher` pinned right; Excel keeps grid and bottom sheet tabs horizontally scrollable.

- [ ] **Step 4: Update `static/index.html`**

- Line 8: add `<link rel="stylesheet" href="/stealth.css" />` right after `/styles.css`.
- Right after `<link rel="icon" ...>` (line 7): add compact inline `<script>` inside `try { ... } catch {}` reading `neko_dark_mode`, `neko_cb_mode`, `neko_stealth_active`, `neko_stealth_skin` (validating against `['vscode','excel','chatgpt','claude']`, default `'vscode'`), setting `dark-mode`, `cb-mode`, `dataset.stealth`, `document.title` (`notes-30.ts — workspace` / `Q4_Tracker.xlsx` / `New chat`), and updating `<link rel="icon">` `href` to the matching compact `data:image/svg+xml` generic geometric SVG (honoring `cb` color flip for Excel `#0b4ab8` and Claude `#ff9f43`).
- Inside `.topbar-meta` (after `#btn-toggle-dark` / `#btn-toggle-cb`, before `#btn-open-guide`): add `#stealth-menu-wrap` containing `#btn-stealth-menu` (label `work`, `aria-haspopup="menu"`, `aria-expanded="false"`, `title="Work view (Alt+Shift+S)"`) and `#stealth-menu-popover` (`role="menu"`, `hidden`) with buttons `VS Code`, `Excel`, `ChatGPT`, `Claude` (`role="menuitem"`, `data-stealth-skin="..."`).
- Directly after `</main>` (line 1025) and before `<script type="module" src="/js/app.js"></script>`: add `<section id="stealth-shell" class="stealth-shell" hidden></section>`.

- [ ] **Step 5: Run tests**

Run: `node --test tests/stealth-and-theme.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git status -s
git add static/stealth.css tests/stealth-and-theme.test.mjs
git add -p static/index.html
git commit -m "feat(stealth): add stealth stylesheet, no-flash bootstrap, and HTML anchors"
```

---

### Task 5: `static/js/stealth.js` Controller (4 Skins, Shared Chat Builder, Cloaking & Reparenting)

**Files:**
- Create: `static/js/stealth.js`
- Test: `tests/stealth-and-theme.test.mjs`

**Interfaces:**
- Consumes: CSS classes from `static/stealth.css`; DOM elements `shellEl` (`#stealth-shell`), `stageEl` (`#typing-stage`), `inputEl` (`#typing-input`), `document.documentElement`, `document.title`, `document.querySelector('link[rel="icon"]')`.
- Produces (named exports from `static/js/stealth.js`):
  - `STEALTH_SKINS = ['vscode', 'excel', 'chatgpt', 'claude']`
  - `sanitizeStealthSkin(raw) -> 'vscode' | 'excel' | 'chatgpt' | 'claude'`
  - `isStealthBlockedState({ finishing, engineStatus, isBattleTyping, battleTypingLocked }) -> boolean`
  - `getStealthFilename(modeId) -> string` (`notes-30.ts`, `notes-60.ts`, `brief.md`, `doc-1.md`..`doc-8.md`)
  - `getStealthMeta(skin, modeId = 'speed-30', cbMode = false) -> { title: string, favicon: string }`
  - `formatStealthStatus(skin, state) -> string`
    - `state`: `{ phase: 'idle' | 'running' | 'finished', seconds: number, wpm: number, acc: number, totalPoints: number, lastDelta: number | null, story: { chapter_id: number, stars: number } | null, offline?: boolean }`
  - `createStealthController({ shellEl, stageEl, inputEl, onSelectMode, onCycleQuoteLength, onSelectSkin, onToggleCb, onRestart, onExit, onLayoutSync })` returning:
    - `enter(skin, opts)` / `exit()` / `setSkin(skin, opts)`
    - `syncNav({ modeId, unlockedChapters, quoteLength, cbMode })`
    - `updateStatus(statusState, activeLine)`
    - `setLocked(locked)`
    - `isActive() -> boolean` / `getSkin() -> string`

- [ ] **Step 1: Write failing unit & mock-DOM tests for `static/js/stealth.js` in `tests/stealth-and-theme.test.mjs`**

Add tests:
- `'stealth pure helpers sanitize skins, block mid-run, cloak metadata, and emit zero game words'`:
  - `sanitizeStealthSkin`: `'excel' -> 'excel'`, `'claude' -> 'claude'`, `'notion' | '' | null | undefined | '__proto__' -> 'vscode'`.
  - `isStealthBlockedState`: `true` when `finishing: true`, or `engineStatus: 'running'`, or `{ isBattleTyping: true, battleTypingLocked: false }`; `false` for `idle`, `finished`, and `{ isBattleTyping: true, battleTypingLocked: true }`.
  - `getStealthMeta`: verify titles (`notes-30.ts — workspace`, `brief.md — workspace`, `Q4_Tracker.xlsx`, `New chat`); every favicon starts with `data:image/svg+xml,`, matches `!/https?:\/\//i`, matches `!/neko/i`; Excel favicon switches `#217346` (`%23217346`) to `#0b4ab8` (`%230b4ab8`) when `cbMode: true`; Claude switches `%23d97757` to `%23ff9f43` when `cbMode: true`.
  - `formatStealthStatus`: loop over all 4 skins × `{ idle, running, finished, finishedWithZeroDelta, finishedWithNullDelta, journeyClear, offline }`; assert every string matches `!/neko|wpm|point|star/i`; assert `vscode` idle is `'00:30 · 1,250'`, `vscode` finished includes `'· +42 (1,250)'`, `vscode` journeyClear is `'doc-2 · 3/3 · +85 (1,250)'`, `excel` idle is `'00:30  SUM: 1,250'`, `excel` journeyClear is `'doc-2  3/3  SUM: 1,250 (+85)'`, `chatgpt`/`claude` journeyClear is `'doc-2 · 3/3 · 1,250 (+85)'`, `offline` is `'offline'`.
- `'createStealthController reparents cleanly, locks mid-run controls, redirects Tab, guards locked chapters, and escapes activeLine'`:
  - Build a minimal mock DOM tree (`typingSection` containing `[hud, stageEl, quoteSourceLine]`, sibling `shellEl`, `inputEl`, `document.documentElement`, `iconLink` with `href: '/favicon.svg'`, `document.title = 'Neko Type'`, `document.addEventListener`, `document.createElement` / `createElementNS`).
  - Call `ctrl.enter('vscode', { modeId: 'speed-30', unlockedChapters: new Set([1, 2]), quoteLength: 'short', cbMode: false, status: { phase: 'idle', seconds: 30, wpm: 0, acc: 0, totalPoints: 100, lastDelta: null, story: null } })`:
    - Assert `ctrl.isActive() === true`, `shellEl.hidden === false`, `stageEl.parentElement` is inside `shellEl`, `document.documentElement.dataset.stealth === 'vscode'`, `document.title === 'notes-30.ts — workspace'`, `onLayoutSync` called once.
  - Switch through `'excel'`, `'chatgpt'`, `'claude'` via `ctrl.setSkin(...)`:
    - On `'excel'`, call `ctrl.updateStatus(..., '<img onerror=1> alpha beta')` and assert the `.sx-fx-text` `textContent` is literally `'<img onerror=1> alpha beta'` (and `innerHTML` was never written for it).
    - Assert `journey-3` button is `disabled === true`, includes `[locked]` or `·` indicator, and clicking it does **not** call `onSelectMode`.
    - Call `ctrl.setLocked(true)`: assert every `[data-stealth-lock]` button (mode nav, skin switcher options, quote chip, Exit, `New chat`) has `disabled === true`, while `.stealth-restart-btn` has `disabled === false`.
    - With `document.activeElement = inputEl`, dispatch `Tab` keydown and assert `preventDefault` was called and `.stealth-restart-btn` received focus.
  - Call `ctrl.exit()`:
    - Assert `ctrl.isActive() === false`, `shellEl.hidden === true`, `stageEl.parentElement === typingSection`, `stageEl.nextSibling === quoteSourceLine` (exact original slot!), `document.documentElement.dataset.stealth === undefined`, `document.title === 'Neko Type'`, `iconLink.getAttribute('href') === '/favicon.svg'`.
  - Also assert `static/js/stealth.js` contains no `.innerHTML` assignment and no `/stealth|game/i` inside visible corner-switcher labels (`code ▾`, `sheet ▾`, `gpt ▾`, `claude ▾`).

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/stealth-and-theme.test.mjs`
Expected: FAIL (`Cannot find module '../static/js/stealth.js'`).

- [ ] **Step 3: Implement `static/js/stealth.js`**

Keep the module compact and single-purpose, matching Spec Sections 3 and 4:
- Static `MODES` descriptor array: `speed-30`, `speed-60`, `quotes`, `journey-1`..`journey-8` with per-skin labels (`vscode`, `excel`, `chat`) and optional `chapterId`.
- Pure helpers: `STEALTH_SKINS`, `sanitizeStealthSkin` (uses `STEALTH_SKINS.includes(raw) ? raw : 'vscode'`), `isStealthBlockedState`, `getStealthFilename`, `getStealthMeta` (generic geometric SVG strings encoded with `encodeURIComponent`), `formatStealthStatus` (`MM:SS`, `en-US` `toLocaleString`, `acc` rounded to 1 decimal via `Math.round((state.acc ?? 0) * 10) / 10`, exact templates per Spec Section 3, `'offline'` when `state?.offline`).
- Helper `makeSvgIcon(name)` using `document.createElementNS('http://www.w3.org/2000/svg', ...)` for simple 16×16 geometric icons (files/search/branch for VS Code activity bar, 2×2 grid for Excel, `+` and `↑` for Chat) — zero `innerHTML`.
- Helper `makeCornerSwitcher(skin, cbMode, handlers)` rendering trigger button (`code ▾` / `sheet ▾` / `gpt ▾` / `claude ▾`) and upward popover menu (`VS Code`, `Excel`, `ChatGPT`, `Claude`, `Contrast: off|on`, `Exit`). All items except `Contrast` carry `dataset.stealthLock = '1'`. (Outside click & `Escape` close the menu; `setLocked(true)` closes it and disables `[data-stealth-lock]` items.)
- Three builders only (DRY):
  1. `renderVscodeSkin(root, ctx)` — `44px` activity bar, `210px` explorer (`WORKSPACE`, `notes-30.ts`, `notes-60.ts`, `brief.md`, `docs` folder containing `doc-1.md`..`doc-8.md`), tab strip with active filename + `.stealth-restart-btn` (`↻`), breadcrumb (`workspace › <filename>` or `workspace › docs › <filename>`), editor body with `1..18` gutter, dimmed `// workspace draft` / `/**`, `.stealth-typing-slot`, dimmed `*/` / `export const updated = true;`, and `24px` bottom status bar (`main`, status span, quote-length chip, `UTF-8`, corner switcher).
  2. `renderExcelSkin(root, ctx)` — `32px` top bar (2×2 grid SVG + `Q4_Tracker.xlsx` + `Saved`), `28px` static ribbon (`File`, `Home`, `Insert`, `Data`, `Review`, `View`), `28px` formula bar (`C6`, `fx`, `.sx-fx-text` span, `.stealth-restart-btn` `↻`), `A..H` × `1..18` CSS grid with faint `aria-hidden` static filler cells outside `C6:G9` (dates, quarter labels, `Done`/`Open`) and merged `C6:G9` hosting `.stealth-typing-slot`, and `28px` bottom bar (sheet tabs `Summary`, `Tracker`, `Notes`, `Ref1`..`Ref8` with `title` tooltips, status span, quote-length chip, corner switcher).
  3. `renderChatSkin(root, ctx, variant)` — shared by `chatgpt` (`modelLabel: 'Workspace 4o'`, `triggerLabel: 'gpt ▾'`) and `claude` (`modelLabel: 'Sonnet 4'`, `triggerLabel: 'claude ▾'`): `230px` sidebar with `New chat` button (`dataset.stealthLock = '1'`, calls `onRestart()` when unlocked), `Recent` nav list (`Sprint notes 30`, `Sprint notes 60`, `Draft review`, `Brief 1`..`8`), footer corner switcher; main pane with slim header, centered column, 1 short static filler turn (`"Summarize the upcoming sprint notes and open items."` / `"Sure — paste or draft your notes below and I'll tighten the wording."`), rounded composer card hosting `.stealth-typing-slot` + bottom row (decorative `+`, quote-length chip, circular `.stealth-restart-btn` `↑`), and centered muted status caption beneath.
- Reparenting & `Tab` redirect in `createStealthController`:
  - Record `stageHomeParent` and `stageHomeNextSibling` lazily on first `enter()` (only if `!stageHomeParent`). Preserve `locked` across `setSkin()` by re-applying `setLocked(locked)` after mounting the newly rendered skin.
  - Attach `document` listeners for `keydown` (`Escape` closes switcher; `Tab` when `active && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && document.activeElement === inputEl` calls `e.preventDefault()` and focuses active `.stealth-restart-btn`) and `click` (closes switcher when clicking outside `.stealth-switcher`).
  - On `exit()`, call `stageHomeParent.insertBefore(stageEl, stageHomeNextSibling)` (if recorded), clear `shellEl.replaceChildren()`, `shellEl.hidden = true`, `delete document.documentElement.dataset.stealth`, restore `document.title = 'Neko Type'` and icon link `href = '/favicon.svg'`, reset `active = false`.
  - Use `quote-length` chip labels `{ all: 'all', short: 's', medium: 'm', long: 'l' }`, visible only when `modeId === 'quotes'`, carrying `dataset.stealthLock = '1'`.

- [ ] **Step 4: Run tests & syntax check**

Run: `node --test tests/stealth-and-theme.test.mjs && node --check static/js/stealth.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add static/js/stealth.js tests/stealth-and-theme.test.mjs
git commit -m "feat(stealth): add stealth controller with 4 workplace skins and cloaking"
```

---

### Task 6: Wire Stealth Lifecycle & Mid-Run Guard in `static/js/app.js` + Full Verification

**Files:**
- Modify: `static/js/app.js`
- Test: `tests/stealth-and-theme.test.mjs`

**Interfaces:**
- Consumes: `createStealthController`, `sanitizeStealthSkin`, `isStealthBlockedState` from `./stealth.js`; `view.syncLayout()` from `./typing-view.js`; existing `loadSoloRun`, `loadQuoteRun`, `startJourneyChapter`, `switchNav`, `enterSoloSubmode`, `applyCbMode`, `toggleCbMode`, `markWelcomeSeen`, `track`, `coffeeScene`, `journeyScene`, `landingHero`.
- Produces: Complete end-to-end Stealth Mode toggle, `#btn-stealth-menu` popover, `Alt+Shift+S` hotkey, reload restoration (including offline & `/room/CODE`), mid-run locking, Journey advance-or-replay on `.stealth-restart-btn`, and live/finished status sync.

- [ ] **Step 1: Add failing `app.js` wiring regression assertions to `tests/stealth-and-theme.test.mjs`**

Add test `'app.js wires stealth controller, Alt+Shift+S, scene guards, reload restoration, and accuracy fallback'`:
- Assert `static/js/app.js` imports from `'./stealth.js'`.
- Assert it defines `STORAGE_STEALTH_ACTIVE = 'neko_stealth_active'` and `STORAGE_STEALTH_SKIN = 'neko_stealth_skin'`.
- Assert it checks `e.code === 'KeyS'` with `e.altKey && e.shiftKey` (works cross-platform including macOS Option+Shift).
- Assert `journeyScene.start()`, `coffeeScene.start()`, and `track.start()` are each guarded by `!stealth.isActive()`.
- Assert `getLocalResult().accuracy` is used for stealth status (since `typing-engine.js` `getSnapshot()` omits `accuracy`).
- Assert boot code inspects `document.documentElement.dataset.stealth` after `await bootstrapCatalogAndProfile()` and handles `roomMatch` without discarding `roomCode`.
- Assert `view.syncLayout` is invoked inside `requestAnimationFrame`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/stealth-and-theme.test.mjs`
Expected: FAIL (`app.js` does not import `./stealth.js`).

- [ ] **Step 3: Wire Stealth Mode in `static/js/app.js`**

1. **Imports, storage & refs:**
   - Import `{ createStealthController, isStealthBlockedState, sanitizeStealthSkin } from './stealth.js';`.
   - Add `STORAGE_STEALTH_ACTIVE = 'neko_stealth_active'` and `STORAGE_STEALTH_SKIN = 'neko_stealth_skin'`.
   - Query `stealthShellEl = document.getElementById('stealth-shell')`, `stealthMenuWrap`, `stealthMenuBtn = document.getElementById('btn-stealth-menu')`, `stealthMenuPopover = document.getElementById('stealth-menu-popover')`.
   - State: `let stealthPrevView = null;`, `let lastStealthDelta = null;`, `let lastStealthStory = null;`, `let lastStealthAcc = null;`, `let lastStealthWpm = null;`, `let stealthOffline = false;`, `let lastStealthTickMs = 0;`.
   - Helper `readSavedStealthSkin()` (`try/catch` reading `STORAGE_STEALTH_SKIN` through `sanitizeStealthSkin`).
   - Helper `persistStealth(active, skin)` (`try/catch` writing both keys).
2. **State helpers:**
   - `getUnlockedChapterSet()` returning `new Set` of chapter IDs `1..8` where `id === 1 || progMap.has(id - 1)` (using `profileData?.story_progress`).
   - `highestUnlockedChapter()` returning `Math.max(...getUnlockedChapterSet())`.
   - `currentStealthModeId()` returning `'journey-' + activeStoryChapter.id` when `isJourneyRun()`, `'quotes'` when `isQuoteRun()`, else `durationSecs === 60 ? 'speed-60' : 'speed-30'`.
   - `isStealthBlocked()` calling `isStealthBlockedState({ finishing, engineStatus: engine ? engine.getSnapshot(performance.now()).status : null, isBattleTyping: isBattleTypingMode(), battleTypingLocked })`.
   - `buildStealthStatus()`: computes `snap = engine ? engine.getSnapshot(performance.now()) : null`, `phase = snap?.status || 'idle'`, `seconds = snap ? snap.remainingSecs : (soloSubMode === 'free' ? durationSecs : 0)`, `wpm = phase === 'finished' && lastStealthWpm != null ? lastStealthWpm : (snap?.liveWpm ?? 0)`, `acc = phase === 'finished' && lastStealthAcc != null ? lastStealthAcc : (engine && phase === 'running' ? engine.getLocalResult().accuracy : 0)` (note: `getSnapshot()` omits `accuracy`), `totalPoints = profileData?.points ?? 0`, `lastDelta: lastStealthDelta`, `story: lastStealthStory`, `offline: stealthOffline`.
   - `currentActiveLine()`: if `currentRun?.words && engine`, return `currentRun.words.slice(snap.activeIndex, snap.activeIndex + 8).join(' ')`; else `'Q4 notes'`.
   - `syncStealthStatus()` (no-op unless `stealth.isActive()`): calls `stealth.updateStatus(buildStealthStatus(), currentActiveLine())`.
   - `syncStealthLock()`: computes `blocked = isStealthBlocked()`, sets `stealthMenuBtn.disabled = blocked`, closes `#stealth-menu-popover` if `blocked`, calls `stealth.setLocked(blocked)`.
   - `navOpts()`: returns `{ modeId: currentStealthModeId(), unlockedChapters: getUnlockedChapterSet(), quoteLength, cbMode: document.documentElement.classList.contains('cb-mode'), status: buildStealthStatus() }`.
3. **Instantiate `const stealth = createStealthController({ ... })` *before* the `applyCbMode(...)` boot call (line 1561)** (so `applyCbMode` never hits a TDZ `ReferenceError`):
   - `onSelectMode(modeId)`: guard `if (isStealthBlocked()) return;`. For `speed-30`/`speed-60`, set `durationSecs = modeId === 'speed-60' ? 60 : 30`, `soloSubMode = 'free'`, `enterSoloSubmode('free', { force: true })` (or `loadSoloRun(durationSecs)` if already `navMode === 'solo'`). For `quotes`, `enterSoloSubmode('quotes', { force: true })`. For `journey-<n>`, parse `n`, verify `getUnlockedChapterSet().has(n)`, set `soloSubMode = 'journey'`, `updateSoloSubmodeButtons()`, call `startJourneyChapter(n)`. Call `stealth.syncNav(...)`.
   - `onCycleQuoteLength()`: guard `if (isStealthBlocked() || !isQuoteRun()) return;`. Cycle `['all', 'short', 'medium', 'long']`, update `quoteLength`, call `loadQuoteRun(quoteLength)`, and `stealth.syncNav(...)`.
   - `onSelectSkin(skin)`: guard `if (isStealthBlocked()) return;`. `persistStealth(true, skin)`; call `stealth.setSkin(skin, navOpts())` and `syncStealthStatus()`.
   - `onToggleCb()`: call `toggleCbMode()`.
   - `onRestart()`: if finished on Journey (`isJourneyRun() && engine?.getSnapshot(performance.now()).status === 'finished' && nextUnlockedChapterId && nextUnlockedChapterId <= 8`), call `startJourneyChapter(nextUnlockedChapterId)`; else call `reloadCurrentSolo()`.
   - `onExit()`: call `exitStealth()`.
   - `onLayoutSync()`: `requestAnimationFrame(() => view.syncLayout())`.
4. **`enterStealth(rawSkin, { fromReload = false, roomCode = null } = {})` & `exitStealth()`:**
   - `enterStealth`: guard `if (!fromReload && isStealthBlocked()) return;`. `skin = sanitizeStealthSkin(rawSkin)`. Close topbar popover. Save `stealthPrevView` (`fromReload ? { navMode: roomCode ? 'battle' : 'house', roomCode, soloSubMode: 'free', chapterId: null } : { navMode, roomCode: null, soloSubMode, chapterId: activeStoryChapter?.id ?? null }`). Stop all 4 canvases (`track.stop()`, `coffeeScene.stop()`, `journeyScene.stop()`, `landingHero.stop()`). Persist `persistStealth(true, skin)`. Call `stealth.enter(skin, navOpts())` *first* so `stealth.isActive()` is `true` while normalizing mode.
   - Normalize mode per Spec Section 3:
     - If `!fromReload && navMode === 'solo' && (soloSubMode === 'free' || soloSubMode === 'quotes') && engine`: keep current run.
     - Else if `!fromReload && navMode === 'solo' && soloSubMode === 'journey' && journeyMapPanel.hidden && activeStoryChapter && engine`: keep current run.
     - Else if `!fromReload && navMode === 'solo' && soloSubMode === 'journey' && !journeyMapPanel.hidden`: call `startJourneyChapter(highestUnlockedChapter())`.
     - Else: `markWelcomeSeen(); durationSecs = 30; soloSubMode = 'free'; switchNav('solo');`.
   - Call `stealth.syncNav(navOpts())`, `syncStealthStatus()`, `syncStealthLock()`.
   - `exitStealth`: guard `if (!stealth.isActive() || isStealthBlocked()) return;`. `persistStealth(false, stealth.getSkin())`. `const saved = stealthPrevView; stealthPrevView = null;`. Call `stealth.exit()`. Restore `saved`:
     - If `!saved || saved.navMode !== 'solo'`: `switchNav(saved?.navMode || 'house', saved?.roomCode || null)`.
     - Else if `saved.soloSubMode === 'hub' || saved.soloSubMode === 'train'`: `soloSubMode = saved.soloSubMode; switchNav('solo');`.
     - Else if `saved.soloSubMode === 'journey' && saved.chapterId == null`: `soloSubMode = 'journey'; switchNav('solo');`.
     - Else if `saved.soloSubMode === soloSubMode && (soloSubMode !== 'journey' || activeStoryChapter?.id === saved.chapterId)`: if `document.getElementById('results-card').hidden`, start the matching canvas (`isJourneyRun() ? journeyScene.start() : isQuoteRun() ? coffeeScene.start() : track.start()`), and `requestAnimationFrame(() => view.syncLayout())`.
     - Else if `saved.soloSubMode === 'journey'`: `soloSubMode = 'journey'; updateSoloSubmodeButtons(); startJourneyChapter(saved.chapterId);`.
     - Else: `enterSoloSubmode(saved.soloSubMode, { force: true });`.
     - Call `syncStealthLock()`.
5. **Hooks & guards across `app.js`:**
   - Guard all 4 canvas `.start()` calls (`journeyScene.start()` ~line 830, `coffeeScene.start()` ~line 890, `landingHero.start()` ~line 1341, `track.start()` ~line 1637) with `if (!stealth.isActive())`.
   - Reset `lastStealthDelta = lastStealthStory = lastStealthAcc = lastStealthWpm = null; stealthOffline = false;` at the top of `loadSoloRun`, `loadQuoteRun`, `startJourneyChapter`, and call `syncStealthLock()`, `if (stealth.isActive()) { stealth.syncNav(navOpts()); syncStealthStatus(); requestAnimationFrame(() => view.syncLayout()); }` after `view.renderWords(...)`; in their `catch` blocks set `stealthOffline = true; syncStealthStatus();`.
   - In `handleAfterMutation` (~line 1381): call `syncStealthLock()` and throttle/call `syncStealthStatus()`.
   - In `startTickLoop` (~line 929): if `stealth.isActive() && now - lastStealthTickMs >= 200`, update `lastStealthTickMs = now; syncStealthStatus();` (`ponytail:` 5 Hz tick keeps `getLocalResult()` cheap while typing).
   - In `finishSoloRun` (~line 977): call `syncStealthLock()` on entry; set `lastStealthDelta`, `lastStealthStory`, `lastStealthAcc`, `lastStealthWpm` from `canonical` (or `localFallback` on catch) and `syncStealthStatus()`; call `syncStealthLock()` in `finally`.
   - In `applyProfileEverywhere` (~line 241): if `stealth.isActive()`, call `stealth.syncNav(navOpts()); syncStealthStatus();`.
   - In `applyCbMode` (~line 1559): if `stealth.isActive()`, call `stealth.syncNav(navOpts());` (updates `Contrast: on/off` and Excel/Claude favicon).
   - In `typingHost` (`prepareBattleWords`, `startBattleTyping`, `lockBattleTyping`, `collectSubmission`, `forceCollectSubmission`, `clearBattleTyping`), `switchNav`, and `openSoloHub`: call `syncStealthLock()`.
   - Topbar popover listeners: toggle `#stealth-menu-popover` on `stealthMenuBtn` click (setting `aria-expanded`), click on `[data-stealth-skin]` calls `enterStealth(btn.dataset.stealthSkin)`, outside click & `Escape` close it.
   - `Alt+Shift+S` listener: attach on `document` `keydown` (capture phase or before the `activeElement === inputEl` guard at line 1517): `if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyS') { e.preventDefault(); if (isStealthBlocked()) return; if (stealth.isActive()) exitStealth(); else enterStealth(readSavedStealthSkin()); }`.
   - Boot restoration (lines 1865–1875): right after `await bootstrapCatalogAndProfile()`, check `const initialStealth = document.documentElement.dataset.stealth;`. If `initialStealth`, call `enterStealth(initialStealth, { fromReload: true, roomCode: roomMatch ? roomMatch[1].toUpperCase() : null });` before the existing `if (roomMatch) ...` chain.

- [ ] **Step 4: Run full verification suite**

Run:
```bash
cargo test && cargo check --release && node --test tests/*.test.mjs && node --check static/js/stealth.js static/js/app.js static/js/typing-view.js
```
Expected: All Rust tests pass (including `words::tests` & `quotes::tests`), `cargo check --release` succeeds with 0 warnings and 0 errors, all JS tests in `tests/*.test.mjs` pass (note: if unrelated `tests/duel-weapons.test.mjs` has an in-progress failure from the parallel session, inspect and report it honestly without reverting their file), and all 3 `node --check` checks pass.

- [ ] **Step 5: Commit**

```bash
git status -s
git add tests/stealth-and-theme.test.mjs
git add -p static/js/app.js
git commit -m "feat(stealth): wire stealth lifecycle, mid-run lock, and reload restoration"
```

---

## Optional Local Preview (Only If Requested After Execution)

Rebuild debug binary (`cargo build`), restart the local preview daemon on port `3000` with `NEKO_DB_PATH=data/neko-preview.db` (never touching `data/neko.db`), and report `http://127.0.0.1:3000` to the user. Note honestly if Chrome DevTools remote debugging is unavailable for live visual inspection.
