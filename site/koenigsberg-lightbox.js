(() => {
  if(!document.getElementById("figure-lightbox")){
    const box=document.createElement("div");box.className="figure-lightbox";box.id="figure-lightbox";
    box.hidden=true;box.setAttribute("role","dialog");box.setAttribute("aria-modal","true");box.setAttribute("aria-label","Enlarged illustration");
    box.innerHTML='<div class="figure-lightbox-panel"><button class="figure-lightbox-close" type="button">Close</button><figure><div id="figure-lightbox-visual"></div><figcaption id="figure-lightbox-caption"></figcaption></figure></div>';
    document.body.append(box);
  }
  const lightbox=document.getElementById("figure-lightbox");
  const visual=document.getElementById('figure-lightbox-visual');
  const caption=document.getElementById('figure-lightbox-caption');
  if(!lightbox||!visual||!caption)return;
  let previousFocus;
  const close=()=>{lightbox.hidden=true;visual.replaceChildren();previousFocus?.focus();};
  function open(content,trigger,description){
    previousFocus=trigger;
    const clone=content.cloneNode(true);
    const originals=content.querySelectorAll('canvas');
    clone.querySelectorAll('canvas:not([data-symmetry-example])').forEach((canvas,i)=>{
      const source=content.querySelectorAll('canvas:not([data-symmetry-example])')[i];
      const img=document.createElement('img');img.src=source.toDataURL();
      img.alt=originals[i].getAttribute('aria-label')||'';canvas.replaceWith(img);
    });
    visual.replaceChildren(clone);caption.textContent=description||'';
    if(typeof bindSymmetryFigure==='function')bindSymmetryFigure(clone);
    lightbox.hidden=false;lightbox.querySelector('.figure-lightbox-close')?.focus();
  }
  document.addEventListener('click',event=>{
    if(event.target.closest('.figure-lightbox'))return;
    const button=event.target.closest('.zoomable-figure');
    if(button){
      const content=button.querySelector('.zoomable-content');
      if(content)open(content,button,button.dataset.zoomCaption||button.closest('figure')?.querySelector(':scope > figcaption')?.textContent.trim());
      return;
    }
    const figure=event.target.closest('main figure');
    if(!figure||figure.closest('.community-gallery-item, .figure-lightbox')||event.target.closest('a,button,input,select,summary,label')||figure.querySelector('.zoomable-figure, .priority-controls, .scenario-tabs'))return;
    const content=document.createElement('div');
    for(const child of figure.children)if(!child.matches('figcaption'))content.append(child.cloneNode(true));
    // Convert live canvases before cloning the content.
    const sources=figure.querySelectorAll('canvas');
    content.querySelectorAll('canvas:not([data-symmetry-example])').forEach((canvas,i)=>{const img=document.createElement('img');const source=figure.querySelectorAll('canvas:not([data-symmetry-example])')[i];img.src=source.toDataURL();img.alt=source.getAttribute('aria-label')||'';canvas.replaceWith(img);});
    open(content,figure,figure.querySelector(':scope > figcaption')?.textContent.trim());
  });
  lightbox.querySelector('.figure-lightbox-close')?.addEventListener('click',close);
  lightbox.addEventListener('click',event=>{if(event.target===lightbox)close();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!lightbox.hidden)close();});
  document.querySelectorAll('main figure').forEach(figure=>{
    if(figure.closest('.community-gallery-item, .figure-lightbox'))return;
    if(!figure.querySelector('[data-symmetry-example]')&&figure.querySelector('.zoomable-figure,button,input,select,a,.priority-controls'))return;
    figure.tabIndex=0;figure.classList.add('click-to-zoom');
    figure.addEventListener('keydown',event=>{if(event.target===figure&&(event.key==='Enter'||event.key===' ')){event.preventDefault();figure.click();}});
  });
})();
