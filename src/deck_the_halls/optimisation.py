"""Exact interval-counting MILP over generated physical-graph walk columns.

The only partial traversal is the first; its length is uniquely determined
by the strand-length equality. Elementary intervals arise from candidate
endpoints, not a preselected spatial grid. HiGHS solves the restricted master.
"""
import json, math, sys, time, os
from collections import defaultdict
import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import coo_matrix

def solve_master(data):
    edges,cols,sc,config,w=(data[k] for k in ('edges','columns','scenario','config','weights'))
    B=sum(sc['branches'])
    L=round(1000*(config['originalStrand']['length'] if sc.get('originalAssumption') else config['branchLength']))
    g5=config['curtain']['window']
    # Keep a smaller, diverse master for interactive runs; this is a route
    # column limit, not a coordinate or vertex discretisation.
    limit=int(os.environ.get('TWINKLY_MASTER_LIMIT','220'))
    original_cols=cols
    if limit:
        indices=[]
        for owner in range(sc['sets']):
            own=sorted((i for i,c in enumerate(cols) if c['owner']==owner),key=lambda i:cols[i]['score'],reverse=True)
            groups=defaultdict(int); chosen=[]
            for i in own:
                c=cols[i]
                mask=tuple(sorted({j for j,_,_,_ in c['walk'] if edges[j]['set']==1}))
                if groups[mask]>=3:continue
                groups[mask]+=1;chosen.append(i)
                if len(chosen)>=limit:break
            indices.extend(chosen)
        cols=[cols[i] for i in indices]
    else: indices=list(range(len(cols)))
    n=len(cols)
    if not n: raise SystemExit('No route columns')

    # Each traversal is represented as an interval along the directed physical
    # edge's stored orientation, including multiple traversals of one edge.
    full=[defaultdict(int) for _ in edges]
    partial=[[] for _ in edges]
    cuts=[{0,e['d']} for e in edges]
    for i,c in enumerate(cols):
        assert sum(t[3] for t in c['walk'])==L
        for ei,u,v,d in c['walk']:
            e=edges[ei]
            if d==e['d']: full[ei][i]+=1
            else:
                a,b=(e['d']-d,e['d']) if u==e['i'] else (0,d)
                partial[ei].append((i,a,b))
                cuts[ei].update((a,b))

    # Align corresponding preferred mullion intervals to enforce the same
    # illumination pattern, not merely equal total metres.
    faces={e['window']:[] for e in edges if e['preferred']}
    for e in edges:
        if e['preferred']: faces[e['window']].append(e['index'])
    pairs=[]
    for group in config.get('postSymmetryGroups',[]):
        for a,b in zip(group,group[1:]):
            # Match every optional fixed edge on the two equivalent G8 windows.
            # Use local coordinates rather than just the preferred faces.
            windows={x['name']:x for x in config['windows']}
            def local(e,name):
                dx=round(windows[name]['x']*1000)
                return (e['kind'],e['from']['x']-dx,e['from']['y'],e['to']['x']-dx,e['to']['y'])
            left={local(e,a):e['index'] for e in edges if e['window']==a and e['set']==3}
            right={local(e,b):e['index'] for e in edges if e['window']==b and e['set']==3}
            pairs.extend((i,right[key]) for key,i in left.items() if key in right)
    if len(faces.get(g5,[]))==2:pairs.append(tuple(faces[g5]))
    for a,b in pairs:
        if edges[a]['d']==edges[b]['d']:
            cuts[a]|=cuts[b];cuts[b]|=cuts[a]

    def solve(require_outer):
        costs=[]; lb=[];ub=[]; integ=[]; rows=[]; lows=[];highs=[]
        def var(cost=0,lo=0,hi=1,integer=True):
            i=len(costs);costs.append(cost);lb.append(lo);ub.append(hi);integ.append(int(integer));return i
        def row(terms,lo=-np.inf,hi=np.inf):
            terms={k:v for k,v in terms.items() if v}
            if not terms:
                if not lo<=0<=hi:raise ValueError('infeasible empty row')
                return
            rows.append(terms);lows.append(lo);highs.append(hi)
        def add(terms,i,x):
            terms[i]=terms.get(i,0)+x
        for c in cols:
            cost=0
            for ei,_,_,d in c['walk']:
                e=edges[ei]
                if e['set']==0: cost+=w['connection']*d
                else:
                    cost+=(w['repeat']+w['congestion'])*d
                    if e['set']==2:cost+=w['sash']*d
            var(cost)
        ctrl=[]
        for owner,source in enumerate(sc['outlets']):
            socket=round(config['outlets'][source]['x']*1000)
            power=0 if sc.get('originalAssumption') else round(config['powerLead']*1000)
            lo,hi=socket-power,socket+power
            s=var(0,lo,hi,False);ctrl.append(s)
            own=[i for i,c in enumerate(cols) if c['owner']==owner]
            row({i:1 for i in own},sc['branches'][owner],sc['branches'][owner])
            for i in own:
                c=cols[i]
                if c['lo']>lo:
                    m=c['lo']-lo;row({s:1,i:-m},lo=lo)
                if c['hi']<hi:
                    m=hi-c['hi'];row({s:1,i:m},hi=hi)
        Y={};groups=defaultdict(list);postflags=[]
        # n_e(t) = full traversal count plus the selected first intervals.
        for e in edges:
            ei=e['index']
            if e['set']==0:continue
            # Tight bound from the maximum possible number of traversals by
            # the configured branches, including a possible partial traversal.
            counts=defaultdict(int,full[ei])
            for i,_,_ in partial[ei]:counts[i]+=1
            N=max(1,sum(sc['branches'][o]*max([counts[i] for i,c in enumerate(cols) if c['owner']==o] or [0]) for o in range(sc['sets'])))
            f=var(0,0,N,True)
            row({**{i:k for i,k in full[ei].items()},f:-1},0,0)
            sort=sorted(cuts[ei]);intervals=[]
            reward=w['outer'] if e['set']==1 else w['preferred'] if e['preferred'] else w['fixed'] if e['set']==3 else 0
            for a,b in zip(sort,sort[1:]):
                d=b-a
                required=(require_outer and e['set']==1 and not(sc.get('hybrid') and e['window']==g5)) or (sc.get('dedicatedG5Owner') is not None and e['window']==g5 and e['preferred'])
                y=var(-(reward+w['repeat']+w['congestion'])*d,int(required),1)
                z=var(-w['congestion']*d)
                terms={f:1}
                for i,l,r in partial[ei]:
                    if l<=a and r>=b:add(terms,i,1)
                row({**terms,y:-1},lo=0)
                row({**terms,y:-N},hi=0)
                row({**terms,z:-2},lo=0)
                row({**terms,z:-N},hi=1)
                intervals.append((a,b,y))
                groups[e['window'],e['set']].append((y,d))
            Y[ei]=intervals
        for a,b in pairs:
            if edges[a]['d']!=edges[b]['d']:continue
            for (l,r,y),(ll,rr,yy) in zip(Y[a],Y[b]):
                assert (l,r)==(ll,rr)
                row({y:1,yy:-1},0,0)
        # No optional mullion can be lit while an entire outer side is missing.
        if not require_outer:
            anypost=var()
            for e in edges:
                if e['set']!=3:continue
                for a,b,y in Y[e['index']]:row({y:1,anypost:-1},hi=0)
            for window in config['windows']:
                if sc.get('hybrid') and window['name']==g5:continue
                outer=groups[window['name'],1]
                sides=defaultdict(int)
                for e in edges:
                    if e['set']==1 and e['window']==window['name']:sides[e['label']]+=e['d']
                threshold=sum(d for _,d in outer)-min(sides.values())+1
                row({**{y:d for y,d in outer},anypost:-threshold},lo=0)
            # Penalise actual reflected interval mismatch. For the conditional
            # hard symmetry rule, a physical edge counts as lit if any of its
            # intervals is lit, even if its first traversal is partial.
            edge_lit={}
            for e in edges:
                if e['set']!=1:continue
                i=e['index']; g=var();edge_lit[i]=g
                ys=[y for _,_,y in Y[i]]
                for y in ys:row({y:1,g:-1},hi=0)
                row({g:1,**{y:-1 for y in ys}},hi=0)
            for window in config['windows']:
                name=window['name']
                if sc.get('hybrid') and name==g5:continue
                p=var()
                internal=[y for y,d in groups[name,3]]
                for y in internal:row({y:1,p:-1},hi=0)
                row({p:1,**{y:-1 for y in internal}},hi=0)
                es=[e for e in edges if e['set']==1 and e['window']==name]
                axis=round((2*window['x']+window['width'])*1000)
                for pos,e in enumerate(es):
                    for q in es[pos:]:
                        rail=e['label']==q['label'] and e['label'].endswith(' rail')
                        jamb=e['label'].endswith(' jamb') and q['label'].endswith(' jamb') and e['label']!=q['label']
                        if not(rail or jamb):continue
                        # Match physical edges with overlapping reflected spans.
                        # One physical edge can have more than one counterpart.
                        ea,eb=(axis-e['to']['x'],axis-e['from']['x']) if rail else (e['from']['y'],e['to']['y'])
                        qa,qb=(q['from']['x'],q['to']['x']) if rail else (q['from']['y'],q['to']['y'])
                        if e is not q and min(eb,qb)>max(ea,qa):
                            g,h=edge_lit[e['index']],edge_lit[q['index']]
                            row({g:1,h:-1,p:1},hi=1);row({h:1,g:-1,p:1},hi=1)
                        for a,b,y in Y[e['index']]:
                            start=e['from']['x'] if rail else e['from']['y']
                            al,ah=(axis-start-b,axis-start-a) if rail else (start+a,start+b)
                            for c,d,z in Y[q['index']]:
                                if y==z or e is q and y>z:continue
                                start2=q['from']['x'] if rail else q['from']['y']
                                overlap=min(ah,start2+d)-max(al,start2+c)
                                if overlap<=0:continue
                                t=var(config.get('outerAsymmetryWeight',10)*overlap)
                                row({y:1,z:-1,t:-1},hi=0);row({z:1,y:-1,t:-1},hi=0)
        # Same-type consistency is a soft preference, independent of wall
        # placement. Match overlapping intervals in local window coordinates.
        symmetry=config.get('symmetry',{})
        type_weight=float(symmetry.get('typeWeight',0))
        windows={v['name']:v for v in config['windows']}
        def compare_members(left,right,weight,hard=False,reflect=False):
            wl,wr=windows[left],windows[right]
            xl,xr=round(wl['x']*1000),round(wr['x']*1000)
            width=round(wl['width']*1000)
            for e in edges:
                if e['window']!=left or e['set'] not in (1,3):continue
                for q in edges:
                    if q['window']!=right or q['set']!=e['set']:continue
                    if e['preferred']!=q['preferred']:continue
                    ex,ey=e['from']['x']-xl,e['from']['y']
                    qx,qy=q['from']['x']-xr,q['from']['y']
                    eh=e['from']['y']==e['to']['y']
                    qh=q['from']['y']==q['to']['y']
                    if eh!=qh:continue
                    if eh:
                        if ey!=qy:continue
                    elif e['from']['x']==e['to']['x'] and q['from']['x']==q['to']['x']:
                        if (width-ex if reflect else ex)!=qx:continue
                    else:continue
                    for a,b,y in Y[e['index']]:
                        for d,f,z in Y[q['index']]:
                            if eh:
                                al,ah=(width-ex-b,width-ex-a) if reflect else (ex+a,ex+b)
                                bl,bh=qx+d,qx+f
                            else:al,ah,bl,bh=ey+a,ey+b,qy+d,qy+f
                            overlap=min(ah,bh)-max(al,bl)
                            if overlap<=0:continue
                            if hard:row({y:1,z:-1},0,0)
                            elif weight>0:
                                t=var(weight*overlap)
                                row({y:1,z:-1,t:-1},hi=0)
                                row({z:1,y:-1,t:-1},hi=0)
        for group in symmetry.get('typeGroups',[]):
            for i,left in enumerate(group):
                for right in group[i+1:]:
                    compare_members(left,right,type_weight)
        # Wall reflection is a separate soft score on matching geometric
        # members; legacy hard internal pairing remains in force.
        for left,right in symmetry.get('wallPairs',[]):
            compare_members(left,right,float(symmetry.get('wallWeight',0)),reflect=True)
        rr=[];cc=[];vv=[]
        for k,terms in enumerate(rows):
            for i,val in terms.items():rr.append(k);cc.append(i);vv.append(val)
        A=coo_matrix((vv,(rr,cc)),shape=(len(rows),len(costs))).tocsc()
        print(f'Master {len(costs)} columns, {len(rows)} rows, {A.nnz} nonzeros, outer={require_outer}',file=sys.stderr,flush=True)
        start=time.monotonic()
        res=milp(np.array(costs),integrality=np.array(integ),bounds=Bounds(lb,ub),constraints=LinearConstraint(A,lows,highs),options={'time_limit':data['timeLimit'],'mip_rel_gap':0.0})
        seconds=time.monotonic()-start
        if res.x is None:return {'status':int(res.status),'message':res.message,'requiredOuter':require_outer}
        # Lexicographic focal coverage: preserve the certified primary score.
        focal=config.get('focalCoverage',{})
        priorities={window['name']:float(focal.get('priorities',{}).get(window['name'],0)) for window in config['windows']}
        baseline=min(priorities.values(),default=0)
        secondary=np.zeros(len(costs))
        for e in edges:
            for a,b,y in Y.get(e['index'],[]):
                secondary[y]=-(priorities.get(e['window'],0)-baseline)*(b-a)
        focal_status='disabled'
        focal_seconds=0.0
        primary_score=float(res.fun)
        if focal.get('enabled',False) and np.any(secondary):
            focal_status='primary not certified'
            if res.status==0:
                from scipy.sparse import vstack
                # The existing objective has rational coefficients; tolerance
                # is in objective units (millimetres), not a relative gap.
                A2=vstack([A,coo_matrix(np.asarray(costs).reshape(1,-1))]).tocsc()
                start2=time.monotonic()
                tie=milp(secondary,integrality=np.array(integ),bounds=Bounds(lb,ub),
                    constraints=LinearConstraint(A2,[*lows,-np.inf],[*highs,primary_score+1e-6]),
                    options={'time_limit':data['timeLimit'],'mip_rel_gap':0.0})
                focal_seconds=time.monotonic()-start2
                focal_status='optimal in candidate pool' if tie.status==0 else 'not certified'
                if tie.x is not None and np.dot(costs,tie.x)<=primary_score+1e-6:
                    res.x=tie.x
        selected=[i for i in range(n) if res.x[i]>.5]
        if len(selected)!=B:return {'status':int(res.status),'message':'Invalid incumbent branch count'}
        return {'selected':[indices[i] for i in selected],'controllers':[float(res.x[i]) for i in ctrl],
                'benchmark':{'solver':'HiGHS (SciPy)','coldStart':True,'seconds':seconds,'finalGap':100*float(res.mip_gap or 0),'nodes':int(res.mip_node_count or 0),'rows':len(rows),'columns':len(costs),'samples':[],'status':'Optimal in candidate pool' if res.status==0 else 'Time limit (candidate pool)','candidatePool':n,'generatedPool':len(original_cols),'globallyCertified':False,'requiredOuter':require_outer,'primaryObjective':primary_score,'focalStatus':focal_status,'focalSeconds':focal_seconds,'focalCoverage':float(-secondary@res.x)/1000}}
    try: result=solve(True)
    except ValueError: result={'status':2,'message':'infeasible outer rows'}
    if 'selected' not in result:
        print('Full outer frame not found; solve outer-first formulation',file=sys.stderr,flush=True)
        result=solve(False)
    return result


def main():
    with open(sys.argv[1]) as stream:
        print(json.dumps(solve_master(json.load(stream))))

if __name__ == '__main__':
    main()
