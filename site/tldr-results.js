(() => {
  const plan=window.twinklyPlan, svg=document.getElementById('living-room-pareto'), table=document.getElementById('living-room-pareto-table');
  if(!plan||!svg||!table||!window.purchaseTradeoffs)return;
  const options=purchaseTradeoffs(plan);
  const rows=options.map(o=>({
    name:Object.entries(o.packageCounts).filter(([,n])=>n>0).map(([k,n])=>n+' × '+({dots200:'Dots 200',dots400:'Dots 400',curtain400:'Curtain 400'}[k]||k)).join(' + ')||'Existing lights',
    cost:o.cost, covered:o.covered, status:o.conditional?'Conditional':!o.eligible?'Outer frame incomplete':o.dominated?'Dominated':'Non-dominated'
  }));
  const ns='http://www.w3.org/2000/svg', xMax=Math.max(1,...rows.map(r=>r.cost)), yMax=Math.max(1,...rows.map(r=>r.covered));
  const left=78,right=730,top=26,bottom=350;
  const x=v=>left+(right-left)*v/xMax, y=v=>bottom-(bottom-top)*v/yMax;
  function node(tag,attrs,text){const el=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));if(text!=null)el.textContent=text;svg.append(el);return el}
  svg.querySelectorAll(':scope > :not(title):not(desc)').forEach(el=>el.remove());table.replaceChildren();
  for(let i=0;i<=4;i++){
    const yy=y(yMax*i/4),xx=x(xMax*i/4);
    node('line',{x1:left,y1:yy,x2:right,y2:yy,stroke:'#ddd'});
    node('text',{x:left-8,y:yy+5,'text-anchor':'end','font-size':15},(yMax*i/4).toFixed(1));
    node('text',{x:xx,y:bottom+22,'text-anchor':'middle','font-size':15},Math.round(xMax*i/4).toLocaleString('en'));
  }
  node('path',{d:'M'+left+' '+top+'V'+bottom+'H'+right,fill:'none',stroke:'#555'});
  node('text',{x:(left+right)/2,y:405,'text-anchor':'middle','font-size':18},'Additional purchase cost (ISK)');
  node('text',{transform:'translate(20 190) rotate(-90)','text-anchor':'middle','font-size':18},'Frame lit (m)');
  rows.forEach(r=>{
    const dot=node('circle',{cx:x(r.cost),cy:y(r.covered),r:7,fill:r.status==='Non-dominated'?'#10099f':'#888'});
    const title=document.createElementNS(ns,'title');title.textContent=r.name+' · '+r.cost+' ISK · '+r.covered.toFixed(2)+' m';dot.append(title);
    const tr=document.createElement('tr');
    [r.name,r.cost.toLocaleString('is-IS')+' ISK',r.covered.toFixed(2)+' m',r.status].forEach(v=>{const td=document.createElement('td');td.textContent=v;tr.append(td)});table.append(tr);
  });
})();
