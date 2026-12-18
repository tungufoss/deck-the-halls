// Open the relevant model details when following an equation or overview link.
(() => {
  function enhanceHeaders() {
    document.querySelectorAll('.model-panel > .callout-header[data-bs-toggle="collapse"]').forEach(header => {
      header.setAttribute('role', 'button');
      header.tabIndex = 0;
      header.removeAttribute('aria-label');
      header.querySelector('.screen-reader-only')?.remove();
      header.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          header.click();
        }
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enhanceHeaders, {once:true});
  else enhanceHeaders();
  // Keep the model panels in a single accordion, including panels in later sections.
  document.addEventListener('show.bs.collapse', event => {
    const panel = event.target.closest('.model-panel');
    if (!panel || !window.bootstrap?.Collapse) return;
    document.querySelectorAll('.model-panel .callout-collapse.show').forEach(other => {
      if (other !== event.target) window.bootstrap.Collapse.getOrCreateInstance(other, {toggle:false}).hide();
    });
  });
  async function reveal(hash) {
    if (!hash || !window.bootstrap?.Collapse) return;
    let target;
    try { target = document.getElementById(decodeURIComponent(hash.slice(1))); }
    catch { return; }
    if (!target) return;
    const panels = [];
    let panel = target.closest('.callout-collapse');
    while (panel) {
      panels.unshift(panel);
      panel = panel.parentElement?.closest('.callout-collapse');
    }
    if (target.matches('.callout')) {
      const own = target.querySelector(':scope > .callout-collapse');
      if (own) panels.push(own);
    }
    if (!panels.length) return;
    for (const item of panels) {
      if (item.classList.contains('show')) continue;
      await new Promise(resolve => {
        item.addEventListener('shown.bs.collapse', resolve, {once:true});
        window.bootstrap.Collapse.getOrCreateInstance(item, {toggle:false}).show();
        setTimeout(resolve, 600);
      });
    }
    target.scrollIntoView({block:'start'});
  }
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (link) reveal(link.getAttribute('href'));
  });
  window.addEventListener('hashchange', () => reveal(location.hash));
  if (location.hash) window.addEventListener('load', () => reveal(location.hash), {once:true});
})();
