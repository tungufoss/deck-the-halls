(() => {
  const preview = document.getElementById('gallery-preview');
  const caption = document.getElementById('gallery-caption');
  const prev = document.getElementById('gallery-prev');
  const next = document.getElementById('gallery-next');
  const zoom = document.getElementById('gallery-zoom');
  const dialog = document.getElementById('gallery-lightbox');
  if (!preview || !dialog || !window.twinklyPlan) return;
  const plan = window.twinklyPlan;
  const entries = [{title: 'Our living room', scenario: String(plan.defaultSets)}];
  let index = 0;
  const large = dialog.querySelector('iframe');
  function show(frame, mode) {
    frame.onload = () => {
      const doc = frame.contentDocument;
      if (doc?.body) doc.body.classList.add(mode);
    };
    frame.src = 'installation-guide.html#' + encodeURIComponent(entries[index].scenario);
  }
  function render() {
    show(preview, 'gallery-embed');
    caption.textContent = entries[index].title + ' · Preferred lighting scheme';
    prev.disabled = next.disabled = entries.length < 2;
  }
  prev.addEventListener('click', () => { index = (index + entries.length - 1) % entries.length; render(); });
  next.addEventListener('click', () => { index = (index + 1) % entries.length; render(); });
  zoom.addEventListener('click', () => { show(large, 'gallery-lightbox'); dialog.showModal(); });
  document.getElementById('gallery-lightbox-close').addEventListener('click', () => dialog.close());
  render();
})();
