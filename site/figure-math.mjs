// Shared mathematical notation for SVG figures.
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
export function renderMathLabel({ x, y, base, sub = '', sup = '', size = 14, fill = '#354052', anchor = 'middle', vertices = [] }) {
  const baseWidth = size * (base === 's' ? .48 : .68);
  const scriptWidth = size * .43 * Math.max(sub.length, sup.length ? 1 : 0);
  const start = anchor === 'middle' ? x - (baseWidth + scriptWidth) / 2 : x;
  const round = n => +n.toFixed(2);
  const script = value => value.length === 1 ? value : '{' + value + '}';
  const tex = base + (sub ? '_' + script(sub) : '') + (sup ? '^' + script(sup === '′' ? '\\prime' : sup) : '');
  const text = (value, tx, ty, fontSize, italic) =>
    '<text x="' + round(tx) + '" y="' + round(ty) + '" font-size="' + round(fontSize) +
    '" font-style="' + (italic ? 'italic' : 'normal') + '">' + escape(value) + '</text>';
  return '<g font-family="Cambria Math, Georgia, serif" text-anchor="start" fill="' + escape(fill) +
    '" data-tex="' + escape(tex) + '"' + (vertices.length ? ' data-vertices="' + vertices.join(' ') + '"' : '') +
    ' aria-label="' + escape(tex) + '"><title>' + escape(tex) + '</title>' +
    text(base, start, y, size, true) +
    (sub ? text(sub, start + baseWidth, y + size * .25, size * .68, false) : '') +
    (sup ? text(sup, start + baseWidth, y - size * .52, size * .68, true) : '') + '</g>';
}
export function windowNotation(name) {
  const match = /^G(\d+)(?: (left|middle|right))?$/.exec(name);
  if (!match) return null;
  return { base: 'G', sub: match[1], sup: ({left:'L', middle:'M', right:'R'})[match[2]] ?? '' };
}