"""Direct arc-routing MILP; no candidate walks.

Lengths are integer millimetres. The first traversal can be partial on a
straight edge; subsequent traversals are complete. The last arc is explicitly
selected, so Euler-trail extraction cannot inadvertently end upwards.
"""
import json
import os
import sys
import time
from collections import Counter, defaultdict
import numpy as np
from .backends import solve_milp
from .coverage import MODEL_VERSION, edge_class, threshold_mm, symmetry_pairs
from .dp import accepted_mask, allowed_edge, candidate_settings, candidates as dp_candidates
from scipy.sparse import coo_matrix


def ordered_trail(counts, start, end, arcs):
    """Recover the Euler trail without making any optimisation decisions."""
    outgoing = defaultdict(list)
    for a, n in enumerate(counts):
        outgoing[arcs[a][1]].extend([a] * n)
    stack = [(start, None)]
    path = []
    while stack:
        v, a = stack[-1]
        if outgoing[v]:
            b = outgoing[v].pop()
            stack.append((arcs[b][2], b))
        else:
            stack.pop()
            if a is not None:
                path.append(a)
    path.reverse()
    at = start
    for a in path:
        if arcs[a][1] != at:
            raise ValueError("noncontinuous Euler trail")
        at = arcs[a][2]
    if at != end or len(path) != sum(counts):
        raise ValueError("disconnected arc solution")
    return path


def interchangeable_controller_groups(scenario, allowed_edge_masks):
    """Identical sockets, hardware/branch counts and eligibility in this model.

    Dedicated owners are kept distinct even if the input graph happens to
    make their allowed-edge masks equal. Extend this key if owner-specific
    hardware or constraints are added to the formulation.
    """
    groups = defaultdict(list)
    dedicated = scenario.get('dedicatedG5Owner')
    for owner, socket in enumerate(scenario['outlets']):
        key = (socket, scenario['branches'][owner], owner == dedicated,
               tuple(allowed_edge_masks[owner]),
               scenario.get('splitters',[None]*len(scenario['outlets']))[owner])
        groups[key].append(owner)
    return [members for members in groups.values() if len(members) > 1]


def solve_network(data):
    edges, sc, cfg, w = (data[k] for k in ('edges', 'scenario', 'config', 'weights'))
    data = dict(data)
    # Beam columns arrive from the native/community adapters. In DP mode
    # generate them here instead, so both graph sources exercise one Python
    # implementation; a cold run skips both generators. Reserve 40% of the
    # requested warm-up budget for generation and record actual elapsed time.
    settings = candidate_settings(cfg, data.get('warmupMethod'), data.get('warmupTimeLimit', 0))
    if settings['method'] == 'dp':
        data['warmColumns'], data['generationMetrics'] = dp_candidates(
            data, data['warmupTimeLimit'] * .4, settings)
        data['generationSeconds'] = data['generationMetrics']['generationSeconds']
    if settings['method'] == 'cold':
        data['warmupTimeLimit'] = 0
        data['warmColumns'] = []
    generation = {**settings, **data.get('generationMetrics', {}),
                  'generationSeconds': data.get('generationSeconds', 0),
                  'candidates': len(data.get('warmColumns', []))}

    # Compute a comparable threshold-credited diversity metric for both beam
    # and DP. A connection edge or subthreshold partial edge is not coverage.
    candidate_thresholds=[threshold_mm(e,i,cfg) if e['set'] else 0 for i,e in enumerate(edges)]
    masks=defaultdict(set)
    for candidate in data.get('warmColumns', []):
        try:
            masks[candidate['owner']].add(accepted_mask(candidate['walk'],edges,candidate_thresholds))
        except (IndexError,KeyError,ValueError):
            pass  # malformed candidates still fail the existing warm-MIP checks
    generation['distinctCoverageMasksByOwner']={str(i):len(masks[i]) for i in range(len(sc['outlets']))}
    L = round(1000 * (cfg['originalStrand']['length'] if sc.get('originalAssumption') else cfg['branchLength']))
    floor = round(cfg['floorY'] * 1000)
    lead = round(1000 * (cfg['originalStrand']['lead'] if sc.get('originalAssumption') else cfg['branchLead']))
    power = 0 if sc.get('originalAssumption') else round(1000 * cfg['powerLead'])
    g5 = cfg['curtain']['window']
    explicit = data.get('graphLeadDistances')
    def reachable_intervals(owner,u,v,d):
        distances=explicit[owner]
        a,b=distances.get(str(u)),distances.get(str(v))
        return [(max(1,d-lead+a),d) for _ in [0] if a is not None and a<=lead]+[(1,min(d,lead-b)) for _ in [0] if b is not None and b<lead]
    arcs = [(i, u, v) for i,e in enumerate(edges) for u,v in [(e['i'],e['j']), (e['j'],e['i'])]]
    vertices = {e[k]['id']: e[k] for e in edges for k in ('from','to')}
    incoming = {v:[a for a,(_,_,j) in enumerate(arcs) if j==v] for v in vertices}
    outgoing = {v:[a for a,(_,i,_) in enumerate(arcs) if i==v] for v in vertices}
    costs=[]; lb=[]; ub=[]; ints=[]; rows=[]; lows=[]; highs=[]
    def var(lo=0, hi=1, cost=0, integer=True):
        i=len(costs); costs.append(cost); lb.append(lo); ub.append(hi); ints.append(int(integer)); return i
    def row(terms, lo=0, hi=0):
        rows.append({i:c for i,c in terms.items() if c}); lows.append(lo); highs.append(hi)
    def combine(*parts):
        r=defaultdict(float)
        for part in parts:
            for i,c in part.items(): r[i]+=c
        return r
    def allowed(e,o):
        return allowed_edge(e,o,sc,cfg)
    controllers=[]; branches=[]; first_lengths=defaultdict(list); full_counts=defaultdict(list)
    if any(n>cfg['outlets'][s].get('receptacles',1) for s,n in Counter(sc['outlets']).items()):
        raise ValueError("socket capacity exceeded")
    for o,source in enumerate(sc['outlets']):
        socket=round(cfg['outlets'][source]['x']*1000)
        c=var(sc['splitters'][o],sc['splitters'][o]) if explicit is not None else var(socket-power,socket+power); controllers.append(c)
        for _ in range(sc['branches'][o]):
            x=[]; f=[]; p=[]; t=[]; q=[]; roots={}; active={}
            M=len(vertices)
            for a,(i,u,v) in enumerate(arcs):
                e=edges[i]; d=e['d']; A=vertices[u]; B=vertices[v]
                ok=allowed(e,o)
                cost=w['connection'] if e['set']==0 else w['repeat']+(w['sash'] if e['set']==2 else 0)
                x.append(var(0,L//d if ok else 0,cost*d))
                # A wrap can be traversed internally, but is not a first partial edge.
                straight=abs(A['x']-B['x'])+abs(A['y']-B['y'])==d
                intervals=reachable_intervals(o,u,v,d) if explicit is not None else []
                if explicit is not None and not straight:intervals=[(d,d) for lo,hi in intervals if lo<=d<=hi]
                f.append(var(0,int(ok and (bool(intervals) if explicit is not None else straight))))
                p.append(var(0,d,cost))
                t.append(var(0,int(ok and B['y']>=A['y'] and e['set']!=0),cost*d))
                q.append(var(0,M if ok else 0,integer=False))
                row({p[a]:1,f[a]:-d},-np.inf,0)
                row({p[a]:1,f[a]:-1},0,np.inf)
                row({q[a]:1,x[a]:-M},-np.inf,0)
                if explicit is not None:
                    # The complete start point lies on a declared graph edge.
                    # Reachability through either endpoint is a union of intervals.
                    selectors=[var() for _ in intervals] if ok else []
                    row(combine({j:1 for j in selectors},{f[a]:-1}))
                    row(combine({p[a]:1},{j:-lo for j,(lo,hi) in zip(selectors,intervals)}),0,np.inf)
                    row(combine({p[a]:1},{j:-hi for j,(lo,hi) in zip(selectors,intervals)}),-np.inf,0)
                else:
                    # Native room's continuous floor splitter geometry.
                    dx=(A['x']-B['x'])/d; dy=(A['y']-B['y'])/d
                    big=abs(socket-B['x'])+power+floor+2*d+lead
                    for sign in (-1,1):
                        row({c:-sign,p[a]:sign*dx-dy,f[a]:big},-np.inf,
                            lead-floor+B['y']-sign*B['x']+big)
                first_lengths[a].append(p[a])
                full_counts[i].extend([x[a],t[a]])
            row({i:1 for i in f},1,1); row({i:1 for i in t},1,1)
            row(combine({x[a]:edges[i]['d'] for a,(i,_,_) in enumerate(arcs)},
                        {t[a]:edges[i]['d'] for a,(i,_,_) in enumerate(arcs)}, {i:1 for i in p}),L,L)
            for v in vertices:
                active[v]=var(); roots[v]=var(0,M,integer=False)
                row(combine({x[a]:1 for a in outgoing[v]}, {x[a]:-1 for a in incoming[v]},
                            {f[a]:-1 for a in incoming[v]}, {t[a]:1 for a in outgoing[v]}))
                # Used internal vertices must receive one unit from first-arc destination.
                for a in set(incoming[v]+outgoing[v]):
                    row({x[a]:1,active[v]:-(L//edges[arcs[a][0]]['d'])},-np.inf,0)
                for a in incoming[v]: row({f[a]:1,active[v]:-1},-np.inf,0)
                for a in outgoing[v]: row({t[a]:1,active[v]:-1},-np.inf,0)
                row(combine({roots[v]:1},{f[a]:-M for a in incoming[v]}),-np.inf,0)
                row(combine({roots[v]:1,active[v]:-1},{q[a]:1 for a in incoming[v]},{q[a]:-1 for a in outgoing[v]}))
            branches.append((o,x,f,p,t))
    # Branch IDs are arbitrary within a controller. Controller IDs are
    # arbitrary only within a class with identical socket/hardware/eligibility.
    # These rows select representatives of label permutations, not aesthetic
    # lighting patterns, and do not perturb the objective.
    symmetry_enabled = data.get('symmetryBreaking', True)
    branch_order_rows = controller_order_rows = 0
    if symmetry_enabled:
        by_owner = defaultdict(list)
        for owner, _, f, _, _ in branches:
            by_owner[owner].append(f)
        def first_arc_terms(f, sign=1):
            return {j:sign*a for a,j in enumerate(f)}
        for fs in by_owner.values():
            for left,right in zip(fs,fs[1:]):
                row(combine(first_arc_terms(left),first_arc_terms(right,-1)),
                    -np.inf,0)
                branch_order_rows += 1
        masks = [[allowed(e,o) for e in edges] for o in range(len(controllers))]
        for group in interchangeable_controller_groups(sc,masks):
            for left,right in zip(group,group[1:]):
                # Integer millimetre positions are ordered first; if equal,
                # order the first branch's start arc (already branch-sorted).
                # The arc index lies in [0, len(arcs)-1], so this is an exact
                # lexicographic encoding without extra binary variables.
                row(combine({controllers[left]:len(arcs),controllers[right]:-len(arcs)},
                            first_arc_terms(by_owner[left][0]),
                            first_arc_terms(by_owner[right][0],-1)),
                    -np.inf,0)
                controller_order_rows += 1
    cover={}; lit={}; acceptable={}; thresholds={}
    for i,e in enumerate(edges):
        if e['set']==0: continue
        d=e['d']; counts=full_counts[i]; N=sum(ub[j] for j in counts)
        full=var(); row(combine({j:1 for j in counts},{full:-1}),0,np.inf)
        row(combine({j:1 for j in counts},{full:-N}),-np.inf,0)
        maxima=[]
        for a in (2*i,2*i+1):
            m=var(0,d); maxima.append(m)
            ps=first_lengths[a]; selectors=[var() for _ in ps]
            row({j:1 for j in selectors},1,1)
            for j,z in zip(ps,selectors):
                row({m:1,j:-1},0,np.inf)
                row({m:1,j:-1,z:d},-np.inf,d)
        reward=w['outer'] if e['set']==1 else w['preferred'] if e['preferred'] else w['fixed'] if e['set']==3 else 0
        y=var(0,d,-w['repeat']); cover[i]=y
        T=threshold_mm(e,i,cfg); thresholds[i]=T
        accepted=var(cost=-reward*d); acceptable[i]=accepted
        # Integer-mm exact iff: y >= T when accepted; y <= T-1 otherwise.
        row({y:1,accepted:-T},0,np.inf)
        row({y:1,accepted:-(d-T+1)},-np.inf,T-1)
        # Exact union = min(d, max suffix + max prefix + d*full).
        z=var(); row({y:1,maxima[0]:-1,maxima[1]:-1,full:-d},-np.inf,0)
        row({y:1,maxima[0]:-1,maxima[1]:-1,full:-d,z:3*d},0,np.inf)
        row({y:1,z:-d},0,np.inf)
        g=var(); lit[i]=g
        row({y:1,g:-d},-np.inf,0); row({y:1,g:-1},0,np.inf)
        if sc.get('dedicatedG5Owner') is not None and e['window']==g5 and e['preferred']:
            row({accepted:1},1,1)
    # Match preferred faces and corresponding optional edges between equal windows.
    faces=[i for i,e in enumerate(edges) if e['window']==g5 and e['preferred']]
    if len(faces)==2: row({acceptable[faces[0]]:1,acceptable[faces[1]]:-1})
    windows={v['name']:v for v in cfg['windows']}
    def local(e,name):
        offset=round(windows[name]['x']*1000)
        return (e['kind'],e['from']['x']-offset,e['from']['y'],e['to']['x']-offset,e['to']['y'])
    for group in cfg.get('postSymmetryGroups',[]):
        for a,b in zip(group,group[1:]):
            right={local(e,b):i for i,e in enumerate(edges) if e['window']==b and e['set']==3}
            for i,e in enumerate(edges):
                if e['window']==a and e['set']==3 and local(e,a) in right:
                    row({acceptable[i]:1,acceptable[right[local(e,a)]]:-1})
    # Aesthetic symmetry is independent of interchangeable branch labels.
    excluded=[i for i,e in enumerate(edges) if sc.get('hybrid') and e['window']==g5]
    pairs, symmetry_weights=symmetry_pairs(edges,cfg,excluded)
    differences={}
    for category, entries in pairs.items():
        for a,b in entries:
            u,v=acceptable[a],acceptable[b]
            delta=var(cost=symmetry_weights[category]*(edges[a]['d']+edges[b]['d'])/2,integer=False)
            differences[category,a,b]=delta
            row({delta:1,u:-1,v:1},0,np.inf)
            row({delta:1,u:1,v:-1},0,np.inf)
            row({delta:1,u:-1,v:-1},-np.inf,0)
            row({delta:1,u:1,v:1},-np.inf,2)
    outer=[i for i,e in enumerate(edges) if e['set']==1 and not(sc.get('hybrid') and e['window']==g5)]
    # Optional members only after all outer edges meet the coverage threshold.
    post=var()
    for i,e in enumerate(edges):
        if e['set']==3: row({lit[i]:1,post:-1},-np.inf,0)
    for i in outer: row({acceptable[i]:1,post:-1},0,np.inf)
    # The warm-up restricts the *same* direct MILP to candidate walks.
    # Its incumbent is therefore already expressed in the full variable space.
    from scipy.sparse import hstack, vstack
    from types import SimpleNamespace
    base_n=len(costs)
    rr=[];cc=[];vv=[]
    for r,terms in enumerate(rows):
        for j,c in terms.items(): rr.append(r);cc.append(j);vv.append(c)
    A=coo_matrix((vv,(rr,cc)),shape=(len(rows),base_n)).tocsc()
    solver=data.get('solver','highs')
    def lower_bounds(require_outer):
        lower=lb.copy()
        if require_outer:
            for i in outer: lower[acceptable[i]]=1
        return lower

    def restricted(require_outer, seconds):
        # A column specifies the physical route of exactly one branch. Link
        # only route variables; all original connectivity/coverage rows remain.
        candidates=defaultdict(list)
        arc_index={a:i for i,a in enumerate(arcs)}
        for c in data.get('warmColumns',[]):
            walk=c['walk']
            if len(walk)<2 or sum(step[3] for step in walk)!=L: continue
            try: ids=[arc_index[tuple(step[:3])] for step in walk]
            except KeyError: continue
            if any(walk[i][2]!=walk[i+1][1] for i in range(len(walk)-1)): continue
            if any(step[3]!=edges[step[0]]['d'] for step in walk[1:]): continue
            candidates[c['owner']].append((ids,walk[0][3],c.get('score',0)))
        # Shared heuristic thinning is deliberately identical for beam and
        # DP. It groups by traversed J1 edges (not the stricter accepted-mask
        # metric reported above) and caps the model size at 220 per owner.
        for owner,cs in candidates.items():
            groups=defaultdict(int); kept=[]
            for ids,length,score in sorted(cs,key=lambda c:c[2],reverse=True):
                mask=tuple(sorted({arcs[a][0] for a in ids if edges[arcs[a][0]]['set']==1}))
                if groups[mask]>=4:continue
                groups[mask]+=1; kept.append((ids,length))
                if len(kept)>=220:break
            candidates[owner]=kept
        extra=[]; n=base_n
        for owner,x,f,p,t in branches:
            valid=[]
            for ids,length in candidates[owner]:
                a,b=ids[0],ids[-1]
                if not ub[f[a]] or not ub[t[b]] or not 1<=length<=ub[p[a]]:continue
                counts=Counter(ids[1:-1])
                if any(count>ub[x[j]] for j,count in counts.items()):continue
                # Column coefficient vector in the original route variables:
                # f = chosen first directed arc, p = its illuminated mm,
                # t = chosen last arc, x = internal directed traversal counts.
                # All coverage/lead/symmetry variables remain free to the MIP;
                # no DP ranking score enters the restricted/full objective.
                terms={f[a]:1,p[a]:length,t[b]:1,**{x[j]:count for j,count in counts.items()}}
                valid.append((n,terms));n+=1
            if not valid:return None
            # Select exactly one column per branch. Equating each original
            # route variable to its selected-column coefficient preserves all
            # original constraints while restricting the possible walks.
            extra.append(({j:1 for j,_ in valid},1,1))
            links=defaultdict(dict)
            for j,terms in valid:
                for k,amount in terms.items():links[k][j]=-amount
            for k in x+f+p+t:extra.append(({k:1,**links[k]},0,0))
        er=[];ec=[];ev=[]
        for i,(terms,_,_) in enumerate(extra):
            for j,v in terms.items():er.append(i);ec.append(j);ev.append(v)
        B=vstack([hstack([A,coo_matrix((A.shape[0],n-base_n))]),coo_matrix((ev,(er,ec)),shape=(len(extra),n))]).tocsc()
        result=solve_milp(costs+[0]*(n-base_n),ints+[1]*(n-base_n),
            lower_bounds(require_outer)+[0]*(n-base_n),ub+[1]*(n-base_n),B,
            lows+[l for _,l,_ in extra],highs+[h for _,_,h in extra],seconds,solver)
        # Remove only the appended candidate-selection variables. The
        # resulting incumbent already has the full direct-MIP coordinates:
        # it must pass feasible() before being used for the unrestricted run.
        if result.x is not None:result.x=result.x[:base_n]
        return result

    def feasible(values,require_outer):
        if values is None:return False
        values=np.asarray(values); lo=np.asarray(lower_bounds(require_outer)); hi=np.asarray(ub)
        lhs=A@values; tol=1e-4
        return bool(np.all(values>=lo-tol) and np.all(values<=hi+tol) and
                    np.all(lhs>=np.asarray(lows)-tol) and np.all(lhs<=np.asarray(highs)+tol) and
                    np.all(np.abs(values[np.asarray(ints)==1]-np.rint(values[np.asarray(ints)==1]))<=tol))

    def extract(solution):
        values=np.rint(solution).astype(int)
        routes=[]
        for owner,x,f,p,t in branches:
            a=next(a for a,j in enumerate(f) if values[j]); b=next(a for a,j in enumerate(t) if values[j])
            path=ordered_trail([values[j] for j in x],arcs[a][2],arcs[b][1],arcs)
            routes.append({'owner':owner,'walk':[[*arcs[a],int(values[p[a]])],*[[*arcs[j],edges[arcs[j][0]]['d']] for j in path+[b]]]})
        return routes,[int(values[j]) for j in controllers]
    def coverage_metrics(solution):
        values=np.rint(solution).astype(int)
        totals=defaultdict(lambda:dict(actualMm=0,creditedMm=0,totalMm=0,acceptedEdges=0,edges=0))
        details=[]
        for i,y in cover.items():
            e=edges[i]; actual=int(values[y]); accepted=int(values[acceptable[i]])
            t=totals[edge_class(e)]
            t["actualMm"]+=actual; t["creditedMm"]+=accepted*e["d"]; t["totalMm"]+=e["d"]
            t["acceptedEdges"]+=accepted; t["edges"]+=1
            details.append(dict(index=i,actualMm=actual,thresholdMm=thresholds[i],accepted=bool(accepted)))
        symmetry={}
        for category, entries in pairs.items():
            n=len(entries); mismatches=sum(int(values[differences[category,a,b]]) for a,b in entries)
            symmetry[category]=dict(pairs=n,mismatches=mismatches,score=1-mismatches/n if n else None)
        return dict(modelVersion=MODEL_VERSION,coverageMetrics=dict(totals),edgeCoverage=details,symmetryMetrics=symmetry)

    def event(stage, values, outer, bound=None, **metrics):
        path=os.environ.get("DECK_RUN_EVENTS")
        if not path:return
        record={"stage":stage,"requiredOuter":outer,"bound":bound if bound is not None and np.isfinite(bound) else None,**metrics}
        if values is not None and feasible(values,outer):
            routes,positions=extract(values)
            record.update(routes=routes,controllers=positions,objective=float(np.dot(costs,values)),**coverage_metrics(values))
        with open(path,"a",encoding="utf-8") as stream:
            stream.write(json.dumps(record,allow_nan=False)+"\n")

    warm_start=time.monotonic()
    # Charge elapsed generation against the shared warm budget, including
    # cooperative cutoff overhead. Building/validating the model can add
    # elapsed overhead beyond the solver's own time limit.
    warm_budget=max(0,data.get('warmupTimeLimit',0)-data.get('generationSeconds',0))
    required=bool(sc.get('requireOuter',True))
    incumbent=None
    if warm_budget>0 and data.get('warmColumns'):
        # First look for full outer coverage, then a valid outer-first solution.
        trial=restricted(required,warm_budget/2 if required else warm_budget)
        if trial is not None and feasible(trial.x,required):incumbent=trial.x
        if incumbent is None and required:
            remaining=warm_budget-(time.monotonic()-warm_start)
            if remaining>0:
                trial=restricted(False,remaining)
                if trial is not None and feasible(trial.x,False):
                    incumbent=trial.x
                    # Do not silently equate a relaxed incumbent with full coverage.
                    required=False
    warm_seconds=time.monotonic()-warm_start+data.get('generationSeconds',0)
    warm_values=incumbent
    warm_obj=float(np.dot(costs,incumbent)) if incumbent is not None else None
    event("warmup",warm_values,required,seconds=warm_seconds,candidateGeneration=generation)
    start=time.monotonic()
    def run(require_outer,seconds,initial):
        matrix=A; low=lows; high=highs
        if initial is not None:
            # SciPy HiGHS has no MIP-start API: retain incumbent and add its
            # objective cutoff. Gurobi additionally receives the complete start.
            matrix=vstack([A,coo_matrix(np.asarray(costs).reshape(1,-1))]).tocsc()
            low=lows+[-np.inf];high=highs+[float(np.dot(costs,initial))+1e-6]
        event("mip-stage",None,require_outer)
        return solve_milp(costs,ints,lower_bounds(require_outer),ub,matrix,low,high,seconds,solver,
                          start=initial,callback=lambda x,b:event("mip",x,require_outer,b))
    # Full outer coverage has priority. A fallback warm incumbent never
    # prevents trying the full-outer formulation within the same MIP budget.
    budget=data['timeLimit']
    wants_full=bool(sc.get('requireOuter',True))
    full_status=None; full_code=None
    if wants_full and not required:
        trial=run(True,budget/2,None)
        full_status=trial.message; full_code=trial.status
        if feasible(trial.x,True):
            required=True
            incumbent=None  # fallback start is not feasible in this stage
            res=trial
        else:
            res=run(False,max(.001,budget-(time.monotonic()-start)),incumbent)
    else:
        res=run(required,budget/2 if required and incumbent is None else budget,incumbent)
        if not feasible(res.x,required) and incumbent is None and required and res.status in (1,2):
            full_status=res.message; full_code=res.status
            remaining=budget-(time.monotonic()-start)
            if remaining>0:
                required=False;res=run(False,remaining,None)
    candidate=res.x if feasible(res.x,required) else None
    objective=float(np.dot(costs,candidate)) if candidate is not None else None
    retained=incumbent is not None and (objective is None or objective>=warm_obj-1e-6)
    chosen=incumbent if retained else candidate
    if chosen is None:
        event('no-incumbent',None,required,seconds=time.monotonic()-start,status=int(res.status),message=res.message)
        return {'status':int(res.status),'message':res.message,'warmupSeconds':warm_seconds,'modelVersion':MODEL_VERSION, 'candidateGeneration':generation}
    best=float(np.dot(costs,chosen))
    bound=getattr(res,'mip_dual_bound',None)
    bound=float(bound) if bound is not None and np.isfinite(bound) else None
    gap=100*max(0,best-bound)/max(abs(best),1e-10) if bound is not None else None
    # A relaxed optimum is not a proof of the outer-first problem if the
    # full-coverage stage timed out without proving infeasibility.
    unresolved_full=wants_full and not required and full_code!=2
    reported_status=1 if unresolved_full and res.status==0 else int(res.status)
    event("final",chosen,required,bound,seconds=time.monotonic()-start,status=reported_status)
    routes,positions=extract(chosen)
    warm_record=None
    if warm_values is not None:
        warm_routes,warm_positions=extract(warm_values)
        warm_record={'routes':warm_routes,'controllers':warm_positions,**coverage_metrics(warm_values)}
    return {'routes':routes,'controllers':positions,
            'benchmark':{**coverage_metrics(chosen),'candidateGeneration':generation,'solver':res.solver+' direct arc MILP','solverBackend':data.get('solver','highs'),'randomSeed':int(os.environ.get('SOLVER_RANDOM_SEED','0')),'solverVersion':res.solver_version,'solverInterfaceVersion':res.interface_version,'bestBound':bound,'warmupSeconds':warm_seconds,'warmupObjective':warm_obj,'warmupSolution':warm_record,'warmupFeasible':warm_obj is not None,'fullOuterStageStatus':full_status,'improvement':None if warm_obj is None or (required and incumbent is None) else warm_obj-best,'incumbentSource':'heuristic' if retained else 'direct','warmStartMode':('native MIP start' if solver=='gurobi' or res.interface_version=='highspy' else 'incumbent cutoff (SciPy HiGHS)') if incumbent is not None else 'none','seconds':time.monotonic()-start,'finalGap':gap,
                         'nodes':int(res.mip_node_count or 0),'rows':len(rows),'columns':len(costs),'samples':[],
                         'status':'Optimal in direct formulation' if reported_status==0 else 'Time limit (full-coverage stage unresolved)' if unresolved_full and reported_status==1 else 'Time limit (direct formulation)' if reported_status==1 else res.message,
                         'globallyCertified':False,'symmetryBreaking':symmetry_enabled,'branchOrderingRows':branch_order_rows,'controllerOrderingRows':controller_order_rows,'requiredOuter':required,'primaryObjective':best}}


if __name__=='__main__':
    with open(sys.argv[1]) as stream:
        print(json.dumps(solve_network(json.load(stream))))
