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
      if (step.tucked) continue;
      const points = [step.from,...step.via,step.to];
      for (let i=1;i<points.length;i++) {
        const a=points[i-1], b=points[i];
        if (a.x === b.x && a.y === b.y) continue;
        const k=key(a,b);
        if (!intervals.has(k)) intervals.set(k,[]);
        intervals.get(k).push(span(a,b));
      }
    }
    let dark=0,single=0,multiple=0,excess=0,maximum=0;
    const segments=[];
    for(const segment of plan.frameSegments) {
      const {from,to}=segment, vertical=from.x===to.x;
      const [lo,hi]=span(from,to);
      const ranges=(intervals.get(key(from,to))??[]).filter(([a,b])=>a<hi&&b>lo);
      const cuts=[...new Set([lo,hi,...ranges.flatMap(([a,b])=>[Math.max(lo,a),Math.min(hi,b)])])].sort((a,b)=>a-b);
      maximum+=hi-lo;
      for(let i=1;i<cuts.length;i++) {
        const a=cuts[i-1],b=cuts[i],n=ranges.filter(([l,r])=>l<=a&&r>=b).length,d=b-a;
        if(!n)dark+=d; else if(n===1)single+=d; else {multiple+=d;excess+=(n-1)*d;}
        segments.push({...segment,from:vertical?{x:from.x,y:a}:{x:a,y:from.y},to:vertical?{x:from.x,y:b}:{x:b,y:from.y},count:n});
      }
    }
    const deployed=(scenario?.routes??[]).reduce((sum,r)=>sum+r.length,0);
    const curtainLED=scenario?.curtain ? plan.curtain.drops*(plan.curtain.ledsPerDrop-1)*plan.curtain.ledSpacing : 0;
    const requiredDark=segments.filter(s=>s.kind==='frame'&&!s.count&&!(scenario?.curtain?.fullTop&&s.window===plan.curtain.window)).reduce((sum,s)=>sum+(Math.abs(s.to.x-s.from.x)+Math.abs(s.to.y-s.from.y))/1000,0);
    return {requiredDark,maximum:maximum/1000,dark:dark/1000,single:single/1000,multiple:multiple/1000,
      covered:(single+multiple)/1000,excess:excess/1000,
      offFrame:Math.max(0,deployed-(single+multiple+excess)/1000),
      spare:(scenario?.routes??[]).reduce((sum,r)=>sum+r.spare,0),curtainLED,segments};
  }
  // Compare price and coverage independently. Treat a full-width Curtain as
  // satisfying the otherwise-dark outer G5 frame, not as physical frame LEDs.
  function purchaseTradeoffs(plan) {
    const prices=plan.purchasePrices, owned=plan.purchaseObjective.ownedDots400;
    const candidates=[...plan.scenarios,plan.hybrid,...(plan.coverageAlternatives??[])];
    if(plan.purchaseOptimization?.best?.route)candidates.push(plan.purchaseOptimization.best.route);
    const best=new Map();
    for(const route of candidates) {
      const branches=route.branches??Array(route.sets).fill(2);
      const packageCounts={dots200:branches.filter(n=>n===1).length,
        dots400:branches.filter(n=>n===2).length-owned,curtain400:Number(Boolean(route.curtain))};
      if(Object.values(packageCounts).some(n=>n<0)||Object.values(packageCounts).reduce((a,b)=>a+b,0)>1)continue;
      const key=Object.keys(packageCounts).find(k=>packageCounts[k])??'none';
      const cost=Object.entries(packageCounts).reduce((total,[k,n])=>total+n*prices[k].isk,0);
      const m=coverage(plan,route);
      const credit=route.curtain?.fullTop?m.segments.filter(e=>!e.count&&e.kind==='frame'&&e.window===plan.curtain.window)
        .reduce((n,e)=>n+Math.abs(e.to.x-e.from.x)+Math.abs(e.to.y-e.from.y),0)/1000:0;
      const conditional=Boolean(route.curtain&&(!route.curtain.fullTop||
        (route.curtain.shortage>.001&&!plan.purchaseObjective.allowCurtainExtension)));
      const effective=m.covered+credit;
      const eligible=!conditional&&m.requiredDark<=.001;
      const row={key,packageCounts,cost,covered:m.covered,credit,effective,requiredDark:m.requiredDark,conditional,eligible,route};
      const prior=best.get(key);
      if(!prior||eligible&&!prior.eligible||eligible===prior.eligible&&(effective>prior.effective+1e-6||Math.abs(effective-prior.effective)<=1e-6&&m.excess<coverage(plan,prior.route).excess))best.set(key,row);
    }
    const rows=[...best.values()].sort((a,b)=>a.cost-b.cost);
    for(const row of rows) {
      row.dominated=row.eligible&&rows.some(other=>other.eligible&&other.cost<=row.cost&&other.effective>=row.effective-1e-6&&
        (other.cost<row.cost||other.effective>row.effective+1e-6));
      const cheaper=rows.filter(other=>other.eligible&&other.cost<row.cost);
      const reference=cheaper.at(-1);
      if(reference){row.incrementalCost=row.cost-reference.cost;row.incrementalCoverage=row.effective-reference.effective;}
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
  // Coverage benchmarks use the fixed-frame graph and measured sash dimensions.
  function coverageTargets(plan){
    const outer=plan.frameSegments.filter(e=>e.kind==='frame').reduce((n,e)=>n+e.length,0);
    const preferred=plan.frameSegments.filter(e=>e.kind==='post'&&!e.label.includes('(opposite face)')).reduce((n,e)=>n+e.length,0);
    const maximum=plan.frameSegments.reduce((n,e)=>n+e.length,0);
    // J2 is excluded from the routing graph, but its three moving members
    // per sash still have physical lengths for the absolute benchmark.
    const sash=plan.opening?plan.windows.reduce((sum,w)=>{
      const spans=plan.verticalRun?.spans;
      const height=spans?.length===3&&Math.abs(w.height-plan.verticalRun.straight)<1e-9?spans[1]:plan.opening.height;
      return sum+2*plan.opening.width+height;
    },0):0;
    return {outer,preferred:outer+preferred,maximum,sash,absolute:maximum+sash};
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
  root.coverageTargets=coverageTargets;
  root.mullionPriorityViolations=mullionPriorityViolations;
  root.outerAsymmetry=outerAsymmetry;
  root.frameCoverage=coverage;
  root.purchaseTradeoffs=purchaseTradeoffs;
})(typeof window==='undefined'?globalThis:window);
