document.addEventListener('DOMContentLoaded',()=>{
  const pages=[
    {href:'tldr.html',title:'Short illustrated introduction',description:'See the room, the routing problem and the main ideas without the full equations.',action:'Read the TL;DR',icon:'▤'},
    {href:'methods.html',title:'Detailed walkthrough',description:'Follow the model, equations and results for the living room.',action:'Read the walkthrough',icon:'▤'},
    {href:'installation-guide.html',title:'Installation guide for my home',description:'Use the route plan and anchor points while hanging the lights.',action:'See the guide',icon:'⋈'},
    {href:'index.html',title:'Deck the Halls project',description:'Return to the project overview, community gallery and source links.',action:'Explore the project',icon:'▤'}
  ];
  const current=location.pathname.split('/').pop()||'index.html';
  const oldSection=[...document.querySelectorAll('h2')].find(h=>h.textContent.trim()==='Keep exploring')?.closest('section');
  const section=document.createElement('section');
  section.className='keep-exploring';
  section.innerHTML='<h2>Keep exploring</h2><div class="explore-cards"></div>';
  const cards=section.querySelector('.explore-cards');
  pages.filter(page=>page.href!==current).forEach(page=>{
    const card=document.createElement('a');
    card.className='explore-card';
    card.href=page.href;
    card.innerHTML=`<span class="explore-icon" aria-hidden="true">${page.icon}</span><h3>${page.title}</h3><p>${page.description}</p><strong>${page.action} <span aria-hidden="true">→</span></strong>`;
    cards.append(card);
  });
  if(oldSection) oldSection.replaceWith(section);
  else document.querySelector('main')?.append(section);

  if(document.querySelector('.site-footer')) return;
  const footer=document.createElement('footer');
  footer.className='site-footer site-footer-global';
  footer.innerHTML='<span class="footer-credit">© 2026 Helga Ingimundardóttir</span><span class="footer-title">Deck the Halls</span><a class="footer-university" href="https://english.hi.is/" aria-label="University of Iceland"><span class="footer-seal" aria-hidden="true">HÍ</span><span>UNIVERSITY<br>OF ICELAND</span></a>';
  document.body.append(footer);
});
