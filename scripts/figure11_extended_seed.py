"""Build feasible warm-start columns from the matched two-set archive."""
import json, os, sqlite3, subprocess
from pathlib import Path

root=Path(__file__).resolve().parents[1]
source=Path(os.environ['FIGURE11_SEED_HISTORY'])
output=Path(os.environ['FIGURE11_REFERENCE_DIR']);output.mkdir(parents=True,exist_ok=True)
graph=json.loads(subprocess.check_output(['node','solve-continuous.mjs','--config','configs/figure11-extended.yaml','--graph-only'],cwd=root,text=True))
vertices={v['id']:v for v in graph['vertices']}
with sqlite3.connect(f'file:{source.resolve().as_posix()}?mode=ro',uri=True) as db:
    for mode in ('coverage','outer'):
        row=db.execute("SELECT result_json FROM figure11_attempts WHERE run_id=? AND scenario='D' AND mode=?",('github-50516514460-1',mode)).fetchone()
        if not row or not row[0]:raise RuntimeError('Missing matched baseline')
        routes=json.loads(row[0])['routes'];columns=[];extra=[]
        for route in routes:
            walk=[]
            for step in route['steps']:
                e=graph['edges'][step['edge']];i,j=e['i'],e['j'];end=step['to']
                if (vertices[i]['x'],vertices[i]['y'])==(end['x'],end['y']):u,v=j,i
                elif (vertices[j]['x'],vertices[j]['y'])==(end['x'],end['y']):u,v=i,j
                else:raise ValueError('Route does not end at a vertex')
                walk.append([step['edge'],u,v,round(step['length']*1000)])
            if sum(s[3] for s in walk)!=10000:raise ValueError('Unexpected branch length')
            columns.append(dict(owner=route['owner'],walk=walk,score=1e9))
            if route['owner']==1:extra.append(dict(owner=2,walk=walk,score=1e9))
        if len(extra)!=2:raise ValueError('Expected two branches at socket 2')
        for scenario,number in [('F',2),('G',1)]:
            (output/f'{scenario}-{mode}.json').write_text(json.dumps(columns+extra[:number]),encoding='utf-8')
