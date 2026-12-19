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
