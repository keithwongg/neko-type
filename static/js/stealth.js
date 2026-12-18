export const STEALTH_SKINS = Object.freeze(['vscode', 'excel', 'chatgpt', 'claude']);

const SKIN_LABELS = {
  vscode: { name: 'VS Code', trigger: 'code ▾' },
  excel: { name: 'Excel', trigger: 'sheet ▾' },
  chatgpt: { name: 'ChatGPT', trigger: 'gpt ▾' },
  claude: { name: 'Claude', trigger: 'claude ▾' },
};

const QLEN_LABELS = { all: 'all', short: 's', medium: 'm', long: 'l' };

const MODES = [
  { id: 'speed-30', vscode: 'notes-30.ts', excel: 'Summary', chat: 'Sprint notes 30', tip: 'Summary (00:30)' },
  { id: 'speed-60', vscode: 'notes-60.ts', excel: 'Tracker', chat: 'Sprint notes 60', tip: 'Tracker (01:00)' },
  { id: 'quotes', vscode: 'brief.md', excel: 'Notes', chat: 'Draft review', tip: 'Notes draft' },
  ...Array.from({ length: 8 }, (_, i) => {
    const n = i + 1;
    return {
      id: `journey-${n}`,
      chapterId: n,
      vscode: `doc-${n}.md`,
      excel: `Ref${n}`,
      chat: `Brief ${n}`,
      tip: `Reference ${n}`,
    };
  }),
];

const EXCEL_FILLER = new Map([
  ['1,1', ['Date', true]], ['1,2', ['Quarter', true]], ['1,3', ['Item', true]],
  ['1,4', ['Owner', true]], ['1,5', ['Status', true]], ['1,6', ['Updated', true]],
  ['2,1', ['2026-10-14', false]], ['2,2', ['Q4', false]], ['2,3', ['Roadmap sync', false]],
  ['2,4', ['M. Lin', false]], ['2,5', ['Done', false]], ['2,6', ['Oct 15', false]],
  ['3,1', ['2026-10-21', false]], ['3,2', ['Q4', false]], ['3,3', ['Budget draft', false]],
  ['3,4', ['A. Patel', false]], ['3,5', ['Done', false]], ['3,6', ['Oct 22', false]],
  ['4,1', ['2026-11-02', false]], ['4,2', ['Q4', false]], ['4,3', ['Vendor audit', false]],
  ['4,4', ['K. Sato', false]], ['4,5', ['Open', false]], ['4,6', ['Nov 04', false]],
  ['5,1', ['2026-11-11', false]], ['5,2', ['Q4', false]], ['5,3', ['Release memo', false]],
  ['5,4', ['R. Chen', false]], ['5,5', ['Open', false]], ['5,6', ['Nov 12', false]],
  ['6,1', ['2026-11-18', false]], ['6,2', ['Q4', false]], ['6,8', ['Draft', false]],
  ['10,1', ['2026-11-25', false]], ['10,2', ['Q4', false]], ['10,3', ['Handoff pack', false]],
  ['10,4', ['J. Park', false]], ['10,5', ['Open', false]], ['10,6', ['Nov 26', false]],
  ['11,1', ['2026-12-03', false]], ['11,2', ['Q4', false]], ['11,3', ['Digest check', false]],
  ['11,4', ['L. Gomez', false]], ['11,5', ['Open', false]], ['11,6', ['Dec 04', false]],
]);

const SVG_NS = 'http://www.w3.org/2000/svg';

export function sanitizeStealthSkin(raw) {
  return STEALTH_SKINS.includes(raw) ? raw : 'vscode';
}

export function isStealthBlockedState({ finishing, engineStatus, isBattleTyping, battleTypingLocked }) {
  if (finishing) return true;
  if (engineStatus === 'running') return true;
  if (isBattleTyping && !battleTypingLocked) return true;
  return false;
}

export function getStealthFilename(modeId = 'speed-30') {
  const found = MODES.find((m) => m.id === modeId);
  return found ? found.vscode : 'notes-30.ts';
}

export function getStealthMeta(skin, modeId = 'speed-30', cbMode = false) {
  const s = sanitizeStealthSkin(skin);
  let title = 'New chat';
  let svg;
  if (s === 'vscode') {
    title = `${getStealthFilename(modeId)} — workspace`;
    svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="#005fb8"/><path d="M6 4.5L2.8 8 6 11.5M10 4.5L13.2 8 10 11.5" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  } else if (s === 'excel') {
    title = 'Q4_Tracker.xlsx';
    const fill = cbMode ? '#0b4ab8' : '#217346';
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="${fill}"/><rect x="3" y="3" width="4.2" height="4.2" fill="#fff"/><rect x="8.8" y="3" width="4.2" height="4.2" fill="#fff"/><rect x="3" y="8.8" width="4.2" height="4.2" fill="#fff"/><rect x="8.8" y="8.8" width="4.2" height="4.2" fill="#fff"/></svg>`;
  } else if (s === 'chatgpt') {
    svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="#171717"/><rect x="4" y="5" width="8" height="6" rx="3" fill="#fff"/></svg>';
  } else {
    const stroke = cbMode ? '#ff9f43' : '#d97757';
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="#262624"/><path d="M8 2.5v11M2.5 8h11M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  }
  return { title, favicon: `data:image/svg+xml,${encodeURIComponent(svg)}` };
}

function formatMmSs(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function formatStealthStatus(skin, state = {}) {
  if (state?.offline) return 'offline';
  const s = sanitizeStealthSkin(skin);
  const phase = state.phase || 'idle';
  const time = formatMmSs(state.seconds);
  const pts = (state.totalPoints ?? 0).toLocaleString('en-US');
  const delta = phase === 'finished' && state.lastDelta != null ? state.lastDelta : null;

  if (phase === 'finished' && state.story) {
    const ch = state.story.chapter_id;
    const tier = state.story.stars;
    const d = delta ?? 0;
    if (s === 'vscode') return `doc-${ch} · ${tier}/3 · +${d} (${pts})`;
    if (s === 'excel') return `doc-${ch}  ${tier}/3  SUM: ${pts} (+${d})`;
    return `doc-${ch} · ${tier}/3 · ${pts} (+${d})`;
  }

  if (phase === 'idle') {
    if (s === 'vscode') return `${time} · ${pts}`;
    if (s === 'excel') return `${time}  SUM: ${pts}`;
    return `${time} · ${pts}`;
  }

  const pace = Math.round(state.wpm ?? 0);
  const acc = Math.round((state.acc ?? 0) * 10) / 10;
  if (s === 'vscode') return `${time} · ${pace} · ${acc}%${delta != null ? ` · +${delta}` : ''} (${pts})`;
  if (s === 'excel') return `${time}  AVG: ${pace}  ${acc}%  SUM: ${pts}${delta != null ? ` (+${delta})` : ''}`;
  return `${time} · ${pace} · ${acc}% · ${pts}${delta != null ? ` (+${delta})` : ''}`;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function makeSvgIcon(name, className = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);
  const add = (tag, attrs) => {
    const child = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) child.setAttribute(k, v);
    svg.appendChild(child);
  };
  if (name === 'files') {
    add('rect', { x: '3', y: '2', width: '7', height: '10', rx: '1', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.4' });
    add('path', { d: 'M6 12v2h7V5h-3', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.4' });
  } else if (name === 'search') {
    add('circle', { cx: '7', cy: '7', r: '4.2', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.4' });
    add('path', { d: 'M10.2 10.2L13.5 13.5', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round' });
  } else if (name === 'branch') {
    add('circle', { cx: '5', cy: '4', r: '1.6', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.3' });
    add('circle', { cx: '5', cy: '12', r: '1.6', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.3' });
    add('circle', { cx: '11', cy: '6', r: '1.6', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.3' });
    add('path', { d: 'M5 5.6v4.8M11 7.6c0 2-6 1.2-6 2.8', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.3' });
  } else if (name === 'grid') {
    for (const [x, y] of [['2', '2'], ['9', '2'], ['2', '9'], ['9', '9']]) {
      add('rect', { x, y, width: '5', height: '5', rx: '0.8', fill: 'currentColor' });
    }
  } else if (name === 'plus') {
    add('path', { d: 'M8 3.2v9.6M3.2 8h9.6', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round' });
  } else if (name === 'up') {
    add('path', { d: 'M8 12.5V3.8M4.4 7.2L8 3.5l3.6 3.7', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  }
  return svg;
}

function makeQuoteChip(onCycleQuoteLength) {
  const chip = el('button', 'stealth-qlen-chip', 'all');
  chip.type = 'button';
  chip.hidden = true;
  chip.title = 'Cycle draft length';
  chip.dataset.stealthLock = '1';
  chip.addEventListener('click', () => {
    if (!chip.disabled) onCycleQuoteLength?.();
  });
  return chip;
}

function makeCornerSwitcher(skin, alignLeft, handlers) {
  const wrap = el('div', 'stealth-switcher');
  const trigger = el('button', 'stealth-switcher-trigger', SKIN_LABELS[skin].trigger);
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'false');

  const menu = el('div', alignLeft ? 'stealth-switcher-menu align-left' : 'stealth-switcher-menu');
  menu.setAttribute('role', 'menu');
  menu.hidden = true;

  for (const id of STEALTH_SKINS) {
    const item = el('button', id === skin ? 'stealth-switcher-item is-active' : 'stealth-switcher-item', SKIN_LABELS[id].name);
    item.type = 'button';
    item.setAttribute('role', 'menuitem');
    item.dataset.stealthLock = '1';
    item.addEventListener('click', () => {
      close();
      if (!item.disabled && id !== skin) handlers.onSelectSkin?.(id);
    });
    menu.appendChild(item);
  }

  menu.appendChild(el('div', 'stealth-switcher-sep'));

  const cbItem = el('button', 'stealth-switcher-item', 'Contrast: off');
  cbItem.type = 'button';
  cbItem.setAttribute('role', 'menuitem');
  cbItem.addEventListener('click', () => {
    close();
    handlers.onToggleCb?.();
  });
  menu.appendChild(cbItem);

  const exitItem = el('button', 'stealth-switcher-item', 'Exit');
  exitItem.type = 'button';
  exitItem.setAttribute('role', 'menuitem');
  exitItem.dataset.stealthLock = '1';
  exitItem.addEventListener('click', () => {
    close();
    if (!exitItem.disabled) handlers.onExit?.();
  });
  menu.appendChild(exitItem);

  function close() {
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
  }

  trigger.addEventListener('click', () => {
    const next = menu.hidden;
    menu.hidden = !next;
    trigger.setAttribute('aria-expanded', String(next));
  });

  wrap.append(trigger, menu);
  return { wrap, cbItem, close };
}

function makeNavButton(mode, className, onSelectMode) {
  const btn = el('button', `stealth-nav-btn ${className}`);
  btn.type = 'button';
  btn.dataset.modeId = mode.id;
  btn.dataset.stealthLock = '1';
  btn.title = mode.tip;
  btn.addEventListener('click', () => {
    if (!btn.disabled) onSelectMode?.(mode.id);
  });
  return btn;
}

function renderVscodeSkin(root, handlers) {
  const wrap = el('div', 'sv-root');
  const mainRow = el('div', 'sv-main-row');

  const activity = el('div', 'sv-activity');
  activity.setAttribute('aria-hidden', 'true');
  activity.append(makeSvgIcon('files', 'is-active'), makeSvgIcon('search'), makeSvgIcon('branch'));

  const explorer = el('aside', 'sv-explorer');
  explorer.appendChild(el('div', 'sv-explorer-head', 'WORKSPACE'));
  const navList = el('nav', 'sv-nav-list');
  navList.setAttribute('aria-label', 'Workspace files');
  const navBtns = new Map();
  let addedFolder = false;
  for (const m of MODES) {
    if (m.chapterId && !addedFolder) {
      navList.appendChild(el('div', 'sv-folder-label', '▾ docs'));
      addedFolder = true;
    }
    const btn = makeNavButton(m, m.chapterId ? 'sv-nav-btn is-nested' : 'sv-nav-btn', handlers.onSelectMode);
    navBtns.set(m.id, btn);
    navList.appendChild(btn);
  }
  explorer.appendChild(navList);

  const pane = el('div', 'sv-editor-pane');
  const tabs = el('div', 'sv-tabs');
  const tab = el('div', 'sv-tab');
  const tabLabel = el('span', 'sv-tab-label', 'notes-30.ts');
  const restartBtn = el('button', 'stealth-restart-btn', '↻');
  restartBtn.type = 'button';
  restartBtn.title = 'Refresh draft (Tab + Enter)';
  restartBtn.addEventListener('click', () => handlers.onRestart?.());
  tab.append(tabLabel, restartBtn);
  tabs.appendChild(tab);

  const breadcrumb = el('div', 'sv-breadcrumb', 'workspace › notes-30.ts');

  const body = el('div', 'sv-editor-body');
  const gutter = el('div', 'sv-gutter');
  gutter.setAttribute('aria-hidden', 'true');
  for (let i = 1; i <= 18; i++) gutter.appendChild(el('div', '', String(i)));

  const codeCol = el('div', 'sv-code-col');
  const dim1 = el('div', 'sv-dim-line', '// workspace draft');
  const dim2 = el('div', 'sv-dim-line', '/**');
  const slot = el('div', 'stealth-typing-slot');
  const dim3 = el('div', 'sv-dim-line', ' */');
  const dim4 = el('div', 'sv-dim-line', 'export const updated = true;');
  for (const d of [dim1, dim2, dim3, dim4]) d.setAttribute('aria-hidden', 'true');
  codeCol.append(dim1, dim2, slot, dim3, dim4);
  body.append(gutter, codeCol);

  pane.append(tabs, breadcrumb, body);
  mainRow.append(activity, explorer, pane);

  const statusbar = el('footer', 'sv-statusbar');
  statusbar.appendChild(el('span', '', 'main'));
  const right = el('div', 'sv-status-right');
  const statusEl = el('span', 'stealth-status-text');
  const qlenChip = makeQuoteChip(handlers.onCycleQuoteLength);
  const switcher = makeCornerSwitcher('vscode', false, handlers);
  right.append(statusEl, qlenChip, el('span', '', 'UTF-8'), switcher.wrap);
  statusbar.appendChild(right);

  wrap.append(mainRow, statusbar);
  root.appendChild(wrap);
  return { slot, statusEl, qlenChip, switcher, navBtns, restartBtn, tabLabel, breadcrumb, fxEl: null };
}

function renderExcelSkin(root, handlers) {
  const wrap = el('div', 'sx-root');

  const topbar = el('header', 'sx-topbar');
  topbar.append(makeSvgIcon('grid'), el('span', 'sx-topbar-title', 'Q4_Tracker.xlsx'), el('span', 'sx-topbar-saved', 'Saved'));

  const ribbon = el('div', 'sx-ribbon');
  ribbon.setAttribute('aria-hidden', 'true');
  for (const lbl of ['File', 'Home', 'Insert', 'Data', 'Review', 'View']) ribbon.appendChild(el('span', '', lbl));

  const formulaBar = el('div', 'sx-formula-bar');
  const fxEl = el('span', 'sx-fx-text', 'Q4 notes');
  const restartBtn = el('button', 'stealth-restart-btn', '↻');
  restartBtn.type = 'button';
  restartBtn.title = 'Refresh cell (Tab + Enter)';
  restartBtn.addEventListener('click', () => handlers.onRestart?.());
  formulaBar.append(el('span', 'sx-cell-ref', 'C6'), el('span', 'sx-fx-label', 'fx'), fxEl, restartBtn);

  const gridWrap = el('div', 'sx-grid-wrap');
  const grid = el('div', 'sx-grid');
  const corner = el('div', 'sx-corner');
  corner.setAttribute('aria-hidden', 'true');
  grid.appendChild(corner);

  const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  for (const c of cols) {
    const h = el('div', 'sx-col-head', c);
    h.setAttribute('aria-hidden', 'true');
    grid.appendChild(h);
  }

  for (let r = 1; r <= 18; r++) {
    const rh = el('div', 'sx-row-head', String(r));
    rh.setAttribute('aria-hidden', 'true');
    grid.appendChild(rh);
    for (let c = 1; c <= 8; c++) {
      // Skip cells covered by merged C6:G9 (cols 3..7, rows 6..9)
      if (r >= 6 && r <= 9 && c >= 3 && c <= 7) continue;
      const entry = EXCEL_FILLER.get(`${r},${c}`);
      const cell = el('div', entry?.[1] ? 'sx-cell is-head' : 'sx-cell', entry ? entry[0] : '');
      cell.setAttribute('aria-hidden', 'true');
      grid.appendChild(cell);
    }
  }

  const merged = el('div', 'sx-merged-cell');
  const slot = el('div', 'stealth-typing-slot');
  merged.appendChild(slot);
  grid.appendChild(merged);
  gridWrap.appendChild(grid);

  const bottombar = el('footer', 'sx-bottombar');
  const sheetTabs = el('nav', 'sx-sheet-tabs');
  sheetTabs.setAttribute('aria-label', 'Workbook sheets');
  const navBtns = new Map();
  for (const m of MODES) {
    const btn = makeNavButton(m, 'sx-tab-btn', handlers.onSelectMode);
    navBtns.set(m.id, btn);
    sheetTabs.appendChild(btn);
  }
  const right = el('div', 'sx-status-right');
  const statusEl = el('span', 'stealth-status-text');
  const qlenChip = makeQuoteChip(handlers.onCycleQuoteLength);
  const switcher = makeCornerSwitcher('excel', false, handlers);
  right.append(statusEl, qlenChip, switcher.wrap);
  bottombar.append(sheetTabs, right);

  wrap.append(topbar, ribbon, formulaBar, gridWrap, bottombar);
  root.appendChild(wrap);
  return { slot, statusEl, qlenChip, switcher, navBtns, restartBtn, tabLabel: null, breadcrumb: null, fxEl };
}

function renderChatSkin(root, handlers, skin, modelLabel) {
  const wrap = el('div', 'sc-root');

  const sidebar = el('aside', 'sc-sidebar');
  const newBtn = el('button', 'sc-new-btn', '+ New chat');
  newBtn.type = 'button';
  newBtn.dataset.stealthLock = '1';
  newBtn.addEventListener('click', () => {
    if (!newBtn.disabled) handlers.onRestart?.();
  });
  sidebar.append(newBtn, el('div', 'sc-section-label', 'Recent'));

  const navList = el('nav', 'sc-nav-list');
  navList.setAttribute('aria-label', 'Recent conversations');
  const navBtns = new Map();
  for (const m of MODES) {
    const btn = makeNavButton(m, 'sc-nav-btn', handlers.onSelectMode);
    navBtns.set(m.id, btn);
    navList.appendChild(btn);
  }
  const footer = el('div', 'sc-sidebar-footer');
  const switcher = makeCornerSwitcher(skin, true, handlers);
  footer.appendChild(switcher.wrap);
  sidebar.append(navList, footer);

  const main = el('div', 'sc-main');
  main.appendChild(el('header', 'sc-header', modelLabel));

  const threadWrap = el('div', 'sc-thread-wrap');
  const messages = el('div', 'sc-messages');
  messages.setAttribute('aria-hidden', 'true');
  messages.append(
    el('div', 'sc-msg-user', 'Summarize the upcoming sprint notes and open items.'),
    el('div', 'sc-msg-assistant', "Sure — paste or draft your notes below and I'll tighten the wording."),
  );

  const composerArea = el('div', 'sc-composer-area');
  const composer = el('div', 'sc-composer');
  const slot = el('div', 'stealth-typing-slot');
  const row = el('div', 'sc-composer-row');
  const left = el('div', 'sc-composer-left');
  const plus = el('span', 'sc-plus-icon');
  plus.setAttribute('aria-hidden', 'true');
  plus.appendChild(makeSvgIcon('plus'));
  const qlenChip = makeQuoteChip(handlers.onCycleQuoteLength);
  left.append(plus, qlenChip);

  const restartBtn = el('button', 'stealth-restart-btn');
  restartBtn.type = 'button';
  restartBtn.title = 'Send / next draft (Tab + Enter)';
  restartBtn.setAttribute('aria-label', 'Send draft');
  restartBtn.appendChild(makeSvgIcon('up'));
  restartBtn.addEventListener('click', () => handlers.onRestart?.());
  row.append(left, restartBtn);
  composer.append(slot, row);

  const statusEl = el('div', 'stealth-status-text sc-caption');
  composerArea.append(composer, statusEl);
  threadWrap.append(messages, composerArea);
  main.appendChild(threadWrap);

  wrap.append(sidebar, main);
  root.appendChild(wrap);
  return { slot, statusEl, qlenChip, switcher, navBtns, restartBtn, tabLabel: null, breadcrumb: null, fxEl: null };
}

export function createStealthController(opts) {
  const {
    shellEl,
    stageEl,
    inputEl,
    onSelectMode,
    onCycleQuoteLength,
    onSelectSkin,
    onToggleCb,
    onRestart,
    onExit,
    onLayoutSync,
  } = opts;

  let active = false;
  let skin = 'vscode';
  let locked = false;
  let refs = null;
  let stageHomeParent = null;
  let stageHomeNextSibling = null;
  let unlockedSet = new Set([1]);
  let lastModeId = 'speed-30';
  let lastCbMode = false;

  const handlers = { onSelectMode, onCycleQuoteLength, onSelectSkin, onToggleCb, onRestart, onExit };

  function applyCloak() {
    const meta = getStealthMeta(skin, lastModeId, lastCbMode);
    document.title = meta.title;
    const icon = document.querySelector('link[rel="icon"]');
    if (icon) icon.setAttribute('href', meta.favicon);
  }

  function applyLockState() {
    if (!refs) return;
    if (locked) refs.switcher.close();
    for (const node of shellEl.querySelectorAll('[data-stealth-lock]')) {
      const modeId = node.dataset?.modeId;
      if (modeId) {
        const mode = MODES.find((m) => m.id === modeId);
        const chapterLocked = Boolean(mode?.chapterId && !unlockedSet.has(mode.chapterId));
        node.disabled = locked || chapterLocked;
      } else {
        node.disabled = locked;
      }
    }
    if (refs.restartBtn) refs.restartBtn.disabled = false;
  }

  function mountSkin(nextSkin, navState = {}) {
    skin = sanitizeStealthSkin(nextSkin);
    if (!stageHomeParent && stageEl.parentElement && !shellEl.contains(stageEl)) {
      stageHomeParent = stageEl.parentElement;
      stageHomeNextSibling = stageEl.nextSibling;
    }
    shellEl.replaceChildren();
    if (skin === 'vscode') refs = renderVscodeSkin(shellEl, handlers);
    else if (skin === 'excel') refs = renderExcelSkin(shellEl, handlers);
    else if (skin === 'chatgpt') refs = renderChatSkin(shellEl, handlers, 'chatgpt', 'Workspace 4o');
    else refs = renderChatSkin(shellEl, handlers, 'claude', 'Sonnet 4');

    refs.slot.appendChild(stageEl);
    document.documentElement.dataset.stealth = skin;
    shellEl.hidden = false;
    active = true;
    syncNav(navState);
    if (navState.status) updateStatus(navState.status, navState.activeLine);
    applyLockState();
    onLayoutSync?.();
  }

  function syncNav({ modeId = lastModeId, unlockedChapters, quoteLength = 'all', cbMode = lastCbMode } = {}) {
    lastModeId = modeId;
    lastCbMode = Boolean(cbMode);
    if (unlockedChapters !== undefined) unlockedSet = new Set(unlockedChapters);
    if (!active || !refs) return;

    const labelKey = skin === 'vscode' ? 'vscode' : skin === 'excel' ? 'excel' : 'chat';
    for (const m of MODES) {
      const btn = refs.navBtns.get(m.id);
      if (!btn) continue;
      const isLocked = Boolean(m.chapterId && !unlockedSet.has(m.chapterId));
      btn.textContent = isLocked ? `${m[labelKey]} ·` : m[labelKey];
      btn.title = isLocked ? `${m.tip} [locked]` : m.tip;
      btn.classList.toggle('is-active', m.id === lastModeId);
      btn.disabled = locked || isLocked;
    }

    if (refs.tabLabel && refs.breadcrumb) {
      const file = getStealthFilename(lastModeId);
      refs.tabLabel.textContent = file;
      refs.breadcrumb.textContent = lastModeId.startsWith('journey-')
        ? `workspace › docs › ${file}`
        : `workspace › ${file}`;
    }

    refs.qlenChip.hidden = lastModeId !== 'quotes';
    refs.qlenChip.textContent = QLEN_LABELS[quoteLength] || 'all';
    refs.switcher.cbItem.textContent = lastCbMode ? 'Contrast: on' : 'Contrast: off';
    applyCloak();
  }

  function updateStatus(statusState, activeLine) {
    if (!active || !refs) return;
    refs.statusEl.textContent = formatStealthStatus(skin, statusState);
    if (refs.fxEl) refs.fxEl.textContent = activeLine || 'Q4 notes';
  }

  function setLocked(next) {
    locked = Boolean(next);
    applyLockState();
  }

  function exit() {
    if (!active) return;
    if (stageHomeParent) {
      stageHomeParent.insertBefore(stageEl, stageHomeNextSibling);
    }
    shellEl.replaceChildren();
    shellEl.hidden = true;
    delete document.documentElement.dataset.stealth;
    document.title = 'Neko Type';
    const icon = document.querySelector('link[rel="icon"]');
    if (icon) icon.setAttribute('href', '/favicon.svg');
    refs = null;
    active = false;
  }

  document.addEventListener('keydown', (e) => {
    if (!active || !refs) return;
    if (e.key === 'Escape') {
      refs.switcher.close();
      return;
    }
    if (
      e.key === 'Tab'
      && !e.shiftKey
      && !e.altKey
      && !e.ctrlKey
      && !e.metaKey
      && (document.activeElement === inputEl || !shellEl.contains(document.activeElement))
    ) {
      e.preventDefault();
      refs.restartBtn?.focus();
    }
  });

  document.addEventListener('click', (e) => {
    if (!active || !refs) return;
    if (!refs.switcher.wrap.contains(e.target)) refs.switcher.close();
  });

  return {
    enter(nextSkin, navState) { mountSkin(nextSkin, navState); },
    setSkin(nextSkin, navState) { mountSkin(nextSkin, navState); },
    exit,
    syncNav,
    updateStatus,
    setLocked,
    isActive: () => active,
    getSkin: () => skin,
  };
}
