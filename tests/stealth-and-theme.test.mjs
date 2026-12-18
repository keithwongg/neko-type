import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

function hexLuminance(hex) {
  const clean = hex.trim().replace(/^#/, '');
  assert.match(clean, /^[0-9a-f]{6}$/i, `expected 6-digit hex, got ${hex}`);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(clean.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg, bg) {
  const l1 = hexLuminance(fg);
  const l2 = hexLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function assertBalancedBraces(css, label) {
  const clean = stripCssComments(css);
  let depth = 0;
  for (const ch of clean) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, `${label}: unmatched closing brace`);
  }
  assert.equal(depth, 0, `${label}: unmatched opening brace (depth=${depth})`);
}

function extractRuleBody(css, selector) {
  const clean = stripCssComments(css);
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|[}\\r\\n])\\s*${escaped}\\s*\\{([^}]*)\\}`, 'm');
  const match = clean.match(re);
  assert.ok(match, `CSS selector not found: ${selector}`);
  return match[2];
}

function extractVars(body) {
  const vars = {};
  for (const m of body.matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-f]{6})\b/gi)) {
    vars[m[1]] = m[2].toLowerCase();
  }
  return vars;
}

function assertAA(label, fg, bg, min = 4.5) {
  assert.ok(fg && bg, `${label}: missing color (${fg} on ${bg})`);
  const ratio = contrastRatio(fg, bg);
  assert.ok(ratio >= min, `${label}: ${fg} on ${bg} contrast ${ratio.toFixed(2)} < ${min}`);
}

test('styles.css dark-mode and dark-mode.cb-mode meet WCAG AA and keep QR white', () => {
  const css = fs.readFileSync('static/styles.css', 'utf8');
  assertBalancedBraces(css, 'static/styles.css');

  const pairs = [
    ['--text', '--surface'],
    ['--text', '--bg'],
    ['--subtle', '--surface'],
    ['--muted', '--surface'],
    ['--accent', '--surface'],
    ['--error', '--surface'],
    ['--error-extra', '--error-extra-bg'],
    ['--points', '--surface'],
  ];

  const dark = extractVars(extractRuleBody(css, 'html.dark-mode'));
  for (const [fg, bg] of pairs) assertAA(`dark ${fg}/${bg}`, dark[fg], dark[bg]);
  assertAA('dark btn ink', '#19130f', dark['--accent']);

  const darkCb = extractVars(extractRuleBody(css, 'html.dark-mode.cb-mode'));
  for (const [fg, bg] of pairs) assertAA(`dark-cb ${fg}/${bg}`, darkCb[fg], darkCb[bg]);
  assertAA('dark-cb btn ink', '#10131a', darkCb['--accent']);
  assertAA('dark-cb cb-pill active ink', '#10131a', darkCb['--error']);

  const qrBody = extractRuleBody(css, 'html.dark-mode .qr-box');
  assert.match(qrBody, /background:\s*#ffffff/i);
  assert.match(qrBody, /#1a120b/i);

  const cbPillBody = extractRuleBody(css, 'html.dark-mode.cb-mode .cb-pill.active');
  assert.match(cbPillBody, /color:\s*(#10131a|var\(--error-extra\))/i);

  assert.match(css, /html\.dark-mode \.btn-primary[\s\S]*?color:\s*#19130f/i);
  assert.match(css, /html\.dark-mode\.cb-mode \.btn-primary[\s\S]*?color:\s*#10131a/i);

  for (const [lvl, hex] of [
    ['hm-0', '#1f2937'],
    ['hm-1', '#1e3a5f'],
    ['hm-2', '#1d5fa7'],
    ['hm-3', '#3898ec'],
    ['hm-4', '#7dd3fc'],
  ]) {
    assert.match(css, new RegExp(`html\\.dark-mode\\.cb-mode \\.${lvl}[^\\n]*${hex}`, 'i'));
  }
});

test('index.html includes dark mode toggle buttons', () => {
  const html = fs.readFileSync('static/index.html', 'utf8');
  assert.match(html, /id="btn-toggle-dark"[^>]*aria-pressed="false"/);
  assert.match(html, /id="btn-landing-dark"[^>]*aria-pressed="false"/);
});
