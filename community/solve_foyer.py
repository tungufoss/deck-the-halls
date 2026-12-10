"""Discrete route search for the foyer (5 mm length units, sampled start positions).
Each strand is a continuous 9.95 m walk; splitter at v10, reachable with
0.50 m of 0.90 m power lead. Each branch start is within 1.40 m of v10.
This is a feasible-candidate search, not a global optimality certificate.
"""
import json, heapq
from pathlib import Path
from collections import defaultdict
from validate import validate, metrics

P=Path(__file__).parent/'submissions/tungufoss-foyer.json'
def solve(d):
    es=d['segments']; adj=defaultdict(list); lengths=[]; offsets=[]; pos=0
    for i,e in enumerate(es):
        l=round(e['length']*200); lengths.append(l); offsets.append(pos); pos+=l
        if e['id'] not in ('e13','e14'):
            adj[e['from']].append((i,0,l,e['to']))
            adj[e['to']].append((i,l,0,e['from']))
    dist={'v10':0}; q=[(0,'v10')]
    while q:
        z,v=heapq.heappop(q)
        if z!=dist[v]:continue
        for i,a,b,w in adj[v]:
            t=z+abs(b-a)
            if t<dist.get(w,10**9):dist[w]=t;heapq.heappush(q,(t,w))
    candidates={}
    def walk(i,a,b,w,left,passes,mask,req,conn):
        l=lengths[i]; step=min(left,abs(b-a))
        if not step:return
        end=a+(step if b>a else -step)
        p=(i,a,end); bits=((1<<step)-1)<<(offsets[i]+min(a,end))
        required=es[i]['target']=='required'
        mm=mask|bits if required else mask
        rr=req+step if required else req; cc=conn+(0 if required else step)
        path=passes+[p]
        if step==left:
            key=mm
            score=(rr-mm.bit_count(),cc)
            if key not in candidates or score<candidates[key][0]:candidates[key]=(score,path)
            return
        for j,c,f,u in adj[w]:
            if j==i:continue
            walk(j,c,f,u,left-step,path,mm,rr,cc)
    for i,e in enumerate(es):
        if e['id'] in ('e13','e14'):continue
        l=lengths[i]; a,b=e['from'],e['to']
        for x in sorted(set(range(0,l+1,10))|{l,max(0,min(l,280-dist.get(a,99999))),max(0,min(l,l+dist.get(b,99999)-280))}):
            if min(dist.get(a,99999)+x,dist.get(b,99999)+l-x)>280:continue
            if x<l:walk(i,x,l,b,1990,[],0,0,0)
            if x>0:walk(i,x,0,a,1990,[],0,0,0)
    rows=[(m,s,p) for m,(s,p) in candidates.items()]
    print('candidate unique coverage masks',len(rows))
    beam=[(0,0,[])]
    results={}
    for n in range(1,5):
        best={}
        for m,total,paths in beam:
            for j,(b,score,p) in enumerate(rows):
                union=m|b; t=total+b.bit_count()+score[0]
                if union not in best or t<best[union][0]:best[union]=(t,paths+[j])
        beam=sorted(((m,t,p) for m,(t,p) in best.items()),key=lambda a:(-a[0].bit_count(),a[1]-a[0].bit_count()))[:80]
        m,t,paths=beam[0]
        passes=[]
        for k,j in enumerate(paths):
            for i,a,b in rows[j][2]:passes.append({'segment':es[i]['id'],'start':a/lengths[i],'end':b/lengths[i],'strand': 'ABCD'[k]})
        results[n]=passes
        print(n,'branches',m.bit_count()/200,'m unique', (t-m.bit_count())/200,'m repeated')
    return results

if __name__=='__main__':
    d=json.loads(P.read_text());r=solve(d)
    d['products']=[dict(id='dots200',quantity=2,powerLead=.9,branches=[dict(litLength=9.95,lead=1.4)],unitPrice=22999,currency='ISK'),dict(id='dots400',quantity=2,powerLead=.9,branches=[dict(litLength=9.95,lead=1.4)]*2,unitPrice=26999,currency='ISK')]
    d['alternatives']=[dict(id=id,layout=dict(approximate=True,passes=r[n],productCounts=counts,strandSockets={s:'S1' for s in 'ABCD'[:n]},strandSplitters={s:'v10' for s in 'ABCD'[:n]})) for id,n,counts in [('one-dots200',1,{'dots200':1}),('one-dots400',2,{'dots400':1}),('two-dots200',2,{'dots200':2}),('dots400-plus-dots200',3,{'dots400':1,'dots200':1}),('two-dots400',4,{'dots400':2})]]
    d['notes']=[x for x in d['notes'] if not x.startswith('Search:')]
    d['notes'].append('Search: 9.95 m continuous lit walks, shared splitter(s) at v10, 0.50 m power-lead route with 0.40 m slack; each branch starts within 1.40 m of v10. Sampled starts and beam search; no global optimality claim. Prices are reference estimates from the living-room project. No floor crossing at door.')
    validate(d); P.write_text(json.dumps(d,indent=2)+'\n')
    for a in d['alternatives']:print(a['id'],metrics({e['id']:e for e in d['segments']},a['layout'])['required'])
