"""Local, username-scoped community optimization and offline review."""
import argparse, hashlib, json, os, re, subprocess
from pathlib import Path
import yaml
from validate import validate
from route_audit import audit_routes
from solve_game_room import solve
from visualise import build

ROOT=Path(__file__).resolve().parents[1]
DEFAULT=ROOT/'community/config.example.yaml'

def read(path):
    return yaml.safe_load(path.read_text())

def username(config):
    if config.get('username'): result=config['username']
    elif os.getenv('GITHUB_USER'): result=os.environ['GITHUB_USER']
    else:
        try: result=subprocess.check_output(['gh','api','user','--jq','.login'],cwd=ROOT,text=True,stderr=subprocess.DEVNULL,timeout=5).strip()
        except (OSError,subprocess.SubprocessError):
            try: remote=subprocess.check_output(['git','remote','get-url','origin'],cwd=ROOT,text=True,stderr=subprocess.DEVNULL).strip()
            except subprocess.CalledProcessError: remote=''
            m=re.search(r'github\.com[:/]([^/]+)/[^/]+',remote)
            if not m: raise ValueError('Set username in config or GITHUB_USER')
            result=m[1]
    if not isinstance(result,str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9-]*',result): raise ValueError('Invalid GitHub username')
    return result

def selected(config, root=ROOT):
    patterns=config.get('rooms')
    if patterns is None:
        user=username(config)
        patterns=[f'community/rooms/{user}-*.yaml',f'community/rooms/{user}-*.yml',f'community/submissions/{user}-*.json']
    if isinstance(patterns,str): patterns=[patterns]
    found={}
    for pattern in patterns:
        matches=sorted(root.glob(pattern))
        if not matches and config.get('rooms') is not None: raise ValueError(f'No room matches {pattern}')
        for p in matches:
            if p.suffix not in ('.yaml','.yml','.json') or not p.is_file(): continue
            if p.stem not in found: found[p.stem]=p
            elif config.get('rooms') is not None: raise ValueError(f'Duplicate room name: {p.stem}')
    if not found: raise ValueError('No matching rooms; configure rooms or username')
    return list(found.values())

def fingerprint(path,config):
    relevant={k:config.get(k) for k in ('inventories','routing_preferences','beam_width')}
    return hashlib.sha256(path.read_bytes()+json.dumps(relevant,sort_keys=True).encode()).hexdigest()

def inventories(data,config):
    products={p['id']:p for p in data['products']}
    if not products: raise ValueError('No products configured')
    for key,p in products.items():
        if key not in ('dots200','dots400') or p['powerLead']!=.9 or len(p['branches'])!=(1 if key=='dots200' else 2) or any(b['litLength']!=9.95 or b['lead']!=1.4 for b in p['branches']):
            raise ValueError(f'Unsupported product {key}: sampled optimizer currently supports measured Dots 200/400 only')
    options=config.get('inventories')
    if options is None:
        options={a['id']:a['layout']['productCounts'] for a in data.get('alternatives',[]) if a['layout'].get('productCounts') and 'only' not in a['id'] and 'no-h4' not in a['id']}
        if not options:
            options={f'{key}-{n}':{key:n} for key,p in products.items() for n in range(1,min(p['quantity'],3)+1)}
    seen=set()
    for name,counts in options.items():
        if not counts or any(k not in products or not isinstance(n,int) or n<1 or n>products[k]['quantity'] for k,n in counts.items()):
            raise ValueError(f'Invalid inventory {name}')
        signature=tuple(sorted(counts.items()))
        if signature in seen: raise ValueError(f'Duplicate inventory {name}')
        seen.add(signature)
    return options

def optimize(data,config):
    validate(data)
    if data.get('status')=='draft': raise ValueError('Cannot optimize a draft room')
    if not data['outlets']: raise ValueError('No outlets configured')
    prefs=data.setdefault('routingPreferences',{})
    prefs.update(config.get('routing_preferences') or {})
    if 'splitterVertices' not in prefs:
        roots=[]
        for o in data['outlets']:
            edges=[e for e in data['segments'] if o['vertex'] in (e['from'],e['to']) and e['target']=='connection' and e['length']<=.9]
            if len(edges)!=1: raise ValueError('Specify splitterVertices; expected one reachable lead edge per outlet')
            e=edges[0];roots.append(e['to'] if e['from']==o['vertex'] else e['from'])
        prefs['splitterVertices']=roots
    if len(prefs['splitterVertices'])!=len(data['outlets']): raise ValueError('One splitter vertex per outlet required')
    options=inventories(data,config)
    data['alternatives']=solve(data,beam_width=int(config.get('beam_width',8)),inventories=options)
    valid={'baseline','proposed'}&data.keys() | set(options)
    if 'preference' in data:
        p=data['preference']
        p['assessments']={k:v for k,v in p.get('assessments',{}).items() if k in valid}
        if p['choice'] not in valid: data.pop('preference')
    validate(data)
    if not all(a['valid'] for alt in data['alternatives'] for a in audit_routes(data,alt['layout'])): raise ValueError('Route audit failed')
    return data

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['optimize','render','review','export-yaml'])
    parser.add_argument('--config',type=Path,default=DEFAULT)
    args=parser.parse_args();config=read(args.config) or {}
    paths=selected(config)
    cache=ROOT/config.get('cache_dir','community/.cache');cache.mkdir(parents=True,exist_ok=True)
    results=[]
    for p in paths:
        print(f'{args.action}: {p.relative_to(ROOT)}',flush=True)
        data=read(p);validate(data)
        if args.action=='export-yaml':
            target=ROOT/'community/rooms'/f'{p.stem}.yaml'
            if target.exists(): raise ValueError(f'Refusing to overwrite {target}')
            target.parent.mkdir(exist_ok=True);target.write_text(yaml.safe_dump(data,sort_keys=False));continue
        output=cache/f'{p.stem}.json';meta=cache/f'{p.stem}.sha256'
        digest=fingerprint(p,config)
        if args.action in ('optimize','review'):
            data=optimize(data,config)
            output.write_text(json.dumps(data,indent=2)+'\n');meta.write_text(digest)
        elif meta.exists() and meta.read_text()==digest and output.exists():
            validate(read(output))
        else:
            # Recorded input layouts are valid preview data; never rerun the solver.
            output=cache/'recorded'/f'{p.stem}.json';output.parent.mkdir(exist_ok=True)
            output.write_text(json.dumps(data,indent=2)+'\n')
        results.append(output)
    if args.action in ('render','review'):
        output=ROOT/config.get('output','community-preview.html')
        output.parent.mkdir(parents=True,exist_ok=True);build(results,output)
        print(f'Open {output} (offline)')
if __name__=='__main__': main()
