(() => {
  const figure = document.getElementById('fig-placement');
  if (!figure) return;
  const image = figure.querySelector('.zoomable-content img');
  const controls = figure.querySelector('.priority-controls');
  if (!image || !controls) return;
  const buttons = [...controls.querySelectorAll('button[data-set]')];
  let selected = null;
  fetch(image.src).then(response => {
    if (!response.ok) throw new Error('Figure unavailable');
    return response.text();
  }).then(text => {
    const parsed = new DOMParser().parseFromString(text, 'image/svg+xml');
    if (parsed.querySelector('parsererror') || parsed.documentElement.localName !== 'svg') return;
    const svg = document.importNode(parsed.documentElement, true);
    svg.classList.add('priority-svg');
    image.replaceWith(svg);
    const edges = [...svg.querySelectorAll('[data-class]')];
    function update() {
      for (const edge of edges) {
        const key = edge.getAttribute('data-class');
        const preferred = key === 'J3-prime';
        const y1 = Number(edge.getAttribute('y1')), y2 = Number(edge.getAttribute('y2'));
        const upward = edge.localName === 'line' && ['J1', 'J2', 'J3', 'J3-prime'].includes(key)
          && edge.hasAttribute('y1') && edge.hasAttribute('y2') && Math.abs(y1-y2) > 0.01;
        const showUp = Boolean(selected?.has('Jup') && upward);
        const active = !selected || selected.has(key) || (preferred && selected.has('J3')) || showUp;
        edge.style.opacity = active ? '1' : '0.18';
        edge.removeAttribute('marker-start');
        edge.removeAttribute('marker-end');
        if (showUp) {
          const color = edge.getAttribute('stroke') || '#10099f';
          const id = 'up-arrow-' + key;
          if (!svg.querySelector('#' + id)) {
            const ns = 'http://www.w3.org/2000/svg';
            let defs = svg.querySelector('defs');
            if (!defs) { defs = document.createElementNS(ns, 'defs'); svg.prepend(defs); }
            const marker = document.createElementNS(ns, 'marker');
            for (const [k,v] of Object.entries({id,viewBox:'0 0 8 8',refX:7,refY:4,markerWidth:7,markerHeight:7,orient:'auto-start-reverse',markerUnits:'userSpaceOnUse'})) marker.setAttribute(k,v);
            const path = document.createElementNS(ns, 'path');
            path.setAttribute('d','M0 0 L8 4 L0 8 Z'); path.setAttribute('fill',color);
            marker.append(path); defs.append(marker);
          }
          edge.setAttribute(y1 < y2 ? 'marker-start' : 'marker-end', 'url(#' + id + ')');
        }
        // J3 includes the preferred edges. J3-prime takes precedence when selected.
        edge.style.stroke = preferred && selected?.has('J3') && !selected.has('J3-prime') ? '#d47c18' : '';
      }
      for (const button of buttons) {
        button.setAttribute('aria-pressed', String(button.dataset.set === 'all' ? !selected : Boolean(selected?.has(button.dataset.set))));
      }
    }
    buttons.forEach(button => button.addEventListener('click', () => {
      const key = button.dataset.set;
      if (key === 'all') selected = null;
      else {
        if (!selected) selected = new Set();
        if (selected.has(key)) selected.delete(key);
        else selected.add(key);
        if (!selected.size) selected = null;
      }
      update();
    }));
    controls.hidden = false;
    update();
  }).catch(() => { /* Keep the static image when fetching fails. */ });
})();
