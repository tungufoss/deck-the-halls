import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import './site/coverage.js';
import {graphSvg} from './graph-svg.mjs';
import {parse} from 'yaml';
const read=(f,prefix)=>JSON.parse(readFileSync(f,'utf8').trim().slice(prefix.length,-1));
const plan=read('site/plan.js','window.twinklyPlan = ');
const graph=read('site/graph.js','window.twinklyGraph = ');
const run=arg=>JSON.parse(execFileSync(process.execPath,['solve-continuous.mjs',arg],{encoding:'utf8'}));
assert.deepEqual(plan.frameSegments,run('--geometry-only'));
// The archived graph retains the geometry used for its run. Check the
// current YAML separately against the graph the solver would build today.
const compactGraph=cfg=>{
  const g=physicalGraph(cfg);
  return {vertices:g.vertices,edges:g.edges.map(({i,j,length,set,kind,window})=>({i,j,length,set,kind,window}))};
};
assert.deepEqual(graph,compactGraph(plan));
const currentConfig=parse(readFileSync('living-room.yaml','utf8'));
assert.deepEqual(run('--graph-only'),compactGraph(currentConfig));
assert.equal(currentConfig.socketHeight,0.15);
const sample=currentConfig.windows[0];
const pairKey=g=>[g.first.map(e=>e.join('-')).join('+'),g.second.map(e=>e.join('-')).join('+')].join(':');
if(sample.name==='G8 left'){
  const vertical=reflectionPairs(currentConfig,sample,'vertical').map(pairKey);
  const horizontal=reflectionPairs(currentConfig,sample,'horizontal').map(pairKey);
  assert.ok(vertical.includes('1-2+3-4+5-6:15-16'));
  assert.ok(vertical.includes('7-8+9-10+11-12:13-14'));
  assert.ok(horizontal.includes('1-7:6-12'));
  assert.ok(horizontal.includes('2-8:5-11'));
  assert.ok(horizontal.includes('3-9:4-10'));
  assert.ok(horizontal.includes('13-15:14-16'));
}

for(const e of physicalGraph(currentConfig).edges.filter(e=>e.kind==='socket-link')){
  assert.equal(e.from.y,Math.round((currentConfig.floorY-currentConfig.socketHeight)*1000));
}
assert.equal(readFileSync('site/graph.svg','utf8'),graphSvg(physicalGraph(plan),plan.windows,plan));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const dist=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
const vertex=new Map(graph.vertices.map(v=>[v.id,v]));
const pt=(a,b)=>assert.equal(dist(a,b),0);
const counts=[0,0,0,0];graph.edges.forEach(e=>{counts[e.set]++;assert.ok(vertex.has(e.i)&&vertex.has(e.j)&&e.length>0)});
if(plan.windows.map(w=>w.name).join('|')==='G8 left|G8 middle|G8 right|G5')assert.deepEqual(counts,[33,34,12,22]);
const targets=coverageTargets(plan);
assert.equal(targets.preferredMullions.length,plan.windows.reduce((sum,w)=>sum+(w.post!=null?1:(w.optionalPosts??[]).length),0));
assert.equal(targets.preferredMullions.length,plan.frameSegments.filter(e=>e.preferred).length);
for(const e of targets.preferredMullions)assert.ok(plan.frameSegments.some(s=>s.preferred&&s.from.x===e.from.x&&s.window===e.window));

for(const s of [plan.assumption,...plan.scenarios,plan.hybrid]){
  const m=frameCoverage(plan,s);
  const [all,g8,g5]=coverageByGroup(plan,m);
  for(const k of ['covered','dark','multiple','maximum']){close(all[k],m[k]);close(g8[k]+g5[k],m[k]);}
  close(m.dark+m.covered,m.maximum);close(m.single+m.multiple,m.covered);
  close(m.covered+m.excess+m.offFrame+m.curtainLED,s.totalLightLength);
  close(m.congestion,m.excess-m.multiple);close(m.excess,s.overlap);close(m.requiredDark,s.uncovered);
  if(s.benchmark.requiredOuter)close(m.requiredDark,0);
  assert.equal(s.benchmark.globallyCertified,false);
  assert.equal(s.controllers.length,s.branches.length);
  for(const [i,c] of s.controllers.entries()){
    assert.equal(s.routes.filter(r=>r.owner===i).length,s.branches[i]);
    assert.ok(s.controllers.filter(x=>x.source===c.source).length+(s.curtain?.source===c.source?1:0)<=plan.outlets[c.source].receptacles);
    close(c.plug/1000,plan.outlets[c.source].x);assert.ok(Math.abs(c.x-c.plug)<=1000*plan.powerLead+1e-7);
  }
  for(const r of s.routes){
    close(r.length,s.originalAssumption?plan.originalStrand.length:plan.branchLength);close(r.spare,0);
    close(r.steps.reduce((a,b)=>a+b.length,0),r.length);
    pt(r.leadPoints[0],{x:s.controllers[r.owner].x,y:1000*plan.floorY});pt(r.leadPoints.at(-1),r.steps[0].from);
    close(r.lead,r.leadPoints.slice(1).reduce((a,b,i)=>a+dist(r.leadPoints[i],b),0)/1000);
    assert.ok(r.lead<=(s.originalAssumption?plan.originalStrand.lead:plan.branchLead)+1e-8);
    r.steps.forEach((step,i)=>{
      const e=graph.edges[step.edge],a=vertex.get(e.i),b=vertex.get(e.j);
      assert.ok(dist(step.to,a)===0||dist(step.to,b)===0);
      assert.equal(step.connection,e.set===0);
      if(i||!step.partial){close(step.length,e.length);assert.ok(dist(step.from,a)===0||dist(step.from,b)===0);assert.notEqual(dist(step.from,step.to),0);}
      else assert.ok(step.length>0&&step.length<e.length);
      if(i){assert.equal(step.partial,false);pt(r.steps[i-1].to,step.from);}
      const coords=[step.from,...step.via,step.to];close(coords.slice(1).reduce((a,b,i)=>a+dist(coords[i],b),0)/1000,step.length);
      if(s.dedicatedG5Owner!=null)assert.equal(e.window===plan.curtain.window,r.owner===s.dedicatedG5Owner);
      if(s.curtain&&e.window===plan.curtain.window)assert.ok(step.label==='Bottom rail'||step.label.includes('bottom end'));
    });
    close(r.initialFraction,r.steps[0].length/graph.edges[r.steps[0].edge].length);
  }
  console.log(s.originalAssumption?'Original assumption':s.curtain?'Dots + Curtain':s.id??s.sets, m.covered.toFixed(2)+' m covered; '+m.requiredDark.toFixed(2)+' m required outer dark; '+m.congestion.toFixed(2)+' m third+');
}
const a={x:0,y:0},b={x:1000,y:0},step={from:a,to:b,via:[],length:1};
const example={frameSegments:[{from:a,to:b,length:1}]};
for(let n=1;n<=4;n++){
 const m=frameCoverage(example,{routes:Array.from({length:n},()=>({steps:[step],length:1,spare:0}))});
 close(m.covered,1);close(m.multiple,n>=2?1:0);close(m.excess,n-1);close(m.congestion,Math.max(n-2,0));
}

// The public price/coverage chart and detailed table must use identical
// purchase bundles, physical frame values and eligibility decisions.
const options=purchaseTradeoffs(plan);
assert.equal(new Set(options.map(o=>o.bundleKey)).size,options.length);
for(const o of options){
  close(o.cost,Object.entries(o.packageCounts).reduce((n,[key,count])=>n+count*plan.purchasePrices[key].isk,0));
  close(o.covered,frameCoverage(plan,o.route).covered);
  assert.equal(o.label,productBundleLabel(o.packageCounts));
  assert.equal(o.dominated,o.eligible&&options.some(other=>other.eligible&&other.cost<=o.cost&&other.covered>=o.covered-1e-6&&(other.cost<o.cost||other.covered>o.covered+1e-6)));
  const previous=options.filter(other=>other.eligible&&other.cost<o.cost).sort((a,b)=>b.cost-a.cost||b.covered-a.covered)[0];
  if(previous){close(o.incrementalCoverage,o.covered-previous.covered);close(o.incrementalCost,o.cost-previous.cost);}
  if(o.conditional)assert.ok(!o.eligible&&!o.dominated);
}
// Synthetic bundles sharing a first product must remain distinct. Area-light
// equivalence must not silently inflate the plotted physical-frame metre.
const samplePlan={...plan,frameSegments:[{from:a,to:b,kind:'frame',window:plan.curtain.window}],
  purchaseObjective:{ownedDots400:0,allowCurtainExtension:true},scenarios:[],hybrid:null,purchaseOptimization:null};
const scenarioFor=(branches,curtain)=>({sets:branches.length,branches,curtain,routes:[{steps:[step],length:1,spare:0}]});
samplePlan.scenarios=[scenarioFor([1,2]),scenarioFor([1,2,2]),scenarioFor([1,2],{fullTop:true,shortage:0})];
const synthetic=purchaseTradeoffs(samplePlan);
assert.equal(synthetic.length,3);
const area=synthetic.find(o=>o.route.curtain);
close(area.covered,1);close(area.credit,1);close(area.effective,2);
assert.ok(area.dominated,'area credit must not turn equal physical coverage at higher price into a better result');
