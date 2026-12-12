(() => {
  const preview = document.getElementById('gallery-preview');
  const caption = document.getElementById('gallery-caption');
  const prev = document.getElementById('gallery-prev');
  const next = document.getElementById('gallery-next');
  const zoom = document.getElementById('gallery-zoom');
  const dialog = document.getElementById('gallery-lightbox');
  if (!preview || !dialog || !window.twinklyPlan) return;
  const plan = window.twinklyPlan;
  const entries = [{title:'Our living room', scenario:plan.scenarios.find(s=>String(s.id||s.sets)===String(plan.defaultSets))}];
  let index = 0;
  function draw(svg) {
    const rendered=renderWindowMapSVG(entries[index].scenario);
    svg.setAttribute('viewBox',rendered.viewBox);
    svg.innerHTML=rendered.body;
  }
  function render(){
    draw(preview);
    caption.textContent=entries[index].title+' · Preferred lighting scheme';
    prev.disabled=next.disabled=entries.length<2;
  }
  prev.addEventListener('click',()=>{index=(index+entries.length-1)%entries.length;render()});
  next.addEventListener('click',()=>{index=(index+1)%entries.length;render()});
  zoom.addEventListener('click',()=>{draw(document.getElementById('gallery-large-preview'));dialog.showModal()});
  document.getElementById('gallery-lightbox-close').addEventListener('click',()=>dialog.close());
  render();
})();
