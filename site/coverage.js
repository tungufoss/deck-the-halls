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
  root.frameCoverage=coverage;
})(typeof window==='undefined'?globalThis:window);
