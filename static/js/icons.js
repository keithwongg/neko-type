const SVG_NS = 'http://www.w3.org/2000/svg';

const ICON_SHAPES = {
  streak: [
    ['path', { d: 'M8.8 1.6C11.1 4 12.8 6.3 12.8 9.2a4.8 4.8 0 1 1-9.6 0c0-1.7.7-3.2 1.8-4.5.2 1 .7 1.7 1.5 2-.2-2 .7-3.8 2.3-5.1Z', 'stroke-width': '1.6' }],
    ['path', { d: 'M8 13.4c-1 0-1.8-.8-1.8-1.8 0-1 .8-1.8 1.8-2.8 1 1 1.8 1.8 1.8 2.8 0 1-.8 1.8-1.8 1.8Z', fill: 'currentColor', stroke: 'none' }],
  ],
  gift: [
    ['rect', { x: '2', y: '5.5', width: '12', height: '2.8', rx: '0.8', 'stroke-width': '1.6' }],
    ['path', { d: 'M3.2 8.3h9.6v4.6a1.2 1.2 0 0 1-1.2 1.2H4.4a1.2 1.2 0 0 1-1.2-1.2V8.3Z', 'stroke-width': '1.6' }],
    ['path', { d: 'M8 5.5v8.6', 'stroke-width': '1.5' }],
    ['path', { d: 'M8 5.5H5.7a1.55 1.55 0 1 1 0-3.1C7.1 2.4 8 4.1 8 5.5Z', 'stroke-width': '1.55' }],
    ['path', { d: 'M8 5.5h2.3a1.55 1.55 0 1 0 0-3.1C8.9 2.4 8 4.1 8 5.5Z', 'stroke-width': '1.55' }],
  ],
  points: [
    ['path', { d: 'M4.6 12.6V3.4h4.1a2.8 2.8 0 0 1 0 5.6H4.6', 'stroke-width': '1.9' }],
    ['path', { d: 'M8.1 1.5v13', 'stroke-width': '1.45' }],
  ],
  paw: [
    ['ellipse', { cx: '3.2', cy: '7.6', rx: '1.25', ry: '1.65', transform: 'rotate(-18 3.2 7.6)', fill: 'currentColor', stroke: 'none' }],
    ['ellipse', { cx: '6.1', cy: '4.6', rx: '1.3', ry: '1.75', transform: 'rotate(-6 6.1 4.6)', fill: 'currentColor', stroke: 'none' }],
    ['ellipse', { cx: '9.9', cy: '4.6', rx: '1.3', ry: '1.75', transform: 'rotate(6 9.9 4.6)', fill: 'currentColor', stroke: 'none' }],
    ['ellipse', { cx: '12.8', cy: '7.6', rx: '1.25', ry: '1.65', transform: 'rotate(18 12.8 7.6)', fill: 'currentColor', stroke: 'none' }],
    ['path', { d: 'M8 7.9c-2 0-3.7 1.7-3.7 3.4 0 1.2.9 2.1 2 2.1.7 0 1.2-.3 1.7-.3s1 .3 1.7.3c1.1 0 2-.9 2-2.1 0-1.7-1.7-3.4-3.7-3.4Z', 'stroke-width': '1.55' }],
  ],
  house: [
    ['path', { d: 'M2.2 7.4 8 2.5l5.8 4.9', 'stroke-width': '1.6' }],
    ['path', { d: 'M3.8 6.3v6.5a1 1 0 0 0 1 1h6.4a1 1 0 0 0 1-1V6.3', 'stroke-width': '1.6' }],
    ['path', { d: 'M6.5 13.8V9.9a.7.7 0 0 1 .7-.7h1.6a.7.7 0 0 1 .7.7v3.9', 'stroke-width': '1.45' }],
  ],
  crown: [
    ['path', { d: 'M2.8 11 2.2 5.2 5.5 7.6 8 3.2l2.5 4.4 3.3-2.4-.6 5.8H2.8Z', 'stroke-width': '1.55' }],
    ['path', { d: 'M3 13.4h10', 'stroke-width': '1.55' }],
    ['circle', { cx: '8', cy: '9.1', r: '0.85', fill: 'currentColor', stroke: 'none' }],
  ],
  gem: [
    ['path', { d: 'M4.7 3h6.6l2.9 3.6L8 13.6 1.8 6.6 4.7 3Z', 'stroke-width': '1.55' }],
    ['path', { d: 'M1.8 6.6h12.4', 'stroke-width': '1.4' }],
    ['path', { d: 'M4.7 3 6 6.6 8 13.6l2-7L11.3 3', 'stroke-width': '1.35' }],
  ],
};

export function createIcon(name, { inline = false } = {}) {
  const shapes = ICON_SHAPES[name];
  if (!shapes) throw new Error(`unknown icon: ${name}`);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', inline ? `ui-icon ui-icon-inline ui-icon-${name}` : `ui-icon ui-icon-${name}`);
  svg.setAttribute('viewBox', '0 0 16 16');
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
