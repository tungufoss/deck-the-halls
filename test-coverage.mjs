import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import './site/coverage.js';
import { graphSvg } from './graph-svg.mjs';
const plan=JSON.parse(readFileSync('site/plan.js','utf8').trim().slice('window.twinklyPlan = '.length,-1));
if(plan.model==='continuous-start'){await import('./test-continuous.mjs');process.exit(0);}
const geometry=JSON.parse(execFileSync(process.execPath,['solve.mjs','--geometry-only'],{encoding:'utf8'}));
assert.deepEqual(plan.frameSegments,geometry,'the report geometry must match the current YAML and model');
const graph=JSON.parse(readFileSync('site/graph.js','utf8').trim().slice('window.twinklyGraph = '.length,-1));
assert.deepEqual(graph,JSON.parse(execFileSync(process.execPath,['solve.mjs','--graph-only'],{encoding:'utf8'})),'the numbered graph must match the model');
assert.equal(readFileSync('site/graph.svg','utf8'),graphSvg(physicalGraph(plan),plan.windows,plan),'the indexed SVG must match the physical graph');
assert.ok(graph.edges.every(e=>graph.vertices.some(v=>v.id===e.i)&&graph.vertices.some(v=>v.id===e.j)&&e.length>0));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
const total=frameCoverage(plan,null).maximum;
const purchaseRoute=plan.purchaseOptimization?.best?.route;
for(const item of [plan.assumption,...plan.scenarios,plan.hybrid,...(plan.coverageAlternatives??[]),...(purchaseRoute?[purchaseRoute]:[])]){
  const m=frameCoverage(plan,item);
  close(m.dark+m.single+m.multiple,total);
  const [all,g8,g5]=coverageByGroup(plan,m);
  for(const k of ["covered","dark","multiple","maximum"]) {close(all[k],m[k]);close(g8[k]+g5[k],all[k]);}
  close(all.percent,100*m.covered/m.maximum);
  assert.equal(availableLEDCount(plan,item),item.originalAssumption?800:item.curtain?1200:(item.branches??Array(item.sets).fill(2)).reduce((sum,n)=>sum+200*n,0));
  close(m.covered,m.single+m.multiple);
  close(m.covered+m.excess+m.offFrame+m.spare+m.curtainLED,item.totalLightLength);
  console.log(item.originalAssumption?'Original assumption':item.curtain?'Dots + Curtain':item.id==='purchase-optimal'?'Minimum-cost configuration':item.id==='mixed'?'2 Dots 400 + 1 Dots 200':item.sets+' Dots',
    `${m.covered.toFixed(3)} m covered / ${total.toFixed(3)} m maximum, ${m.multiple.toFixed(3)} m multiply lit`);
}
if(purchaseRoute) close(frameCoverage(plan,purchaseRoute).requiredDark,0);
if(plan.hybrid.curtain.fullTop) close(frameCoverage(plan,plan.hybrid).requiredDark,plan.hybrid.uncovered);
if(plan.purchaseOptimization?.best) {
  const p=plan.purchaseOptimization.best.package;
  assert.equal(p.cost,['dots200','dots400','curtain400'].reduce((sum,k)=>sum+p[k]*plan.purchasePrices[k].isk,0));
}
// Three passes along the same metre count once in the multiply lit total.
const a={x:0,y:0}, b={x:1000,y:0}, step={from:a,to:b,via:[],length:1};
const sample={frameSegments:[{from:a,to:b,length:1}]};
const three={routes:Array.from({length:3},()=>({steps:[step],length:1,spare:0,leadPoints:[a,b]}))};
let m=frameCoverage(sample,three);close(m.covered,1);close(m.multiple,1);close(m.excess,2);
three.routes[0].steps=[{...step,tucked:true}];three.routes[1].steps=[{...step,tucked:true}];three.routes[2].steps=[{...step,tucked:true}];
m=frameCoverage(sample,three);close(m.covered,0);close(m.multiple,0);close(m.offFrame,3);close(m.dark,1);

// A partially lit required segment contributes only its dark subinterval.
const partialPlan={frameSegments:[{from:a,to:b,length:1,kind:"frame",window:"W"}]};
const halfway={x:500,y:0};
const partial={routes:[{steps:[{from:a,to:halfway,via:[],length:.5}],length:.5,spare:0}]};
close(frameCoverage(partialPlan,partial).requiredDark,.5);

// The trade-off table is derived from route certificates and configured prices.
const options=purchaseTradeoffs(plan);
for(const option of options){
  assert.equal(option.cost,Object.entries(option.packageCounts).reduce((sum,[k,n])=>sum+n*plan.purchasePrices[k].isk,0));
  close(option.effective,option.covered+option.credit);
  assert.ok(!option.credit||option.route.curtain?.fullTop);
  if(option.conditional)assert.ok(!option.eligible&&!option.dominated);
  console.log(option.key,option.cost,option.covered,option.effective,option.eligible?'eligible':'conditional or incomplete',option.dominated?'dominated':'');
}

// A curtain's fixed baseline credit is independent of optional bottom-rail LEDs.
const railPlan={...plan, frameSegments:[{from:a,to:b,length:1,kind:'frame',window:plan.curtain.window,label:'Bottom rail'}],
  scenarios:[],coverageAlternatives:[],purchaseOptimization:null};
const curtainOnly={sets:2,branches:[2,2],curtain:{fullTop:true,shortage:0},routes:[]};
const withBottom={...curtainOnly,routes:[{steps:[step],length:1,spare:0}]};
const withOverlap={...withBottom,routes:[...withBottom.routes,...withBottom.routes]};
const preference=route=>purchaseTradeoffs({...railPlan,hybrid:route})[0];
close(preference(curtainOnly).credit,1);
close(preference(withBottom).credit,1);
close(preference(withBottom).effective-preference(curtainOnly).effective,1);
close(preference(withOverlap).effective,preference(withBottom).effective);

// Asymmetry counts mismatched reflected intervals once, not excess LED passes.
const l={x:0,y:0}, lb={x:0,y:1000}, r={x:2000,y:0}, rb={x:2000,y:1000};
const reflectedPlan={windows:[{name:'W',x:0,width:2}],frameSegments:[
  {from:l,to:lb,length:1,kind:'frame',window:'W',label:'Left jamb'},
  {from:r,to:rb,length:1,kind:'frame',window:'W',label:'Right jamb'}]};
const pass=(from,to)=>({steps:[{from,to,via:[],length:1}],length:1,spare:0});
close(outerAsymmetry(reflectedPlan,{routes:[pass(l,lb)]}),1);
close(outerAsymmetry(reflectedPlan,{routes:[pass(l,lb),pass(l,lb),pass(r,rb)]}),0);
for(const e of frameCoverage(plan,plan.hybrid).segments)
  if(e.window===plan.curtain.window && e.label!=='Bottom rail') assert.equal(e.count,0,'Curtain excludes Dots on sides, top and mullions');

// Recompute the geometry-based coverage benchmarks and audit saved routes.
const targets=coverageTargets(plan);
close(targets.maximum,total);
// Reproduce the route-coverage benchmark from the inset dimensions.
for(const w of plan.windows){
  const n=w.post!=null?1:(w.optionalPosts??[]).length;
  const a=plan.frameInset,b=w.postWidth??plan.postWidth;
  const expected=2*(w.width-2*a-n*b)+(2+n)*(w.height-2*a);
  close(plan.frameSegments.filter(e=>e.window===w.name).reduce((total,e)=>total+e.length,0),expected);
}
close(targets.absolute,targets.physicalPreferred+targets.sash);
close(targets.physicalPreferred,targets.outer+targets.fixed);
assert.deepEqual(plan.windows.map(w=>placementMembers(plan,w).counts),[[8,3,5],[8,3,5],[8,3,5],[10,3,7]]);
assert.deepEqual(targets.counts,[34,12,22]);
const physical=physicalGraph(plan);
assert.equal(physical.vertices.length,71);
assert.equal(physical.edges.length,101);
assert.deepEqual([0,1,2,3].map(set=>physical.edges.filter(e=>e.set===set).length),[33,34,12,22]);
const face=physical.vertices.filter(v=>v.window==='G8 left'&&v.x===910);
assert.equal(face.length,6);
assert.deepEqual(face.slice(1).map((v,i)=>physical.edges.find(e=>e.i===face[i].id&&e.j===v.id).set),[3,0,2,0,3]);
close(targets.preferred-targets.outer,5*2.19);
assert.equal(targets.preferredMullions.length,5);
assert.ok(targets.preferredMullions.every(e=>e.set===3&&e.kind==='mullion face'));
assert.deepEqual(targets.preferredMullions.map(e=>e.from.x),[1090,3890,6690,9580,10500]);
close(targets.preferred-targets.outer,targets.preferredMullions.reduce((n,e)=>n+e.length,0));
const connections=connectionMembers(plan);
assert.deepEqual(plan.windows.map(w=>connections.wraps.filter(e=>e.window===w.name).length),[6,6,6,8]);
assert.equal(connections.links.length,7);
assert.equal(connections.count,33);
assert.equal(connections.count+targets.counts.reduce((a,b)=>a+b,0),101);
assert.deepEqual(connections.links.filter(e=>e.socket===1).map(e=>e.windows[0]),['G8 middle','G8 right']);
close(targets.sash,plan.windows.length*(2*plan.opening.width+plan.verticalRun.spans[1]));
assert.ok(targets.outer<targets.preferred && targets.maximum<targets.physicalPreferred);
close(targets.maximum,plan.frameSegments.filter(e=>e.kind==="frame").reduce((n,e)=>n+e.length,0)+plan.windows.reduce((n,w)=>n+(w.post!=null?1:w.optionalPosts.length)*(w.height-2*plan.frameInset),0));
close(frameCoverage(plan,plan.assumption).requiredDark,0);
close(outerAsymmetry(plan,plan.assumption),0);
assert.equal(mullionPriorityViolations(plan,plan.assumption).length,0);
for(const item of [plan.assumption,plan.hybrid,...(plan.coverageAlternatives??[]),...plan.scenarios,...(purchaseRoute?[purchaseRoute]:[])])
  assert.equal(mullionPriorityViolations(plan,item).length,0,'updated and compliant routes must satisfy outer-first rule');
// Two-Dots configuration must not sacrifice the G5 outer frame for mullions.
const twoDots=plan.scenarios.find(s=>s.sets===2&&!s.id);
close(frameCoverage(plan,twoDots).requiredDark,0);
assert.equal(mullionPriorityViolations(plan,twoDots).length,0);
assert.equal(twoDots.benchmark.finalGap,0);

// The 2026 installation dedicates both strands of one Dots 400 to G5.
const threeDots=plan.scenarios.find(s=>s.sets===3&&!s.id);
close(frameCoverage(plan,threeDots).requiredDark,0);
const dedicated=threeDots.dedicatedG5Owner;
assert.equal(threeDots.controllers[dedicated].source,2);
assert.equal(threeDots.routes.filter(r=>r.owner===dedicated).length,2);
for(const route of threeDots.routes)
  assert.ok(route.steps.every(s=>route.owner===dedicated?s.window===plan.curtain.window:s.window!==plan.curtain.window));

const g5Posts=threeDots.routes.filter(r=>r.owner===dedicated).flatMap(r=>r.posts);
assert.ok(g5Posts.includes('G5 left post')&&g5Posts.includes('G5 right post'));
for(const item of [...plan.scenarios,plan.hybrid])close(frameCoverage(plan,item).requiredDark,0);

// Audit actual route coordinates against J2, not merely their labels.
function collinearOverlap(a,b,c,d){
  if(a.x===b.x&&c.x===d.x&&a.x===c.x)return Math.min(Math.max(a.y,b.y),Math.max(c.y,d.y))-Math.max(Math.min(a.y,b.y),Math.min(c.y,d.y));
  if(a.y===b.y&&c.y===d.y&&a.y===c.y)return Math.min(Math.max(a.x,b.x),Math.max(c.x,d.x))-Math.max(Math.min(a.x,b.x),Math.min(c.x,d.x));
  return 0;
}
for(const edge of plan.frameSegments.filter(e=>e.kind==='post')){
  const w=plan.windows.find(w=>w.name===edge.window);
  if(w.post!=null){
    const fixedX=Math.round(1000*(w.x+w.post+((w.openingSide??plan.opening.side)==='right'?-1:1)*(w.postWidth??plan.postWidth)/2));
    assert.equal(edge.from.x,fixedX,'G8 mullion must border the fixed pane');
  }
}
for(const item of [plan.assumption,...plan.scenarios,plan.hybrid,...(plan.coverageAlternatives??[]),...(purchaseRoute?[purchaseRoute]:[])])
  for(const route of item.routes)for(const step of route.steps){
    const pts=[step.from,...step.via,step.to];
    for(let i=1;i<pts.length;i++)for(const e of physical.edges.filter(e=>e.set===2))
      assert.ok(collinearOverlap(pts[i-1],pts[i],e.from,e.to)<=0,route.id+' traverses a moving sash');
  }
// Every saved route must use an edge of the actual generated admissible
// routing graph; a stale route on the removed face cannot pass this check.
const vertices=new Map(graph.vertices.map(v=>[v.id,v]));
const samePoint=(a,b)=>a.x===b.x&&a.y===b.y;
for(const item of [plan.assumption,...plan.scenarios,plan.hybrid,...(plan.coverageAlternatives??[]),...(purchaseRoute?[purchaseRoute]:[])])
  for(const route of item.routes)for(const step of route.steps)
    assert.ok(graph.edges.some(e=>{
      const a=vertices.get(e.i),b=vertices.get(e.j);
      return Math.abs(e.length-step.length)<1e-9&&
        ((samePoint(a,step.from)&&samePoint(b,step.to))||(samePoint(b,step.from)&&samePoint(a,step.to)));
    }),route.id+' uses a non-admissible routing edge');
// Clear leads must also avoid moving member paths; do not create a
// mechanically unsafe route merely because its lead has no LEDs.
for(const item of [plan.assumption,...plan.scenarios,plan.hybrid,...(purchaseRoute?[purchaseRoute]:[])])
  for(const route of item.routes)for(let i=1;i<route.leadPoints.length;i++)
    for(const e of physical.edges.filter(e=>e.set===2))
      assert.ok(collinearOverlap(route.leadPoints[i-1],route.leadPoints[i],e.from,e.to)<=0,route.id+' has a lead across a moving sash');
