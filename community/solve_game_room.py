"""Sampled continuous route search for game room. No global optimality claim."""
import json,heapq
from itertools import product
from collections import defaultdict
from pathlib import Path
from validate import validate,metrics
P=Path(__file__).parent/'submissions/tungufoss-game-room.json'

def solve(d, omit_h4=False):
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
    excluded={'e50','e51'}|({'e1','e3','e4','e45'} if omit_h4 else set())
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
                score=cc+rw*(rr-mm.bit_count())-ow*oo.bit_count()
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
    def objective(m,o,r,c):
        return -m.bit_count()+c+rw*(r-m.bit_count())-ow*o.bit_count()
    local_rows=[[row for row in pool if not any(i in corner_edges for i,_,_ in row[-1])] for pool in rows]
    def evaluate(assignment,pools=rows,coverage_first=False):
        beam=[(0,0,0,0,[])]
        for socket in assignment:
            best={}
            for m,o,r,c,p in beam:
                for b,bo,br,bc,bp in pools[socket]:
                    u=m|b;v=o|bo;t=r+br;cc=c+bc
                    score=(-u.bit_count(),t-u.bit_count(),cc,-v.bit_count()) if coverage_first else objective(u,v,t,cc)
                    if u not in best or score<best[u][0]:best[u]=(score,v,t,cc,p+[bp])
            beam=sorted(((m,v,t,cc,p) for m,(_,v,t,cc,p) in best.items()),key=lambda a:(-a[0].bit_count(),a[2]-a[0].bit_count(),a[3],-a[1].bit_count()) if coverage_first else objective(*a[:4]))[:35]
        return min(beam,key=lambda a:objective(*a[:4])) if beam else None
    scenarios=[('one-dots400',{'dots400':1}),('two-dots200',{'dots200':2}),('dots400-plus-dots200',{'dots400':1,'dots200':1}),('two-dots400',{'dots400':2})]
    if omit_h4:scenarios=[('one-dots400-no-h4',{'dots400':1}),('dots400-plus-dots200-no-h4',{'dots400':1,'dots200':1})]
    alternatives=[]
    for id,counts in scenarios:
        controllers=[2]*counts.get('dots400',0)+[1]*counts.get('dots200',0)
        assignments=set()
        data_outlets=d['outlets']
        for sockets in product(range(len(data_outlets)),repeat=len(controllers)):
            if any(sockets.count(i)>o['receptacles'] for i,o in enumerate(data_outlets)):continue
            assignments.add(tuple(s for s,n in zip(sockets,controllers) for _ in range(n)))
        options=[]
        # Diversify the beam with a coverage-first, low-crossing seed search.
        # Every controller assignment is still compared using the same objective.
        for a in sorted(assignments):
            for pools,coverage_first in [(rows,False),(local_rows,True)]:
                result=evaluate(a,pools,coverage_first)
                if result is not None:options.append((result,a))
        (m,o,r,c,paths),assignment=min(options,key=lambda x:objective(*x[0][:4]))
        passes=[]
        for k,path in enumerate(paths):
            for i,a,b in path:passes.append(dict(segment=es[i]['id'],start=a/ls[i],end=b/ls[i],strand='ABCD'[k]))
        print(id,assignment,m.bit_count()/200,(r-m.bit_count())/200,flush=True)
        alternatives.append(dict(id=id,layout=dict(approximate=True,passes=passes,productCounts=counts,strandSockets={ 'ABCD'[k]:'S'+str(socket+1) for k,socket in enumerate(assignment)},strandSplitters={'ABCD'[k]:roots[socket] for k,socket in enumerate(assignment)})))
    return alternatives

if __name__=='__main__':
    d=json.loads(P.read_text())
    d['products']=[dict(id='dots200',quantity=2,powerLead=.9,branches=[dict(litLength=9.95,lead=1.4)],unitPrice=22999,currency='ISK'),dict(id='dots400',quantity=2,powerLead=.9,branches=[dict(litLength=9.95,lead=1.4)]*2,unitPrice=26999,currency='ISK')]
    d.setdefault('routingPreferences',{'connectionWeight':.2,'repeatedWeight':.1,'optionalWeight':.05});d['routingPreferences'].setdefault('splitterVertices',['v8','v22']);d['routingPreferences'].setdefault('cornerTraversalWeight',1.0)
    d['alternatives']=solve(d)+solve(d,omit_h4=True)
    d['notes']=[n for n in d['notes'] if not n.startswith(('Search:','Curtain:'))]
    d['notes'].append('Search: continuous 9.95 m lit walks, splitters at G7 right bottom corners, 0.50 m power-lead paths; 1.40 m maximum branch lead distance. No avoid edges or door threshold. All socket assignments evaluated; weighted required coverage, connection use, repetition and optional coverage. Sampled beam search, not proven optimal.')
    d['notes'].append('Curtain: consider a separate G7 curtain installation; the 3 m wide curtain exceeds the nominal 2 m window width, so no curtain route has been assumed feasible. Confirm fitting or use a narrower product. Never hang drops across the H4 opening.')
    validate(d);P.write_text(json.dumps(d,indent=2)+'\n')
