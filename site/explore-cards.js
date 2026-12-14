(() => {
  const cards = [
    { href: 'index.html', title: 'Project overview', copy: 'Return to the project overview, community gallery and source links.', action: 'Explore the project' },
    { href: 'tldr.html', title: 'Short illustrated introduction', copy: 'See the room, routing problem and main ideas without the full equations.', action: 'Read the TL;DR' },
    { href: 'methods.html', title: 'Detailed walkthrough', copy: 'Follow the model, equations and results for the living room.', action: 'Read the walkthrough' },
    { href: 'installation-guide.html', title: 'Installation guide for my home', copy: 'Use the route plan and anchor points while hanging the lights.', action: 'See the guide' }
  ];
  const icon = '<svg class="card-icon" viewBox="0 0 32 32" aria-hidden="true"><path d="M5 7h22v18H5zM10 12h12M10 17h9M10 22h6"/></svg>';

  const currentPath = location.pathname.split('/').pop() || 'index.html';
  const visibleCards = cards.filter((card) => card.href !== currentPath);
  document.querySelectorAll('.explore-cards').forEach((container) => {
    const fragment = document.createDocumentFragment();
    for (const card of visibleCards) {
      const link = document.createElement('a');
      link.className = 'reading-card';
      link.href = card.href;
      link.innerHTML = icon;
      const title = document.createElement('span');
      title.className = 'card-title';
      title.textContent = card.title;
      const copy = document.createElement('span');
      copy.className = 'card-copy';
      copy.textContent = card.copy;
      const action = document.createElement('span');
      action.className = 'card-link';
      action.append(document.createTextNode(card.action + ' '));
      const arrow = document.createElement('span');
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '→';
      action.append(arrow);
      link.append(title, copy, action);
      fragment.append(link);
    }
    container.replaceChildren(fragment);
  });
})();
