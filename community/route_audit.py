"""Check modelled Dots route continuity and reconstruct shortest lead paths."""
import heapq
from collections import defaultdict

def audit_routes(data,layout):
    if not layout.get('strandSplitters'):return []
    edges={e['id']:e for e in data['segments']}
    adj=defaultdict(list)
    for e in edges.values():
        if e['target']=='avoid':continue
        for a,b,start,end in [(e['from'],e['to'],0,1),(e['to'],e['from'],1,0)]:
            adj[a].append((b,e['length'],dict(segment=e['id'],start=start,end=end)))
    def shortest(root):
        dist={root:0}; paths={root:[]};q=[(0,root)]
        while q:
            z,v=heapq.heappop(q)
            if z!=dist[v]:continue
            for w,l,p in adj[v]:
                n=z+l
                if n<dist.get(w,float('inf')):
                    dist[w]=n;paths[w]=paths[v]+[p];heapq.heappush(q,(n,w))
        return dist,paths
    groups=defaultdict(list)
    for p in layout['passes']:groups[p['strand']].append(p)
    result=[]
    for strand,ps in groups.items():
        source=layout['strandSockets'][strand];splitter=layout['strandSplitters'][strand]
        socket=data['outlets'][int(source[1:])-1]['vertex']
        pd,pp=shortest(socket);bd,bp=shortest(splitter)
        first=ps[0];e=edges[first['segment']]
        choices=[]
        for v,f in [(e['from'],0),(e['to'],1)]:
            if v in bd:
                tail=abs(first['start']-f)*e['length']
                choices.append((bd[v]+tail,bp[v]+([dict(segment=e['id'],start=f,end=first['start'])] if tail>1e-9 else [])))
        branch_l,branch_path=min(choices,key=lambda x:x[0])
        lit=sum(edges[p['segment']]['length']*abs(p['end']-p['start']) for p in ps)
        def endpoint(p,k):
            return edges[p['segment']]['from' if p[k]==0 else 'to'] if p[k] in (0,1) else None
        continuous=all(endpoint(p,'end') is not None and endpoint(p,'end')==endpoint(q,'start') for p,q in zip(ps,ps[1:]))
        valid=continuous and abs(lit-9.95)<1e-7 and pd[splitter]<=.9+1e-7 and branch_l<=1.4+1e-7
        result.append(dict(strand=strand,socket=source,lit_m=lit,power_m=pd[splitter],lead_m=branch_l,valid=valid,lead=pp[splitter]+branch_path,passes=ps))
    return result
