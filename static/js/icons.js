const SVG_NS = 'http://www.w3.org/2000/svg';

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
  paw: {
    viewBox: '0 0 20 20',
    shapes: [
      ['ellipse', { cx: '4.2', cy: '9.4', rx: '1.85', ry: '2.35', transform: 'rotate(-20 4.2 9.4)', fill: '#fffdf8', stroke: '#241b18', 'stroke-width': '1.25' }],
      ['ellipse', { cx: '7.6', cy: '5.8', rx: '1.9', ry: '2.45', transform: 'rotate(-7 7.6 5.8)', fill: '#fffdf8', stroke: '#241b18', 'stroke-width': '1.25' }],
      ['ellipse', { cx: '12.4', cy: '5.8', rx: '1.9', ry: '2.45', transform: 'rotate(7 12.4 5.8)', fill: '#fffdf8', stroke: '#241b18', 'stroke-width': '1.25' }],
      ['ellipse', { cx: '15.8', cy: '9.4', rx: '1.85', ry: '2.35', transform: 'rotate(20 15.8 9.4)', fill: '#fffdf8', stroke: '#241b18', 'stroke-width': '1.25' }],
      ['path', { d: 'M10 9.6c-2.6 0-4.8 2.1-4.8 4.2 0 1.45 1.1 2.55 2.5 2.55.9 0 1.55-.4 2.3-.4s1.4.4 2.3.4c1.4 0 2.5-1.1 2.5-2.55 0-2.1-2.2-4.2-4.8-4.2Z', fill: '#fffdf8', stroke: '#241b18', 'stroke-width': '1.3' }],
      ['path', { d: 'M10 11.4c-1.5 0-2.7 1.1-2.7 2.2 0 .75.55 1.25 1.25 1.25.55 0 .95-.25 1.45-.25s.9.25 1.45.25c.7 0 1.25-.5 1.25-1.25 0-1.1-1.2-2.2-2.7-2.2Z', fill: '#fda4af', 'fill-opacity': '0.88', stroke: 'none' }],
      ['circle', { cx: '10', cy: '2.7', r: '0.75', fill: '#fef08a', stroke: 'none' }],
    ],
  },
  house: {
    viewBox: '0 0 20 20',
    shapes: [
      ['rect', { x: '13.2', y: '4.6', width: '2.2', height: '3.6', rx: '0.5', fill: '#f59e0b', stroke: '#241b18', 'stroke-width': '1.15' }],
      ['path', { d: 'M4.7 9v7a1.1 1.1 0 0 0 1.1 1.1h8.4a1.1 1.1 0 0 0 1.1-1.1V9L10 4.5 4.7 9Z', fill: '#fff8eb', stroke: '#241b18', 'stroke-width': '1.3' }],
      ['path', { d: 'M5.4 9.6h9.2v1.2H5.4Z', fill: '#ead9be', stroke: 'none' }],
      ['path', { d: 'M2.7 9.5 10 3.3l7.3 6.2c.35.3.14.9-.32.9h-1.6L10 5.8l-5.38 4.6h-1.6c-.46 0-.67-.6-.32-.9Z', fill: '#f59e0b', stroke: '#241b18', 'stroke-width': '1.25' }],
      ['path', { d: 'M8.2 17.1V13a1.8 1.8 0 0 1 3.6 0v4.1Z', fill: '#b45309', stroke: '#241b18', 'stroke-width': '1.15' }],
      ['circle', { cx: '10', cy: '8.7', r: '1.15', fill: '#7dd3fc', stroke: '#241b18', 'stroke-width': '0.95' }],
      ['circle', { cx: '10.8', cy: '14.8', r: '0.45', fill: '#fde047', stroke: 'none' }],
    ],
  },
  crown: {
    viewBox: '0 0 20 20',
    shapes: [
      ['path', { d: 'M3.5 15.1 2.7 7.9l4.2 3 3.1-5.1 3.1 5.1 4.2-3-.8 7.2a1.1 1.1 0 0 1-1.1 1H4.6a1.1 1.1 0 0 1-1.1-1Z', fill: '#facc15', stroke: '#241b18', 'stroke-width': '1.3' }],
      ['path', { d: 'M4.2 13.5h11.6l-.15 1.3a.5.5 0 0 1-.5.45H4.85a.5.5 0 0 1-.5-.45l-.15-1.3Z', fill: '#eab308', stroke: 'none' }],
      ['path', { d: 'M10 7.6 8.3 11.4H10V7.6Z', fill: '#fef9c3', 'fill-opacity': '0.78', stroke: 'none' }],
      ['circle', { cx: '2.7', cy: '7.4', r: '1.1', fill: '#fef08a', stroke: '#241b18', 'stroke-width': '1.05' }],
      ['circle', { cx: '10', cy: '5.2', r: '1.25', fill: '#fef08a', stroke: '#241b18', 'stroke-width': '1.05' }],
      ['circle', { cx: '17.3', cy: '7.4', r: '1.1', fill: '#fef08a', stroke: '#241b18', 'stroke-width': '1.05' }],
      ['circle', { cx: '10', cy: '13.4', r: '1.35', fill: '#fb7185', stroke: '#241b18', 'stroke-width': '0.95' }],
      ['circle', { cx: '6.6', cy: '13.7', r: '0.8', fill: '#7dd3fc', stroke: 'none' }],
      ['circle', { cx: '13.4', cy: '13.7', r: '0.8', fill: '#7dd3fc', stroke: 'none' }],
    ],
  },
  gem: {
    viewBox: '0 0 20 20',
    shapes: [
      ['path', { d: 'M5.8 4.2h8.4l3.3 4.3L10 16.6 2.5 8.5l3.3-4.3Z', fill: '#38bdf8', stroke: '#241b18', 'stroke-width': '1.3' }],
      ['path', { d: 'M6.2 4.8h7.6l-1.5 3.4H7.7L6.2 4.8Z', fill: '#f0f9ff', stroke: 'none' }],
      ['path', { d: 'M3.3 8.4 6 4.9l1.5 3.5H3.3Zm4.4.4h4.6L10 15.6 7.7 8.8Z', fill: '#bae6fd', stroke: 'none' }],
      ['path', { d: 'M12.6 8.8h3.9l-5.7 6.3 1.8-6.3Z', fill: '#0284c7', stroke: 'none' }],
      ['path', { d: 'M2.9 8.5h14.2M6 4.4 7.5 8.5 10 16.3l2.5-7.8L14 4.4', fill: 'none', stroke: '#241b18', 'stroke-opacity': '0.45', 'stroke-width': '0.95' }],
      ['path', { d: 'M16.2 2.4l.45 1.15 1.15.45-1.15.45-.45 1.15-.45-1.15-1.15-.45 1.15-.45Z', fill: '#ffffff', stroke: 'none' }],
    ],
  },
};

export function createIcon(name, { inline = false } = {}) {
  const def = ICON_SHAPES[name];
  if (!def) throw new Error(`unknown icon: ${name}`);
  const shapes = Array.isArray(def) ? def : def.shapes;
  const viewBox = Array.isArray(def) ? '0 0 16 16' : def.viewBox;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', inline ? `ui-icon ui-icon-inline ui-icon-${name}` : `ui-icon ui-icon-${name}`);
  svg.setAttribute('viewBox', viewBox);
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
