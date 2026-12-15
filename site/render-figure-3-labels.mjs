import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import './coverage.js';
import { openingSashCorners, renderOpeningMarker } from './opening-marker-geometry.mjs';

const site = new URL('.', import.meta.url);
const planText = fs.readFileSync(new URL('plan.js', site), 'utf8');
const plan = JSON.parse(planText.replace(/^window\.twinklyPlan\s*=\s*/, '').trim().replace(/;$/, ''));
const graph = globalThis.physicalGraph(plan);
const figurePath = fileURLToPath(new URL('assets/geometry-measurements-current.svg', site));
let svg = fs.readFileSync(figurePath, 'utf8');
const labels = [
  { window: 'G8 left', base: 'G', sub: '8', sup: 'L' },
  { window: 'G8 middle', base: 'G', sub: '8', sup: 'M' },
  { window: 'G8 right', base: 'G', sub: '8', sup: 'R' },
  { window: 'G5', base: 'G', sub: '5' }
];
function bounds(name) {
  const vertices = graph.vertices.filter(vertex => vertex.window === name);
  if (!vertices.length) throw new Error('No vertices for ' + name);
  const xs = vertices.map(vertex => vertex.x), ys = vertices.map(vertex => vertex.y);
  const left = Math.min(...xs), right = Math.max(...xs);
  const top = Math.min(...ys), bottom = Math.max(...ys);
  const corners = vertices.filter(v => (v.x === left || v.x === right) && (v.y === top || v.y === bottom));
  return { left, right, top, bottom, corners };
}
const frame = svg.match(/<g fill="#f8fafc" stroke="#b9c0c9" stroke-width="9">\s*<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/);
if (!frame) throw new Error('Could not locate the first frame');
const first = bounds(labels[0].window);
const origin = Number(frame[1]), top = Number(frame[2]);
const scaleX = Number(frame[3]) / (first.right - first.left);
const scaleY = Number(frame[4]) / (first.bottom - first.top);
const project = v => ({ x: origin + (v.x - first.left) * scaleX, y: top + (v.y - first.top) * scaleY });
const groups = labels.map(label => {
  const box = bounds(label.window);
  const center = +project({ x: (box.left + box.right) / 2, y: box.top }).x.toFixed(2);
  const tex = label.base + '_' + label.sub + (label.sup ? '^' + label.sup : '');
  return '<g data-tex="' + tex + '" data-vertices="' + box.corners.map(v => v.id).join(' ') +
    '" transform="translate(' + center + ' 0)" aria-label="' + tex + '"><title>' + tex +
    '</title><text x="-8" y="25" font-size="16" font-style="italic">' + label.base +
    '</text><text x="3" y="29" font-size="10">' + label.sub + '</text>' +
    (label.sup ? '<text x="3" y="17" font-size="10" font-style="italic">' + label.sup + '</text>' : '') + '</g>';
}).join('');
function replaceBlock(name, legacy, block) {
  const start = '<!-- ' + name + ':start -->', end = '<!-- ' + name + ':end -->';
  const marked = new RegExp(start + '[\\s\\S]*?' + end);
  const pattern = marked.test(svg) ? marked : legacy;
  if (!pattern.test(svg)) throw new Error('Could not locate ' + name);
  svg = svg.replace(pattern, () => start + block + end);
}
replaceBlock('window-labels', /<g fill="#354052" font-family="Cambria Math, Georgia, serif" text-anchor="start"><g data-tex="G_8\^L"[\s\S]*?<\/g><\/g>/,
  '<g fill="#354052" font-family="Cambria Math, Georgia, serif" text-anchor="start">' + groups + '</g>');
const markers = labels.map(label => renderOpeningMarker(openingSashCorners(graph, label.window), project)).join('');
replaceBlock('opening-markers', /<g fill="none" stroke="#bd3c88" stroke-width="1.6">[\s\S]*?<\/g>/, markers);
const sockets = plan.outlets.map((outlet, i) => {
  const x = +project({ x: outlet.x * 1000, y: first.bottom }).x.toFixed(2), n = i + 1;
  return '<g data-tex="s_' + n + '" aria-label="s sub ' + n + '"><title>s_' + n +
    '</title><text x="' + (+(x - 7).toFixed(2)) + '" y="231" font-size="16" font-style="italic">s</text><text x="' +
    (+(x + 3).toFixed(2)) + '" y="235" font-size="10">' + n + '</text></g>';
}).join('');
replaceBlock('socket-labels', /<g fill="#354052" font-family="Cambria Math, Georgia, serif" text-anchor="start"><g data-tex="S_1"[\s\S]*?<\/g><\/g>/,
  '<g fill="#354052" font-family="Cambria Math, Georgia, serif" text-anchor="start">' + sockets + '</g>');
if (svg !== fs.readFileSync(figurePath, 'utf8')) fs.writeFileSync(figurePath, svg);