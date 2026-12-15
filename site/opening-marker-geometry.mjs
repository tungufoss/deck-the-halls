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

// Shade the opening sash using the same projected corners as the frame.
export function renderOpeningMarker(corners, project) {
  if (!corners.length) return '';
  const points = corners.map(project);
  const left = Math.min(...points.map(p => p.x)), right = Math.max(...points.map(p => p.x));
  const top = Math.min(...points.map(p => p.y)), bottom = Math.max(...points.map(p => p.y));
  const n = value => +value.toFixed(2);
  return '<rect fill="#a3aab5" data-vertices="' + corners.map(v => v.id).join(' ') +
    '" x="' + n(left) + '" y="' + n(top) + '" width="' + n(right-left) +
    '" height="' + n(bottom-top) + '"/>';
}
