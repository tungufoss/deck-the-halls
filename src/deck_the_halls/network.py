"""Direct arc-routing MILP; no candidate walks.

Lengths are integer millimetres. The first traversal can be partial on a
straight edge; subsequent traversals are complete. The last arc is explicitly
selected, so Euler-trail extraction cannot inadvertently end upwards.
"""
import json
import sys
import time
from collections import Counter, defaultdict
import numpy as np
from .backends import solve_milp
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
               tuple(allowed_edge_masks[owner]))
        groups[key].append(owner)
    return [members for members in groups.values() if len(members) > 1]


def solve_network(data):
    edges, sc, cfg, w = (data[k] for k in ('edges', 'scenario', 'config', 'weights'))
    L = round(1000 * (cfg['originalStrand']['length'] if sc.get('originalAssumption') else cfg['branchLength']))
    floor = round(cfg['floorY'] * 1000)
    lead = round(1000 * (cfg['originalStrand']['lead'] if sc.get('originalAssumption') else cfg['branchLead']))
    power = 0 if sc.get('originalAssumption') else round(1000 * cfg['powerLead'])
    g5 = cfg['curtain']['window']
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
        if sc.get('hybrid') and e['window']==g5 and not (e['label']=='Bottom rail' or (e['kind']=='mullion-wrap' and e['from']['y']==floor)):
            return False
        d=sc.get('dedicatedG5Owner')
        return d is None or (e['window']==g5)==(o==d)
    controllers=[]; branches=[]; first_lengths=defaultdict(list); full_counts=defaultdict(list)
    if any(n>cfg['outlets'][s].get('receptacles',1) for s,n in Counter(sc['outlets']).items()):
        raise ValueError("socket capacity exceeded")
    for o,source in enumerate(sc['outlets']):
        socket=round(cfg['outlets'][source]['x']*1000)
        c=var(socket-power,socket+power); controllers.append(c)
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
                f.append(var(0,int(ok and straight)))
                p.append(var(0,d,cost))
                t.append(var(0,int(ok and B['y']>=A['y'] and e['set']!=0),cost*d))
                q.append(var(0,M if ok else 0,integer=False))
                row({p[a]:1,f[a]:-d},-np.inf,0)
                row({p[a]:1,f[a]:-1},0,np.inf)
                row({q[a]:1,x[a]:-M},-np.inf,0)
                # Start point = B + (A-B)*p/d. Manhattan lead from splitter.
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
    cover={}; lit={}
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
        y=var(0,d,-(reward+w['repeat'])); cover[i]=y
        # Exact union = min(d, max suffix + max prefix + d*full).
        z=var(); row({y:1,maxima[0]:-1,maxima[1]:-1,full:-d},-np.inf,0)
        row({y:1,maxima[0]:-1,maxima[1]:-1,full:-d,z:3*d},0,np.inf)
        row({y:1,z:-d},0,np.inf)
        g=var(); lit[i]=g
        row({y:1,g:-d},-np.inf,0); row({y:1,g:-1},0,np.inf)
        if sc.get('dedicatedG5Owner') is not None and e['window']==g5 and e['preferred']:
            row({y:1},d,d)
    # Match preferred faces and corresponding optional edges between equal windows.
    faces=[i for i,e in enumerate(edges) if e['window']==g5 and e['preferred']]
    if len(faces)==2: row({cover[faces[0]]:1,cover[faces[1]]:-1})
    windows={v['name']:v for v in cfg['windows']}
    def local(e,name):
        offset=round(windows[name]['x']*1000)
        return (e['kind'],e['from']['x']-offset,e['from']['y'],e['to']['x']-offset,e['to']['y'])
    for group in cfg.get('postSymmetryGroups',[]):
        for a,b in zip(group,group[1:]):
            right={local(e,b):i for i,e in enumerate(edges) if e['window']==b and e['set']==3}
            for i,e in enumerate(edges):
                if e['window']==a and e['set']==3 and local(e,a) in right:
                    row({cover[i]:1,cover[right[local(e,a)]]:-1})
    outer=[i for i,e in enumerate(edges) if e['set']==1 and not(sc.get('hybrid') and e['window']==g5)]
    # Strong outer-first preference: optional members only after complete outer frames.
    post=var()
    for i,e in enumerate(edges):
        if e['set']==3: row({lit[i]:1,post:-1},-np.inf,0)
    for i in outer: row({cover[i]:1,post:-edges[i]['d']},0,np.inf)
    start=time.monotonic()
    def run(require_outer):
        rr=[];cc=[];vv=[]
        for r,terms in enumerate(rows):
            for j,c in terms.items(): rr.append(r);cc.append(j);vv.append(c)
        A=coo_matrix((vv,(rr,cc)),shape=(len(rows),len(costs))).tocsc()
        lower=lb.copy()
        if require_outer:
            for i in outer: lower[cover[i]]=edges[i]['d']
        return solve_milp(costs,ints,lower,ub,A,lows,highs,data['timeLimit'],data.get('solver','highs'))
    required=bool(sc.get('requireOuter',True))
    res=run(required)
    if res.x is None and required and res.status in (1,2):
        required=False; res=run(False)
    if res.x is None: return {'status':int(res.status),'message':res.message}
    values=np.rint(res.x).astype(int)
    routes=[]
    for owner,x,f,p,t in branches:
        a=next(a for a,j in enumerate(f) if values[j]); b=next(a for a,j in enumerate(t) if values[j])
        path=ordered_trail([values[j] for j in x],arcs[a][2],arcs[b][1],arcs)
        routes.append({'owner':owner,'walk':[[*arcs[a],int(values[p[a]])],*[[*arcs[j],edges[arcs[j][0]]['d']] for j in path+[b]]]})
    return {'routes':routes,'controllers':[int(values[j]) for j in controllers],
            'benchmark':{'solver':res.solver+' direct arc MILP','solverBackend':data.get('solver','highs'),'solverVersion':res.solver_version,'solverInterfaceVersion':res.interface_version,'bestBound':float(res.mip_dual_bound) if getattr(res,'mip_dual_bound',None) is not None and np.isfinite(res.mip_dual_bound) else None,'seconds':time.monotonic()-start,'finalGap':100*float(res.mip_gap) if res.mip_gap is not None and np.isfinite(res.mip_gap) else None,
                         'nodes':int(res.mip_node_count or 0),'rows':len(rows),'columns':len(costs),'samples':[],
                         'status':'Optimal in direct formulation' if res.status==0 else 'Time limit (direct formulation)' if res.status==1 else res.message,
                         'globallyCertified':False,'symmetryBreaking':symmetry_enabled,'branchOrderingRows':branch_order_rows,'controllerOrderingRows':controller_order_rows,'requiredOuter':required,'primaryObjective':float(res.fun)}}


if __name__=='__main__':
    with open(sys.argv[1]) as stream:
        print(json.dumps(solve_network(json.load(stream))))
