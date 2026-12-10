"""Sampled continuous route search for game room. No global optimality claim."""
import json,heapq
from collections import defaultdict
from pathlib import Path
from validate import validate,metrics
P=Path(__file__).parent/'submissions/tungufoss-game-room.json'

def solve(d, omit_h4=False, split_sockets=False, local_walls=False):
    es=d['segments'];ls=[round(e['length']*200) for e in es];off=[];z=0
    for l in ls:off.append(z);z+=l
    excluded={'e50','e51'}|({'e1','e3','e4','e45'} if omit_h4 else set())|({'e47','e48'} if local_walls else set())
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
        def walk(i,a,b,w,left,path,m,o,req):
            step=min(left,abs(b-a))
            if not step:return
            end=a+(step if b>a else -step);bits=((1<<step)-1)<<(off[i]+min(a,end))
            target=es[i]['target'];mm=m|bits if target=='required' else m;oo=o|bits if target=='optional' else o
            rr=req+step if target=='required' else req;p=path+[(i,a,end)]
            if step==left:
                score=(rr-mm.bit_count(),-oo.bit_count())
                if mm not in cand or score<cand[mm][0]:cand[mm]=(score,p,oo,rr)
                return
            for j,c,f,u in adj[w]:
                if j!=i:walk(j,c,f,u,left-step,p,mm,oo,rr)
        for i,e in enumerate(es):
            if e['id'] in excluded or e['target']=='avoid':continue
            l=ls[i];a,b=e['from'],e['to']
            for x in sorted(set(range(0,l+1,10))|{l,max(0,min(l,280-dist.get(a,99999))),max(0,min(l,l+dist.get(b,99999)-280))}):
                if min(dist.get(a,99999)+x,dist.get(b,99999)+l-x)>280:continue
                if x<l:walk(i,x,l,b,1990,[],0,0,0)
                if x>0:walk(i,x,0,a,1990,[],0,0,0)
        rows=[(m,oo,rr,p) for m,(_,p,oo,rr) in cand.items()]
        print(root,len(rows),'candidate masks',flush=True);return rows
    rows=[candidates('v8'),candidates('v22')]
    def evaluate(assignment):
        beam=[(0,0,0,[])]
        for socket in assignment:
            best={}
            for m,o,r,p in beam:
                for b,bo,br,bp in rows[socket]:
                    u=m|b;v=o|bo;t=r+br
                    score=(t-u.bit_count(),-v.bit_count())
                    if u not in best or score<best[u][0]:best[u]=(score,v,t,p+[bp])
            beam=sorted(((m,v,t,p) for m,(_,v,t,p) in best.items()),key=lambda a:(-a[0].bit_count(),a[2]-a[0].bit_count(),-a[1].bit_count()))[:35]
        return beam[0]
    scenarios=[('one-dots400',{'dots400':1},[(0,0),(1,1)]),('dots400-plus-dots200',{'dots400':1,'dots200':1},[(0,0,1),(1,1,0),(0,0,0),(1,1,1)]),('two-dots400',{'dots400':2},[(0,0,1,1),(0,0,0,0),(1,1,1,1)])]
    if omit_h4:scenarios=[('one-dots400-no-h4',{'dots400':1},[(0,0),(1,1)]),('dots400-plus-dots200-no-h4',{'dots400':1,'dots200':1},[(0,0,1),(1,1,0),(0,0,0),(1,1,1)])]
    if split_sockets:scenarios=[("two-dots200-split-sockets",{"dots200":2},[(0,1)]),("dots400-plus-dots200-split-sockets",{"dots400":1,"dots200":1},[(0,0,1),(1,1,0)]),("two-dots400-split-sockets",{"dots400":2},[(0,0,1,1)])]
    if local_walls:scenarios=[('two-dots400-local-walls',{'dots400':2},[(0,0,1,1)]),('dots400-plus-dots200-local-walls',{'dots400':1,'dots200':1},[(0,0,1),(1,1,0)])]
    alternatives=[]
    for id,counts,assignments in scenarios:
        options=[(evaluate(a),a) for a in assignments]
        (m,o,r,paths),assignment=min(options,key=lambda x:(-x[0][0].bit_count(),x[0][2]-x[0][0].bit_count(),-x[0][1].bit_count()))
        passes=[]
        for k,path in enumerate(paths):
            for i,a,b in path:passes.append(dict(segment=es[i]['id'],start=a/ls[i],end=b/ls[i],strand='ABCD'[k]))
        print(id,assignment,m.bit_count()/200,(r-m.bit_count())/200,flush=True)
        alternatives.append(dict(id=id,layout=dict(approximate=True,passes=passes,productCounts=counts,strandSockets={ 'ABCD'[k]:'S'+str(socket+1) for k,socket in enumerate(assignment)},strandSplitters={'ABCD'[k]:('v8','v22')[socket] for k,socket in enumerate(assignment)})))
    return alternatives

if __name__=='__main__':
    d=json.loads(P.read_text())
    d['products']=[dict(id='dots200',quantity=2,powerLead=.9,branches=[dict(litLength=9.95,lead=1.4)],unitPrice=22999,currency='ISK'),dict(id='dots400',quantity=2,powerLead=.9,branches=[dict(litLength=9.95,lead=1.4)]*2,unitPrice=26999,currency='ISK')]
    d['alternatives']=solve(d)+solve(d,omit_h4=True)+solve(d,split_sockets=True)+solve(d,local_walls=True)
    d['notes']=[n for n in d['notes'] if not n.startswith(('Search:','Curtain:'))]
    d['notes'].append('Search: continuous 9.95 m lit walks, splitters at G7 right bottom corners, 0.50 m power-lead paths; 1.40 m maximum branch lead distance. No avoid edges or door threshold. Sampled starts and beam search, not proven optimal. Prices are reference estimates.')
    d['notes'].append('Curtain: consider a separate G7 curtain installation; the 3 m wide curtain exceeds the nominal 2 m window width, so no curtain route has been assumed feasible. Confirm fitting or use a narrower product. Never hang drops across the H4 opening.')
    validate(d);P.write_text(json.dumps(d,indent=2)+'\n')
