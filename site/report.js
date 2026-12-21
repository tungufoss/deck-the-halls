'use strict';
const comparedScenarios=plan.scenarios;
const hardwareLetter=route=>{
  const c=installedPackageCounts(route);
  return ({'1:0':'A','2:0':'B','0:1':'C','0:2':'D'})[c.dots200+':'+c.dots400]??'';
};
const scenariosForReport=[
  ['', 'Original assumption', plan.assumption],
  ...comparedScenarios.map(item=>[hardwareLetter(item),scenarioName(item),item]).sort((a,b)=>a[0].localeCompare(b[0])),
  ['', 'Dots + Curtain', plan.hybrid]
];
const setText=(id,value)=>{
  const el=document.getElementById(id);
  document.querySelectorAll('[data-value="'+id+'"]').forEach(node=>node.textContent=value);
  if(!el)return;
  const s=windowNotation(value), pattern=/([Gs])([₀₁₂₃₄₅₆₇₈₉]+)([ᴸᴹᴿ]?)/g;
  el.replaceChildren();let last=0;
  for(const m of s.matchAll(pattern)){
    el.append(document.createTextNode(s.slice(last,m.index)));
    const base=document.createElement('i'),sub=document.createElement('sub');base.textContent=m[1];
    sub.textContent=[...m[2]].map(c=>'₀₁₂₃₄₅₆₇₈₉'.indexOf(c)).join('');el.append(base,sub);
    if(m[3]){const sup=document.createElement('sup');sup.textContent=({ᴸ:'L',ᴹ:'M',ᴿ:'R'})[m[3]];el.append(sup);}
    last=m.index+m[0].length;
  }
  el.append(document.createTextNode(s.slice(last)));
};
const metres=formatCoverage;
const socket=socketId;
const totalLED=(item,m)=>item.routes.reduce((sum,r)=>sum+r.length+r.spare,0)+m.curtainLED;
const actual=plan.scenarios.find(s=>scenarioKey(s)===String(plan.defaultSets));
setText('abstract-sets',installedPackageCounts(actual).dots400);
setText('owned-sets',plan.purchaseObjective.ownedDots400);
const provenance=plan.experimentProvenance;
if(provenance)setText('experiment-provenance','Validated archive run '+provenance.id+' · '+new Date(provenance.createdAt).toISOString().slice(0,10));
const priorities=plan.focalCoverage?.priorities;
if(priorities)setText('focal-priorities',plan.windows.map(w=>w.name+': '+(priorities[w.name]??0)).join(', '));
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
const parameterGeometry=window.geometryParameters;
const connections=connectionMembers(parameterGeometry);
const windowsByType={g8:parameterGeometry.windows.filter(w=>w.name.startsWith('G8')),g5:parameterGeometry.windows.filter(w=>w.name==='G5')};
for(const [type,windows] of Object.entries(windowsByType)){
  const values=fn=>[...new Set(windows.map(fn))].join(' / ');
  setText('j1-'+type+'-count',values(w=>placementMembers(parameterGeometry,w).counts[0]));
  setText('j3-'+type+'-count',values(w=>placementMembers(parameterGeometry,w).counts[2]));
  setText('j0-'+type+'-wrap-count',values(w=>connections.wraps.filter(e=>e.window===w.name).length));
}
const reflectionHost=document.getElementById('reflection-pairs');
if(reflectionHost){
  const w=parameterGeometry.windows.find(w=>w.name==='G8 left');
  if(w)for(const [axis,title] of [['vertical','Left–right reflection'],['horizontal','Top–bottom reflection']]){
    const heading=document.createElement('p');heading.textContent=title;reflectionHost.append(heading);
    const list=document.createElement('ul');
    const format=edges=>edges.map(([i,j])=>i+'–'+j).join(' + ');
    for(const group of reflectionPairs(parameterGeometry,w,axis)){
      const item=document.createElement('li');
      const partial=group.overlapMm<group.firstMm||group.overlapMm<group.secondMm;
      item.textContent=format(group.first)+' ↔ '+format(group.second)+(partial?' (partial overlap)':'');
      list.append(item);
    }
    reflectionHost.append(list);
  }
}
const socketPairs=connections.links.filter(e=>e.kind==='socket-link');
const pairHost=document.getElementById('socket-link-pairs');
if(pairHost){
  const slash=String.fromCharCode(92);
  const appendMath=tex=>{
    const span=document.createElement('span');
    span.className='math inline';
    span.textContent=slash+'('+tex+slash+')';
    pairHost.append(span);
  };
  const appendWindow=name=>{
    const m=/^G(\d+)(?: (left|middle|right))?$/.exec(name);
    if(!m){pairHost.append(name);return;}
    const side={left:'L',middle:'M',right:'R'}[m[2]];
    appendMath('G_{'+m[1]+'}'+(side?'^{'+side+'}':''));
  };
  pairHost.replaceChildren();
  socketPairs.forEach((e,i)=>{
    if(i)pairHost.append('; ');
    appendMath('s_{'+(e.socket+1)+'}');
    pairHost.append(' to ');
    e.windows.forEach((w,j)=>{if(j)pairHost.append(', ');appendWindow(w);});
  });
  const typesetPairs=()=>{
    const mj=window.MathJax;
    if(mj?.typesetPromise)Promise.resolve(mj.startup?.promise).then(()=>mj.typesetPromise([pairHost])).catch(()=>{});
  };
  if(window.MathJax?.typesetPromise)typesetPairs();
  else window.addEventListener('load',typesetPairs,{once:true});
}
const frameCount=targets.counts.reduce((a,b)=>a+b,0);
setText('j3-preferred-count',physicalGraph(plan).edges.filter(e=>isPreferredMullion(plan,e)).length);
setText('j0-wrap-count',connections.wraps.length);
setText('j0-window-link-count',connections.links.filter(e=>e.kind==='window-link').length);
setText('j0-socket-link-count',connections.links.filter(e=>e.kind==='socket-link').length);
setText('j0-count',connections.count);
setText('j-total-count',frameCount+connections.count);
setText('absolute-max',metres(targets.absolute)+' m');
setText('distance-big-m',metres(Math.max(plan.originalStrand.length,plan.branchLength)+1)+' m');
setText('outer-asymmetry-weight',plan.outerAsymmetryWeight??'—');
setText('post-projection',plan.postProjection*100);
setText('post-wrap',plan.postWidth*100);
setText('post-wrap-caption',plan.postWidth*100);
const sashCount=plan.opening?plan.windows.length:0;
setText('sash-count',sashCount);
const prices=plan.purchasePrices;
const isk=value=>formatISK(value)+' ISK';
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
  const outerDark=metres(m.requiredDark);
  setText('mixed-result','Would a Dots 200 suffice? The '+mixed.routes.length+'-strand plan covers '+metres(m.covered)+' m of frame, with '+outerDark+' m of the outer frame left dark and '+metres(m.dark)+' m dark across all lightable frame members. The '+productBundleLabel(installedPackageCounts(actual))+' installation covers '+metres(a.covered)+' m. The cost–coverage comparison below uses the best route found for each hardware configuration.');
}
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
function bindSymmetryFigure(root){
  const canvases=[...root.querySelectorAll('canvas[data-symmetry-example]')];
  if(!canvases.length)return;
  let hovered=false,focused=false;
  const draw=()=>canvases.forEach(canvas=>drawMap(canvas,null,{report:true,symmetryExample:canvas.dataset.symmetryExample,bulbRoutes:!(hovered||focused)}));
  const observer=new ResizeObserver(draw);canvases.forEach(c=>observer.observe(c));
  root.addEventListener('pointerenter',()=>{hovered=true;draw();});
  root.addEventListener('pointerleave',()=>{hovered=false;draw();});
  root.addEventListener('focusin',()=>{focused=true;draw();});
  root.addEventListener('focusout',e=>{if(!root.contains(e.relatedTarget)){focused=false;draw();}});
  draw();
}
document.querySelectorAll('figure').forEach(figure=>{if(figure.querySelector('canvas[data-symmetry-example]'))bindSymmetryFigure(figure);});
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
    if(id==='purchase-results' && i===5) cell.classList.add(value==='Non-dominated incumbent'?'status-good':String(value).startsWith('Conditional')?'status-neutral':'status-bad');
    if(id==='solve-results' && i===4) cell.classList.add(String(value).startsWith('0.00%')?'status-good':'status-neutral');
    tr.append(cell);});
  document.getElementById(id).append(tr);
}
const showSpare=comparedScenarios.some(item=>item.routes.some(r=>r.spare>0));
if(showSpare){
  const th=document.createElement('th');th.scope='col';th.textContent='Spare (m)';
  document.querySelector('#table-led thead tr')?.append(th);
}
for(const [letter,name,item] of scenariosForReport){
  const m=frameCoverage(plan,item);
  const priorityViolations=mullionPriorityViolations(plan,item,m);
  const figure=document.createElement('figure');figure.className='report-figure scenario-figure';figure.setAttribute('data-article-figure','');figure.id=item.originalAssumption?'original':item.curtain?'hybrid':scenarioKey(item);
  const title=document.createElement('strong');title.textContent=(letter?'('+letter+') ':'')+name;figure.append(title);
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
  row('led-allocation',[name,availableLEDCount(plan,item).toLocaleString('en'),...[totalLED(item,m),m.excess,m.offFrame,...(showSpare?[m.spare]:[])].map(metres)]);
  const b=item.benchmark;row('solve-results',[name,b.columns?.toLocaleString('en')??'Path search',b.rows??'—',b.seconds.toFixed(2)+' s',(b.finalGap>0&&b.finalGap<.01?'<0.01%':b.finalGap.toFixed(2)+'%')+' · '+b.status]);
}
// Number every article figure in document order, including dynamically
const purchase=plan.purchaseOptimization;
if(purchase){
  const optimum=purchase.best;
  const alternatives=purchaseTradeoffs(plan);
  const signed=(n,format)=> (n>0?'+':n<0?'−':'')+format(Math.abs(n));
  const configTable=document.getElementById('scenario-configurations');
  if(configTable)for(const option of alternatives.filter(o=>!o.route.curtain))
    row('scenario-configurations',[hardwareLetter(option.route)?'('+hardwareLetter(option.route)+')':'—',option.label,installedPackageCounts(option.route).dots200,installedPackageCounts(option.route).dots400]);
  for(const option of alternatives){
    row('purchase-results',[option.label,isk(option.cost),metres(option.covered),
      option.incrementalCost==null?'—':signed(option.incrementalCost,isk),
      option.incrementalCoverage==null?'—':signed(option.incrementalCoverage,metres),option.status]);
  }
  if(optimum)setText('purchase-recommendation',(purchase.optimal?'Minimum additional cost: ':'Best known feasible purchase: ')+productBundleLabel(optimum.package)+' at '+isk(optimum.package.cost)+'. '+(purchase.optimal?'This meets the outer-frame requirement, but does not necessarily maximise coverage.':'A cheaper configuration remains unresolved; optimality has not been established.'));
  const d200=alternatives.find(o=>o.key==='dots200'),d400=alternatives.find(o=>o.key==='dots400'),curtain=alternatives.find(o=>o.key==='curtain400');
  if(d200&&d400){
    const ceiling=plan.frameSegments.filter(e=>e.kind==='frame'||!e.label.includes('(opposite face)')).reduce((n,e)=>n+e.length,0);
    const gain=d400.covered-d200.covered;
    const maxText=d400.route.mode==='standard'&&Math.abs(d400.covered-ceiling)<.001?' The Dots 400 alternative reaches the '+metres(ceiling)+' m fixed-pane routing coverage ceiling.':'';
    setText('tradeoff-summary','Moving from a Dots 200 to a Dots 400 costs '+isk(d400.cost-d200.cost)+' more and '+(gain>=0?'adds ':'loses ')+metres(Math.abs(gain))+' m of coverage in the best routes found.'+maxText+

      ' Whether the extra expenditure is worthwhile depends on my preference for that visual effect and the extra coverage.');
  }
  setText('curtain-eligibility','The '+metres(plan.curtain.width)+' m Curtain spans the '+metres(purchase.curtain.projectedWidth)+' m projected G5 header. '+(purchase.curtain.shortage>0?'Its lead needs '+metres(purchase.curtain.shortage)+' m of extra reach; the no-extension purchase model therefore treats it as conditional.':'It meets the lead-reach condition.'));
}
if(new URLSearchParams(location.search).get('embed')==='true')document.body.classList.add('embed');
if(window.parent!==window){let height=0;new ResizeObserver(()=>{const n=Math.ceil(document.documentElement.scrollHeight);if(n!==height){height=n;window.parent.postMessage({type:'twinkly:resize',height:n},'*');}}).observe(document.documentElement);}


// Evaluate the saved two-Dots-400 route against the simple window-count criterion.
if (document.getElementById('base-window-total')) {
  const route=plan.scenarios.find(s=>{
    const c=installedPackageCounts(s);
    return c.dots400===2 && c.dots200===0 && !s.curtain;
  });
  if (route) {
    const edges=new Map();
    for (const segment of frameCoverage(plan,route).segments) {
      if (segment.set!==1) continue;
      const edge=edges.get(segment.edge)??{window:segment.window,total:0,lit:0};
      const length=Math.abs(segment.to.x-segment.from.x)+Math.abs(segment.to.y-segment.from.y);
      edge.total+=length;
      if (segment.count>0) edge.lit+=length;
      edges.set(segment.edge,edge);
    }
    let qualified=0;
    plan.windows.forEach((w,i)=>{
      const outer=[...edges.values()].filter(e=>e.window===w.name);
      const count=outer.filter(e=>3*e.lit>e.total).length;
      const complete=outer.length>0&&count===outer.length;
      if (complete) qualified++;
      const svg=document.getElementById('base-window-svg-'+i);
      if(svg && outer.length){
        const segments=frameCoverage(plan,route).segments.filter(v=>v.set===1 && v.window===w.name);
        const points=segments.flatMap(v=>[v.from,v.to]);
        const xs=points.map(v=>v.x),ys=points.map(v=>v.y);
        const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
        const scale=Math.min(96/(x1-x0),68/(y1-y0));
        const dx=(110-(x1-x0)*scale)/2,dy=(88-(y1-y0)*scale)/2;
        const ns='http://www.w3.org/2000/svg';
        svg.replaceChildren();
        for(const v of segments){
          const line=document.createElementNS(ns,'line');
          for(const [key,value] of Object.entries({
            x1:dx+(v.from.x-x0)*scale,y1:dy+(v.from.y-y0)*scale,
            x2:dx+(v.to.x-x0)*scale,y2:dy+(v.to.y-y0)*scale,
            stroke:v.count>0?'#168f82':'#a7adb5','stroke-width':4,'stroke-linecap':'round'
          }))line.setAttribute(key,String(value));
          svg.append(line);
        }
        svg.setAttribute('aria-label',w.name+': '+count+' of '+outer.length+' outer edges qualify');
      }
      setText('base-count-'+i,count+' / '+outer.length);
      setText('base-table-count-'+i,count+' / '+outer.length);
      setText('base-status-'+i,complete?'Yes':'No');
    });
    setText('base-window-total',qualified+' of '+plan.windows.length+' windows qualify');
  }
}

// Show scenario routes on the same measured drawing used in Figure 7.
(async () => {
  const host = document.getElementById('scenario-window-figures');
  if (!host && !document.getElementById('figure12-comparison')) return;
  const ns = 'http://www.w3.org/2000/svg';
  const graph = physicalGraph({...plan,socketHeight:window.geometryParameters?.socketHeight??0.05});
  const nodes = new Map(graph.vertices.map(v => [v.id, v]));
  const resultResponse=await fetch('data/figure11-results.json?v=2',{cache:'no-store'});
  if(!resultResponse.ok)throw Error('HiGHS comparison results unavailable');
  const results=await resultResponse.json();
  const response = await fetch('assets/geometry-priorities.svg?v=20261219socket');
  if (!response.ok) throw Error('Window drawing unavailable');
  const source = new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
  if (source.querySelector('parsererror')) throw Error('Invalid window drawing');
  const renderContext={plan,graph,nodes,source};
  const simpleHost=document.getElementById('simple-window-figures');
  const letters=['A','C','B','D','E'];
  const labels={A:'1 × Dots 200',C:'1 × Dots 400',B:'2 × Dots 200',D:'2 × Dots 400',E:'1 × Dots 400 + 1 × Dots 200'};
  if(simpleHost&&results.simple){
    const budget=document.getElementById('simple-budget');
    const seconds=results.simple.coverage.A?.budgetSeconds;
    if(budget && Number.isFinite(seconds)) budget.textContent=(seconds/60)+' minutes';
    const panels=[...simpleHost.querySelectorAll('.simple-panel')];
    const tabs=document.createElement('div');tabs.className='scenario-tabs';
    tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Simple inventory objectives');
    const buttons=['Max coverage','Target complete windows'].map((name,i)=>{
      const button=document.createElement('button');button.type='button';button.id='simple-tab-'+i;
      button.setAttribute('role','tab');button.setAttribute('aria-controls','simple-panel-'+i);button.textContent=name;
      button.addEventListener('click',()=>selectSimple(i));
      button.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();selectSimple(1-i);buttons[1-i].focus();
      }});tabs.append(button);return button;
    });
    function selectSimple(i){buttons.forEach((b,j)=>{b.setAttribute('aria-selected',String(i===j));b.tabIndex=i===j?0:-1;panels[j].hidden=i!==j;});}
    simpleHost.prepend(tabs);
    panels.forEach((panel,i)=>{
      const mode=['coverage','outer'][i],records=results.simple[mode];
      panel.id='simple-panel-'+i;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',buttons[i].id);
      const routes=new Map(letters.filter(k=>records[k]?.result).map(k=>[k,records[k].result]));
      panel.querySelector('.scenario-window-content').replaceChildren(renderRoutes(routes,mode,panel.querySelector('table'),letters,'simple-'+['a','b'][i],labels,records));
      const run=records.D?.run?.match(/^github-(\d+)-/);
      if(run){const link=document.createElement('a');link.href='https://github.com/tungufoss/deck-the-halls/actions/runs/'+run[1];link.textContent=' Public run record.';panel.querySelector('figcaption').append(link);}
    });
    for(const panel of panels){
      const wrapper=panel.querySelector('.report-table');
      const legend=document.createElement('div');legend.className='metric-legend';
      for(const [kind,label] of [['window','Window edges: fraction qualifying'],['windows','Windows: fraction qualifying'],['coverage','Coverage: fraction of outer frame'],['utilisation','Utilisation: fraction of LEDs']]){
        const key=document.createElement('span');key.className='metric-legend-key '+kind;
        key.textContent=label;const scale=document.createElement('i');scale.setAttribute('aria-hidden','true');
        key.append(' ',scale,' 0–100%');legend.append(key);
      }
      wrapper.after(legend);
    }
    selectSimple(0);
    const progress=document.getElementById('simple-checkpoints');
    if(progress&&results.simpleCheckpoints){
      const body=progress.querySelector('#simple-checkpoint-rows');
      const minutes=[5,10,15,30,45,60];
      for(const letter of letters)for(const mode of ['coverage','outer']){
        const checkpoints=results.simpleCheckpoints[mode]?.[letter];if(!checkpoints)continue;
        const row=document.createElement('tr');
        const name=document.createElement('th');name.scope='row';name.textContent=labels[letter];row.append(name);
        const objective=document.createElement('td');objective.textContent=mode==='coverage'?'Max coverage':'Complete windows';row.append(objective);
        for(const minute of minutes){
          const c=checkpoints[minute],cell=document.createElement('td');
          cell.textContent=c&&Number.isFinite(c.coverageM)?c.coverageM.toFixed(2)+' m · '+c.completeWindows+'/4':'—';
          if(c)cell.title=c.status+(Number.isFinite(c.gap)?' · gap '+c.gap.toFixed(2)+'%':'');
          row.append(cell);
        }
        body.append(row);
      }
      const final=results.simpleCheckpoints.coverage?.D?.[60];
      const note=progress.querySelector('#simple-checkpoint-summary');
      if(Number.isFinite(final?.foundSeconds)){
        const at30=results.simpleCheckpoints.coverage.D[30];
        const unchanged=Number.isFinite(at30?.objective)&&Number.isFinite(final.objective)&&Math.abs(at30.objective-final.objective)<1e-5;
        note.textContent='For 2 × Dots 400 under max coverage, the final reported objective was first observed at '+(final.foundSeconds/60).toFixed(1)+' minutes. '+(unchanged?'The objective did not improve between 30 and 60 minutes. ':'')+'The final status was '+final.status+'.';
      }
      progress.hidden=false;
    }
    const summary=document.getElementById('simple-interpretation');
    if(summary)summary.textContent='The first tab measures outer-frame length. The second allows lighting only on windows whose outer edges all qualify, then uses length to break ties. Time-limited runs may leave the best count unproven.';
  }
  if(host){
  const figure=document.getElementById('fig-scenario-windows');
  const table=document.getElementById('tbl-scenario-windows');
  const tableWrap=table.closest('.report-table');
  const extraFigure=figure.cloneNode(true),extraTable=tableWrap.cloneNode(true);
  extraFigure.id='fig-scenario-window-priority';
  figure.dataset.figureGroup='focused-windows';figure.dataset.figurePanel='a';
  extraFigure.dataset.figureGroup='focused-windows';extraFigure.dataset.figurePanel='b';
  extraTable.querySelectorAll('[id]').forEach(el=>el.id=el.id.replace('scenario-','scenario-outer-').replace('tbl-scenario-','tbl-scenario-outer-'));
  const details=document.createElement('details');details.className='focused-priority-details';
  const summary=document.createElement('summary');summary.textContent='Compare the complete-window target';
  details.append(summary,extraFigure,extraTable);host.append(details);
  for(const [mode,fig,tab,prefix] of [['coverage',figure,table,'scenario'],['outer',extraFigure,extraTable.querySelector('table'),'scenario-outer']]){
    const routes=new Map(['D','F','G'].filter(k=>results[mode][k]?.result).map(k=>[k,results[mode][k].result]));
    fig.querySelector('.scenario-window-content').replaceChildren(renderRoutes(routes,mode,tab,['D','F','G'],prefix,undefined,results[mode]));
  }
  if(typeof labelArticle==='function')labelArticle();
  const interpretation=document.getElementById('first-results-interpretation');
  if(interpretation){
    const records=['D','F','G'].map(k=>results.coverage[k]?.result);
    if(records.every(Boolean)){
      const metrics=records.map(r=>{
        const segments=frameCoverage(plan,r).segments.filter(s=>s.set===1);
        const length=s=>Math.abs(s.to.x-s.from.x)+Math.abs(s.to.y-s.from.y);
        const lit=segments.reduce((n,s)=>n+(s.count?length(s):0),0)/1000;
        const windows=plan.windows.filter(w=>{
          const edges=new Map();
          for(const s of segments.filter(s=>s.window===w.name)){
            const e=edges.get(s.edge)??[0,0];e[0]+=length(s);if(s.count)e[1]+=length(s);edges.set(s.edge,e);
          }
          return edges.size&&[...edges.values()].every(([total,lit])=>3*lit>total);
        }).length;
        return {lit,windows};
      });
      const limited=records[0].benchmark.status.startsWith('Time limit')?' The two-set search reached its time limit, so its best route remains unproven.':'';
      interpretation.textContent='In the max-coverage run, two Dots 400 sets lit '+metres(metrics[0].lit)+' m of outer frame and '+metrics[0].windows+' of '+plan.windows.length+' windows qualified. Three Dots 400 sets lit '+metres(metrics[1].lit)+' m. Adding a Dots 200 to the two sets gave '+metres(metrics[2].lit)+' m.'+limited;
    }
  }
  const runLink=document.getElementById('focused-run-link');
  const run=results.coverage.D?.run?.match(/^github-(\d+)-/);
  if(runLink&&run)runLink.href='https://github.com/tungufoss/deck-the-halls/actions/runs/'+run[1];
  }
  function renderRoutes(routes,mode,tableRoot,letters=['D','F','G'],prefix='scenario',labels={D:'2 × Dots 400',F:'3 × Dots 400',G:'2 × Dots 400 + 1 × Dots 200'},records=results[mode],context=renderContext){
  const {plan,graph,nodes,source,threshold=1/3}=context;
  const rows = document.createDocumentFragment();
  const span = (a,b) => a.x === b.x
    ? [true, Math.min(a.y,b.y), Math.max(a.y,b.y)]
    : [false, Math.min(a.x,b.x), Math.max(a.x,b.x)];
  for (const letter of letters) {
    const route = routes.get(letter);
    if (!route) {
      const missing=document.createElement('p');
      missing.textContent=letter+': '+(records[letter]?.status??'No result');
      rows.append(missing);
      tableRoot.querySelectorAll('[id^="'+prefix+'-coverage-'+letter+'-"], [id="'+prefix+'-total-'+letter+'"]').forEach(c=>c.textContent='—');
      continue;
    }
    const segments = frameCoverage(plan, route).segments;
    const svg = document.importNode(source.documentElement, true);
    if(prefix.startsWith('simple-'))svg.querySelectorAll('[data-tex^="s_"]').forEach(label=>label.remove());
    // The priority legend and strokes are replaced by the route's coverage.
    svg.querySelectorAll('line[data-class], [data-legend]').forEach(e => e.remove());
    const box = svg.viewBox.baseVal;
    svg.setAttribute('viewBox', [box.x,box.y,box.width,box.height-55].join(' '));
    svg.removeAttribute('id');
    svg.setAttribute('aria-label', 'Window lighting for scenario ' + letter);
    const original=[...source.querySelectorAll('line[data-class]')];
    const overlays=document.createElementNS(ns,'g');
    const byEdge=new Map(original.filter(l=>l.hasAttribute('data-edge'))
      .map(l=>[Number(l.getAttribute('data-edge')),l]));
    for(const line of original){
      if(line.getAttribute('data-class')==='J0')continue;
      const base=document.importNode(line,true);
      base.setAttribute('stroke','#a7adb5');
      base.removeAttribute('stroke-dasharray');
      overlays.append(base);
    }
    const xAnchors=[],yAnchors=[];
    for(const line of original)for(const end of ['1','2']){
      const id=Number(line.getAttribute(end==='1'?'data-from':'data-to'));
      const v=nodes.get(id),w=plan.windows.find(w=>w.name===v?.window);
      if(!v||!w)continue;
      const l=Math.round(w.x*1000),r=Math.round((w.x+w.width)*1000),b=Math.round(w.height*1000);
      xAnchors.push([v.x,Number(line.getAttribute('x'+end))-(v.x===l?9:v.x===r?-9:0)]);
      if(v.y===0||v.y===b)yAnchors.push([v.y,Number(line.getAttribute('y'+end))-(v.y===0?9:-9)]);
    }
    const fit=anchors=>{
      const [a,ay]=anchors[0],[b,by]=anchors.find(([x])=>x!==a);
      return v=>ay+(v-a)*(by-ay)/(b-a);
    };
    const X=fit(xAnchors),Y=fit(yAnchors);
    function path(points,color,dashed){
      if(points.length<2)return;
      const p=document.createElementNS(ns,'path');
      p.setAttribute('d',points.map((v,i)=>(i?'L':'M')+X(v.x)+' '+Y(v.y)).join(' '));
      p.setAttribute('fill','none');p.setAttribute('stroke',color);
      p.setAttribute('stroke-width',dashed?'1.3':'3.4');
      p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');
      if(dashed)p.setAttribute('stroke-dasharray','4 3');
      overlays.append(p);
    }
    const users=new Map();
    route.routes.forEach((strand,i)=>{
      for(const step of strand.steps){
        if(!users.has(step.edge))users.set(step.edge,new Set());
        users.get(step.edge).add(i);
      }
    });
    const routeStart=overlays.childNodes.length;
    // Split clear leads at shared portions so common controller cables are visible once.
    const leadSegments=[];
    route.routes.forEach((strand,index)=>{
      const controller=route.controllers[strand.owner],socketId=69+controller.source;
      if(strand.leadPoints && controller.powerLeadPoints){
        const points=[...controller.powerLeadPoints,...strand.leadPoints.slice(1)];
        for(let n=1;n<points.length;n++){
          const a=points[n-1],b=points[n];
          if(Math.hypot(b.x-a.x,b.y-a.y)<0.001)continue;
          // Project each lead leg onto the very same SVG edge as the LEDs.
          // Socket links have vertex IDs but no data-edge attribute.
          let projected=false;
          for(const [edgeIndex,edge] of graph.edges.entries()){
            const u=edge.from,v=edge.to,dx=v.x-u.x,dy=v.y-u.y,den=dx*dx+dy*dy;
            if(!den)continue;
            const parameter=p=>((p.x-u.x)*dx+(p.y-u.y)*dy)/den;
            const onEdge=(p,t)=>t>=-0.000001&&t<=1.000001&&
              Math.hypot(p.x-u.x-t*dx,p.y-u.y-t*dy)<0.1;
            const ta=parameter(a),tb=parameter(b);
            if(!onEdge(a,ta)||!onEdge(b,tb))continue;
            const line=byEdge.get(edgeIndex)??original.find(l=>
              (Number(l.getAttribute('data-from'))===edge.i&&Number(l.getAttribute('data-to'))===edge.j)||
              (Number(l.getAttribute('data-from'))===edge.j&&Number(l.getAttribute('data-to'))===edge.i));
            if(!line)continue;
            const forward=Number(line.getAttribute('data-from'))===edge.i;
            const x1=Number(line.getAttribute(forward?'x1':'x2')),y1=Number(line.getAttribute(forward?'y1':'y2'));
            const x2=Number(line.getAttribute(forward?'x2':'x1')),y2=Number(line.getAttribute(forward?'y2':'y1'));
            const at=t=>({x:x1+t*(x2-x1),y:y1+t*(y2-y1)});
            leadSegments.push({a:at(ta),b:at(tb),index});
            projected=true;break;
          }
          if(!projected)console.warn('Unmapped clear-lead leg',a,b);
        }
        return;
      }
      const first=strand.steps[0];if(!first)return;
      const target=graph.edges[first.edge];if(!target)return;
      const dist=new Map(),prev=new Map(),pending=new Set(nodes.keys());
      for(const link of original.filter(l=>Number(l.getAttribute("data-from"))===socketId)){
        const v=Number(link.getAttribute("data-to"));
        const edge=graph.edges.find(e=>e.i===socketId&&e.j===v);
        if(edge){dist.set(v,edge.length*1000);prev.set(v,{link});}
      }
      while(pending.size){
        let u=null,best=Infinity;
        for(const v of pending)if((dist.get(v)??Infinity)<best){u=v;best=dist.get(v);}
        if(u===null)break;pending.delete(u);
        graph.edges.forEach((e,i)=>{
          if(!byEdge.has(i)||e.i>=69||e.j>=69) return;
          const v=e.i===u?e.j:e.j===u?e.i:null;
          if(v===null||!pending.has(v))return;
          const d=best+e.length*1000;
          if(d<(dist.get(v)??Infinity)){dist.set(v,d);prev.set(v,{u,edge:i});}
        });
      }
      const da=Math.hypot(first.from.x-target.from.x,first.from.y-target.from.y);
      const db=Math.hypot(first.from.x-target.to.x,first.from.y-target.to.y);
      // Reach the partial start from the opposite endpoint of its edge.
      let v=Math.hypot(first.to.x-target.from.x,first.to.y-target.from.y)<0.001?target.j:target.i;
      if(!dist.has(v))return;
      const endpoint=v,steps=[];
      while(prev.has(v)&&!prev.get(v).link){const p=prev.get(v);steps.unshift({line:byEdge.get(p.edge),from:p.u});v=p.u;}
      const add=(line,from,fraction=1)=>{
        if(!line||fraction<=0)return;
        const reverse=Number(line.getAttribute("data-from"))!==from;
        const a={x:+line.getAttribute(reverse?"x2":"x1"),y:+line.getAttribute(reverse?"y2":"y1")};
        const b={x:+line.getAttribute(reverse?"x1":"x2"),y:+line.getAttribute(reverse?"y1":"y2")};
        const q={x:a.x+(b.x-a.x)*fraction,y:a.y+(b.y-a.y)*fraction};
        if(Math.hypot(q.x-a.x,q.y-a.y)>0.001)leadSegments.push({a,b:q,index});
      };
      add(prev.get(v)?.link,socketId);
      for(const step of steps)add(step.line,step.from);
      const length=Math.hypot(target.from.x-target.to.x,target.from.y-target.to.y)||1;
      add(byEdge.get(first.edge),endpoint,(endpoint===target.i?da:db)/length);
    });
    const cross=(a,b)=>a.x*b.y-a.y*b.x;
    const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y});
    const pieces=new Map();
    for(const segment of leadSegments){
      const {a,b,index}=segment,d=sub(b,a),den=d.x*d.x+d.y*d.y;
      const project=p=>((p.x-a.x)*d.x+(p.y-a.y)*d.y)/den;
      const cuts=[0,1];
      for(const other of leadSegments){
        if(Math.abs(cross(d,sub(other.a,a)))>0.001*Math.sqrt(den)||Math.abs(cross(d,sub(other.b,a)))>0.001*Math.sqrt(den))continue;
        for(const p of [other.a,other.b]){const t=project(p);if(t>0.000001&&t<0.999999)cuts.push(t);}
      }
      cuts.sort((x,y)=>x-y);
      for(let i=1;i<cuts.length;i++){
        if(cuts[i]-cuts[i-1]<0.000001)continue;
        const at=t=>({x:a.x+t*d.x,y:a.y+t*d.y}),p=at(cuts[i-1]),q=at(cuts[i]);
        const key=[p,q].map(v=>Math.round(v.x*1000)+","+Math.round(v.y*1000)).sort().join("|");
        if(!pieces.has(key))pieces.set(key,{p,q,owners:new Set()});
        pieces.get(key).owners.add(index);
      }
    }
    for(const {p,q,owners} of pieces.values()){
      const lead=document.createElementNS(ns,"path");
      lead.setAttribute("d","M"+p.x+" "+p.y+" L"+q.x+" "+q.y);
      const color=owners.size>1?"#555b65":colors[[...owners][0]%colors.length];
      for(const [key,value] of Object.entries({fill:"none",stroke:color,"stroke-width":1.3,"stroke-dasharray":"4 3","stroke-linecap":"round","data-clear-lead":"true"}))lead.setAttribute(key,value);
      overlays.append(lead);
    }
    route.routes.forEach((strand,index)=>{
      const color=colors[index%colors.length];
      for(const step of strand.steps){
        const line=byEdge.get(step.edge),edge=graph.edges[step.edge];
        if(edge && (edge.i>=69 || edge.j>=69))continue;
        if(!line||!edge){
          path([step.from,...step.via,step.to],color,false);
          continue;
        }
        const a=edge.from,b=edge.to,dx=b.x-a.x,dy=b.y-a.y,den=dx*dx+dy*dy;
        if(!den)continue;
        const t=p=>((p.x-a.x)*dx+(p.y-a.y)*dy)/den;
        const forward=Number(line.getAttribute('data-from'))===edge.i;
        const x1=Number(line.getAttribute(forward?'x1':'x2')),y1=Number(line.getAttribute(forward?'y1':'y2'));
        const x2=Number(line.getAttribute(forward?'x2':'x1')),y2=Number(line.getAttribute(forward?'y2':'y1'));
        const dx2=x2-x1,dy2=y2-y1,len=Math.hypot(dx2,dy2)||1;
        const owners=[...users.get(step.edge)].sort((a,b)=>a-b);
        const shift=(owners.indexOf(index)-(owners.length-1)/2)*1.8;
        const ox=-dy2/len*shift,oy=dx2/len*shift;
        const p=document.createElementNS(ns,'line');
        const start=t(step.from),end=t(step.to);
        for(const [k,v] of Object.entries({
          x1:x1+dx2*start+ox,y1:y1+dy2*start+oy,
          x2:x1+dx2*end+ox,y2:y1+dy2*end+oy,
          stroke:color,'stroke-width':3.4,'stroke-linecap':'round'
        }))p.setAttribute(k,v);
        overlays.append(p);
      }
    });
    // Keep the shared geometry visible while switching between bulbs and strand paths.
    const strandLayer=document.createElementNS(ns,'g'),bulbLayer=document.createElementNS(ns,'g');
    strandLayer.setAttribute('class','scenario-strands');bulbLayer.setAttribute('class','scenario-bulbs');
    const palette=['#e63d38','#f39a24','#46a34c','#2689d3','#a345b2'];
    let bulbIndex=0;
    for(const element of [...overlays.childNodes].slice(routeStart)){
      strandLayer.append(element);
      if(element.hasAttribute('data-clear-lead')){
        const lead=element.cloneNode(true);lead.setAttribute('stroke','#9297a0');lead.removeAttribute('stroke-dasharray');bulbLayer.append(lead);continue;
      }
      if(element.localName!=='line')continue;
      const wire=element.cloneNode(true);wire.setAttribute('stroke','#9297a0');wire.setAttribute('stroke-width','1.3');bulbLayer.append(wire);
      const x1=+element.getAttribute('x1'),y1=+element.getAttribute('y1'),x2=+element.getAttribute('x2'),y2=+element.getAttribute('y2');
      const count=Math.max(1,Math.floor(Math.hypot(x2-x1,y2-y1)/7));
      for(let j=0;j<count;j++){
        const t=(j+.5)/count,bulb=document.createElementNS(ns,'circle');
        for(const [key,value] of Object.entries({cx:x1+(x2-x1)*t,cy:y1+(y2-y1)*t,r:2.2,fill:palette[bulbIndex++%palette.length]}))bulb.setAttribute(key,value);
        bulbLayer.append(bulb);
      }
    }
    overlays.append(bulbLayer,strandLayer);svg.append(overlays);

    const row=document.createElement('div');
    row.className='scenario-window-row';
    const heading=document.createElement('div');heading.className='scenario-window-heading';
    const label=document.createElement('strong');
    label.textContent=labels[letter];
    const bench=route.benchmark;
    const timing=document.createElement('small');
    const status=bench.status.startsWith('Optimal')?'Optimal':bench.status.startsWith('Time limit')?'Time out':bench.status;
    timing.textContent='HiGHS · '+(bench.warmupSeconds+bench.seconds).toFixed(2)+' s · '+status;
    const zoom=document.createElement('button');zoom.type='button';zoom.className='zoomable-figure report-figure-zoom';zoom.setAttribute('aria-label','Enlarge '+label.textContent+' window treatment');
    const visual=document.createElement('span');visual.className='zoomable-content';visual.append(svg);zoom.append(visual);zoom.dataset.zoomCaption=label.textContent+' window treatment';heading.append(label,timing);row.append(heading,zoom);
    rows.append(row);
    let qualified=0;
    plan.windows.forEach((w,i)=>{
      const edges=new Map();
      for (const seg of segments.filter(s=>s.set===1&&s.window===w.name)) {
        const length=Math.abs(seg.to.x-seg.from.x)+Math.abs(seg.to.y-seg.from.y);
        const edge=edges.get(seg.edge)??{total:0,lit:0};
        edge.total+=length; if(seg.count)edge.lit+=length;
        edges.set(seg.edge,edge);
      }
      const n=[...edges.values()].filter(e=>e.lit>threshold*e.total).length;
      const yes=edges.size>0&&n===edges.size;
      if(yes)qualified++;
      const cell=tableRoot.querySelector('[id="'+prefix+'-coverage-'+letter+'-'+i+'"]');
      if(cell){
          cell.classList.add(prefix.startsWith('simple-')?'window-metric':'inventory-coverage');
          cell.style.setProperty("--coverage-share",edges.size?n/edges.size:0);
        const status=document.createElement('strong');
        status.className=yes?'coverage-yes':'coverage-no';
        status.textContent=yes?'Yes':'No';
        if(prefix.startsWith('simple-'))cell.textContent=String(n);
        else cell.replaceChildren(document.createTextNode(n+' / '+edges.size+' · '),status);
      }
    });
    const coverageMetres=tableRoot.querySelector('[id="'+prefix+'-coverage-m-'+letter+'"]');
    const coveredMetres=segments.filter(s=>s.set===1&&s.count>0)
      .reduce((sum,s)=>sum+Math.abs(s.to.x-s.from.x)+Math.abs(s.to.y-s.from.y),0)/1000;
    if(coverageMetres)coverageMetres.textContent=coveredMetres.toFixed(2);
    const total=tableRoot.querySelector('[id="'+prefix+'-total-'+letter+'"]');
    if(total)total.textContent=qualified+' / '+plan.windows.length;
    const utilisation=tableRoot.querySelector('[id="'+prefix+'-utilisation-'+letter+'"]');
    if(utilisation&&route.totalLightLength>0)utilisation.textContent=(100*coveredMetres/route.totalLightLength).toFixed(1);
    if(prefix.startsWith('simple-')){
      const totalOuter=segments.filter(s=>s.set===1).reduce((n,s)=>n+Math.abs(s.to.x-s.from.x)+Math.abs(s.to.y-s.from.y),0)/1000;
      const shade=(cell,share,kind='window-metric')=>{if(!cell)return;cell.classList.add(kind);cell.style.setProperty('--coverage-share',Math.max(0,Math.min(1,share)));};
      const row=coverageMetres?.closest('tr');
      shade(total,qualified/plan.windows.length,'windows-metric');
      shade(coverageMetres,totalOuter?coveredMetres/totalOuter:0,'coverage-metric');
      shade(utilisation,route.totalLightLength?coveredMetres/route.totalLightLength:0,'utilisation-metric');
    }
  }
  return rows;
  }

  const priorityHost=document.getElementById('figure12-comparison');
  if(priorityHost){
    try{
      const [geometryResponse,dataResponse]=await Promise.all([
        fetch('data/figure12-geometry.json'),fetch('data/figure12-results.json',{cache:'no-store'})
      ]);
      if(!geometryResponse.ok||!dataResponse.ok)throw Error('Figure 12 archive unavailable');
      const geometry=await geometryResponse.json(),data=await dataResponse.json();
      const nextSource=source.cloneNode(true);
      const newNodes=new Map(geometry.graph.vertices.map(v=>[v.id,v]));
      const sockets=[...nextSource.querySelectorAll('line[data-from]')].filter(l=>Number(l.getAttribute('data-from'))>=69);
      const first=sockets.find(l=>l.getAttribute('data-from')==='69');
      const last=sockets.find(l=>l.getAttribute('data-from')==='71');
      const scale=(+last.getAttribute('x1')-+first.getAttribute('x1'))/((plan.outlets[2].x-plan.outlets[0].x)*1000);
      for(let i=0;i<3;i++){
        const links=sockets.filter(l=>+l.getAttribute('data-from')===69+i);
        const x=+links[0].getAttribute('x1'),y=+links[0].getAttribute('y1');
        const v=newNodes.get(69+i),dx=(v.x-plan.outlets[i].x*1000)*scale,dy=(v.y-plan.floorY*1000)*scale;
        const circle=[...nextSource.querySelectorAll('circle')].find(c=>Math.abs(+c.getAttribute('cx')-x)<.01&&Math.abs(+c.getAttribute('cy')-y)<.01);
        for(const link of links){link.setAttribute('x1',x+dx);link.setAttribute('y1',y+dy);}
        if(circle){circle.setAttribute('cx',x+dx);circle.setAttribute('cy',y+dy);}
        const label=nextSource.querySelector('[data-tex="s_'+(i+1)+'"]');
        if(label)label.setAttribute('transform','translate('+dx+' '+dy+')');
      }
      const context={plan:geometry.plan,graph:geometry.graph,nodes:newNodes,source:nextSource,threshold:1/5};
      const tabs=document.createElement('div');tabs.className='scenario-tabs';tabs.setAttribute('role','tablist');
      tabs.setAttribute('aria-label','Figure 12 lighting objectives');
      const panels=[];
      const buttons=[['coverage','Max outer coverage'],['priorities','Lighting priorities']].map(([mode,label],i)=>{
        const button=document.createElement('button');button.type='button';button.id='figure12-tab-'+i;
        button.textContent=label;button.setAttribute('role','tab');button.setAttribute('aria-controls','figure12-panel-'+i);
        const panel=document.createElement('div');panel.id='figure12-panel-'+i;panel.setAttribute('role','tabpanel');
        panel.setAttribute('aria-labelledby',button.id);panels.push(panel);
        button.addEventListener('click',()=>select(i));tabs.append(button);
        const records=data[mode]??{};
        const routes=new Map(['D','F','G'].filter(k=>records[k]?.result).map(k=>[k,records[k].result]));
        panel.append(renderRoutes(routes,mode,document.createElement('div'),['D','F','G'],'priority12',
          {D:'2 × Dots 400',F:'3 × Dots 400',G:'2 × Dots 400 + 1 × Dots 200'},records,context));
        return button;
      });
      function select(i){panels.forEach((p,j)=>p.hidden=j!==i);buttons.forEach((b,j)=>{b.setAttribute('aria-selected',String(j===i));b.tabIndex=j===i?0:-1;});}
      tabs.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();const i=buttons.indexOf(document.activeElement),j=(i+1)%2;select(j);buttons[j].focus();
      }});
      priorityHost.replaceChildren(tabs,...panels);select(0);
      const interpretation=document.getElementById('figure12-interpretation');
      const metric=(mode,scenario,group)=>((data[mode]?.[scenario]?.result?.benchmark?.coverageMetrics?.[group]?.actualMm??0)/1000).toFixed(2);
      if(interpretation)interpretation.textContent='For two Dots 400, the outer-only route lights '+metric('coverage','D','J1')+' m of outer frame. With priorities, it lights '+metric('priorities','D','J1')+' m of outer frame and '+metric('priorities','D','J3preferred')+' m of preferred internal edges. All three priority searches reached their time limits, so these arrangements remain unproven.';
      const provenance=document.getElementById('figure12-provenance');
      if(provenance){provenance.replaceChildren();
        for(const [mode,label] of [['coverage','Outer coverage run'],['priorities','Lighting priorities run']]){
          const id=data[mode]?.D?.run?.match(/^github-(\d+)-/);
          if(id){const link=document.createElement('a');link.href='https://github.com/tungufoss/deck-the-halls/actions/runs/'+id[1];link.textContent=label;provenance.append(link,' · ');}
        }
        const retry=data.priorities?.F?.run;
        if(retry && retry!==data.priorities?.D?.run){
          const link=document.createElement('a');link.href='https://github.com/tungufoss/deck-the-halls/actions/runs/'+retry.match(/^github-(\d+)-/)[1];link.textContent='Three-set warm-start retry';provenance.append(link,' · ');
        }
        provenance.append('Time-limited routes are the best found in each search.');
      }
    }catch(error){priorityHost.textContent='The Figure 12 results could not be loaded.';console.error(error);}
  }
})().catch(error=>{
  const host=document.getElementById('scenario-window-figures');
  if(host)host.textContent='The window drawings could not be loaded.';
  console.error(error);
});


// Hover or focus the comparison to distinguish individual strands.
const comparison=document.querySelector('.route-comparison');
if(comparison){
  const maps=[
    ['comparison-assumed',plan.assumption],
    ['comparison-split',plan.scenarios.find(s=>{
      const c=installedPackageCounts(s);
      return c.dots200===0&&c.dots400===2&&!s.curtain;
    })]
  ].map(([id,route])=>[document.getElementById(id),route]).filter(([c,r])=>c&&r);
  let hovered=false,focused=false;
  const draw=()=>maps.forEach(([canvas,route])=>{
    if(canvas.clientWidth)drawMap(canvas,route,{report:true,showRouteArrows:hovered||focused,bulbRoutes:!(hovered||focused),routeOpacity:.5});
  });
  maps.forEach(([canvas])=>new ResizeObserver(draw).observe(canvas));
  comparison.addEventListener('pointerenter',()=>{hovered=true;draw();});
  comparison.addEventListener('pointerleave',()=>{hovered=false;draw();});
  comparison.addEventListener('focusin',()=>{focused=true;draw();});
  comparison.addEventListener('focusout',e=>{if(!comparison.contains(e.relatedTarget)){focused=false;draw();}});
  comparison.addEventListener('toggle',draw);
  draw();
}
