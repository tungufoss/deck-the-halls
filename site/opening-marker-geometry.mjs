// Locate the four corners of a moving sash from the graph generated from the room YAML.
export function openingSashCorners(graph, windowName) {
  const rails = graph.edges.filter(edge =>
    edge.window === windowName && edge.kind === 'horizontal sash rail' && edge.set === 2);
  const corners = new Map();
  for (const rail of rails) for (const vertex of [rail.from, rail.to]) corners.set(vertex.id, vertex);
  if (!corners.size) return [];
  if (corners.size !== 4) throw new Error('Expected four sash corners for ' + windowName);
  return [...corners.values()];
}

// Project the sash corners into the figure and inset the crossed box symmetrically.
export function renderOpeningMarker(corners, project) {
  if (!corners.length) return '';
  const points = corners.map(project);
  const left = Math.min(...points.map(p => p.x)), right = Math.max(...points.map(p => p.x));
  const top = Math.min(...points.map(p => p.y)), bottom = Math.max(...points.map(p => p.y));
  const dx = (right - left) * .12, dy = (bottom - top) * .17;
  const x = left + dx, y = top + dy, width = right - left - 2 * dx, height = bottom - top - 2 * dy;
  const n = value => +value.toFixed(2);
  const x1 = n(x), y1 = n(y), x2 = n(x + width), y2 = n(y + height);
  return '<g fill="none" stroke="#606976" stroke-width="1.6" data-vertices="' +
    corners.map(v => v.id).join(' ') + '"><rect x="' + x1 + '" y="' + y1 +
    '" width="' + n(width) + '" height="' + n(height) + '"/><path d="M' + x1 + ' ' + y1 +
    ' L' + x2 + ' ' + y2 + ' M' + x2 + ' ' + y1 + ' L' + x1 + ' ' + y2 + '"/></g>';
}