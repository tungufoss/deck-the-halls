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
  // The physical placement categories are independent of the routing graph's
  // extra stopping points. A sash-facing mullion has an upper and a lower
  // fixed edge, and the two horizontal fixed rails face away from the sash.
  function placementMembers(plan,w){
    const outer=plan.frameSegments.filter(e=>e.window===w.name&&e.kind==='frame');
    const mullions=plan.frameSegments.filter(e=>e.window===w.name&&e.kind==='post');
    const posts=w.post!=null?[w.post]:w.optionalPosts??[];
    const opening=plan.opening;
    const fixed=[];
    const add=(from,to)=>fixed.push({from,to,window:w.name,length:(Math.abs(to.x-from.x)+Math.abs(to.y-from.y))/1000});
    if(!opening||!mullions.length) {
      fixed.push(...mullions);
    } else {
      const opensRight=(w.openingSide??opening.side)==='right';
      const sashFaceX=opensRight?Math.max(...mullions.map(e=>e.from.x)):Math.min(...mullions.map(e=>e.from.x));
      const face=mullions.find(e=>e.from.x===sashFaceX);
      const outerX=opensRight?Math.max(...outer.flatMap(e=>[e.from.x,e.to.x])):Math.min(...outer.flatMap(e=>[e.from.x,e.to.x]));
      const top=Math.min(face.from.y,face.to.y),bottom=Math.max(face.from.y,face.to.y);
      const measured=plan.verticalRun?.spans?.length===3&&Math.abs(w.height-plan.verticalRun.straight)<1e-9;
      const upper=1000*(measured?plan.verticalRun.spans[0]:opening.top);
      const lower=1000*(measured?w.height-plan.verticalRun.spans[2]:opening.top+opening.height);
      fixed.push(...mullions.filter(e=>e!==face));
      add({x:sashFaceX,y:top},{x:sashFaceX,y:upper});
      add({x:sashFaceX,y:lower},{x:sashFaceX,y:bottom});
      for(const y of [upper,lower])add({x:outerX,y},{x:sashFaceX,y});
    }
    const sashHeight=opening?(plan.verticalRun?.spans?.length===3&&Math.abs(w.height-plan.verticalRun.straight)<1e-9?plan.verticalRun.spans[1]:opening.height):0;
    return {
      outer, fixed, movingLength:opening?2*opening.width+sashHeight:0,
      // Top and bottom are divided by the mullions; the outer jamb next
      // to the opening has three panel sections and the other jamb one.
      counts:[2*(posts.length+1)+(opening?4:2),opening?3:0,fixed.length]
    };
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
        kind:'socket-link',socket:i,windows:[w.name],from:at(socket.x),
        to:at(w===left?w.x+w.width:w.x)
      });
    }
    return {wraps,links,count:wraps.length+links.length};
  }
  function coverageTargets(plan){
    const members=plan.windows.map(w=>placementMembers(plan,w));
    const sum=edges=>edges.reduce((n,e)=>n+e.length,0);
    const outer=members.reduce((n,m)=>n+sum(m.outer),0);
    const preferred=outer+sum(plan.frameSegments.filter(e=>e.kind==='post'&&!e.label.includes('(opposite face)')));
    const maximum=sum(plan.frameSegments); // The existing routing model only.
    const fixed=members.reduce((n,m)=>n+sum(m.fixed),0);
    const sash=members.reduce((n,m)=>n+m.movingLength,0);
    const counts=members.reduce((a,m)=>a.map((n,i)=>n+m.counts[i]),[0,0,0]);
    return {outer,preferred,maximum,fixed,sash,physicalPreferred:outer+fixed,absolute:outer+fixed+sash,counts};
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
  root.connectionMembers=connectionMembers;
  root.placementMembers=placementMembers;
  root.coverageTargets=coverageTargets;
  root.mullionPriorityViolations=mullionPriorityViolations;
  root.outerAsymmetry=outerAsymmetry;
  root.frameCoverage=coverage;
  root.purchaseTradeoffs=purchaseTradeoffs;
})(typeof window==='undefined'?globalThis:window);
