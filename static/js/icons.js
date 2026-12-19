const SVG_NS = 'http://www.w3.org/2000/svg';

const PIXEL_PALETTE = {
  k: '#2b1e16',
  w: '#fffaf2',
  c: '#e6d3b8',
  p: '#e89598',
  g: '#f5b82e',
  h: '#ffe58f',
  d: '#c47f17',
  r: '#e0483e',
  t: '#c9714d',
  s: '#9e4f30',
  b: '#8d5d3c',
  l: '#9fd3f2',
  a: '#5bb7d4',
  u: '#357fa0',
};

function pixelShapes(rows) {
  const shapes = [];
  for (let y = 0; y < rows.length; y += 1) {
    const row = rows[y];
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === ch) end += 1;
      const fill = PIXEL_PALETTE[ch];
      if (fill) {
        shapes.push(['rect', { x: String(x), y: String(y), width: String(end - x), height: '1', fill, stroke: 'none' }]);
      }
      x = end;
    }
  }
  return { viewBox: `0 0 ${rows[0].length} ${rows.length}`, crisp: true, shapes };
}

const ICON_SHAPES = {
  streak: [
    ['path', { d: 'M8.8 1.2c2.7 2.5 4.5 5 4.5 8.1a5.3 5.3 0 1 1-10.6 0c0-1.9.8-3.5 2-4.9.1 1.1.7 1.9 1.6 2.1-.2-2.1.8-4 2.5-5.3Z', fill: 'currentColor', stroke: 'none' }],
    ['path', { d: 'M8.2 6.8c1.3 1.3 2.2 2.5 2.2 4a2.4 2.4 0 1 1-4.8 0c0-1 .5-1.9 1.3-2.6.1.5.4.9.8 1 0-.9.2-1.7.5-2.4Z', fill: '#ffffff', 'fill-opacity': '0.55', stroke: 'none' }],
    ['path', { d: 'M8 12.9a1.25 1.25 0 0 1-1.25-1.25c0-.65.5-1.25 1.25-2 .75.75 1.25 1.35 1.25 2A1.25 1.25 0 0 1 8 12.9Z', fill: '#ffffff', 'fill-opacity': '0.92', stroke: 'none' }],
  ],
  gift: [
    ['rect', { x: '2.5', y: '7.5', width: '11', height: '6.8', rx: '1.4', fill: 'currentColor', 'fill-opacity': '0.26', 'stroke-width': '1.45' }],
    ['rect', { x: '1.5', y: '4.6', width: '13', height: '3.1', rx: '1', fill: 'currentColor', 'fill-opacity': '0.48', 'stroke-width': '1.45' }],
    ['rect', { x: '6.85', y: '4.6', width: '2.3', height: '9.7', fill: 'currentColor', stroke: 'none' }],
    ['path', { d: 'M7.8 4.6H5.1a1.55 1.55 0 1 1 0-3.1c1.45 0 2.4 1.65 2.7 3.1Z', fill: 'currentColor', 'fill-opacity': '0.4', 'stroke-width': '1.35' }],
    ['path', { d: 'M8.2 4.6h2.7a1.55 1.55 0 1 0 0-3.1c-1.45 0-2.4 1.65-2.7 3.1Z', fill: 'currentColor', 'fill-opacity': '0.4', 'stroke-width': '1.35' }],
    ['path', { d: 'M3.1 6h2.1', stroke: '#ffffff', 'stroke-opacity': '0.65', 'stroke-width': '1' }],
  ],
  points: [
    ['circle', { cx: '8', cy: '8', r: '6.7', fill: 'currentColor', 'fill-opacity': '0.22', 'stroke-width': '1.4' }],
    ['path', { d: 'M3.6 5.9A4.9 4.9 0 0 1 6.1 3.5', stroke: '#ffffff', 'stroke-opacity': '0.6', 'stroke-width': '1.05' }],
    ['path', { d: 'M5.7 11.7V4.3h3.1a2.15 2.15 0 0 1 0 4.3H5.7', 'stroke-width': '1.8' }],
    ['path', { d: 'M8.1 2.9v10.2', 'stroke-width': '1.25' }],
  ],
  paw: pixelShapes([
    '................',
    '................',
    '....kk....kk....',
    '...kwwk..kwwk...',
    '...kppk..kppk...',
    '..kkkk....kkkk..',
    '.kwwk.kkkk.kwwk.',
    '.kppkkwwwwkkppk.',
    '..kkkwwwwwwkkk..',
    '...kwwwppwwwk...',
    '...kwwppppwwk...',
    '...kccppppcck...',
    '....kkcccckk....',
    '......kkkk......',
    '................',
    '................',
  ]),
  house: pixelShapes([
    '................',
    '................',
    '.......kk.......',
    '......kttk.kk...',
    '.....kttttksk...',
    '....kttttttsk...',
    '...kttttttssk...',
    '..kttttttssssk..',
    '..kkcccccccckk..',
    '...kwawwwwawk...',
    '...kwuwbbwuwk...',
    '...kwwwbgwwwk...',
    '...kwwwbbwwwk...',
    '...kkkkkkkkkk...',
    '................',
    '................',
  ]),
  crown: pixelShapes([
    '................',
    '................',
    '................',
    '.......kk.......',
    '..kk..khhk..kk..',
    '.khhk.kggk.khhk.',
    '..kgk.kggk.kgk..',
    '..kggkkggkkggk..',
    '..khggggggggdk..',
    '..kggagrrgagdk..',
    '..khggggggggdk..',
    '..kddddddddddk..',
    '..kkkkkkkkkkkk..',
    '................',
    '................',
    '................',
  ]),
  gem: pixelShapes([
    '................',
    '................',
    '................',
    '................',
    '....kkkkkkkk....',
    '...kwwlllluak...',
    '..kwwllwwllaak..',
    '..kaaawllluuuk..',
    '...kaawlluuuk...',
    '....kaalluuk....',
    '.....kaluuk.....',
    '......kauk......',
    '.......kk.......',
    '................',
    '................',
    '................',
  ]),
};

export function createIcon(name, { inline = false } = {}) {
  const def = ICON_SHAPES[name];
  if (!def) throw new Error(`unknown icon: ${name}`);
  const shapes = Array.isArray(def) ? def : def.shapes;
  const viewBox = Array.isArray(def) ? '0 0 16 16' : def.viewBox;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', inline ? `ui-icon ui-icon-inline ui-icon-${name}` : `ui-icon ui-icon-${name}`);
  svg.setAttribute('viewBox', viewBox);
  if (def.crisp) svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const [tag, attrs] of shapes) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.appendChild(el);
  }
  return svg;
}
