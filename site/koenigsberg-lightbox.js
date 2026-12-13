(() => {
  const lightbox = document.getElementById('figure-lightbox');
  const visual = document.getElementById('figure-lightbox-visual');
  const caption = document.getElementById('figure-lightbox-caption');
  if (!lightbox || !visual || !caption) return;
  let previousFocus;
  const close = () => {
    lightbox.hidden = true;
    visual.replaceChildren();
    previousFocus?.focus();
  };
  document.querySelectorAll('.zoomable-figure').forEach(button => {
    button.addEventListener('click', () => {
      const content = button.querySelector('.zoomable-content');
      if (!content) return;
      previousFocus = button;
      const clone = content.cloneNode(true);
      const sourceCanvases = content.querySelectorAll('canvas');
      clone.querySelectorAll('canvas').forEach((canvas, index) => {
        const source = sourceCanvases[index];
        if (!source) return;
        const image = document.createElement('img');
        image.src = source.toDataURL();
        image.alt = source.getAttribute('aria-label') || '';
        image.style.width = '100%';
        image.style.height = 'auto';
        canvas.replaceWith(image);
      });
      visual.replaceChildren(clone);
      const sourceCaption = button.closest('figure')?.querySelector(':scope > figcaption');
      caption.textContent = sourceCaption?.textContent.trim() || button.dataset.zoomCaption || '';
      lightbox.hidden = false;
      lightbox.querySelector('.figure-lightbox-close')?.focus();
    });
  });
  lightbox.querySelector('.figure-lightbox-close')?.addEventListener('click', close);
  lightbox.addEventListener('click', event => { if (event.target === lightbox) close(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !lightbox.hidden) close(); });
})();
