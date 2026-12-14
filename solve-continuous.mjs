// Route columns are walks on the numbered physical graph. Stop at a real
// vertex and infer the first-edge length from the exact LED budget; there is
// no predefined spatial grid. The finite column pool is a heuristic.
import fs from 'node:fs';
import os from 'node:os';
import pathModule from 'node:path';
const tempFile=name=>pathModule.join(process.env.DECK_RUN_DIR??os.tmpdir(),name);
import {spawnSync} from 'node:child_process';
import {parse} from 'yaml';
import './site/coverage.js';
import {graphSvg} from './graph-svg.mjs';
const configPath=process.argv.includes('--config')?process.argv[process.argv.indexOf('--config')+1]:'living-room.yaml';
const config=parse(fs.readFileSync(configPath,'utf8'));
const graph=physicalGraph(config);
const mm=x=>Math.round(1000*x);
const floor=mm(config.floorY);
const point=(x,y)=>({x,y});
const g5=config.curtain.window;
const preferred=e=>isPreferredMullion(config,e);
function label(e){
  const w=config.windows.find(w=>w.name===e.window);
  if(e.kind==='outer rail')return e.from.y===0?'Top rail':'Bottom rail';
  if(e.kind==='outer jamb')return e.from.x===mm(w.x)?'Left jamb':'Right jamb';
  if(e.kind==='mullion face'){
    if(preferred(e))return w.name===g5?(e.from.x<mm(w.x+w.width/2)?'Left post':'Right post'):'Post';
    return e.set===2?'Moving sash vertical member':'Other fixed mullion member';
  }
  if(e.kind==='horizontal sash rail')return e.set===2?'Moving sash rail':'Fixed sash rail';
  if(e.kind==='mullion-wrap')return 'Tuck cable across the '+(e.from.y===0?'top':'bottom')+' end of the post';
  if(e.kind==='sash-rail-wrap')return 'Tuck cable around the sash rail';
  return e.kind==='socket-link'?'Across the floor to the socket':'Across the floor between windows';
}
const edges=graph.edges.map((e,i)=>({...e,index:i,d:mm(e.length),preferred:preferred(e),label:label(e)}));
const frameSegments=edges.filter(e=>e.set!==0).map(e=>({edge:e.index,from:e.from,to:e.to,length:e.length,window:e.window,label:e.label,kind:e.set===1?'frame':e.set===2?'sash':e.preferred?'post':'fixed',set:e.set,preferred:e.preferred}));
const cornerAnchors=config.windows.flatMap(w=>[0,w.width].flatMap(x=>[0,w.height].map(y=>({x:mm(w.x+x),y:mm(y),window:w.name}))));
const graphData={vertices:graph.vertices,edges:edges.map(e=>({i:e.i,j:e.j,length:e.length,set:e.set,kind:e.kind,window:e.window}))};
if(process.argv.includes('--validate-only')){if(edges.some(e=>e.d<=0))throw Error('Nonpositive edge');console.log('Valid physical graph:',graph.vertices.length,'vertices,',edges.length,'edges');process.exit(0);}
if(process.argv.includes('--geometry-only')){console.log(JSON.stringify(frameSegments));process.exit(0);}
if(process.argv.includes('--graph-only')){console.log(JSON.stringify(graphData));process.exit(0);}
if(process.argv.includes('--write-graph')){writeGraph();process.exit(0);}
function writeGraph(){fs.writeFileSync('site/graph.js','window.twinklyGraph = '+JSON.stringify(graphData)+';\n');fs.writeFileSync('site/graph.svg',graphSvg(graph,config.windows,config));}
const weights={outer:10,preferred:4,fixed:1,sash:25,repeat:0.35,congestion:0.9,connection:0.05,...config.preferenceWeights};
const beamWidth=Number(process.env.TWINKLY_BEAM_WIDTH??7),poolLimit=Number(process.env.TWINKLY_POOL_LIMIT??2600);
const direct=process.argv.includes('--network');
const symmetryBreaking=!process.argv.includes('--no-symmetry-breaking');
const solver=process.argv.includes('--solver')?process.argv[process.argv.indexOf('--solver')+1]:'highs';
if(!['highs','gurobi'].includes(solver)||(!direct&&solver==='gurobi'))throw Error('Use --network --solver highs|gurobi');
const timeLimit=Number(process.env.TIME_LIMIT??(direct?3000:50));
const warmupTimeLimit=Number(process.env.WARMUP_TIME_LIMIT??120);
// Explicit cold start (or zero warm time) wins over method flags/YAML.
const warmupMethod=process.argv.includes("--cold-start")||(direct&&warmupTimeLimit===0)?"cold":
  (process.argv.includes("--warmup-method")?process.argv[process.argv.indexOf("--warmup-method")+1]:(config.warmupMethod??"beam"));
if(!["beam","dp","cold"].includes(warmupMethod))throw Error("Invalid warm-up method");
if(warmupMethod!=="beam"&&!direct)throw Error("DP and cold start require --network");
const coldStart=warmupMethod==="cold";
if(!Number.isFinite(timeLimit)||timeLimit<=0||!Number.isFinite(warmupTimeLimit)||warmupTimeLimit<0)throw Error("Invalid time budget");
const v=new Map(graph.vertices.map(v=>[v.id,v]));
const byNode=new Map(graph.vertices.map(v=>[v.id,[]]));
for(const e of edges){byNode.get(e.i).push({e,u:e.j});byNode.get(e.j).push({e,u:e.i});}
const edgeBit=e=>1n<<BigInt(e.index);
const uniqueWeight=e=>e.set===1?weights.outer:e.set===3?(e.preferred?weights.preferred:weights.fixed):0;
function pathPoints(e,reverse){
  let path=[point(e.from.x,e.from.y),point(e.to.x,e.to.y)];
  if(e.kind==='sash-rail-wrap'){
    const offset=(e.d-Math.abs(e.to.y-e.from.y))/2;
    // A schematic U-wrap around the rail: its measured path is 18 cm.
    const w=config.windows.find(w=>w.name===e.window);
    const sign=e.from.x===mm(w.x+w.width)?1:-1;
    path=[path[0],point(e.from.x+sign*offset,e.from.y),point(e.to.x+sign*offset,e.to.y),path[1]];
  }
  return reverse?path.reverse():path;
}
const dist=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
function trimmedStep(e,from,to,len=e.d){
  const path=pathPoints(e,from!==e.i);
  let trim=e.d-len;
  while(path.length>1&&trim>=dist(path[0],path[1])){trim-=dist(path[0],path[1]);path.shift();}
  if(trim>0){const a=path[0],b=path[1];path[0]=point(a.x+Math.sign(b.x-a.x)*trim,a.y+Math.sign(b.y-a.y)*trim);}
  return {edge:e.index,from:path[0],to:path.at(-1),via:path.slice(1,-1),length:len/1000,label:e.label,window:e.window,tucked:e.set===0&&e.kind.includes('wrap'),connection:e.set===0,partial:len<e.d};
}
const allowed=(e,scenario,owner)=>{
  if(scenario.hybrid&&e.window===g5&&!(e.label==='Bottom rail'||(e.kind==='mullion-wrap'&&e.from.y===mm(config.windows.find(w=>w.name===g5).height))))return false;
  const d=scenario.dedicatedG5Owner;
  if(d!=null){
    if(owner===d)return e.window===g5;
    return e.window!==g5;
  }
  return true;
};
function candidates(scenario,owner,deadline=Infinity,stats=null){
  const source=scenario.outlets[owner], original=scenario.originalAssumption;
  const L=mm(original?config.originalStrand.length:config.branchLength);
  const power=mm(original?0:config.powerLead),lead=mm(original?config.originalStrand.lead:config.branchLead),socket=mm(config.outlets[source].x);
  const adj=new Map([...byNode].map(([id,list])=>[id,list.filter(({e})=>allowed(e,scenario,owner))]));
  const selected=new Map();
  const retain=(state,e,u,remaining)=>{
    const first=trimmedStep(e,u,state.at,remaining);
    const p=first.from, reach=lead-Math.max(0,floor-p.y);
    const lo=Math.max(socket-power,p.x-reach),hi=Math.min(socket+power,p.x+reach);
    if(reach<0||lo>hi)return;
    const tail=state.walk;
    const mask=state.mask|edgeBit(e);
    const contribution=state.score+(state.mask&edgeBit(e)?0:uniqueWeight(e)*remaining)-(e.set===2?weights.sash*remaining:0)-(e.set===0?weights.connection*remaining:0);
    // Retain different covered-edge patterns and starting positions; the
    // exact endpoint is derived, not rounded to the search-state bucket.
    const key=mask.toString()+'|'+e.index+'|'+u+'|'+remaining;
    const prev=selected.get(key);
    if(prev&&prev.score>=contribution)return;
    selected.set(key,{score:contribution,lo,hi,first:[e.index,u,state.at,remaining],tail,mask});
  };
  let frontier=graph.vertices.filter(p=>adj.get(p.id).length).map(p=>({at:p.id,used:0,mask:0n,score:0,walk:[],last:-1,end:p.id}));
  let expanded=0;
  for(let depth=0;frontier.length&&depth<Math.ceil(L/Math.min(...edges.map(e=>e.d)))+1;depth++){
    const next=new Map();
    for(const state of frontier){
      if(Date.now()>=deadline)break;
      for(const {e,u} of adj.get(state.at)){
        // Do not double back immediately over a tucked crossing. Repeated
        // frame passes elsewhere are legal and penalised.
        if(e.index===state.last&&e.set===0)continue;
        if(!state.walk.length&&v.get(state.at).y<v.get(u).y)continue;
        const remaining=L-state.used;
        if(remaining<=e.d){retain(state,e,u,remaining);continue;}
        const mask=state.mask|edgeBit(e);
        // One immediate reversal on a frame is allowed; discourage repeated
        // shuttling here, while the master uses exact overlap costs.
        if(e.index===state.last&&state.walk[1]?.[0]===e.index)continue;
        const score=state.score+((state.mask&edgeBit(e))? -weights.repeat*e.d:uniqueWeight(e)*e.d)-(e.set===2?weights.sash*e.d:0)-(e.set===0?weights.connection*e.d:0);
        const used=state.used+e.d;
        const candidate={at:u,used,mask,score,walk:[[e.index,u,state.at,e.d],...state.walk],last:e.index,end:state.end};
        const key=u+'|'+Math.floor(used/200)+'|'+e.index;
        let bucket=next.get(key);if(!bucket)next.set(key,bucket=[]);
        if(bucket.some(x=>x.mask===mask&&x.used===used&&x.score>=score))continue;
        bucket.push(candidate);bucket.sort((a,b)=>b.score-a.score||b.used-a.used);
        if(bucket.length>beamWidth)bucket.pop();
        expanded++;
      }
    }
    if(Date.now()>=deadline)break;
    frontier=[...next.values()].flat();
    // Bound generation memory without constraining endpoint locations.
    if(frontier.length>35000)frontier.sort((a,b)=>b.score-a.score).length=35000;
  }
  const ranks=[...selected.values()].sort((a,b)=>b.score-a.score);
  // Preserve geometric diversity rather than retaining only the longest
  // outer-frame walks, which need not combine to cover all windows.
  const groups=new Map(), kept=[];
  for(const r of ranks){
    const k=r.first[0]+'|'+r.first[1]+'|'+(r.tail.at(-1)?.[2]??r.first[2]);
    const n=groups.get(k)??0;
    if(n<8){kept.push(r);groups.set(k,n+1);}
    if(kept.length>=poolLimit)break;
  }
  const chosen=new Set(kept);
  for(const r of ranks){if(kept.length>=poolLimit)break;if(!chosen.has(r))kept.push(r);}
  console.log('  socket',source+1,'owner',owner+1,':',kept.length,'columns from',selected.size,'walks;',expanded,'expanded');
  if(stats)stats.push({owner,labelsExpanded:expanded,candidates:kept.length,
    distinctWalkMasks:new Set(kept.map(r=>r.mask.toString())).size});
  return kept.map(r=>({owner,lo:r.lo,hi:r.hi,walk:[r.first,...r.tail],score:r.score}));
}
function anchor(p,window,other,reason){
  const w=config.windows.find(w=>w.name===window);
  return {...p,window,horizontal:p.y===other.y,corner:cornerAnchors.some(a=>a.x===p.x&&a.y===p.y&&a.window===window),offset:w?(p.x-mm(w.x))/1000:0,height:(floor-p.y)/1000,reasons:[reason]};
}
function routeOutput(c,controller,scenario,branch){
  const steps=c.walk.map(([i,u,v,d])=>trimmedStep(edges[i],u,v,d));
  const start=steps[0].from,end=steps.at(-1).to;
  const startWindow=steps[0].window||steps.find(s=>s.window)?.window||'';
  const endWindow=steps.at(-1).window||steps.findLast(s=>s.window)?.window||'';
  const anchors=[anchor(start,startWindow,steps[0].via[0]??steps[0].to,'Start'),anchor(end,endWindow,steps.at(-1).via.at(-1)??steps.at(-1).from,'End')];
  for(let i=0;i<steps.length;i++){
    const s=steps[i],n=steps[i+1];if(s.tucked){anchors.push(anchor(s.from,s.window,s.via[0]??s.to,'Post crossing'),anchor(s.to,s.window,s.via.at(-1)??s.from,'Post crossing'));}
    if(n&&s.window&&n.window&&((s.from.x===s.to.x)!==(n.from.x===n.to.x)))anchors.push(anchor(s.to,s.window,s.from,'Turn'));
  }
  const posts=c.walk.filter(([i])=>edges[i].preferred).map(([i])=>edges[i].window+(edges[i].window===g5?' '+edges[i].label.toLowerCase():''));
  const length=steps.reduce((a,s)=>a+s.length,0);
  return {id:String.fromCharCode(65+c.owner)+(scenario.branches[c.owner]===1?'':'_'+branch),owner:c.owner,outlet:config.outlets[controller.source].name,posts,length,spare:0,anchors,
    lead:(Math.abs(start.x-controller.x)+Math.max(0,floor-start.y))/1000,leadPoints:[point(controller.x,floor),point(start.x,floor),start],steps,
    initialFraction:c.walk[0][3]/edges[c.walk[0][0]].d};
}
function curtainLayout(){
  const w=config.windows.find(w=>w.name===g5),c=config.curtain;
  const projectedWidth=w.width-(w.optionalPosts??[]).length*((w.postWidth??config.postWidth)-config.postProjection);
  const fullTop=c.width>=projectedWidth-.001,drawnWidth=fullTop?w.width:w.width*c.width/projectedWidth;
  const left=mm(w.x+(w.width-drawnWidth)/2),right=left+mm(drawnWidth);
  const feed=config.outlets.flatMap((o,source)=>[{source,side:'left',header:left,jamb:mm(w.x),outlet:mm(o.x)},{source,side:'right',header:right,jamb:mm(w.x+w.width),outlet:mm(o.x)}]).map(a=>({...a,length:Math.abs(a.outlet-a.jamb)+floor+Math.abs(a.header-a.jamb)})).sort((a,b)=>a.length-b.length)[0];
  const shortage=Math.max(0,feed.length-mm(c.lead)),leadPath=[point(feed.outlet,floor),point(feed.jamb,floor),point(feed.jamb,0),point(feed.header,0)];
  let remaining=shortage,segment=0;while(segment<leadPath.length-2&&remaining>dist(leadPath[segment],leadPath[segment+1])){remaining-=dist(leadPath[segment],leadPath[segment+1]);segment++;}
  const [a,b]=leadPath.slice(segment,segment+2),extensionEnd=point(a.x+Math.sign(b.x-a.x)*remaining,a.y+Math.sign(b.y-a.y)*remaining);
  const x0=(mm(c.width)-(c.drops-1)*mm(c.dropSpacing))/2,firstLed=(mm(c.height)-(c.ledsPerDrop-1)*mm(c.ledSpacing))/2;
  return {left,right,top:0,bottom:mm(c.height),projectedWidth,fullTop,source:feed.source,side:feed.side,leadPath,extensionEnd,extensionSegment:segment,required:feed.length/1000,shortage:shortage/1000,drops:Array.from({length:c.drops},(_,i)=>({x:Math.round(left+(x0+i*mm(c.dropSpacing))*(right-left)/mm(c.width)),physicalX:x0+i*mm(c.dropSpacing),leds:Array.from({length:c.ledsPerDrop},(_,j)=>firstLed+j*mm(c.ledSpacing))}))};
}
function solveScenario(scenario){
  scenario={...scenario,branches:scenario.branches??Array(scenario.sets).fill(2)};
  const names=scenario.originalAssumption?'original':scenario.hybrid?'hybrid':scenario.id??String(scenario.sets);
  console.log('Solving',names);
  const path=tempFile('twinkly-continuous-'+names+'.json');
  let columns,result;
  if(direct){
    const warmStart=Date.now();
    const generationBudget=warmupTimeLimit*1000*0.4;
    // The beam keeps its existing JS generator. DP is generated by the
    // shared Python network solver from the same serialized native graph.
    // Omit beam columns in DP mode; cold sends an empty pool and zero budget.
    const ownerStats=[];
    const warmColumns=warmupMethod==="beam"?scenario.outlets.flatMap((_,owner)=>candidates(scenario,owner,warmStart+generationBudget*(owner+1)/scenario.outlets.length,ownerStats)):[];
    const generationSeconds=(Date.now()-warmStart)/1000;
    const input={edges,scenario,config,weights,timeLimit,solver,symmetryBreaking,routingMethod:"direct-arc",warmupMethod,
      ...(warmupMethod==="dp"?{}:{warmColumns,generationSeconds,generationMetrics:{
        owners:ownerStats,labelsExpanded:ownerStats.reduce((n,x)=>n+x.labelsExpanded,0)}}),
      warmupTimeLimit:coldStart?0:warmupTimeLimit};
    fs.writeFileSync(path,JSON.stringify(input));
    const execution=spawnSync(process.env.DECK_THE_HALLS_PYTHON??'python',['-m','deck_the_halls.network',path],{encoding:'utf8',maxBuffer:8*1024*1024});
    if(execution.status!==0)throw Error(execution.stderr+'\n'+execution.stdout);
    result=JSON.parse(execution.stdout);
  }else if(process.env.TWINKLY_COLLECT){
    const saved=JSON.parse(fs.readFileSync(path,'utf8'));
    if(JSON.stringify({...saved.config,scenarios:undefined})!==JSON.stringify({...config,scenarios:undefined})||JSON.stringify(saved.edges)!==JSON.stringify(edges)||JSON.stringify(saved.scenario)!==JSON.stringify(scenario))throw Error('Cached model is not current');
    columns=saved.columns;
    result=JSON.parse(fs.readFileSync('/tmp/tw-master-'+names+'.json','utf8'));
  }else{
    columns=scenario.outlets.flatMap((_,owner)=>candidates(scenario,owner));
    const input={edges,columns,scenario,config,weights,timeLimit};
    fs.writeFileSync(path,JSON.stringify(input));
    const execution=spawnSync(process.env.DECK_THE_HALLS_PYTHON??'python',['-m','deck_the_halls.optimisation',path],{encoding:'utf8',maxBuffer:8*1024*1024});
    if(execution.stderr)console.log(execution.stderr.trim());
    if(execution.status!==0)throw Error(execution.stderr+'\n'+execution.stdout);
    result=JSON.parse(execution.stdout);
  }
  const item=renderResult(result,scenario,columns);
  fs.writeFileSync(tempFile('twinkly-result-'+names+'.json'),JSON.stringify(item));
  return item;
}
function renderResult(result,scenario,columns){
  scenario={...scenario,branches:scenario.branches??Array(scenario.sets).fill(2)};
  if(!result.selected&&!result.routes)throw Error('No feasible incumbent: '+JSON.stringify(result));
  const controllers=scenario.outlets.map((source,owner)=>({source,x:result.controllers[owner],plug:mm(config.outlets[source].x),extension:0}));
  const indexes=Array(scenario.sets).fill(0);
  const routes=(result.routes??result.selected.map(i=>columns[i])).sort((a,b)=>a.owner-b.owner||((a.lo??0)-(b.lo??0))).map(c=>routeOutput(c,controllers[c.owner],scenario,++indexes[c.owner]));
  const curtain=scenario.hybrid?curtainLayout():undefined;
  const item={sets:scenario.sets,id:scenario.id,branches:scenario.branches,originalAssumption:scenario.originalAssumption,dedicatedG5Owner:scenario.dedicatedG5Owner,mode:'continuous-start',routingMethod:direct?'direct-arc':'candidate-pool',controllers,routes,curtain,benchmark:result.benchmark,outerAsymmetryWeight:config.outerAsymmetryWeight};
  const m=frameCoverage({...config,frameSegments},item);
  item.missing=m.segments.filter(s=>s.kind==='frame'&&!s.count&&!(curtain?.fullTop&&s.window===g5)).map(s=>({...s,length:dist(s.from,s.to)/1000}));
  item.uncovered=m.requiredDark;item.frameTotal=frameSegments.filter(s=>s.kind==='frame'&&!(curtain?.fullTop&&s.window===g5)).reduce((a,s)=>a+s.length,0);
  item.overlap=m.excess;item.oppositeFaces=0;const posts=routes.flatMap(r=>r.posts);item.repeatPosts=posts.length-new Set(posts).size;
  item.totalLightLength=routes.reduce((a,r)=>a+r.length,0)+m.curtainLED;item.routedLEDLength=item.totalLightLength;item.spareLEDLength=0;
  item.leadLength=scenario.originalAssumption?scenario.sets*config.originalStrand.lead:scenario.sets*config.powerLead+routes.length*config.branchLead+(curtain?config.curtain.lead:0);
  item.totalCableLength=item.totalLightLength+item.leadLength;
  return item;
}
const original={sets:config.originalStrand.outlets.length,outlets:config.originalStrand.outlets,branches:config.originalStrand.outlets.map(()=>1),originalAssumption:true};
const hybrid={...config.hybridScenario,hybrid:true};
const tasks=[['original',original],...config.scenarios.map(s=>[String(s.id??s.sets),s]),['hybrid',hybrid]];
if(process.argv.includes('--render-result')){
  const name=process.argv[process.argv.indexOf('--scenario-only')+1];
  const task=tasks.find(([n])=>n===name);if(!task)throw Error('Unknown scenario');
  const record=JSON.parse(fs.readFileSync(process.argv[process.argv.indexOf('--render-result')+1],'utf8'));
  const item=renderResult(record,task[1]);
  console.log(JSON.stringify({...config,scenarios:[item],frameSegments,cornerAnchors}));
  process.exit(0);
}
if(process.argv.includes('--scenario-only')){
  const name=process.argv[process.argv.indexOf('--scenario-only')+1],task=tasks.find(([n])=>n===name);if(!task)throw Error('Unknown scenario '+name);
  solveScenario(task[1]);process.exit(0);
}
// Assemble completed scenario-only runs without repeating their solves.
const results=Object.fromEntries(tasks.map(([name,s])=>{
  if(!process.argv.includes('--assemble-results'))return [name,solveScenario(s)];
  const modelPath='/tmp/twinkly-continuous-'+name+'.json',resultPath='/tmp/twinkly-result-'+name+'.json';
  const saved=JSON.parse(fs.readFileSync(modelPath,'utf8'));
  const scenario={...s,branches:s.branches??Array(s.sets).fill(2)};
  if((direct&&((saved.symmetryBreaking??true)!==symmetryBreaking||(saved.warmupMethod??"beam")!==warmupMethod))||(saved.solver??"highs")!==solver||(saved.routingMethod??"candidate-pool")!==(direct?"direct-arc":"candidate-pool")||JSON.stringify(saved.config)!==JSON.stringify(config)||JSON.stringify(saved.edges)!==JSON.stringify(edges)||JSON.stringify(saved.scenario)!==JSON.stringify(scenario)||fs.statSync(resultPath).mtimeMs<fs.statSync(modelPath).mtimeMs)throw Error('Missing or stale scenario result: '+name);
  return [name,JSON.parse(fs.readFileSync(resultPath,'utf8'))];
}));
const plan={...config,model:'continuous-start',benchmark:{solver,timeLimit,warmupTimeLimit,coldStart,warmupMethod,beamWidth,poolLimit,masterLimit:Number(process.env.TWINKLY_MASTER_LIMIT??220)},preferenceWeights:weights,scenarios:config.scenarios.map(s=>results[String(s.id??s.sets)]),hybrid:results.hybrid,assumption:results.original,cornerAnchors,frameSegments};
const alternatives=purchaseTradeoffs(plan);
const eligible=alternatives.filter(r=>r.eligible).sort((a,b)=>a.cost-b.cost);
const winner=eligible[0];
plan.purchaseOptimization={optimal:Boolean(winner&&winner.cost===0),best:winner?{package:{...winner.packageCounts,cost:winner.cost},routeKey:winner.route.curtain?'hybrid':String(winner.route.id??winner.route.sets)}:null,curtain:plan.hybrid.curtain,method:direct?'Enumerated hardware scenarios; fixed socket assignments and direct arc routing':'Enumerated hardware scenarios; fixed socket assignments and restricted route pools'};
fs.writeFileSync('site/plan.js','window.twinklyPlan = '+JSON.stringify(plan)+';\n');writeGraph();
