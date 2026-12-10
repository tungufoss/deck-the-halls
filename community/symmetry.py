"""Wall-local symmetry: corners partition the unfolded graph into planes."""
from bisect import bisect_right

def wall_planes(data):
    vertices={v['id']:v for v in data['vertices']}
    corners=sorted(data.get('corners',[]))
    walls=[{} for _ in range(len(corners)+1)]
    for e in data['segments']:
        if e['target'] not in ('required','optional'):continue
        a,b=(vertices[e[k]] for k in ('from','to'))
        i=bisect_right(corners,(a['x']+b['x'])/2)
        walls[i][e['id']]=e
    return walls

def symmetry_pairs(data,edges):
    """Compare only geometrically matching target edges reflected within a wall."""
    v={a['id']:(a['x'],a['y']) for a in data['vertices']}
    if not edges:return []
    xs=[v[e[k]][0] for e in edges.values() for k in ('from','to')]
    mid=(min(xs)+max(xs))/2
    def point(p):return tuple(round(x,5) for x in p)
    def mirror(p):return point((2*mid-p[0],p[1]))
    lookup={(e['target'],point(v[e['from']]),point(v[e['to']])):i for i,e in edges.items()}
    pairs=[];seen=set()
    for i,e in edges.items():
        a,b=mirror(v[e['from']]),mirror(v[e['to']])
        j=lookup.get((e['target'],a,b));reverse=False
        if j is None:j=lookup.get((e['target'],b,a));reverse=True
        if j is None or (j,i) in seen or abs(e['length']-edges[j]['length'])>1e-5:continue
        seen.add((i,j));pairs.append((i,j,reverse))
    return pairs

def symmetry_metrics(data,layout):
    result=[]
    for edges in wall_planes(data):
        pairs=symmetry_pairs(data,edges)
        intervals={}
        for p in layout.get('passes',[]):
            intervals.setdefault(p['segment'],[]).append(sorted((p['start'],p['end'])))
        mismatch=matched=0.
        for i,j,reverse in pairs:
            a=intervals.get(i,[]);b=intervals.get(j,[])
            if reverse:b=[(1-r,1-l) for l,r in b]
            cuts=sorted({0,1,*[x for p in a+b for x in p]})
            length=edges[i]['length']*(.5 if i==j else 1)
            matched+=length
            for l,r in zip(cuts,cuts[1:]):
                mid=(l+r)/2
                if any(x<=mid<=y for x,y in a)!=any(x<=mid<=y for x,y in b):mismatch+=(r-l)*length
        result.append({'matched_m':matched,'mismatch_m':mismatch,'pair_count':len(pairs)})
    return result

def type_symmetry_metrics(data,layout):
    """Translated corresponding edges of repeated window types, across walls."""
    from itertools import combinations
    v={a['id']:a for a in data['vertices']}
    intervals={}
    for p in layout.get('passes',[]):intervals.setdefault(p['segment'],[]).append(sorted((p['start'],p['end'])))
    results=[]
    for group in data.get('routingPreferences',{}).get('typeSymmetryGroups',[]):
        windows=[]
        for l,r in group:
            lookup={}
            for e in data['segments']:
                a,b=v[e['from']],v[e['to']]
                if e['target'] not in ('required','optional') or min(a['x'],b['x'])<l-1e-6 or max(a['x'],b['x'])>r+1e-6:continue
                k=(e['target'],round(a['x']-l,5),round(a['y'],5),round(b['x']-l,5),round(b['y'],5),round(e['length'],5))
                lookup[k]=e
            windows.append(lookup)
        mismatch=matched=0.;pairs=0
        for a,b in combinations(windows,2):
            for k in a.keys()&b.keys():
                x,y=intervals.get(a[k]['id'],[]),intervals.get(b[k]['id'],[])
                cuts=sorted({0,1,*[t for p in x+y for t in p]})
                matched+=a[k]['length'];pairs+=1
                for l,r in zip(cuts,cuts[1:]):
                    mid=(l+r)/2
                    if any(s<=mid<=t for s,t in x)!=any(s<=mid<=t for s,t in y):mismatch+=(r-l)*a[k]['length']
        results.append({'matched_m':matched,'mismatch_m':mismatch,'pair_count':pairs})
    return results
