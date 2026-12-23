export const STEALTH_SKINS = Object.freeze(['vscode', 'excel', 'chatgpt', 'claude', 'obsidian']);

const SKIN_LABELS = {
  vscode: { name: 'VS Code', trigger: 'code ▾' },
  excel: { name: 'Excel', trigger: 'sheet ▾' },
  chatgpt: { name: 'ChatGPT', trigger: 'gpt ▾' },
  claude: { name: 'Claude', trigger: 'claude ▾' },
  obsidian: { name: 'Obsidian', trigger: 'note ▾' },
};

const QLEN_LABELS = { all: 'all', short: 's', medium: 'm', long: 'l', infinite: '∞' };

const MODES = [
  { id: 'speed-30', vscode: 'notes-30.ts', excel: 'Summary', chat: 'Sprint notes 30', obsidian: 'Daily Note 30', tip: 'Summary (00:30)' },
  { id: 'speed-60', vscode: 'notes-60.ts', excel: 'Tracker', chat: 'Sprint notes 60', obsidian: 'Daily Note 60', tip: 'Tracker (01:00)' },
  { id: 'speed-inf', vscode: 'notes-inf.ts', excel: 'Endless', chat: 'Sprint notes ∞', obsidian: 'Daily Note ∞', tip: 'Endless (Shift+Enter)' },
  { id: 'quotes', vscode: 'brief.md', excel: 'Notes', chat: 'Draft review', obsidian: 'Reading Notes', tip: 'Notes draft' },
  ...Array.from({ length: 8 }, (_, i) => {
    const n = i + 1;
    return {
      id: `journey-${n}`,
      chapterId: n,
      vscode: `doc-${n}.md`,
      excel: `Ref${n}`,
      chat: `Brief ${n}`,
      obsidian: `Note ${n}`,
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

const EXCEL_ROW_HEIGHT = 28;
const EXCEL_CHROME_HEIGHT = 116;

const VSCODE_PREFIX_LINES = [
  [['sv-kw', 'import'], ['', ' '], ['sv-kw', 'type'], ['', ' { '], ['sv-type', 'ReleaseItem'], ['', ', '], ['sv-type', 'OwnerRef'], ['', ' } '], ['sv-kw', 'from'], ['', ' '], ['sv-str', "'./types'"], ['', ';']],
  [['']],
  [['sv-kw', 'export'], ['', ' '], ['sv-kw2', 'interface'], ['', ' '], ['sv-type', 'DraftDigest'], ['', ' {']],
  [['', '  '], ['sv-var', 'quarter'], ['', ': '], ['sv-type', 'string'], ['', ';']],
  [['', '  '], ['sv-var', 'owner'], ['', ': '], ['sv-type', 'OwnerRef'], ['', ';']],
  [['', '  '], ['sv-var', 'openCount'], ['', ': '], ['sv-type', 'number'], ['', ';']],
  [['', '  '], ['sv-var', 'items'], ['', ': '], ['sv-kw2', 'readonly'], ['', ' '], ['sv-type', 'ReleaseItem'], ['', '[];']],
  [['', '}']],
  [['']],
  [['sv-kw2', 'const'], ['', ' '], ['sv-var', 'DEFAULT_QUARTER'], ['', ' = '], ['sv-str', "'Q4'"], ['', ';']],
  [['sv-kw2', 'const'], ['', ' '], ['sv-var', 'MAX_DIGEST_ITEMS'], ['', ' = '], ['sv-num', '24'], ['', ';']],
  [['']],
  [['sv-cm', '/**']],
];

const VSCODE_SUFFIX_LINES = [
  [['sv-cm', ' */']],
  [['sv-kw', 'export'], ['', ' '], ['sv-kw2', 'function'], ['', ' '], ['sv-fn', 'buildDigest'], ['', '('], ['sv-var', 'items'], ['', ': '], ['sv-type', 'ReleaseItem'], ['', '[], '], ['sv-var', 'owner'], ['', ': '], ['sv-type', 'OwnerRef'], ['', '): '], ['sv-type', 'DraftDigest'], ['', ' {']],
  [['', '  '], ['sv-kw2', 'const'], ['', ' '], ['sv-var', 'trimmed'], ['', ' = '], ['sv-var', 'items'], ['', '.'], ['sv-fn', 'slice'], ['', '('], ['sv-num', '0'], ['', ', '], ['sv-var', 'MAX_DIGEST_ITEMS'], ['', ');']],
  [['', '  '], ['sv-kw2', 'const'], ['', ' '], ['sv-var', 'openCount'], ['', ' = '], ['sv-var', 'trimmed'], ['', '.'], ['sv-fn', 'filter'], ['', '(('], ['sv-var', 'it'], ['', ') => '], ['sv-var', 'it'], ['', '.'], ['sv-var', 'status'], ['', ' !== '], ['sv-str', "'done'"], ['', ').'], ['sv-var', 'length'], ['', ';']],
  [['', '  '], ['sv-kw', 'return'], ['', ' { '], ['sv-var', 'quarter'], ['', ': '], ['sv-var', 'DEFAULT_QUARTER'], ['', ', '], ['sv-var', 'owner'], ['', ', '], ['sv-var', 'openCount'], ['', ', '], ['sv-var', 'items'], ['', ': '], ['sv-var', 'trimmed'], ['', ' };']],
  [['', '}']],
  [['']],
  [['sv-cm', '// Flag digests that still carry unresolved handoff items before review']],
  [['sv-kw', 'export'], ['', ' '], ['sv-kw2', 'function'], ['', ' '], ['sv-fn', 'hasPendingReview'], ['', '('], ['sv-var', 'digest'], ['', ': '], ['sv-type', 'DraftDigest'], ['', '): '], ['sv-type', 'boolean'], ['', ' {']],
  [['', '  '], ['sv-kw', 'if'], ['', ' ('], ['sv-var', 'digest'], ['', '.'], ['sv-var', 'openCount'], ['', ' > '], ['sv-num', '0'], ['', ') '], ['sv-kw', 'return'], ['', ' '], ['sv-kw2', 'true'], ['', ';']],
  [['', '  '], ['sv-kw', 'return'], ['', ' '], ['sv-var', 'digest'], ['', '.'], ['sv-var', 'items'], ['', '.'], ['sv-fn', 'some'], ['', '(('], ['sv-var', 'it'], ['', ') => '], ['sv-var', 'it'], ['', '.'], ['sv-var', 'priority'], ['', ' === '], ['sv-str', "'high'"], ['', ');']],
  [['', '}']],
  [['']],
  [['sv-kw', 'export'], ['', ' '], ['sv-kw2', 'const'], ['', ' '], ['sv-var', 'formatLabel'], ['', ' = ('], ['sv-var', 'id'], ['', ': '], ['sv-type', 'string'], ['', '): '], ['sv-type', 'string'], ['', ' => '], ['sv-str', '`doc-${id.trim()}`'], ['', ';']],
  [['sv-kw', 'export'], ['', ' '], ['sv-kw2', 'const'], ['', ' '], ['sv-var', 'updated'], ['', ' = '], ['sv-kw2', 'true'], ['', ';']],
];

const STORAGE_CHAT_TOPIC = 'neko_stealth_chat_topic';

export const CHAT_TOPICS = Object.freeze(['business', 'programming', 'data', 'finance']);

const CHAT_TOPIC_DATA = {
  business: {
    label: 'Business',
    turns: [
      ['user', 'Can you outline the key discussion items for Friday’s Q4 account renewal review?'],
      ['assistant', [
        'Here is a clean 20-minute structure that keeps the review focused on decisions rather than status recitals:',
        '',
        '• Retention snapshot — open with net and gross renewal rates across the top enterprise cohort compared against Q3, flagging any early-renewal pull-forwards separately.',
        '• Open legal & procurement items — walk through the two accounts still waiting on redlines, the exact clause holding each up, and the latest target signature date.',
        '• Expansion & risk list — note which customers are adding seats next quarter alongside any accounts showing softer weekly adoption.',
        '• Q1 onboarding schedule — confirm owner handoffs, enablement milestones, and whether implementation capacity needs a buffer in January.',
        '',
        'Ending each block with a single owner and follow-up date usually prevents the meeting from spilling into side threads.',
      ].join('\n')],
      ['user', 'Should we keep the vendor renegotiation memo attached or summarize it in two bullets?'],
      ['assistant', [
        'Summarize it directly in the pre-read and link the full memo in the appendix. Most executives want the commercial trade-off first and only open the background sheet if a number surprises them:',
        '',
        '• Projected annual savings — state the baseline spend, the revised tier rate, and whether the discount requires a 24-month commitment.',
        '• Decision cutoff & fallback — give the notice deadline before auto-renewal kicks in, plus the backup option if procurement needs an extra week.',
        '',
        'If there is a non-standard exit clause or migration cost, add one brief line underneath so nobody feels blindsided during Q&A.',
      ].join('\n')],
      ['user', 'Tighten the wording on these meeting notes before I circulate them.'],
      ['assistant', "Sure — paste or draft your notes below and I'll tighten the wording while keeping the owners and dates intact."],
    ],
  },
  programming: {
    label: 'Programming',
    turns: [
      ['user', 'What is the cleanest way to guard our webhook retry handler against duplicate writes?'],
      ['assistant', [
        'The most dependable pattern is to make the write path idempotent at the database boundary rather than relying on an in-memory cache:',
        '',
        '• Require a stable key — read the provider’s event ID (or Idempotency-Key header) and scope it per tenant so two accounts can never collide.',
        '• Enforce uniqueness atomically — insert into a dedicated processed_events table with a UNIQUE index inside the exact same transaction as your domain update.',
        '• Handle conflicts cleanly — when the unique constraint triggers, look up and return the original 2xx response payload so the sender stops retrying without treating it as a failure.',
        '• Prune old records — keep a created_at column and sweep entries older than the sender’s maximum retry window (commonly 7–14 days) via a scheduled job.',
        '',
        'If the handler also fires an outbound call, persist an outbox row inside the same transaction so a crash mid-flight cannot leave the two sides out of sync.',
      ].join('\n')],
      ['user', 'Should we split the exponential backoff helper into its own module?'],
      ['assistant', [
        'Keep it as a compact helper right beside the client until a second caller actually shares it. Extracting a generic retry library too early usually adds config flags nobody uses:',
        '',
        '• Add full jitter — pick a random delay between 0 and the capped backoff so concurrent workers do not stampede the upstream service at the exact same second.',
        '• Cap both delay and attempts — enforce a ceiling on per-attempt wait time and total elapsed budget, and respect Retry-After headers when a 429 or 503 includes one.',
        '• Retry only transient failures — leave 400, 401, 403, and 404 errors untouched so genuine payload or permission bugs surface immediately in logs.',
      ].join('\n')],
      ['user', 'Summarize the upcoming release notes and open items from my draft.'],
      ['assistant', "Sure — paste or draft your notes below and I'll tighten the wording into a crisp changelog summary."],
    ],
  },
  data: {
    label: 'Data Engineering',
    turns: [
      ['user', 'Our nightly warehouse backfill stalled on the October event partitions. What should I check first?'],
      ['assistant', [
        'Check schema and partition boundaries before bumping cluster size — most October-style stalls come from one unexpected input slice rather than raw volume:',
        '',
        '• Schema drift in Parquet — compare the October file footers against September for widened numeric types, renamed nested fields, or nullable-to-required mismatches.',
        '• Skew & shuffle spill — inspect the task duration histogram on the failing stage; a single straggler reading 10× more bytes usually signals a hot join key such as null or an empty user ID.',
        '• Partition pruning — confirm the physical execution plan filters on the event_date partition column instead of wrapping it in a timezone cast that forces a full bucket scan.',
        '• Upstream late arrivals — check whether a duplicate export dropped overlapping small files that inflated metadata listing and commit latency.',
      ].join('\n')],
      ['user', 'Once it finishes, should we rebuild the downstream daily rollups incrementally?'],
      ['assistant', [
        'Yes — rebuild only the affected October date window instead of truncating the full historical table. That keeps compute predictable and avoids locking untouched partitions:',
        '',
        '• Stage and merge — write the recomputed slice into a temporary staging table, verify row counts and null rates against the ingestion manifest, and apply a keyed MERGE or atomic partition overwrite.',
        '• Guard downstream freshness — hold off updating the watermark table until every dependent mart passes its reconciliation check so morning dashboards never mix old and new totals.',
        '• Log the backfill window — record the exact commit SHA, date range, and runtime in the runbook in case finance or analytics compares figures against last week’s snapshot.',
      ].join('\n')],
      ['user', 'Can you polish the pipeline handoff notes I am writing for the on-call doc?'],
      ['assistant', "Sure — paste or draft your notes below and I'll tighten the wording and make the recovery steps easy to scan."],
    ],
  },
  finance: {
    label: 'Finance',
    turns: [
      ['user', 'Can you help structure the Q4 operating variance summary before the close call?'],
      ['assistant', [
        'Organize the bridge from plan to actual into three predictable buckets so reviewers can tell recurring run-rate shifts apart from timing noise:',
        '',
        '• Revenue timing — separate delayed enterprise go-lives and deferred recognition from true pipeline changes, noting which items slide cleanly into Q1.',
        '• Headcount & compensation — tie payroll variance to actual hire dates versus budget assumptions, plus any seasonal contractor overlap or recruiting fees.',
        '• Cloud & vendor spend — isolate usage-driven infrastructure growth from one-off annual prepayments, license true-ups, or delayed invoice credits.',
        '• Full-year margin impact — finish with a short table showing how much of the Q4 variance carries forward into next year’s baseline run rate.',
      ].join('\n')],
      ['user', 'When should we lock vendor invoice accruals for the December ledger?'],
      ['assistant', [
        'A reliable close cadence locks standard vendor accruals at end of day on business day two, leaving business day three for review and late exceptions:',
        '',
        '• Materiality threshold — accrue every open PO or unbilled service above your standard threshold, and document why smaller tail invoices were deferred to the next period.',
        '• Estimation basis — pull actual usage exports where available; otherwise average the prior three months and note the assumption right inside the journal line memo.',
        '• Auto-reversing entries — set accrual journals to reverse automatically on January 1 and attach manager approval emails in the reconciliation folder for clean audit traceability.',
      ].join('\n')],
      ['user', 'Draft a concise close update from these rough notes below.'],
      ['assistant', "Sure — paste or draft your notes below and I'll tighten the wording for the close call recap."],
    ],
  },
};

const SVG_NS = 'http://www.w3.org/2000/svg';

export function sanitizeChatTopic(raw) {
  return CHAT_TOPICS.includes(raw) ? raw : 'business';
}

function readSavedChatTopic() {
  try {
    return typeof localStorage !== 'undefined' ? sanitizeChatTopic(localStorage.getItem(STORAGE_CHAT_TOPIC)) : 'business';
  } catch {
    return 'business';
  }
}

function persistChatTopic(topic) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_CHAT_TOPIC, sanitizeChatTopic(topic));
  } catch { /* ignore */ }
}

export function shouldShowStealthHint({ fromReload, dismissed }) {
  return !fromReload && !dismissed;
}

export function calcExcelRowCount(containerHeightPx, rowHeightPx = EXCEL_ROW_HEIGHT, minRows = 18, maxRows = 120) {
  const needed = Math.ceil(Math.max(0, containerHeightPx || 0) / rowHeightPx) + 2;
  return Math.max(minRows, Math.min(maxRows, needed));
}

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

function getStealthNoteTitle(modeId = 'speed-30') {
  const found = MODES.find((m) => m.id === modeId);
  return found ? found.obsidian : 'Daily Note 30';
}

export function getStealthMeta(skin, modeId = 'speed-30', cbMode = false) {
  const s = sanitizeStealthSkin(skin);
  let title = 'New chat';
  let themeColor = '#212121';
  let svg;
  if (s === 'vscode') {
    title = `${getStealthFilename(modeId)} — workspace`;
    themeColor = '#252526';
    svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="#005fb8"/><path d="M6 4.5L2.8 8 6 11.5M10 4.5L13.2 8 10 11.5" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  } else if (s === 'excel') {
    title = 'Q4_Tracker.xlsx';
    const fill = cbMode ? '#0b4ab8' : '#217346';
    themeColor = fill;
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="${fill}"/><rect x="3" y="3" width="4.2" height="4.2" fill="#fff"/><rect x="8.8" y="3" width="4.2" height="4.2" fill="#fff"/><rect x="3" y="8.8" width="4.2" height="4.2" fill="#fff"/><rect x="8.8" y="8.8" width="4.2" height="4.2" fill="#fff"/></svg>`;
  } else if (s === 'chatgpt') {
    themeColor = '#212121';
    svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="#171717"/><rect x="4" y="5" width="8" height="6" rx="3" fill="#fff"/></svg>';
  } else if (s === 'obsidian') {
    title = `${getStealthNoteTitle(modeId)} — notes-vault`;
    themeColor = '#262626';
    const fill = cbMode ? '#ff9f43' : '#a882ff';
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="#1e1e1e"/><polygon points="8,2.2 13,8 8,13.8 3,8" fill="${fill}"/></svg>`;
  } else {
    themeColor = '#262624';
    const stroke = cbMode ? '#ff9f43' : '#d97757';
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="#262624"/><path d="M8 2.5v11M2.5 8h11M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  }
  return { title, favicon: `data:image/svg+xml,${encodeURIComponent(svg)}`, themeColor };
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
  } else if (name === 'graph') {
    add('path', { d: 'M4.5 11L8 4.5M11.5 11L8 4.5M4.5 11h7', stroke: 'currentColor', 'stroke-width': '1.2' });
    for (const [cx, cy] of [['8', '4.5'], ['4.5', '11'], ['11.5', '11']]) {
      add('circle', { cx, cy, r: '1.7', fill: 'currentColor' });
    }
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
    trigger.classList.remove('is-hint-pulse');
    const next = menu.hidden;
    menu.hidden = !next;
    trigger.setAttribute('aria-expanded', String(next));
  });

  wrap.append(trigger, menu);
  return { wrap, trigger, cbItem, close };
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

function renderCodeLine(tokens) {
  const line = el('div', 'sv-code-line');
  line.setAttribute('aria-hidden', 'true');
  if (tokens.length === 1 && tokens[0].length === 1) {
    line.textContent = '\u00a0';
    return line;
  }
  for (const [cls, text] of tokens) {
    line.appendChild(cls ? el('span', cls, text) : el('span', '', text));
  }
  return line;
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
  const totalLines = VSCODE_PREFIX_LINES.length + 2 + VSCODE_SUFFIX_LINES.length;
  const gutter = el('div', 'sv-gutter');
  gutter.setAttribute('aria-hidden', 'true');
  for (let i = 1; i <= totalLines; i++) gutter.appendChild(el('div', '', String(i)));

  const codeCol = el('div', 'sv-code-col');
  for (const tokens of VSCODE_PREFIX_LINES) codeCol.appendChild(renderCodeLine(tokens));
  const slot = el('div', 'stealth-typing-slot');
  codeCol.appendChild(slot);
  for (const tokens of VSCODE_SUFFIX_LINES) codeCol.appendChild(renderCodeLine(tokens));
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

  const merged = el('div', 'sx-merged-cell');
  const slot = el('div', 'stealth-typing-slot');
  merged.appendChild(slot);
  grid.appendChild(merged);

  let renderedRows = 0;
  function appendRows(targetCount) {
    if (targetCount <= renderedRows) return;
    for (let r = renderedRows + 1; r <= targetCount; r++) {
      const rh = el('div', 'sx-row-head', String(r));
      rh.setAttribute('aria-hidden', 'true');
      grid.appendChild(rh);
      for (let c = 1; c <= 8; c++) {
        // Skip cells covered by merged C6:G7 (cols 3..7, rows 6..7)
        if (r >= 6 && r <= 7 && c >= 3 && c <= 7) continue;
        const entry = EXCEL_FILLER.get(`${r},${c}`);
        const cell = el('div', entry?.[1] ? 'sx-cell is-head' : 'sx-cell', entry ? entry[0] : '');
        cell.setAttribute('aria-hidden', 'true');
        grid.appendChild(cell);
      }
    }
    renderedRows = targetCount;
  }

  function syncRows() {
    const winH = typeof window !== 'undefined' ? (window.innerHeight || 0) : 0;
    const h = gridWrap.clientHeight || Math.max(0, winH - EXCEL_CHROME_HEIGHT);
    appendRows(calcExcelRowCount(h));
  }

  syncRows();
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(syncRows);
    ro.observe(gridWrap);
  }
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
  return {
    slot, statusEl, qlenChip, switcher, navBtns, restartBtn,
    tabLabel: null, breadcrumb: null, fxEl,
    syncRows,
    cleanup() { ro?.disconnect(); },
  };
}

function renderChatSkin(root, handlers, skin, modelLabel, initialTopic, onSelectTopic) {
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
  const scrollBottom = () => { messages.scrollTop = messages.scrollHeight || 0; };
  const topicItems = new Map();
  function renderMessages(topicId) {
    const id = sanitizeChatTopic(topicId);
    messages.replaceChildren();
    for (const [role, text] of CHAT_TOPIC_DATA[id].turns) {
      messages.appendChild(el('div', role === 'user' ? 'sc-msg-user' : 'sc-msg-assistant', text));
    }
    for (const [k, btn] of topicItems) btn.classList.toggle('is-active', k === id);
    scrollBottom();
  }

  const composerArea = el('div', 'sc-composer-area');
  const composer = el('div', 'sc-composer');
  const slot = el('div', 'stealth-typing-slot');
  const row = el('div', 'sc-composer-row');
  const left = el('div', 'sc-composer-left');

  const topicWrap = el('div', 'stealth-switcher sc-topic-wrap');
  const plusBtn = el('button', 'sc-plus-btn');
  plusBtn.type = 'button';
  plusBtn.title = 'Conversation topic';
  plusBtn.setAttribute('aria-label', 'Conversation topic');
  plusBtn.setAttribute('aria-haspopup', 'menu');
  plusBtn.setAttribute('aria-expanded', 'false');
  plusBtn.appendChild(makeSvgIcon('plus'));
  const menu = el('div', 'stealth-switcher-menu align-left sc-topic-menu');
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  const closeTopicMenu = () => {
    menu.hidden = true;
    plusBtn.setAttribute('aria-expanded', 'false');
  };
  for (const id of CHAT_TOPICS) {
    const item = el('button', 'stealth-switcher-item', CHAT_TOPIC_DATA[id].label);
    item.type = 'button';
    item.setAttribute('role', 'menuitem');
    item.dataset.chatTopic = id;
    item.addEventListener('click', () => {
      closeTopicMenu();
      renderMessages(id);
      onSelectTopic?.(id);
    });
    topicItems.set(id, item);
    menu.appendChild(item);
  }
  plusBtn.addEventListener('click', () => {
    const open = menu.hidden;
    menu.hidden = !open;
    plusBtn.setAttribute('aria-expanded', String(open));
  });
  topicWrap.append(plusBtn, menu);
  const topicMenu = { wrap: topicWrap, close: closeTopicMenu };
  renderMessages(initialTopic);

  const qlenChip = makeQuoteChip(handlers.onCycleQuoteLength);
  left.append(topicWrap, qlenChip);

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
  return {
    slot, statusEl, qlenChip, switcher, topicMenu, navBtns, restartBtn,
    tabLabel: null, breadcrumb: null, fxEl: null,
    afterMount: scrollBottom,
  };
}

function renderObsidianSkin(root, handlers) {
  const wrap = el('div', 'so-root');
  const mainRow = el('div', 'so-main-row');

  const ribbon = el('div', 'so-ribbon');
  ribbon.setAttribute('aria-hidden', 'true');
  ribbon.append(makeSvgIcon('files', 'is-active'), makeSvgIcon('search'), makeSvgIcon('graph'));

  const sidebar = el('aside', 'so-sidebar');
  sidebar.appendChild(el('div', 'so-vault-head', 'notes-vault'));
  const navList = el('nav', 'so-nav-list');
  navList.setAttribute('aria-label', 'Vault notes');
  const navBtns = new Map();
  let addedFolder = false;
  for (const m of MODES) {
    if (m.chapterId && !addedFolder) {
      navList.appendChild(el('div', 'so-folder-label', '▾ journal'));
      addedFolder = true;
    }
    const btn = makeNavButton(m, m.chapterId ? 'so-nav-btn is-nested' : 'so-nav-btn', handlers.onSelectMode);
    navBtns.set(m.id, btn);
    navList.appendChild(btn);
  }
  sidebar.appendChild(navList);

  const pane = el('div', 'so-pane');
  const tabs = el('div', 'so-tabs');
  const tab = el('div', 'so-tab');
  const tabLabel = el('span', 'so-tab-label', 'Daily Note 30');
  const restartBtn = el('button', 'stealth-restart-btn', '↻');
  restartBtn.type = 'button';
  restartBtn.title = 'New note draft (Tab + Enter)';
  restartBtn.addEventListener('click', () => handlers.onRestart?.());
  tab.append(tabLabel, restartBtn);
  tabs.appendChild(tab);

  const scroll = el('div', 'so-editor-scroll');
  const doc = el('article', 'so-doc');
  const noteTitle = el('h1', 'so-note-title', 'Daily Note 30');

  const props = el('div', 'so-props');
  props.setAttribute('aria-hidden', 'true');
  for (const t of ['#daily', '#notes', '#q4']) props.appendChild(el('span', 'so-tag', t));
  props.appendChild(el('span', 'so-meta', 'Updated today'));

  const tasksHead = el('h2', 'so-h2', 'Focus');
  const tasks = el('ul', 'so-checklist');
  const li1 = el('li', 'so-done', '☑ Review agenda and confirm owners for ');
  li1.appendChild(el('span', 'so-link', '[[Weekly Summary]]'));
  const li2 = el('li', '', '☐ Consolidate draft edits before handoff');
  tasks.append(li1, li2);

  const draftHead = el('h2', 'so-h2', 'Draft');
  const slot = el('div', 'stealth-typing-slot');

  const hr = el('hr', 'so-hr');
  const linksHead = el('h2', 'so-h2', 'Related');
  const linksRow = el('p', 'so-links-row');
  linksRow.append(el('span', 'so-link', '[[Q4 Roadmap]]'), el('span', '', '  ·  '), el('span', 'so-link', '[[Meeting Log]]'), el('span', '', '  ·  '), el('span', 'so-link', '[[Reading Queue]]'));

  for (const d of [tasksHead, tasks, draftHead, hr, linksHead, linksRow]) d.setAttribute('aria-hidden', 'true');
  doc.append(noteTitle, props, tasksHead, tasks, draftHead, slot, hr, linksHead, linksRow);
  scroll.appendChild(doc);
  pane.append(tabs, scroll);
  mainRow.append(ribbon, sidebar, pane);

  const statusbar = el('footer', 'so-statusbar');
  statusbar.appendChild(el('span', '', 'notes-vault'));
  const right = el('div', 'so-status-right');
  const statusEl = el('span', 'stealth-status-text');
  const qlenChip = makeQuoteChip(handlers.onCycleQuoteLength);
  const switcher = makeCornerSwitcher('obsidian', false, handlers);
  right.append(statusEl, qlenChip, switcher.wrap);
  statusbar.appendChild(right);

  wrap.append(mainRow, statusbar);
  root.appendChild(wrap);
  return {
    slot, statusEl, qlenChip, switcher, navBtns, restartBtn,
    tabLabel, noteTitle, breadcrumb: null, fxEl: null,
  };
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
  let chatTopic = readSavedChatTopic();

  const onSelectTopic = (id) => {
    chatTopic = sanitizeChatTopic(id);
    persistChatTopic(chatTopic);
  };

  const handlers = { onSelectMode, onCycleQuoteLength, onSelectSkin, onToggleCb, onRestart, onExit };

  function applyCloak() {
    const meta = getStealthMeta(skin, lastModeId, lastCbMode);
    document.title = meta.title;
    const icon = document.querySelector('link[rel="icon"]');
    if (icon) {
      icon.setAttribute('type', 'image/svg+xml');
      icon.setAttribute('href', meta.favicon);
    }
    const tc = document.querySelector('meta[name="theme-color"]');
    if (tc) tc.setAttribute('content', meta.themeColor);
  }

  function applyLockState() {
    if (!refs) return;
    if (locked) {
      refs.switcher.close();
      refs.topicMenu?.close();
    }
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
    refs?.cleanup?.();
    clearPulse();
    shellEl.replaceChildren();
    lastRenderedStatus = null;
    lastRenderedFx = null;
    if (skin === 'vscode') refs = renderVscodeSkin(shellEl, handlers);
    else if (skin === 'excel') refs = renderExcelSkin(shellEl, handlers);
    else if (skin === 'chatgpt') refs = renderChatSkin(shellEl, handlers, 'chatgpt', 'Workspace 4o', chatTopic, onSelectTopic);
    else if (skin === 'claude') refs = renderChatSkin(shellEl, handlers, 'claude', 'Sonnet 5.5', chatTopic, onSelectTopic);
    else refs = renderObsidianSkin(shellEl, handlers);

    refs.slot.appendChild(stageEl);
    document.documentElement.dataset.stealth = skin;
    shellEl.hidden = false;
    active = true;
    syncNav(navState);
    if (navState.status) updateStatus(navState.status, navState.activeLine);
    applyLockState();
    refs.syncRows?.();
    refs.afterMount?.();
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        refs?.syncRows?.();
        refs?.afterMount?.();
      });
    }
    onLayoutSync?.();
  }

  function syncNav({ modeId = lastModeId, unlockedChapters, quoteLength = 'all', cbMode = lastCbMode } = {}) {
    lastModeId = modeId;
    lastCbMode = Boolean(cbMode);
    if (unlockedChapters !== undefined) unlockedSet = new Set(unlockedChapters);
    if (!active || !refs) return;

    const labelKey = skin === 'vscode' ? 'vscode' : skin === 'excel' ? 'excel' : skin === 'obsidian' ? 'obsidian' : 'chat';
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
    } else if (refs.noteTitle && refs.tabLabel) {
      const title = getStealthNoteTitle(lastModeId);
      refs.noteTitle.textContent = title;
      refs.tabLabel.textContent = title;
    }

    refs.qlenChip.hidden = lastModeId !== 'quotes';
    refs.qlenChip.textContent = QLEN_LABELS[quoteLength] || 'all';
    refs.switcher.cbItem.textContent = lastCbMode ? 'Contrast: on' : 'Contrast: off';
    applyCloak();
  }

  let lastRenderedStatus = null;
  let lastRenderedFx = null;
  let pulseTimer = null;

  function clearPulse() {
    if (pulseTimer !== null) {
      clearTimeout(pulseTimer);
      pulseTimer = null;
    }
    refs?.switcher?.trigger?.classList.remove('is-hint-pulse');
  }

  function pulseSwitcher(durationMs = 3200) {
    clearPulse();
    if (!active || !refs?.switcher?.trigger) return;
    const trig = refs.switcher.trigger;
    trig.classList.add('is-hint-pulse');
    pulseTimer = setTimeout(() => {
      pulseTimer = null;
      trig.classList.remove('is-hint-pulse');
    }, durationMs);
  }

  function updateStatus(statusState, activeLine) {
    if (!active || !refs) return;
    const nextStatus = formatStealthStatus(skin, statusState);
    if (nextStatus !== lastRenderedStatus) {
      refs.statusEl.textContent = nextStatus;
      lastRenderedStatus = nextStatus;
    }
    if (refs.fxEl) {
      const nextFx = activeLine || 'Q4 notes';
      if (nextFx !== lastRenderedFx) {
        refs.fxEl.textContent = nextFx;
        lastRenderedFx = nextFx;
      }
    }
  }

  function setLocked(next) {
    const val = Boolean(next);
    if (val === locked) return;
    locked = val;
    applyLockState();
  }

  function exit() {
    if (!active) return;
    if (stageHomeParent) {
      stageHomeParent.insertBefore(stageEl, stageHomeNextSibling);
    }
    clearPulse();
    refs?.cleanup?.();
    shellEl.replaceChildren();
    shellEl.hidden = true;
    delete document.documentElement.dataset.stealth;
    document.title = 'Neko Type';
    const icon = document.querySelector('link[rel="icon"]');
    if (icon) icon.setAttribute('href', '/favicon.svg');
    refs = null;
    active = false;
    lastRenderedStatus = null;
    lastRenderedFx = null;
  }

  document.addEventListener('keydown', (e) => {
    if (!active || !refs) return;
    if (e.key === 'Escape') {
      refs.switcher.close();
      refs.topicMenu?.close();
      return;
    }
    if (
      e.key === 'Tab'
      && !e.shiftKey
      && !e.altKey
      && !e.ctrlKey
      && !e.metaKey
      && !document.querySelector?.('dialog[open]')
      && (document.activeElement === inputEl || !shellEl.contains(document.activeElement))
    ) {
      e.preventDefault();
      refs.restartBtn?.focus();
    }
  });

  if (typeof window !== 'undefined') {
    window.addEventListener('resize', () => {
      if (active) refs?.syncRows?.();
    });
  }

  document.addEventListener('click', (e) => {
    if (!active || !refs) return;
    if (!refs.switcher.wrap.contains(e.target)) refs.switcher.close();
    if (refs.topicMenu && !refs.topicMenu.wrap.contains(e.target)) refs.topicMenu.close();
  });

  return {
    enter(nextSkin, navState) { mountSkin(nextSkin, navState); },
    setSkin(nextSkin, navState) { mountSkin(nextSkin, navState); },
    exit,
    syncNav,
    updateStatus,
    setLocked,
    pulseSwitcher,
    isActive: () => active,
    getSkin: () => skin,
  };
}
