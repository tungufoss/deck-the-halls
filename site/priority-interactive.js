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
        const active = !selected || selected.has(key) || (preferred && selected.has('J3'));
        edge.style.opacity = active ? '1' : '0.18';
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
