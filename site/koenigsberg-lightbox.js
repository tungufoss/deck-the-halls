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
      visual.replaceChildren(content.cloneNode(true));
      caption.textContent = button.dataset.zoomCaption || '';
      lightbox.hidden = false;
      lightbox.querySelector('.figure-lightbox-close')?.focus();
    });
  });
  lightbox.querySelector('.figure-lightbox-close')?.addEventListener('click', close);
  lightbox.addEventListener('click', event => { if (event.target === lightbox) close(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !lightbox.hidden) close(); });
})();
