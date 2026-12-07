'use strict';
const comparedScenarios=[...plan.scenarios,...(plan.purchaseOptimization?.best?.route?[plan.purchaseOptimization.best.route]:[])];
const scenariosForReport=[['a','Original assumption',plan.assumption],...comparedScenarios.map((item,i)=>[String.fromCharCode(98+i),scenarioName(item),item]),[String.fromCharCode(98+comparedScenarios.length),'Dots + Curtain',plan.hybrid]];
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
  const premium=(cost,base)=>new Intl.NumberFormat('en',{style:'percent',maximumFractionDigits:0}).format(cost/base-1);
  setText('price-difference',premium(prices.dots400.isk,prices.dots200.isk));
  setText('two-200-price',premium(2*prices.dots200.isk,prices.dots400.isk));
}
const mixed=plan.scenarios.find(s=>s.id==='mixed');
if(mixed){
  const m=frameCoverage(plan,mixed), a=frameCoverage(plan,actual);
  const outerDark=metres(mixed.uncovered);
  setText('mixed-result','Would a Dots 200 suffice? The five-strand plan covers '+metres(m.covered)+' m of frame, with '+outerDark+' m of the outer frame left dark and '+metres(m.dark)+' m dark when all mullion faces are included. The saved three-Dots-400 installation covers '+metres(a.covered)+' m. The two runs have different nonzero solver gaps, so this comparison establishes a feasible alternative, not that five strands are inherently superior to six.');
}
const leds=Math.round(plan.dotsSpecs.lightedLength/plan.dotsSpecs.ledSpacing);
setText('original-hardware-label',leds+' LEDs');
setText('original-hardware-length',plan.originalStrand.length+' m');
setText('actual-hardware-label',leds/2+' LEDs');
setText('actual-hardware-label-2',leds/2+' LEDs');
setText('actual-hardware-length',plan.branchLength+' m');
setText('actual-hardware-length-2',plan.branchLength+' m');
const room=document.getElementById('room-map');
const drawRoom=()=>drawMap(room,null,{dimensions:true,report:true});
new ResizeObserver(drawRoom).observe(room);drawRoom();
for(const [id,options] of [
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
  const choices=purchase.packages.filter(p=>p.dots200+p.dots400+p.curtain400<=1 || p.dots200===2);
  const optimum=purchase.best;
  for(const p of choices){
    const tested=purchase.tested.find(t=>name(t)===name(p));
    let status=tested?.status??'Not required to establish a lower cost';
    if(optimum&&name(optimum.package)===name(p))status='Feasible · '+(purchase.optimal?'minimum cost':'best known');
    else if(p.curtain400&&purchase.curtain.fullTop&&plan.hybrid.uncovered<=.001)status='Coverage target met'+(purchase.curtain.shortage>0?' · extra lead reach needed':'');
    else if(p.dots400===1&&actual.uncovered>.001)status='Saved route incomplete; not required at this price';
    else if(p.dots200===1&&mixed?.uncovered<=.001)status='Feasible';
    row('purchase-results',[name(p),isk(p.cost),status]);
  }
  if(optimum)setText('purchase-recommendation',(purchase.optimal?'Minimum-cost feasible purchase: ':'Best known feasible purchase: ')+name(optimum.package)+' at '+isk(optimum.package.cost)+'. '+(purchase.optimal?'All cheaper configurations were ruled out in the route model.':'A cheaper configuration remains unresolved; optimality has not been established.'));
  setText('curtain-eligibility','The '+metres(plan.curtain.width)+' m Curtain spans the '+metres(purchase.curtain.projectedWidth)+' m projected G5 header. '+(purchase.curtain.shortage>0?'Its lead needs '+metres(purchase.curtain.shortage)+' m of extra reach; the no-extension purchase model therefore treats it as conditional.':'It meets the lead-reach condition.'));
}
if(new URLSearchParams(location.search).get('embed')==='true')document.body.classList.add('embed');
if(window.parent!==window){let height=0;new ResizeObserver(()=>{const n=Math.ceil(document.documentElement.scrollHeight);if(n!==height){height=n;window.parent.postMessage({type:'twinkly:resize',height:n},'*');}}).observe(document.documentElement);}
