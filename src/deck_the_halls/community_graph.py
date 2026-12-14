"""Normalise explicit community graphs into the existing direct arc MILP.

Socket and splitter assignments are fixed for a published inventory scenario.
Lead distances use declared network edge lengths, not free-space shortcuts.
"""
import argparse
from collections import Counter, defaultdict
import heapq
import json
import math
import os
from pathlib import Path
import time
import yaml

from .network import solve_network
from .dp import candidate_settings

KEYS={"required":1,"avoid":2,"optional":3,"connection":0}
def mm(v):return round(float(v)*1000)

def distances(adj,source):
    result={source:0}; queue=[(0,source)]
    while queue:
        d,u=heapq.heappop(queue)
        if d!=result[u]:continue
        for v,length,_ in adj[u]:
            nd=d+length
            if nd<result.get(v,math.inf):
                result[v]=nd;heapq.heappush(queue,(nd,v))
    return result

def config_from_submission(submission):
    products={p["id"]:p for p in submission["products"]}
    configs=[]
    for alt in submission["alternatives"]:
        layout=alt["layout"]; counts=layout["productCounts"]
        if any(k not in ("dots200","dots400") and n for k,n in counts.items()):
            raise ValueError("Unsupported community product")
        branches=[2]*counts.get("dots400",0)+[1]*counts.get("dots200",0)
        strands=list(dict.fromkeys(p["strand"] for p in layout["passes"]))
        if len(strands)!=sum(branches):raise ValueError("Published branch counts do not match inventory")
        outlets=[];splitters=[];offset=0
        for n in branches:
            ss=strands[offset:offset+n];offset+=n
            sockets={layout["strandSockets"][s] for s in ss}
            splits={layout["strandSplitters"][s] for s in ss}
            if len(sockets)!=1 or len(splits)!=1:raise ValueError("Branches of a controller must share socket and splitter")
            outlets.append(int(next(iter(sockets)).removeprefix("S"))-1)
            splitters.append(next(iter(splits)))
        configs.append(dict(id=alt["id"],sets=len(branches),branches=branches,outlets=outlets,splitterNames=splitters,requireOuter=True))
    specs={(mm(p["powerLead"]),mm(b["lead"]),mm(b["litLength"])) for p in products.values() for b in p["branches"]}
    if len(specs)!=1:raise ValueError("Mixed branch lengths/lead specifications not supported")
    power,lead,length=specs.pop()
    return {**{k:submission[k] for k in ("coverageThresholds","edgeCoverageThresholds","symmetry","warmupMethod","dpLabelLimit","dpPoolLimit") if k in submission},"communityGraph":submission,"scenarios":configs,"powerLead":power/1000,"branchLead":lead/1000,"branchLength":length/1000}

def normalise(config,scenario=None):
    room=config["communityGraph"]; raw=room["vertices"]
    if len({v["id"] for v in raw})!=len(raw):raise ValueError("Duplicate vertex IDs")
    vertices={v["id"]:dict(id=i+1,labelId=v.get("labelId",i+1),x=mm(v["x"]),y=mm(v["y"]),window="") for i,v in enumerate(raw)}
    sockets={o["vertex"] for o in room["outlets"]}
    edges=[];adj=defaultdict(list)
    for e in room["segments"]:
        a,b=vertices[e["from"]],vertices[e["to"]];d=mm(e["length"])
        if d<=0 or a["id"]==b["id"]:raise ValueError("Invalid physical segment")
        i=len(edges)
        edges.append(dict(index=i,i=a["id"],j=b["id"],**{"from":a,"to":b},d=d,length=d/1000,set=KEYS[e["target"]],role=e.get("role", ""),kind="graph",window="",label=e["id"],preferred=False,leadOnly=e["from"] in sockets or e["to"] in sockets))
        adj[a["id"]].append((b["id"],d,i));adj[b["id"]].append((a["id"],d,i))
    if scenario is None:return {"vertices":list(vertices.values()),"edges":edges}
    sc=dict(scenario);sc["splitters"]=[vertices[v]["id"] for v in sc["splitterNames"]]
    outlets=[dict(x=vertices[o["vertex"]]["x"]/1000,receptacles=o["receptacles"]) for o in room["outlets"]]
    if any(n>outlets[source]["receptacles"] for source,n in Counter(sc["outlets"]).items()):raise ValueError("Socket capacity exceeded")
    for source,split in zip(sc["outlets"],sc["splitters"]):
        if not 0<=source<len(outlets):raise ValueError("Invalid outlet index")
        socket=vertices[room["outlets"][source]["vertex"]]["id"]
        if distances(adj,socket).get(split,math.inf)>mm(config["powerLead"]):raise ValueError("Splitter is beyond power lead reach")
    reach=[{str(k):v for k,v in distances(adj,s).items()} for s in sc["splitters"]]
    prefs=room.get("routingPreferences",{})
    weights={"outer":10,"preferred":4,"fixed":prefs.get("optionalWeight",1),"sash":25,"repeat":prefs.get("repeatedWeight",.35),"connection":prefs.get("connectionWeight",.05)}
    cfg={**config,"outlets":outlets,"floorY":max(v["y"] for v in vertices.values())/1000,"windows":[],"curtain":{"window":None}}
    return dict(edges=edges,scenario=sc,config=cfg,weights=weights,graphLeadDistances=reach)

def candidates(data,seconds,stats=None):
    """Bounded reverse beam walks, in the same arc-index format as the MILP."""
    deadline=time.monotonic()+seconds; L=mm(data["config"]["branchLength"]); lead=mm(data["config"]["branchLead"])
    edges=data["edges"]; adj=defaultdict(list)
    for e in edges:
        if not e["leadOnly"]:
            adj[e["i"]].append((e["j"],e));adj[e["j"]].append((e["i"],e))
    results=[]; owners=len(data["scenario"]["outlets"])
    for owner,dist in enumerate(data["graphLeadDistances"]):
        stop=time.monotonic()+max(0,deadline-time.monotonic())/(owners-owner)
        frontier=[(0,0,v,[],frozenset()) for v in adj]; found={};expanded=0
        for depth in range(L//min(e["d"] for e in edges)+1):
            if not frontier or time.monotonic()>=stop:break
            buckets=defaultdict(list)
            for score,used,v,walk,seen in frontier:
                if time.monotonic()>=stop:break
                for u,e in adj[v]:
                    d=e["d"];i=e["index"];rem=L-used;expanded+=1
                    a,b=(e["from"],e["to"]) if u==e["i"] else (e["to"],e["from"])
                    if not walk and (e["set"]==0 or b["y"]<a["y"]):continue
                    reward=(10 if e["set"]==1 else 1 if e["set"]==3 else -25 if e["set"]==2 else -.05)
                    gain=reward*min(d,rem) if i not in seen else -.35*min(d,rem)
                    if rem<=d:
                        if not walk:continue
                        if rem!=d and abs(a["x"]-b["x"])+abs(a["y"]-b["y"])!=d:continue
                        if min(dist.get(str(u),math.inf)+d-rem,dist.get(str(v),math.inf)+rem)>lead:continue
                        route=[[i,u,v,rem],*walk]; key=(i,u,rem,tuple(sorted(seen)))
                        if key not in found or found[key]["score"]<score+gain:found[key]=dict(owner=owner,walk=route,score=score+gain)
                        continue
                    if walk and walk[0][0]==i and e["set"]==0:continue
                    state=(score+gain,used+d,u,[[i,u,v,d],*walk],seen|{i})
                    bucket=buckets[(u,(used+d)//200,i)];bucket.append(state);bucket.sort(key=lambda x:x[0],reverse=True);del bucket[5:]
            frontier=sorted((x for b in buckets.values() for x in b),key=lambda x:x[0],reverse=True)[:8000]
            if len(found)>12000:found=dict(sorted(found.items(),key=lambda x:x[1]["score"],reverse=True)[:6000])
        kept=sorted(found.values(),key=lambda x:x["score"],reverse=True)[:2600]
        results.extend(kept)
        if stats is not None:stats.append(dict(owner=owner,labelsExpanded=expanded,candidates=len(kept),
            distinctWalkMasks=len({tuple(sorted({s[0] for s in c["walk"]})) for c in kept})))
    return results

def render(config,scenario,record):
    data=normalise(config,scenario);edges=data["edges"];room=config["communityGraph"]
    names={i+1:v["id"] for i,v in enumerate(room["vertices"])}
    passes=[];sockets={};splitters={}; intervals=defaultdict(list); light=0
    for k,r in enumerate(record["routes"]):
        strand=str(k+1);owner=r["owner"];sockets[strand]="S"+str(scenario["outlets"][owner]+1);splitters[strand]=names[record["controllers"][owner]]
        for i,u,v,length in r["walk"]:
            e=edges[i];fraction=length/e["d"];start,end=(1-fraction,1) if u==e["i"] else (fraction,0)
            passes.append(dict(segment=e["label"],start=start,end=end,strand=strand))
            if e["set"]!=0:intervals[i].append(tuple(sorted((start,end))));light+=length/1000
    union=defaultdict(float);total=0
    for i,spans in intervals.items():
        end=0
        for a,b in sorted(spans):
            union[i]+=max(0,b-max(a,end))*edges[i]["length"];end=max(end,b)
        total+=union[i]
    frame=sum(e["length"] for e in edges if e["set"]==1);dark=frame-sum(union[i] for i,e in enumerate(edges) if e["set"]==1)
    return {"communityGraph":room,"layout":{"passes":passes,"strandSockets":sockets,"strandSplitters":splitters},"scenarios":[{"uncovered":max(0,dark),"frameTotal":frame,"overlap":max(0,light-total),"totalLightLength":sum(sum(x[3] for x in r["walk"]) for r in record["routes"])/1000,"benchmark":record.get("benchmark")}]}

def main():
    p=argparse.ArgumentParser();p.add_argument("--config",required=True);p.add_argument("--graph-only",action="store_true");p.add_argument("--network",action="store_true");p.add_argument("--solver",default="highs");p.add_argument("--scenario-only");p.add_argument("--render-result");p.add_argument("--warmup-method",choices=["beam","dp","cold"]);p.add_argument("--cold-start",action="store_true");args=p.parse_args()
    cfg=yaml.safe_load(Path(args.config).read_text(encoding="utf-8"))
    if args.graph_only:print(json.dumps(normalise(cfg)));return
    sc=next(s for s in cfg["scenarios"] if s["id"]==args.scenario_only)
    if args.render_result:print(json.dumps(render(cfg,sc,json.loads(Path(args.render_result).read_text()))));return
    data=normalise(cfg,sc);warm=float(os.environ.get("WARMUP_TIME_LIMIT","120"));start=time.monotonic()
    settings=candidate_settings(cfg,"cold" if args.cold_start else args.warmup_method,warm)
    data.update(warmupMethod=settings["method"],warmupTimeLimit=warm,timeLimit=float(os.environ.get("TIME_LIMIT","3000")),solver=args.solver)
    if settings["method"]=="beam":
        stats=[]
        data.update(warmColumns=candidates(data,warm*.4,stats),generationSeconds=time.monotonic()-start,
                    generationMetrics=dict(owners=stats,labelsExpanded=sum(s["labelsExpanded"] for s in stats)))
    # Legacy beam stays here for reproducible baseline comparisons. DP uses
    # the same shared generator and model translation as native room inputs;
    # its distinct lead semantics are encoded in graphLeadDistances.
    # In cold mode no pool is generated by either adapter or model.
    result=solve_network(data)
    path=Path(os.environ.get("DECK_RUN_DIR","."))/("twinkly-result-"+sc["id"]+".json")
    if "routes" not in result:print(json.dumps(result));return
    result["benchmark"]["graphInput"]="explicit community graph, fixed published splitters"
    result["benchmark"]["untranslatedPreferences"]=sorted(set(cfg["communityGraph"].get("routingPreferences",{}))-{"splitterVertices","connectionWeight","repeatedWeight","optionalWeight","typeSymmetryGroups","typeSymmetryWeight","windowRanges"})
    path.write_text(json.dumps(render(cfg,sc,result)["scenarios"][0]),encoding="utf-8")
if __name__=="__main__":main()
