"""Sampled continuous route search for game room. No global optimality claim."""
import json,heapq
from itertools import product, combinations
from collections import defaultdict
from pathlib import Path
from validate import validate,metrics
from symmetry import wall_planes,symmetry_pairs
P=Path(__file__).parent/'submissions/tungufoss-game-room.json'

def solve(d, inventory_ids=None, beam_width=35, inventories=None):
    pref=d.get("routingPreferences",{});cw=pref.get("connectionWeight",.2);rw=pref.get("repeatedWeight",.1);ow=pref.get("optionalWeight",.05)
    es=d['segments'];ls=[round(e['length']*200) for e in es];off=[];z=0
    for l in ls:off.append(z);z+=l
    # Charge additional cost to connection edges touching or crossing a wall boundary.
    # This is a preference, not a prohibition or a fixed outlet assignment.
    vertices={v['id']:v for v in d['vertices']}
    corner_weight=pref.get('cornerTraversalWeight',1.0)
    conn_weights=[];corner_edges=set()
    for e in es:
        a,b=sorted((vertices[e['from']]['x'],vertices[e['to']]['x']))
        crosses=any(a-1e-8<=x<=b+1e-8 for x in d.get('corners',[]))
        conn_weights.append(cw+corner_weight if crosses else cw)
        if crosses and e["target"]=="connection":corner_edges.add(len(conn_weights)-1)
    stationary_weight=pref.get('stationaryMullionWeight',.5)
    height=max((e['length'] for e in es if e['target']=='required' and abs(vertices[e['from']]['x']-vertices[e['to']]['x'])<1e-6),default=0)
    stationary_mask=0
    for i,e in enumerate(es):
        a,b=vertices[e['from']],vertices[e['to']]
        if e['target']=='optional' and abs(a['x']-b['x'])<1e-6 and abs(e['length']-height)<1e-6:
            stationary_mask|=((1<<ls[i])-1)<<off[i]
    excluded={e['id'] for e in es if any(o['vertex'] in (e['from'],e['to']) for o in d['outlets'])}
    adj=defaultdict(list)
    for i,e in enumerate(es):
        if e['id'] in excluded or e['target']=='avoid':continue
        adj[e['from']].append((i,0,ls[i],e['to']))
        adj[e['to']].append((i,ls[i],0,e['from']))
    def candidates(root):
        dist={root:0};q=[(0,root)]
        while q:
            z,v=heapq.heappop(q)
            if z!=dist[v]:continue
            for i,a,b,w in adj[v]:
                t=z+abs(b-a)
                if t<dist.get(w,10**9):dist[w]=t;heapq.heappush(q,(t,w))
        cand={}
        def walk(i,a,b,w,left,path,m,o,req,conn):
            step=min(left,abs(b-a))
            if not step:return
            end=a+(step if b>a else -step);bits=((1<<step)-1)<<(off[i]+min(a,end))
            target=es[i]['target'];mm=m|bits if target=='required' else m;oo=o|bits if target=='optional' else o
            rr=req+step if target=='required' else req;cc=conn+step*conn_weights[i] if target=='connection' else conn;p=path+[(i,a,end)]
            if step==left:
                score=cc+rw*(rr-mm.bit_count())-ow*oo.bit_count()-stationary_weight*(oo&stationary_mask).bit_count()
                if mm not in cand or score<cand[mm][0]:cand[mm]=(score,p,oo,rr,cc)
                return
            for j,c,f,u in adj[w]:
                if j!=i:walk(j,c,f,u,left-step,p,mm,oo,rr,cc)
        for i,e in enumerate(es):
            if e['id'] in excluded or e['target']=='avoid':continue
            l=ls[i];a,b=e['from'],e['to']
            for x in sorted(set(range(0,l+1,10))|{l,max(0,min(l,280-dist.get(a,99999))),max(0,min(l,l+dist.get(b,99999)-280))}):
                if min(dist.get(a,99999)+x,dist.get(b,99999)+l-x)>280:continue
                if x<l:walk(i,x,l,b,1990,[],0,0,0,0)
                if x>0:walk(i,x,0,a,1990,[],0,0,0,0)
        rows=[(m,oo,rr,cc,p) for m,(_,p,oo,rr,cc) in cand.items()]
        print(root,len(rows),'candidate masks',flush=True);return rows
    roots=pref.get('splitterVertices',['v8','v22']);rows=[candidates(root) for root in roots]
    # Type symmetry compares like-for-like translated edges, even across walls.
    tw=pref.get('typeSymmetryWeight',1.0)
    pair_masks=defaultdict(int)
    for group in pref.get('typeSymmetryGroups',[]):
        local=[]
        for l,r in group:
            by_geometry={}
            for i,e in enumerate(es):
                if e['target'] not in ('required','optional'):continue
                a,b=(vertices[e[k]] for k in ('from','to'))
                if min(a['x'],b['x'])<l-1e-6 or max(a['x'],b['x'])>r+1e-6:continue
                key=(e['target'],round(a['x']-l,5),round(a['y'],5),round(b['x']-l,5),round(b['y'],5),ls[i])
                by_geometry[key]=i
            local.append(by_geometry)
        for a,b in combinations(local,2):
            for key in a.keys()&b.keys():
                i,j=sorted((a[key],b[key]))
                pair_masks[(key[0],off[j]-off[i])]|=((1<<ls[i])-1)<<off[i]
    def type_mismatch(m,o):
        return sum(((bits^(bits>>shift))&mask).bit_count()*(1 if target=='required' else 1)
                   for (target,shift),mask in pair_masks.items() for bits in [m if target=='required' else o])
    type_mask=0
    for (target,shift),mask in pair_masks.items():
        if target=='required':type_mask|=mask|(mask<<shift)
    window_masks=[]
    for l,r in pref.get('windowRanges',[]):
        mask=0
        for i,e in enumerate(es):
            if e['target']=='required' and all(l-1e-6<=vertices[e[k]]['x']<=r+1e-6 for k in ('from','to')):
                mask|=((1<<ls[i])-1)<<off[i]
        if mask:window_masks.append((mask,mask.bit_count()))
    completeness=pref.get('windowCompletenessWeight',.35)
    type_coverage=pref.get('typeCoverageWeight',.5)
    # Wall-local balance uses corresponding reflected edge coverage lengths.
    # Exact reflected interval mismatch is reported separately in the viewer.
    wall_weight=pref.get('wallSymmetryWeight',0.25)
    idx={e['id']:i for i,e in enumerate(es)}
    wall_pairs=[]
    for wall in wall_planes(d):
        for a,b,_ in symmetry_pairs(d,wall):
            if a==b: continue
            i,j=idx[a],idx[b]
            wall_pairs.append((es[i]['target'],((1<<ls[i])-1)<<off[i],((1<<ls[j])-1)<<off[j]))
    def wall_mismatch(m,o):
        return sum(abs((bits&a).bit_count()-(bits&b).bit_count()) for target,a,b in wall_pairs for bits in [m if target=='required' else o])
    def objective(m,o,r,c):
        partial=sum(size-n for mask,size in window_masks if 0<(n:=(m&mask).bit_count())<size)
        return -m.bit_count()+wall_weight*wall_mismatch(m,o)+c+rw*(r-m.bit_count())-ow*o.bit_count()+tw*type_mismatch(m,o)+completeness*partial-type_coverage*(m&type_mask).bit_count()-stationary_weight*(o&stationary_mask).bit_count()
    local_rows=[[row for row in pool if not any(i in corner_edges for i,_,_ in row[-1])] for pool in rows]
    def evaluate(assignment,pools=rows,coverage_first=False,type_first=False):
        beam=[(0,0,0,0,[])]
        for socket in assignment:
            best={}
            for m,o,r,c,p in beam:
                for b,bo,br,bc,bp in pools[socket]:
                    u=m|b;v=o|bo;t=r+br;cc=c+bc
                    score=(-((u&type_mask).bit_count()),objective(u,v,t,cc)) if type_first else (-u.bit_count(),t-u.bit_count(),cc,-v.bit_count()) if coverage_first else objective(u,v,t,cc)
                    if u not in best or score<best[u][0]:best[u]=(score,v,t,cc,p+[bp])
            beam=[(m,v,t,cc,p) for m,(_,v,t,cc,p) in heapq.nsmallest(beam_width,best.items(),key=lambda item:item[1][0])]
        return min(beam,key=lambda a:objective(*a[:4])) if beam else None
    scenarios=[('one-dots200',{'dots200':1}),('one-dots400',{'dots400':1}),('two-dots200',{'dots200':2}),('dots400-plus-dots200',{'dots400':1,'dots200':1}),('two-dots400',{'dots400':2}),('three-dots400',{'dots400':3})]
    if inventories is not None: scenarios=list(inventories.items())
    alternatives=[]
    for id,counts in scenarios:
        if inventory_ids is not None and id not in inventory_ids:continue
        controllers=[2]*counts.get('dots400',0)+[1]*counts.get('dots200',0)
        if not controllers or sum(controllers)>6: raise ValueError('Supported inventories require 1–6 Dots branches')
        assignments=set()
        data_outlets=d['outlets']
        for sockets in product(range(len(data_outlets)),repeat=len(controllers)):
            if any(sockets.count(i)>o['receptacles'] for i,o in enumerate(data_outlets)):continue
            assignments.add(tuple(s for s,n in zip(sockets,controllers) for _ in range(n)))
        options=[]
        # Diversify the beam with a coverage-first, low-crossing seed search.
        # Every controller assignment is still compared using the same objective.
        for a in sorted(assignments):
            for pools,coverage_first,type_first in [(rows,False,False),(local_rows,True,False),(rows,False,True)]:
                result=evaluate(a,pools,coverage_first,type_first)
                if result is not None:options.append((result,a))
        # Re-score previously audited feasible routes with the same product inventory.
        # No window is required to be selected; all candidates share one objective.
        idx={e['id']:i for i,e in enumerate(es)}
        for alt in d.get('alternatives',[]):
            layout=alt['layout']
            if layout.get('productCounts')!=counts:continue
            oldpaths=[];assignment=[];m=o=r=c=0
            for strand in sorted(layout.get('strandSockets',{})):
                path=[]
                for p in [p for p in layout['passes'] if p['strand']==strand]:
                    i=idx[p['segment']];a=round(p['start']*ls[i]);b=round(p['end']*ls[i]);n=abs(b-a)
                    bits=((1<<n)-1)<<(off[i]+min(a,b));target=es[i]['target']
                    if target=='required':m|=bits;r+=n
                    elif target=='optional':o|=bits
                    elif target=='connection':c+=n*conn_weights[i]
                    path.append((i,a,b))
                oldpaths.append(path);assignment.append(int(layout['strandSockets'][strand][1:])-1)
            if tuple(assignment) in assignments and len(oldpaths)==sum(controllers):options.append(((m,o,r,c,oldpaths),tuple(assignment)))
        # For two independent single-strand products, seed exactly matching G7 coverage.
        if controllers==[1,1] and pair_masks and len(roots)==2:
            def signature(row):
                m,o,_,_,_=row
                return tuple((bits&mask)|((bits>>shift)&mask) for (target,shift),mask in pair_masks.items() for bits in [m if target=='required' else o])
            bysig={}
            for row in local_rows[1]:
                sig=signature(row)
                if sig not in bysig or objective(*row[:4])<objective(*bysig[sig][:4]):bysig[sig]=row
            for a in local_rows[0]:
                b=bysig.get(signature(a))
                if b is None:continue
                options.append(((a[0]|b[0],a[1]|b[1],a[2]+b[2],a[3]+b[3],[a[4],b[4]]),(0,1)))
        if not options: raise ValueError(f'No feasible sampled routes for inventory {id}')
        (m,o,r,c,paths),assignment=min(options,key=lambda x:objective(*x[0][:4]))
        passes=[]
        for k,path in enumerate(paths):
            for i,a,b in path:passes.append(dict(segment=es[i]['id'],start=a/ls[i],end=b/ls[i],strand='ABCDEF'[k]))
        print(id,assignment,m.bit_count()/200,(r-m.bit_count())/200,flush=True)
        alternatives.append(dict(id=id,layout=dict(approximate=True,passes=passes,productCounts=counts,strandSockets={ 'ABCDEF'[k]:'S'+str(socket+1) for k,socket in enumerate(assignment)},strandSplitters={'ABCDEF'[k]:roots[socket] for k,socket in enumerate(assignment)})))
    return alternatives

if __name__=='__main__':
    d=json.loads(P.read_text())
    d['products']=[dict(id='dots200',quantity=2,powerLead=.9,branches=[dict(litLength=9.95,lead=1.4)],unitPrice=22999,currency='ISK'),dict(id='dots400',quantity=2,powerLead=.9,branches=[dict(litLength=9.95,lead=1.4)]*2,unitPrice=26999,currency='ISK')]
    d.setdefault('routingPreferences',{'connectionWeight':.2,'repeatedWeight':.1,'optionalWeight':.05});d['routingPreferences'].setdefault('splitterVertices',['v8','v22']);d['routingPreferences'].setdefault('cornerTraversalWeight',1.0);d['routingPreferences'].setdefault('typeSymmetryWeight',1.0);d['routingPreferences'].setdefault('typeSymmetryGroups',[[[2.2,4.2],[7.2,9.2]]]);d['routingPreferences'].setdefault('typeCoverageWeight',.5);d['routingPreferences'].setdefault('windowCompletenessWeight',.35);d['routingPreferences'].setdefault('windowRanges',[[0,2],[2.2,4.2],[7.2,9.2]]);d['routingPreferences'].setdefault('stationaryMullionWeight',.5)
    d['alternatives']=solve(d,['one-dots400','two-dots200','dots400-plus-dots200','two-dots400'])
    d['notes']=[n for n in d['notes'] if not n.startswith(('Search:','Curtain:'))]
    d['notes'].append('Search: continuous 9.95 m lit walks, splitters at G7 right bottom corners, 0.50 m power-lead paths; 1.40 m maximum branch lead distance. No avoid edges or door threshold. All socket assignments evaluated; weighted required coverage, connection use, repetition, optional coverage and same-type symmetry. Sampled beam search, not proven optimal.')
    d['notes'].append('Curtain: consider a separate G7 curtain installation; the 3 m wide curtain exceeds the nominal 2 m window width, so no curtain route has been assumed feasible. Confirm fitting or use a narrower product. Never hang drops across the H4 opening.')
    validate(d);P.write_text(json.dumps(d,indent=2)+'\n')
