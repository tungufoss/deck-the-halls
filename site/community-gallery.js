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
  const ns = 'http://www.w3.org/2000/svg';
  const colors = ['#007f91','#527f00','#bd176e','#a65a00','#6353ae','#b73f2e'];
  function draw(svg) {
    const fragment = document.createDocumentFragment();
    const scenario = entries[index].scenario;
    const floor = plan.floorY*1000;
    const xs = plan.windows.flatMap(w=>[w.x*1000,(w.x+w.width)*1000]).concat(plan.outlets.map(o=>o.x*1000));
    const left=Math.min(...xs)-180, right=Math.max(...xs)+180;
    svg.setAttribute('viewBox', [left,-160,right-left,floor+320].join(' '));
    function element(tag, attrs) {
      const e=document.createElementNS(ns,tag);
      for (const [k,v] of Object.entries(attrs)) e.setAttribute(k,v);
      fragment.append(e);
    }
    for (const w of plan.windows) element('rect',{
      x:w.x*1000,y:0,width:w.width*1000,height:w.height*1000,
      fill:'none',stroke:'#c8c8d0','stroke-width':2,'vector-effect':'non-scaling-stroke'
    });
    for(const edge of plan.frameSegments) element('line',{
      x1:edge.from.x,y1:edge.from.y,x2:edge.to.x,y2:edge.to.y,
      stroke:'#b5b5bf','stroke-width':1.3,'vector-effect':'non-scaling-stroke'
    });
    for(const controller of scenario.controllers) element('line',{
      x1:controller.plug,y1:floor,x2:controller.x,y2:floor,
      stroke:'#777780','stroke-width':1.5,'stroke-dasharray':'4 3','vector-effect':'non-scaling-stroke'
    });
    for(const route of scenario.routes) if(route.leadPoints?.length>1) element('polyline',{
      points:route.leadPoints.map(p=>p.x+','+p.y).join(' '),
      fill:'none',stroke:'#777780','stroke-width':1.5,'stroke-dasharray':'4 3','vector-effect':'non-scaling-stroke'
    });
    scenario.routes.forEach((route,i)=>{
      for (const step of route.steps) {
        if(step.tucked||step.connection) continue;
        element('polyline',{
          points:[step.from,...(step.via||[]),step.to].map(p=>p.x+','+p.y).join(' '),
          fill:'none',stroke:colors[i%colors.length],'stroke-width':3,
          'stroke-linecap':'round','stroke-linejoin':'round','vector-effect':'non-scaling-stroke'
        });
      }
    });
    for(const o of plan.outlets) element('circle',{cx:o.x*1000,cy:floor,r:95,fill:'#10099f'});
    svg.replaceChildren(fragment);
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
