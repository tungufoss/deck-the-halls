// Shared frame geometry and coverage accounting for the report and guide.
// All coordinates are integer millimetres; count the union of lit intervals,
// not the sum of strand lengths. Leads and tucked crossings never contribute.
(function (root) {
  const key = (a,b) => {
    const x = a.x === b.x;
    return [x ? 'v' : 'h', x ? a.x : a.y].join(':');
  };
  const span = (a,b) => a.x === b.x ? [Math.min(a.y,b.y),Math.max(a.y,b.y)] : [Math.min(a.x,b.x),Math.max(a.x,b.x)];
  function coverage(plan, scenario) {
    const intervals = new Map();
    for (const route of scenario?.routes ?? []) for (const step of route.steps) {
      if (step.tucked || step.connection) continue;
      const points = [step.from,...step.via,step.to];
      for (let i=1;i<points.length;i++) {
        const a=points[i-1], b=points[i];
        if (a.x === b.x && a.y === b.y) continue;
        const k=key(a,b);
        if (!intervals.has(k)) intervals.set(k,[]);
        intervals.get(k).push(span(a,b));
      }
    }
    let dark=0,single=0,multiple=0,excess=0,congestion=0,triple=0,maximum=0;
    const segments=[];
    for(const segment of plan.frameSegments) {
      const {from,to}=segment, vertical=from.x===to.x;
      const [lo,hi]=span(from,to);
      const ranges=(intervals.get(key(from,to))??[]).filter(([a,b])=>a<hi&&b>lo);
      const cuts=[...new Set([lo,hi,...ranges.flatMap(([a,b])=>[Math.max(lo,a),Math.min(hi,b)])])].sort((a,b)=>a-b);
      maximum+=hi-lo;
      for(let i=1;i<cuts.length;i++) {
        const a=cuts[i-1],b=cuts[i],n=ranges.filter(([l,r])=>l<=a&&r>=b).length,d=b-a;
        if(!n)dark+=d; else if(n===1)single+=d; else {multiple+=d;excess+=(n-1)*d;if(n>=3){triple+=d;congestion+=(n-2)*d;}}
        segments.push({...segment,from:vertical?{x:from.x,y:a}:{x:a,y:from.y},to:vertical?{x:from.x,y:b}:{x:b,y:from.y},count:n});
      }
    }
    const deployed=(scenario?.routes??[]).reduce((sum,r)=>sum+r.length,0);
    const curtainLED=scenario?.curtain ? plan.curtain.drops*(plan.curtain.ledsPerDrop-1)*plan.curtain.ledSpacing : 0;
    const requiredDark=segments.filter(s=>s.kind==='frame'&&!s.count&&!(scenario?.curtain?.fullTop&&s.window===plan.curtain.window)).reduce((sum,s)=>sum+(Math.abs(s.to.x-s.from.x)+Math.abs(s.to.y-s.from.y))/1000,0);
    return {requiredDark,maximum:maximum/1000,dark:dark/1000,single:single/1000,multiple:multiple/1000,
      covered:(single+multiple)/1000,excess:excess/1000,congestion:congestion/1000,triple:triple/1000,
      offFrame:Math.max(0,deployed-(single+multiple+excess)/1000),
      spare:(scenario?.routes??[]).reduce((sum,r)=>sum+r.spare,0),curtainLED,segments};
  }
  // Summarise the same disjoint physical intervals by window group.
  function coverageByGroup(plan, measured) {
    const g5=plan.curtain.window;
    return [['All windows',()=>true],['G8 windows',e=>e.window!==g5],['G5',e=>e.window===g5]].map(([name,include])=>{
      const totals={name,maximum:0,covered:0,multiple:0,dark:0};
      for(const e of measured.segments.filter(include)){
        const length=(Math.abs(e.to.x-e.from.x)+Math.abs(e.to.y-e.from.y))/1000;
        totals.maximum+=length;
        if(e.count)totals.covered+=length;else totals.dark+=length;
        if(e.count>1)totals.multiple+=length;
      }
      return {...totals,percent:totals.maximum?100*totals.covered/totals.maximum:0};
    });
  }
  function availableLEDCount(plan, scenario) {
    return Math.round(scenario.routes.reduce((n,r)=>n+r.length+r.spare,0)/plan.dotsSpecs.ledSpacing)
      +(scenario.curtain?plan.curtain.drops*plan.curtain.ledsPerDrop:0);
  }
  // Product names and counts shared by the purchase tables, chart and guide.
  const products = {dots200:'Dots 200', dots400:'Dots 400', curtain400:'Curtain 400'};
  function productBundleLabel(counts, empty='Existing lights') {
    return Object.entries(products).filter(([id])=>counts[id]>0)
      .map(([id,name])=>counts[id]+' × '+name).join(' + ')||empty;
  }
  function installedPackageCounts(route) {
    const branches=route.branches??Array(route.sets).fill(2);
    return {dots200:branches.filter(n=>n===1).length,
      dots400:branches.filter(n=>n===2).length, curtain400:Number(Boolean(route.curtain))};
  }
  const formatCoverage = value => Number(value.toFixed(3)).toLocaleString('en',{minimumFractionDigits:2,maximumFractionDigits:3});
  const formatISK = value => Math.round(value).toLocaleString('en-US');
  // Use the SAME physical frame-length metric for selection within each hardware
  // bundle, plotted points, dominance, table values and incremental coverage.
  // A Curtain may satisfy the outer-frame requirement without physically
  // lighting that frame. Its frame-equivalent credit is separate; never add it
  // to a physical metre or use it to compare dissimilar lighting effects.
  function purchaseTradeoffs(plan) {
    const prices=plan.purchasePrices, owned=plan.purchaseObjective.ownedDots400;
    const candidates=[...plan.scenarios,plan.hybrid,...(plan.coverageAlternatives??[])].filter(Boolean);
    if(plan.purchaseOptimization?.best?.route)candidates.push(plan.purchaseOptimization.best.route);
    const best=new Map();
    for(const route of candidates) {
      const installed=installedPackageCounts(route);
      const packageCounts={...installed,dots400:installed.dots400-owned};
      if(Object.values(packageCounts).some(n=>n<0))continue;
      const kinds=Object.keys(products).filter(id=>packageCounts[id]>0);
      const key=kinds.length===0?'none':kinds.length===1
        ? (packageCounts.dots200===2?'two-200':kinds[0])
        : kinds.map(id=>id+':'+packageCounts[id]).join('+');
      // Group by the complete combination, not merely the first product.
      const bundleKey=Object.keys(products).map(id=>packageCounts[id]).join(':');
      const label=productBundleLabel(packageCounts);
      const family=kinds.length>1?'Mixed products':kinds.length?products[kinds[0]]:'Existing lights';
      const symbol=kinds.length>1?'square':'circle';
      const cost=Object.entries(packageCounts).reduce((total,[k,n])=>total+n*prices[k].isk,0);
      const m=coverage(plan,route);
      const credit=route.curtain?.fullTop?m.segments.filter(e=>e.kind==='frame'&&e.window===plan.curtain.window)
        .reduce((n,e)=>n+Math.abs(e.to.x-e.from.x)+Math.abs(e.to.y-e.from.y),0)/1000:0;
      const conditional=Boolean(route.curtain&&(!route.curtain.fullTop||
        (route.curtain.shortage>.001&&!plan.purchaseObjective.allowCurtainExtension)));
      const eligible=!conditional&&m.requiredDark<=.001;
      // Retain legacy effective for consumers explicitly reporting equivalent
      // coverage; it is NOT the physical-frame trade-off metric.
      const row={key,bundleKey,packageCounts,label,family,symbol,cost,covered:m.covered,credit,effective:m.covered+credit,requiredDark:m.requiredDark,conditional,eligible,route};
      const prior=best.get(bundleKey);
      if(!prior||eligible&&!prior.eligible||eligible===prior.eligible&&(m.covered>prior.covered+1e-6||Math.abs(m.covered-prior.covered)<=1e-6&&(m.excess+m.congestion)<(coverage(plan,prior.route).excess+coverage(plan,prior.route).congestion)))best.set(bundleKey,row);
    }
    const rows=[...best.values()].sort((a,b)=>a.cost-b.cost||b.covered-a.covered||a.bundleKey.localeCompare(b.bundleKey));
    for(const row of rows) {
      row.dominated=row.eligible&&rows.some(other=>other.eligible&&other.cost<=row.cost&&other.covered>=row.covered-1e-6&&
        (other.cost<row.cost||other.covered>row.covered+1e-6));
      row.status=row.conditional?(row.route.curtain.fullTop?'Conditional · Curtain lead':'Conditional · Curtain width'):!row.eligible?'Outer frame incomplete':row.dominated?'Dominated incumbent':'Non-dominated incumbent';
      // If multiple eligible options share the next-cheaper price, compare
      // against the one with the most physical coverage at that price.
      const cheaper=rows.filter(other=>other.eligible&&other.cost<row.cost);
      const reference=cheaper.sort((a,b)=>b.cost-a.cost||b.covered-a.covered)[0];
      if(reference){row.incrementalCost=row.cost-reference.cost;row.incrementalCoverage=row.covered-reference.covered;}
    }
    return rows;
  }
  // Length of reflected outer-frame pairs whose lighting states differ,
  // counted just once per pair, including partial graph intervals.
  function outerAsymmetry(plan,scenario,measured=coverage(plan,scenario)){
    let mm=0;
    const overlap=(a,b,c,d)=>Math.max(0,Math.min(b,d)-Math.max(a,c));
    for(const window of plan.windows){
      const segments=measured.segments.filter(e=>e.window===window.name&&e.kind==='frame');
      const axis=Math.round(1000*(2*window.x+window.width));
      for(let i=0;i<segments.length;i++)for(let j=i+1;j<segments.length;j++){
        const a=segments[i],b=segments[j];
        if(Boolean(a.count)===Boolean(b.count))continue;
        if(a.label===b.label&&a.label.endsWith(' rail')) {
          const [al,ah]=span(a.from,a.to),[bl,bh]=span(b.from,b.to);
          mm+=overlap(axis-ah,axis-al,bl,bh);
        } else if(a.label.endsWith(' jamb')&&b.label.endsWith(' jamb')&&a.label!==b.label){
          const [al,ah]=span(a.from,a.to),[bl,bh]=span(b.from,b.to);
          mm+=overlap(al,ah,bl,bh);
        }
      }
    }
    return mm/1000;
  }
  // The physical placement categories are independent of the routing graph's
  // extra stopping points. A sash-facing mullion has an upper and a lower
  // fixed edge, and the two horizontal fixed rails face away from the sash.
  function placementMembers(plan,w){
    const local=physicalGraph(plan).edges.filter(e=>e.window===w.name);
    const outer=local.filter(e=>e.set===1),fixed=local.filter(e=>e.set===3),moving=local.filter(e=>e.set===2);
    return {outer,fixed,movingLength:moving.reduce((n,e)=>n+e.length,0),counts:[outer.length,moving.length,fixed.length]};
  }
  // J0 represents physical connections, not frame-lighting targets.
  // Socket links join each socket to its immediately adjacent window(s).
  function connectionMembers(plan){
    const wraps=plan.windows.flatMap(w=>{
      const l=w.x*1000,r=(w.x+w.width)*1000,b=w.height*1000;
      const half=(w.postWidth??plan.postWidth)*500;
      const posts=w.post!=null?[w.post]:w.optionalPosts??[];
      const local=posts.flatMap(p=>[0,b].map(y=>({
        window:w.name,kind:'mullion-wrap',from:{x:l+p*1000-half,y},
        to:{x:l+p*1000+half,y},length:2*half/1000
      })));
      if(plan.opening){
        const opening=plan.opening,right=(w.openingSide??opening.side)==='right';
        const left=right?r-opening.width*1000:l;
        const edge=right?r:l+opening.width*1000;
        const spans=plan.verticalRun?.spans;
        const measured=spans?.length===3&&Math.abs(w.height-plan.verticalRun.straight)<1e-9;
        const gap=measured?(w.height-spans.reduce((a,v)=>a+v,0))*1000/2:2*half;
        const upper=measured?spans[0]*1000:opening.top*1000-half;
        const lower=measured?(w.height-spans[2])*1000-gap:(opening.top+opening.height)*1000-half;
        for(const y of [upper,lower])for(const x of [left,edge])
          local.push({window:w.name,kind:'sash-rail-wrap',from:{x,y},to:{x,y:y+gap},direction:x===left?-1:1,length:2*half/1000});
      }
      return local;
    });
    const y=plan.floorY*1000, windows=[...plan.windows].sort((a,b)=>a.x-b.x);
    const at=x=>({x:x*1000,y});
    const links=windows.slice(1).map((w,i)=>({
      kind:'window-link',windows:[windows[i].name,w.name],
      from:at(windows[i].x+windows[i].width),to:at(w.x)
    }));
    for(const [i,socket] of plan.outlets.entries()){
      const left=windows.filter(w=>w.x+w.width<=socket.x).at(-1);
      const right=windows.find(w=>w.x>=socket.x);
      for(const w of [left,right].filter(Boolean))links.push({
        kind:'socket-link',socket:i,windows:[w.name],from:{x:socket.x*1000,y:y-(plan.socketHeight??0)*1000},
        to:at(w===left?w.x+w.width:w.x)
      });
    }
    return {wraps,links,count:wraps.length+links.length};
  }
  // Physical graph: no arbitrary candidate-route stopping points. Each
  // rail has two faces, each with a vertex at both ends.
  function physicalGraph(plan){
    const vertices=[],edges=[],byPoint=new Map();
    const point=(x,y)=>({x:Math.round(x),y:Math.round(y)});
    function vertex(p,window){
      const key=p.x+','+p.y;
      if(!byPoint.has(key)){
        const v={...p,id:vertices.length+1,window};
        vertices.push(v);byPoint.set(key,v);
      }
      return byPoint.get(key);
    }
    function add(a,b,set,window,kind,length){
      const from=vertex(a,window),to=vertex(b,window);
      edges.push({i:from.id,j:to.id,from,to,set,window,kind,
        length:length??(Math.abs(a.x-b.x)+Math.abs(a.y-b.y))/1000});
    }
    for(const w of plan.windows){
      const l=Math.round(w.x*1000),r=Math.round((w.x+w.width)*1000),b=Math.round(w.height*1000);
      const half=(w.postWidth??plan.postWidth)*500;
      const posts=w.post!=null?[w.post]:w.optionalPosts??[];
      const xs=[l,...posts.flatMap(p=>[l+p*1000-half,l+p*1000+half]),r].map(Math.round);
      const right=(w.openingSide??plan.opening?.side)==='right';
      const sashX=right?xs.at(-2):xs[1],outerX=right?r:l;
      const opening=plan.opening;
      const spans=plan.verticalRun?.spans;
      const measured=opening&&spans?.length===3&&Math.abs(w.height-plan.verticalRun.straight)<1e-9;
      const gap=measured?(b-spans.reduce((a,v)=>a+v,0)*1000)/2:2*half;
      const u=measured?spans[0]*1000:opening?opening.top*1000-half:0;
      const v=measured?b-spans[2]*1000-gap:opening?(opening.top+opening.height)*1000-half:0;
      const ys=[0,u,u+gap,v,v+gap,b].map(Math.round);
      // Number columns from left to right, top to bottom.
      for(const x of xs)for(const y of opening&&(x===outerX||x===sashX)?ys:[0,b])
        vertex(point(x,y),w.name);
      for(const y of [0,b])for(let i=1;i<xs.length;i++)
        add(point(xs[i-1],y),point(xs[i],y),i%2===0?0:1,w.name,i%2===0?'mullion-wrap':'outer rail',
          i%2===0?2*half/1000:undefined);
      for(const x of xs){
        const outer=x===l||x===r;
        if(opening&&(x===outerX||x===sashX)){
          for(let i=1;i<ys.length;i++){
            const wrap=i===2||i===4;
            const set=wrap?0:outer?1:i===3?2:3;
            add(point(x,ys[i-1]),point(x,ys[i]),set,w.name,wrap?'sash-rail-wrap':outer?'outer jamb':'mullion face',
              wrap?2*half/1000:undefined);
          }
        }else add(point(x,0),point(x,b),outer?1:3,w.name,outer?'outer jamb':'mullion face');
      }
      if(opening)for(const [i,y] of ys.slice(1,-1).entries())
        add(point(outerX,y),point(sashX,y),i===0||i===3?3:2,w.name,'horizontal sash rail');
    }
    // Socket and inter-window links use the same measured configuration.
    for(const e of connectionMembers(plan).links){
      const a=point(e.from.x,e.from.y),b=point(e.to.x,e.to.y);
      add(a,b,0,'',e.kind);
    }
    return {vertices,edges};
  }
  // Reflect physical frame edges about a window centre line. A component
  // can contain several edges on either side when a rail splits a jamb.
  function reflectionPairs(plan,window,axis='vertical'){
    if(!['vertical','horizontal'].includes(axis))throw Error('Unknown reflection axis');
    const centre=axis==='vertical'?(window.x+window.width/2)*1000:window.height*500;
    const edges=physicalGraph(plan).edges.filter(e=>e.window===window.name&&e.set!==0);
    const coord=p=>axis==='vertical'?p.x:p.y;
    const reflect=p=>axis==='vertical'?{x:Math.round(2*centre-p.x),y:p.y}:{x:p.x,y:Math.round(2*centre-p.y)};
    const span=(a,b)=>{
      if(a.x===b.x)return ['v',a.x,Math.min(a.y,b.y),Math.max(a.y,b.y)];
      if(a.y===b.y)return ['h',a.y,Math.min(a.x,b.x),Math.max(a.x,b.x)];
      return null;
    };
    const left=edges.filter(e=>(coord(e.from)+coord(e.to))/2<centre);
    const right=edges.filter(e=>(coord(e.from)+coord(e.to))/2>centre);
    const links=[];
    for(const a of left)for(const b of right){
      const u=span(reflect(a.from),reflect(a.to)),v=span(b.from,b.to);
      if(!u||!v||u[0]!==v[0]||Math.abs(u[1]-v[1])>1)continue;
      const overlap=Math.min(u[3],v[3])-Math.max(u[2],v[2]);
      if(overlap>0)links.push({a,b,overlap});
    }
    const key=e=>e.i+','+e.j,groups=[];
    for(const link of links){
      const keys=new Set([key(link.a),key(link.b)]);
      const touching=groups.filter(g=>[...keys].some(k=>g.keys.has(k)));
      const group={keys:new Set(keys),links:[link]};
      for(const g of touching){for(const k of g.keys)group.keys.add(k);group.links.push(...g.links);groups.splice(groups.indexOf(g),1);}
      groups.push(group);
    }
    const id=e=>[e.i,e.j];
    return groups.map(g=>{
      const a=[...new Set(g.links.map(l=>l.a))],b=[...new Set(g.links.map(l=>l.b))];
      const length=e=>Math.abs(e.from.x-e.to.x)+Math.abs(e.from.y-e.to.y);
      return {first:a.map(id).sort((u,v)=>u[0]-v[0]),second:b.map(id).sort((u,v)=>u[0]-v[0]),overlapMm:g.links.reduce((n,l)=>n+l.overlap,0),
        firstMm:a.reduce((n,e)=>n+length(e),0),secondMm:b.reduce((n,e)=>n+length(e),0)};
    });
  }
  // One preferred face per mullion: the fixed-pane side for G8,
  // and the two inward-facing sides of the central pane for G5.
  function isPreferredMullion(plan,e){
    if(e.set!==3||e.kind!=='mullion face')return false;
    const w=plan.windows.find(w=>w.name===e.window);
    if(!w||e.from.y!==0||e.to.y!==Math.round(w.height*1000))return false;
    const posts=w.post!=null?[w.post]:w.optionalPosts??[];
    const half=(w.postWidth??plan.postWidth)/2;
    const openingRight=(w.openingSide??plan.opening?.side)==='right';
    return posts.some((p,i)=>{
      const inwardRight=posts.length===2?i===0:!openingRight;
      return e.from.x===Math.round((w.x+p+(inwardRight?half:-half))*1000);
    });
  }
  function coverageTargets(plan){
    const graph=physicalGraph(plan);
    const sum=edges=>edges.reduce((n,e)=>n+e.length,0);
    const outer=sum(graph.edges.filter(e=>e.set===1));
    const fixed=sum(graph.edges.filter(e=>e.set===3));
    const sash=sum(graph.edges.filter(e=>e.set===2));
    const preferredMullions=graph.edges.filter(e=>isPreferredMullion(plan,e));
    const preferred=outer+sum(preferredMullions);
    const maximum=sum(plan.frameSegments); // The lightable edges of the solver graph.
    const counts=[1,2,3].map(set=>graph.edges.filter(e=>e.set===set).length);
    return {outer,preferred,preferredMullions,maximum,fixed,sash,physicalPreferred:outer+fixed,absolute:outer+fixed+sash,counts};
  }
  // If any mullion is lit, each non-curtain window must have less than
  // one complete side dark, measured using the shortest side.
  function mullionPriorityViolations(plan,scenario,measured=coverage(plan,scenario)){
    if(!measured.segments.some(e=>e.kind==='post'&&e.count))return [];
    return plan.windows.flatMap(w=>{
      if(scenario?.curtain&&w.name===plan.curtain.window)return [];
      const sides=new Map();let dark=0;
      for(const e of measured.segments.filter(e=>e.window===w.name&&e.kind==='frame')){
        const length=Math.abs(e.to.x-e.from.x)+Math.abs(e.to.y-e.from.y);
        sides.set(e.label,(sides.get(e.label)??0)+length);
        if(!e.count)dark+=length;
      }
      const limit=Math.min(...sides.values());
      return dark>=limit?[{window:w.name,dark:dark/1000,limit:limit/1000}]:[];
    });
  }
  root.physicalGraph=physicalGraph;
  root.isPreferredMullion=isPreferredMullion;
  root.connectionMembers=connectionMembers;
  root.placementMembers=placementMembers;
  root.coverageTargets=coverageTargets;
  root.mullionPriorityViolations=mullionPriorityViolations;
  root.outerAsymmetry=outerAsymmetry;
  root.reflectionPairs=reflectionPairs;
  root.frameCoverage=coverage;
  root.coverageByGroup=coverageByGroup;
  root.availableLEDCount=availableLEDCount;
  root.purchaseTradeoffs=purchaseTradeoffs;
  root.productBundleLabel=productBundleLabel;
  root.installedPackageCounts=installedPackageCounts;
  root.formatCoverage=formatCoverage;
  root.formatISK=formatISK;
})(typeof window==='undefined'?globalThis:window);
