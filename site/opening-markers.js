window.twinklyGraph.openingsReady = fetch('assets/opening-markers.json')
  .then(response => {
    if (!response.ok) throw new Error('Could not load opening marker data');
    return response.json();
  })
  .then(markers => {
    const vertexIds = new Set(window.twinklyGraph.vertices.map(vertex => vertex.id));
    const supportedTypes = new Set(markers.supportedTypes);
    for (const opening of markers.openings) {
      if (!supportedTypes.has(opening.type)) throw new Error(`Unsupported opening type: ${opening.type}`);
      if (opening.vertices.length !== 4 || opening.vertices.some(id => !vertexIds.has(id))) {
        throw new Error(`Opening ${opening.id} must reference four existing corner vertices`);
      }
    }
    window.twinklyGraph.openings = markers.openings;
    return markers.openings;
  });
