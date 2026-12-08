'use strict';
const comparedScenarios=[...plan.scenarios,...(plan.purchaseOptimization?.best?.route?[plan.purchaseOptimization.best.route]:[]),...(plan.coverageAlternatives??[])];
const scenariosForReport=[['a','Original assumption',plan.assumption],...comparedScenarios.map((item,i)=>[String.fromCharCode(98+i),item.id?.startsWith('coverage-')?item.sets+' Dots · coverage-optimised alternative':scenarioName(item),item]),[String.fromCharCode(98+comparedScenarios.length),'Dots + Curtain',plan.hybrid]];
const setText=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value;};
const metres=v=>Number(v.toFixed(3)).toLocaleString('en',{minimumFractionDigits:2,maximumFractionDigits:3});
const socket=socketId;
const totalLED=(item,m)=>item.routes.reduce((sum,r)=>sum+r.length+r.spare,0)+m.curtainLED;
const actual=plan.scenarios.find(s=>scenarioKey(s)===String(plan.defaultSets));
setText('abstract-led',Number(totalLED(actual,frameCoverage(plan,actual)).toFixed(3)).toLocaleString('en'));
setText('abstract-coverage',metres(frameCoverage(plan,actual).covered));
setText('theoretical-max',metres(frameCoverage(plan,null).maximum)+' m');
setText('post-projection',plan.postProjection*100);
setText('post-wrap',plan.postWidth*100);
setText('post-wrap-caption',plan.postWidth*100);
const prices=plan.purchasePrices;
const isk=value=>new Intl.NumberFormat('is-IS').format(value)+' ISK';
if(prices){
  setText('purchase-price-date',new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(prices.date)));
  for(const key of ['dots200','dots400','curtain400']){
    const el=document.getElementById('byko-'+key);el.href=prices[key].url;
    if(prices[key].isk!=null)el.textContent=isk(prices[key].isk);
  }
  const percent=new Intl.NumberFormat('en',{style:'percent',maximumFractionDigits:0});
  setText('two-200-saving',percent.format(1-prices.dots400.isk/(2*prices.dots200.isk)));
}
const mixed=plan.scenarios.find(s=>s.id==='mixed');
if(mixed){
  const m=frameCoverage(plan,mixed), a=frameCoverage(plan,actual);
  const outerDark=metres(mixed.uncovered);
  setText('mixed-result','Would a Dots 200 suffice? The five-strand plan covers '+metres(m.covered)+' m of frame, with '+outerDark+' m of the outer frame left dark and '+metres(m.dark)+' m dark when all mullion faces are included. The saved three-Dots-400 installation covers '+metres(a.covered)+' m. The saved installation and the coverage-optimised alternative are different routes. The cost–coverage comparison below uses the best saved route for each hardware configuration.');
}
const leds=Math.round(plan.dotsSpecs.lightedLength/plan.dotsSpecs.ledSpacing);
setText('original-hardware-label',leds+' LEDs');
setText('original-hardware-length',plan.originalStrand.length+' m');
setText('actual-hardware-label',leds/2+' LEDs');
setText('actual-hardware-label-2',leds/2+' LEDs');
setText('actual-hardware-length',plan.branchLength+' m');
setText('actual-hardware-length-2',plan.branchLength+' m');
// Draw the real graph, with collision-separated labels for closely spaced
// rail vertices. The measured elevation immediately below uses the same data.
const graph=window.twinklyGraph;
const graphHost=document.getElementById('indexed-graph');
if(graph&&graphHost){
  const svgNS='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(svgNS,'svg');
  const width=600, padding=24, top=47;
  const nodes=graph.vertices, minX=Math.min(...nodes.map(v=>v.x)), maxX=Math.max(...nodes.map(v=>v.x));
  const minY=Math.min(...nodes.map(v=>v.y)), maxY=Math.max(...nodes.map(v=>v.y));
  const scale=(width-2*padding)/(maxX-minX);
  const X=v=>padding+(v.x-minX)*scale, Y=v=>top+(v.y-minY)*scale;
  const bottom=top+(maxY-minY)*scale;
  svg.setAttribute('viewBox','0 0 '+width+' '+Math.ceil(bottom+49));
  svg.setAttribute('aria-hidden','true');
  const el=(tag,attrs,text)=>{
    const item=document.createElementNS(svgNS,tag);
    Object.entries(attrs).forEach(([k,v])=>item.setAttribute(k,v));
    if(text!=null)item.textContent=text;
    svg.append(item);return item;
  };
  const byId=new Map(nodes.map(v=>[v.id,v]));
  for(const edge of graph.edges){
    const pts=[byId.get(edge.i),...edge.via,byId.get(edge.j)];
    el('polyline',{points:pts.map(v=>X(v)+','+Y(v)).join(' '),fill:'none',stroke:'#a0a2ad','stroke-width':'1.3',
      'stroke-dasharray':['crossing','wall'].includes(edge.kind)?'3 2':'none'});
  }
  for(const node of nodes)el('circle',{cx:X(node),cy:Y(node),r:2.1,fill:'#10099f'});
  for(const [level,sign] of [[minY,-1],[maxY,1]]){
    const tiers=[];
    for(const node of nodes.filter(v=>v.y===level).sort((a,b)=>a.x-b.x)){
      const px=X(node), py=Y(node);
      let tier=tiers.findIndex(last=>px-last>=19);
      if(tier<0)tier=tiers.length;
      tiers[tier]=px;
      const dy=11+12*tier, textY=py+sign*dy;
      el('line',{x1:px,y1:py+sign*3,x2:px,y2:textY+(sign<0?2:-8),stroke:'#b0b2bd','stroke-width':'.8'});
      el('text',{x:px,y:textY,'text-anchor':'middle',fill:'#10099f','font-size':'10','font-weight':'600'},node.id);
    }
  }
  for(const node of nodes.filter(v=>v.y!==minY&&v.y!==maxY)){
    const window=plan.windows.find(w=>w.name===node.window);
    const left=node.x<(window.x+window.width/2)*1000;
    el('text',{x:X(node)+(left?-6:6),y:Y(node)+3,'text-anchor':left?'end':'start',fill:'#10099f','font-size':'10','font-weight':'600'},node.id);
  }
  graphHost.append(svg);
  const crossings=graph.edges.filter(e=>e.kind==='crossing');
  const commonWrap=graph.edges.find(e=>e.kind==='crossing')?.length;
  setText('graph-wrap-length',Math.round(commonWrap*100));
  setText('graph-wrap-pairs','{'+crossings.filter(e=>Math.abs(e.length-commonWrap)<1e-9).map(e=>'('+e.i+', '+e.j+')').join(', ')+'}');
  // The demonstration in drawMap uses the left and right jamb and top
  // rail fragments of the first window; read their node sequences from
  // the same indexed graph rather than embedding fixed vertex numbers.
  const first=plan.windows[0], local=nodes.filter(v=>v.window===first.name);
  const middle=(first.x+first.width/2)*1000, yTop=Math.min(...local.map(v=>v.y));
  for(const [number,right] of [[1,false],[2,true]]){
    const side=local.filter(v=>right?v.x>middle:v.x<middle);
    const end=right?Math.max(...side.map(v=>v.x)):Math.min(...side.map(v=>v.x));
    const jamb=side.filter(v=>v.x===end).sort((a,b)=>b.y-a.y);
    const rail=side.filter(v=>v.y===yTop&&v.x!==end).sort((a,b)=>right?b.x-a.x:a.x-b.x);
    setText('decision-path-'+number,[...jamb,...rail].map(v=>v.id).join(' → '));
  }
}
const room=document.getElementById('room-map');
const drawRoom=()=>drawMap(room,null,{dimensions:true,report:true});
new ResizeObserver(drawRoom).observe(room);drawRoom();
for(const [id,options] of [
  ['decision-example-map',{decisionExample:true}],
  ['placement-map',{dimensions:true,preferences:true}],
  ['symmetry-valid-map',{symmetryExample:'valid'}],
  ['symmetry-invalid-map',{symmetryExample:'invalid'}]
]){
  const canvas=document.getElementById(id);
  if(!canvas)continue;
  const draw=()=>drawMap(canvas,null,{report:true,...options});
  new ResizeObserver(draw).observe(canvas);draw();
}
function row(id, cells){
  const tr=document.createElement('tr');
  cells.forEach((value,i)=>{const cell=document.createElement(i?'td':'th');if(!i)cell.scope='row';cell.textContent=value;tr.append(cell);});
  document.getElementById(id).append(tr);
}
for(const [letter,name,item] of scenariosForReport){
  const m=frameCoverage(plan,item);
  const figure=document.createElement('figure');figure.className='report-figure scenario-figure';figure.id=item.originalAssumption?'original':item.curtain?'hybrid':scenarioKey(item);
  const title=document.createElement('strong');title.textContent='('+letter+') '+name;figure.append(title);
  const map=document.createElement('canvas');map.setAttribute('role','img');map.setAttribute('aria-label',name+': '+metres(m.covered)+' metres covered, '+metres(m.dark)+' metres dark and '+metres(m.multiple)+' metres multiply lit');figure.append(map);
  const legend=document.createElement('div');legend.className='strand-legend';
  item.routes.forEach((route,i)=>{
    const span=document.createElement('span'), line=document.createElement('i'), label=document.createElement('span');
    line.style.setProperty('--route',colors[i]);renderStrandId(label,route.id);
    span.append(line,label,document.createTextNode(' → '+socket(item.controllers[route.owner].source)));legend.append(span);
  });
  if(item.curtain){const span=document.createElement('span'),line=document.createElement('i');line.style.setProperty('--route','#16776b');span.append(line,'C → '+socket(item.curtain.source));legend.append(span);}
  figure.append(legend);
  const caption=document.createElement('figcaption');caption.textContent=metres(m.covered)+' m covered · '+metres(m.dark)+' m dark · '+metres(m.multiple)+' m multiply lit'+(item.curtain?' · Curtain drops: '+metres(m.curtainLED)+' m (separate)':'');figure.append(caption);
  document.getElementById('scenario-figures').append(figure);
  const draw=()=>drawMap(map,item,{report:true});new ResizeObserver(draw).observe(map);draw();
  row('light-allocation',[name,...[m.dark,m.single,m.multiple,m.covered,m.requiredDark].map(metres)]);
  row('led-allocation',[name,...[totalLED(item,m),m.excess,m.offFrame,m.spare,m.curtainLED].map(metres)]);
  const b=item.benchmark;row('solve-results',[name,b.columns?.toLocaleString('en')??'Path search',b.rows??'—',b.seconds.toFixed(2)+' s',b.finalGap.toFixed(2)+'% · '+b.status]);
}
const purchase=plan.purchaseOptimization;
if(purchase){
  const name=p=>[[p.dots200,'Dots 200'],[p.dots400,'Dots 400'],[p.curtain400,'Curtain 400']].filter(([n])=>n).map(([n,product])=>n+' × '+product).join(' + ')||'None';
  const optimum=purchase.best;
  const alternatives=purchaseTradeoffs(plan);
  const signed=(n,format)=> (n>0?'+':n<0?'−':'')+format(Math.abs(n));
  for(const option of alternatives){
    const status=option.conditional?'Conditional · curtain lead':!option.eligible?'Outer frame incomplete':option.dominated?'Dominated incumbent':'Non-dominated incumbent';
    row('purchase-results',[name(option.packageCounts),isk(option.cost),metres(option.covered),metres(option.effective),
      option.incrementalCost==null?'—':signed(option.incrementalCost,isk),
      option.incrementalCoverage==null?'—':signed(option.incrementalCoverage,metres),status]);
  }
  if(optimum)setText('purchase-recommendation',(purchase.optimal?'Minimum additional cost: ':'Best known feasible purchase: ')+name(optimum.package)+' at '+isk(optimum.package.cost)+'. '+(purchase.optimal?'This meets the outer-frame requirement, but does not necessarily maximise coverage.':'A cheaper configuration remains unresolved; optimality has not been established.'));
  const d200=alternatives.find(o=>o.key==='dots200'),d400=alternatives.find(o=>o.key==='dots400'),curtain=alternatives.find(o=>o.key==='curtain400');
  if(d200&&d400){
    const ceiling=plan.frameSegments.filter(e=>e.kind==='frame'||!e.label.includes('(opposite face)')).reduce((n,e)=>n+e.length,0);
    const gain=d400.effective-d200.effective;
    const maxText=d400.route.mode==='standard'&&Math.abs(d400.covered-ceiling)<.001?' The Dots 400 alternative reaches the '+metres(ceiling)+' m standard-route coverage ceiling (excluding opposite mullion faces).':'';
    setText('tradeoff-summary','Moving from a Dots 200 to a Dots 400 costs '+isk(d400.cost-d200.cost)+' more and '+(gain>=0?'adds ':'loses ')+metres(Math.abs(gain))+' m of coverage in the best routes found.'+maxText+
      (curtain?' The Curtain costs '+isk(curtain.cost-d400.cost)+' more than the Dots 400 and offers a different lighting effect'+(curtain.conditional?', provided the lead-reach issue is resolved.':'.'):'')+
      ' Whether the extra expenditure is worthwhile depends on my preference for that visual effect and the extra coverage.');
  }
  setText('curtain-eligibility','The '+metres(plan.curtain.width)+' m Curtain spans the '+metres(purchase.curtain.projectedWidth)+' m projected G5 header. '+(purchase.curtain.shortage>0?'Its lead needs '+metres(purchase.curtain.shortage)+' m of extra reach; the no-extension purchase model therefore treats it as conditional.':'It meets the lead-reach condition.'));
}
if(new URLSearchParams(location.search).get('embed')==='true')document.body.classList.add('embed');
if(window.parent!==window){let height=0;new ResizeObserver(()=>{const n=Math.ceil(document.documentElement.scrollHeight);if(n!==height){height=n;window.parent.postMessage({type:'twinkly:resize',height:n},'*');}}).observe(document.documentElement);}
