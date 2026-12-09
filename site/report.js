'use strict';
const comparedScenarios=plan.scenarios;
const scenariosForReport=[['a','Original assumption',plan.assumption],...comparedScenarios.map((item,i)=>[String.fromCharCode(98+i),item.id?.startsWith('coverage-')?item.sets+' Dots · '+(item.outerAsymmetryWeight?'symmetry-penalised alternative':'coverage-optimised alternative'):scenarioName(item),item]),[String.fromCharCode(98+comparedScenarios.length),'Dots + Curtain',plan.hybrid]];
const setText=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=windowNotation(value);};
const metres=v=>Number(v.toFixed(3)).toLocaleString('en',{minimumFractionDigits:2,maximumFractionDigits:3});
const socket=socketId;
const totalLED=(item,m)=>item.routes.reduce((sum,r)=>sum+r.length+r.spare,0)+m.curtainLED;
const actual=plan.scenarios.find(s=>scenarioKey(s)===String(plan.defaultSets));
setText('abstract-led',Number(totalLED(actual,frameCoverage(plan,actual)).toFixed(3)).toLocaleString('en'));
setText('abstract-coverage',metres(frameCoverage(plan,actual).covered));
const targets=coverageTargets(plan);
setText('baseline-coverage',metres(targets.outer)+' m');
setText('preferred-coverage',metres(targets.preferred)+' m');
const setLength=2*plan.branchLength;
const minimumSets=length=>'⌈'+metres(length)+' / '+Number(setLength.toFixed(3))+'⌉ = '+Math.ceil(length/setLength-1e-10);
setText('target-set-length',Number(setLength.toFixed(3))+' m');
setText('target-baseline-sets',minimumSets(targets.outer));
const baselineBudget=Math.ceil(targets.outer/setLength-1e-10)*setLength;
setText('target-baseline-budget',Number(baselineBudget.toFixed(3))+' m');
setText('target-preferred-shortfall',metres(Math.max(0,targets.preferred-baselineBudget))+' m');
setText('target-preferred-sets',minimumSets(targets.preferred));

setText('preferred-mullion-count',targets.preferredMullions.length);
setText('full-face-height',Math.round(plan.windows[0].height*100));
setText('full-face-total',metres(targets.preferred-targets.outer));
setText('fixed-frame-max',metres(targets.physicalPreferred)+' m');

setText('frame-inset-cm',Number((plan.frameInset*100).toFixed(3)));

const measurementWindow=plan.windows.find(w=>w.name.startsWith('G8'));
const cm=v=>Number((100*v).toFixed(3))+' cm';
if(measurementWindow){
  const wrap=measurementWindow.postWidth??plan.postWidth;
  const pane=(measurementWindow.width-wrap)/2;
  const projected=2*pane+plan.postProjection;
  setText('g8-measurement-projected-width','Projected: '+cm(projected));
  setText('g8-projected-example',cm(pane)+' + '+cm(plan.postProjection)+' + '+cm(pane)+' = '+cm(projected));
  setText('g8-unfolded-example',cm(pane)+' + '+cm(wrap)+' + '+cm(pane)+' = '+cm(measurementWindow.width));
  setText('g8-measurement-height','h = '+cm(measurementWindow.height));
  setText('g8-measurement-wrap','b = '+cm(wrap));
  setText('g8-measurement-inset','a = '+cm(plan.frameInset));
  setText('g8-measurement-count','n = '+(measurementWindow.optionalPosts?.length??(measurementWindow.post!=null?1:0)));
  setText('g8-measurement-projection','Projected: '+cm(plan.postProjection));
  const side=(wrap-plan.postProjection)/2;
  const depth=side-plan.frameInset;
  const cmValue=v=>Number((100*v).toFixed(3));
  setText('g8-measurement-depth',cm(depth));
  setText('g8-measurement-cross-inset','a = '+cm(plan.frameInset));
  setText('g8-measurement-side',cm(side));
  setText('g8-measurement-wrap-detail','b = 2 × ('+cmValue(plan.frameInset)+' + '+cmValue(depth)+') + '+cmValue(plan.postProjection)+' = '+cm(wrap));
}

const routingLength=window=>{const n=window.post!=null?1:(window.optionalPosts??[]).length,a=plan.frameInset,b=window.postWidth??plan.postWidth;return 2*(window.width-2*a-n*b)+(2+n)*(window.height-2*a);};
setText('routing-frame-max',metres(plan.windows.reduce((sum,w)=>sum+routingLength(w),0))+' m');
setText('routing-g8-length',metres(routingLength(plan.windows[0]))+' m');
setText('routing-g5-length',metres(routingLength(plan.windows.find(w=>w.name===plan.curtain.window)))+' m');
for(const [i,count] of targets.counts.entries())setText('j'+(i+1)+'-count',count);
const connections=connectionMembers(plan);
const frameCount=targets.counts.reduce((a,b)=>a+b,0);
setText('j0-wrap-count',connections.wraps.length);
setText('j0-window-link-count',connections.links.filter(e=>e.kind==='window-link').length);
setText('j0-socket-link-count',connections.links.filter(e=>e.kind==='socket-link').length);
setText('j0-count',connections.count);
setText('j-total-count',frameCount+connections.count);
setText('absolute-max',metres(targets.absolute)+' m');
setText('distance-big-m',metres(Math.max(plan.originalStrand.length,plan.branchLength)+1)+' m');
setText('outer-asymmetry-weight',plan.outerAsymmetryWeight??10);
setText('post-projection',plan.postProjection*100);
setText('post-wrap',plan.postWidth*100);
setText('post-wrap-caption',plan.postWidth*100);
const sashCount=plan.opening?plan.windows.length:0;
setText('sash-count',sashCount);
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
  setText('mixed-result','Would a Dots 200 suffice? The five-strand plan covers '+metres(m.covered)+' m of frame, with '+outerDark+' m of the outer frame left dark and '+metres(m.dark)+' m dark across all lightable frame members. The three-Dots-400 installation covers '+metres(a.covered)+' m. The cost–coverage comparison below uses the best route found for each hardware configuration.');
}
const leds=Math.round(plan.dotsSpecs.lightedLength/plan.dotsSpecs.ledSpacing);
setText('original-hardware-label',leds+' LEDs');
setText('original-hardware-length',plan.originalStrand.length+' m');
setText('actual-hardware-label',leds/2+' LEDs');
setText('actual-hardware-label-2',leds/2+' LEDs');
setText('actual-hardware-length',plan.branchLength+' m');
setText('actual-hardware-length-2',plan.branchLength+' m');
// Fill graph-based examples from the same exported graph as the SVG.
const graph=physicalGraph(plan);
if(graph){
  const nodes=graph.vertices;
  setText('physical-vertices',nodes.length);
  setText('physical-edges',graph.edges.length);
  const crossing=graph.edges.find(e=>e.kind==='mullion-wrap');
  if(crossing){
    setText('graph-wrap-length',Math.round(crossing.length*100));
    setText('graph-wrap-pairs','('+crossing.i+', '+crossing.j+')');
  }
  const exampleEdges=decisionExampleEdges(plan);
  for(const [used,edge] of exampleEdges.entries()){
    if(edge)setText('decision-edge-'+used,'('+edge.i+', '+edge.j+')');
  }
  const right=exampleEdges[1];
  if(right){
    const top=right.from.y<right.to.y?right.from:right.to;
    const bottom=top===right.from?right.to:right.from;
    const rail=graph.edges.find(e=>e.set===1 && e!==right && e.from.y===e.to.y && (e.i===top.id||e.j===top.id));
    if(rail)setText('route-walk-example',bottom.id+' → '+top.id+' → '+(rail.i===top.id?rail.j:rail.i));
  }

}
const room=document.getElementById('room-map');
const drawRoom=()=>drawMap(room,null,{dimensions:true,report:true});
new ResizeObserver(drawRoom).observe(room);drawRoom();
for(const [id,options] of [
  ['decision-example-map',{decisionExample:true}],
  ['placement-map',{preferences:true}],
  ['symmetry-valid-map',{symmetryExample:'valid'}],
  ['symmetry-invalid-map',{symmetryExample:'invalid'}]
]){
  const canvas=document.getElementById(id);
  if(!canvas)continue;
  const draw=()=>drawMap(canvas,null,{report:true,...options});
  new ResizeObserver(draw).observe(canvas);draw();
}
function coverageRow(name,groups){
  const tr=document.createElement('tr');
  const label=document.createElement('th');label.scope='row';label.textContent=name;tr.append(label);
  for(const metric of ['covered','multiple','dark']){
    for(const [i,group] of groups.entries()){
      const cell=document.createElement('td');
      cell.className='heat-'+metric+(i===0?' metric-start':'');
      const share=group.maximum?Math.max(0,Math.min(1,group[metric]/group.maximum)):0;
      cell.style.setProperty('--heat',share);
      cell.textContent=metres(group[metric]);
      if(metric==='covered'){
        const pct=document.createElement('span');pct.className='heat-percent';
        pct.textContent=group.percent.toFixed(1)+'%';cell.append(pct);
      }
      tr.append(cell);
    }
  }
  document.getElementById('light-allocation').append(tr);
}
function row(id, cells){
  const tr=document.createElement('tr');
  cells.forEach((value,i)=>{const cell=document.createElement(i?'td':'th');if(!i)cell.scope='row';cell.textContent=value;
    if(id==='priority-allocation' && (i===1||i===2)) cell.classList.add(parseFloat(value)===0?'status-good':'status-bad');
    if(id==='priority-allocation' && i===3) cell.classList.add(value==='Meets rule'?'status-good':'status-bad');
    if(id==='purchase-results' && i===5) cell.classList.add(value==='Non-dominated incumbent'?'status-good':value==='Conditional · curtain lead'?'status-neutral':'status-bad');
    if(id==='solve-results' && i===4) cell.classList.add(String(value).startsWith('0.00%')?'status-good':'status-neutral');
    tr.append(cell);});
  document.getElementById(id).append(tr);
}
for(const [letter,name,item] of scenariosForReport){
  const m=frameCoverage(plan,item);
  const priorityViolations=mullionPriorityViolations(plan,item,m);
  const figure=document.createElement('figure');figure.className='report-figure scenario-figure';figure.setAttribute('data-article-figure','');figure.id=item.originalAssumption?'original':item.curtain?'hybrid':scenarioKey(item);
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
  if(priorityViolations.length){
    const warning=document.createElement('p');warning.className='scenario-label';
    warning.textContent='Candidate route — does not meet the outer-frame priority rule: '+priorityViolations.map(v=>windowNotation(v.window)+' ('+metres(v.dark)+' m dark; must be less than '+metres(v.limit)+' m)').join('; ')+'.';
    figure.append(warning);
  }
  document.getElementById(item.curtain?'curtain-figure':'scenario-figures').append(figure);
  const draw=()=>drawMap(map,item,{report:true});new ResizeObserver(draw).observe(map);draw();
  if(item.curtain){setText('curtain-comparison',metres(m.covered)+' m of physical frame covered, with '+metres(m.multiple)+' m multiply lit and '+metres(m.curtainLED)+' m of Curtain drops separately.');continue;}
  coverageRow(name,coverageByGroup(plan,m));
  row('priority-allocation',[name,metres(m.requiredDark),metres(outerAsymmetry(plan,item,m)),priorityViolations.length?'Fails rule':'Meets rule']);
  row('led-allocation',[name,availableLEDCount(plan,item).toLocaleString('en'),...[totalLED(item,m),m.excess,m.congestion,m.offFrame,m.spare].map(metres)]);
  const b=item.benchmark;row('solve-results',[name,b.columns?.toLocaleString('en')??'Path search',b.rows??'—',b.seconds.toFixed(2)+' s',(b.finalGap>0&&b.finalGap<.01?'<0.01%':b.finalGap.toFixed(2)+'%')+' · '+b.status]);
}
// Number every article figure in document order, including dynamically
// generated scenarios. Keep linked in-text references in sync.
const figureNumbers=new Map();
document.querySelectorAll('figure[data-article-figure]').forEach((figure,index)=>{
  const number=index+1,caption=figure.querySelector('figcaption');
  figureNumbers.set(figure.id,number);
  if(!caption)return;
  let label=caption.querySelector('.figure-number');
  if(!label){label=document.createElement('span');label.className='figure-number';caption.prepend(label,document.createTextNode(' '));}
  label.textContent='Figure '+number+'.';
});
document.querySelectorAll('a[data-figure-ref]').forEach(link=>{
  const number=figureNumbers.get(link.getAttribute('href').slice(1));
  if(number)link.textContent='Figure '+number;
});
// The two Markdown tables and the five generated tables share one
// independent table-number sequence, in article order.
document.querySelectorAll('.table-number').forEach((label,index)=>{
  label.textContent='Table '+(index+1)+'.';
});
const purchase=plan.purchaseOptimization;
if(purchase){
  const name=p=>[[p.dots200,'Dots 200'],[p.dots400,'Dots 400'],[p.curtain400,'Curtain 400']].filter(([n])=>n).map(([n,product])=>n+' × '+product).join(' + ')||'None';
  const optimum=purchase.best;
  const alternatives=purchaseTradeoffs(plan);
  const signed=(n,format)=> (n>0?'+':n<0?'−':'')+format(Math.abs(n));
  for(const option of alternatives.filter(o=>!o.route.curtain)){
    const status=option.conditional?'Conditional · curtain lead':!option.eligible?'Outer frame incomplete':option.dominated?'Dominated incumbent':'Non-dominated incumbent';
    row('purchase-results',[name(option.packageCounts),isk(option.cost),metres(option.covered),
      option.incrementalCost==null?'—':signed(option.incrementalCost,isk),
      option.incrementalCoverage==null?'—':signed(option.incrementalCoverage,metres),status]);
  }
  if(optimum)setText('purchase-recommendation',(purchase.optimal?'Minimum additional cost: ':'Best known feasible purchase: ')+name(optimum.package)+' at '+isk(optimum.package.cost)+'. '+(purchase.optimal?'This meets the outer-frame requirement, but does not necessarily maximise coverage.':'A cheaper configuration remains unresolved; optimality has not been established.'));
  const d200=alternatives.find(o=>o.key==='dots200'),d400=alternatives.find(o=>o.key==='dots400'),curtain=alternatives.find(o=>o.key==='curtain400');
  if(d200&&d400){
    const ceiling=plan.frameSegments.filter(e=>e.kind==='frame'||!e.label.includes('(opposite face)')).reduce((n,e)=>n+e.length,0);
    const gain=d400.effective-d200.effective;
    const maxText=d400.route.mode==='standard'&&Math.abs(d400.covered-ceiling)<.001?' The Dots 400 alternative reaches the '+metres(ceiling)+' m fixed-pane routing coverage ceiling.':'';
    setText('tradeoff-summary','Moving from a Dots 200 to a Dots 400 costs '+isk(d400.cost-d200.cost)+' more and '+(gain>=0?'adds ':'loses ')+metres(Math.abs(gain))+' m of coverage in the best routes found.'+maxText+

      ' Whether the extra expenditure is worthwhile depends on my preference for that visual effect and the extra coverage.');
  }
  setText('curtain-eligibility','The '+metres(plan.curtain.width)+' m Curtain spans the '+metres(purchase.curtain.projectedWidth)+' m projected G5 header. '+(purchase.curtain.shortage>0?'Its lead needs '+metres(purchase.curtain.shortage)+' m of extra reach; the no-extension purchase model therefore treats it as conditional.':'It meets the lead-reach condition.'));
}
if(new URLSearchParams(location.search).get('embed')==='true')document.body.classList.add('embed');
if(window.parent!==window){let height=0;new ResizeObserver(()=>{const n=Math.ceil(document.documentElement.scrollHeight);if(n!==height){height=n;window.parent.postMessage({type:'twinkly:resize',height:n},'*');}}).observe(document.documentElement);}
