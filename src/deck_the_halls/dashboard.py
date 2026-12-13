"""Local-only HiGHS runner. SQLite is the authoritative append-only run history."""
import hashlib
import json
import os
import platform
import secrets
import sqlite3
import subprocess
import sys
import threading
import time
import uuid
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import yaml

def dump(value):
    return json.dumps(value,allow_nan=False)

class Dashboard:
    def __init__(self,root,config,database):
        self.root=Path(root).resolve()
        self.config=Path(config).resolve()
        self.database=Path(database).resolve()
        self.database.parent.mkdir(parents=True,exist_ok=True)
        self.lock=threading.Lock()
        self.token=secrets.token_urlsafe(32)
        with self.db() as db:
            db.executescript("""
            CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT);
            CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY,created REAL,parameters TEXT,configuration TEXT,graph TEXT,changes TEXT);
            CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,run_id TEXT,created REAL,payload TEXT);
            CREATE TABLE IF NOT EXISTS snapshots(id INTEGER PRIMARY KEY,run_id TEXT,created REAL,payload TEXT,plan TEXT);
            """)
            db.execute("INSERT OR IGNORE INTO settings VALUES ('seed',?)",(str(secrets.randbelow(2000000000)),))
            self.seed=int(db.execute("SELECT value FROM settings WHERE key='seed'").fetchone()[0])
        self.active=None

    def db(self):
        return sqlite3.connect(self.database,timeout=30)

    def node(self,config,*args):
        return ["node",str(self.root/"solve-continuous.mjs"),"--config",str(config),*args]

    def event(self,run,payload):
        with self.db() as db:
            db.execute("INSERT INTO events(run_id,created,payload) VALUES (?,?,?)",(run,time.time(),dump(payload)))

    def review(self,content):
        import tempfile
        config=yaml.safe_load(content)
        if not isinstance(config,dict):raise ValueError("Expected YAML mapping")
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"config.yaml";path.write_text(content,encoding="utf-8")
            graph=json.loads(subprocess.check_output(self.node(path,"--graph-only"),cwd=self.root,text=True,timeout=20))
        return config,graph

    def begin(self,request):
        content=request["yaml"]
        config,graph=self.review(content)
        warm,mip,interval=(float(request[k])*60 for k in ("warm","mip","interval"))
        if not (0<=warm<=86400 and 0<mip<=86400 and 0<=interval<=86400):
            raise ValueError("Invalid time budgets")
        scenario=str(request["scenario"])
        if scenario not in [str(s.get("id",s["sets"])) for s in config["scenarios"]]+["original","hybrid"]:
            raise ValueError("Unknown scenario")
        with self.lock:
            if self.active:raise ValueError("A run is already active")
            run=uuid.uuid4().hex
            folder=self.database.parent/"runs"/run;folder.mkdir(parents=True)
            path=folder/"config.yaml";path.write_text(content,encoding="utf-8")
            params=dict(warmupSeconds=warm,mipSeconds=mip,snapshotSeconds=interval,scenario=scenario,seed=self.seed,solver="highs",logicalCPUs=os.cpu_count(),platform=platform.system(),python=platform.python_version(),configurationHash=hashlib.sha256(content.encode()).hexdigest())
            with self.db() as db:
                previous=db.execute("SELECT configuration,graph FROM runs ORDER BY created DESC LIMIT 1").fetchone()
                changes={}
                if previous:
                    old=yaml.safe_load(previous[0]); previous_graph=json.loads(previous[1])
                    changes={"changedTopLevelKeys":[k for k in sorted(set(old)|set(config)) if old.get(k)!=config.get(k)]}
                    for key in ("vertices","edges"):
                        before={dump(x) for x in previous_graph[key]}; after={dump(x) for x in graph[key]}
                        changes[key]={"added":len(after-before),"removed":len(before-after)}
                db.execute("INSERT INTO runs VALUES (?,?,?,?,?,?)",(run,time.time(),dump(params),content,dump(graph),dump(changes)))
            temporary=self.config.with_name(self.config.name+".dashboard.tmp")
            temporary.write_text(content,encoding="utf-8");temporary.replace(self.config)
            self.active=run
            threading.Thread(target=self.worker,args=(run,folder,params),daemon=True).start()
        return run

    def snapshot(self,run,folder,params,record):
        path=folder/"snapshot.json";path.write_text(dump(record),encoding="utf-8")
        plan=json.loads(subprocess.check_output(self.node(folder/"config.yaml","--network","--scenario-only",params["scenario"],"--render-result",str(path)),cwd=self.root,text=True,timeout=30))
        with self.db() as db:
            db.execute("INSERT INTO snapshots(run_id,created,payload,plan) VALUES (?,?,?,?)",(run,time.time(),dump(record),dump(plan)))

    def worker(self,run,folder,params):
        events=folder/"solver.jsonl";events.touch()
        env={**os.environ,"DECK_RUN_DIR":str(folder),"DECK_RUN_EVENTS":str(events),"SOLVER_RANDOM_SEED":str(self.seed),"WARMUP_TIME_LIMIT":str(params["warmupSeconds"]),"TIME_LIMIT":str(params["mipSeconds"]),"DECK_THE_HALLS_PYTHON":sys.executable}
        self.event(run,{"stage":"warming"})
        try:
            best=None;last=time.monotonic()
            with open(folder/"solver.log","w",encoding="utf-8") as log, events.open(encoding="utf-8") as stream:
                proc=subprocess.Popen(self.node(folder/"config.yaml","--network","--solver","highs","--scenario-only",params["scenario"]),cwd=self.root,env=env,stdout=log,stderr=log)
                while True:
                    line=stream.readline()
                    if line and not line.endswith("\n"):
                        stream.seek(stream.tell()-len(line.encode()));line=""
                    if line:
                        record=json.loads(line);self.event(run,{k:v for k,v in record.items() if k not in ("routes","controllers")})
                        if "routes" in record:
                            if best is None or record["stage"]=="final" or (record["requiredOuter"] and not best["requiredOuter"]) or (record["requiredOuter"]==best["requiredOuter"] and record["objective"]<=best["objective"]):
                                best=record
                            if record["stage"] in ("warmup","final"):
                                self.snapshot(run,folder,params,record);last=time.monotonic()
                        continue
                    if proc.poll() is not None:break
                    if best and params["snapshotSeconds"] and time.monotonic()-last>=params["snapshotSeconds"]:
                        self.snapshot(run,folder,params,best);last=time.monotonic()
                    time.sleep(.5)
            result=folder/("twinkly-result-"+params["scenario"]+".json")
            if proc.returncode or not result.exists():
                self.event(run,{"stage":"failed","message":"No final solution; see local solver.log. Saved incumbents remain available."})
            else:
                item=json.loads(result.read_text());self.event(run,{"stage":"complete","benchmark":item["benchmark"]})
        except Exception as exc:
            self.event(run,{"stage":"failed","message":str(exc)})
        finally:
            with self.lock:self.active=None

    def history(self,run=None):
        with self.db() as db:
            rows=db.execute("SELECT id,created,parameters,changes FROM runs ORDER BY created DESC").fetchall()
            result=[dict(id=r[0],created=r[1],parameters=json.loads(r[2]),changes=json.loads(r[3])) for r in rows]
            if not run:return result
            meta=next(r for r in result if r["id"]==run)
            meta["events"]=[dict(created=t,**json.loads(p)) for t,p in db.execute("SELECT created,payload FROM events WHERE run_id=? ORDER BY id",(run,))]
            meta["snapshots"]=[dict(id=i,created=t,stage=json.loads(p)["stage"]) for i,t,p in db.execute("SELECT id,created,payload FROM snapshots WHERE run_id=? ORDER BY id",(run,))]
            return meta

    def plan(self,index):
        with self.db() as db:
            return json.loads(db.execute("SELECT plan FROM snapshots WHERE id=?",(index,)).fetchone()[0])

    def export(self,run):
        info=self.history(run)
        with self.db() as db:
            info["configuration"]=yaml.safe_load(db.execute("SELECT configuration FROM runs WHERE id=?",(run,)).fetchone()[0])
            info["snapshots"]=[dict(created=t,**json.loads(p)) for t,p in db.execute("SELECT created,payload FROM snapshots WHERE run_id=? ORDER BY id",(run,))]
        return info

def serve(root,config,database,port=8765):
    app=Dashboard(root,config,database)
    class Handler(BaseHTTPRequestHandler):
        def send(self,data,kind="application/json",status=200):
            if not isinstance(data,bytes):data=dump(data).encode()
            self.send_response(status);self.send_header("Content-Type",kind);self.send_header("Cache-Control","no-store");self.send_header("X-Content-Type-Options","nosniff");self.end_headers();self.wfile.write(data)
        def do_GET(self):
            try:
                path=self.path
                if path=="/":
                    self.send((app.root/"site/local-dashboard.html").read_text().replace("__TOKEN__",app.token).encode(),"text/html; charset=utf-8")
                elif path=="/api/config":self.send({"yaml":app.config.read_text(),"seed":app.seed})
                elif path=="/api/history":self.send(app.history())
                elif path.startswith("/api/run/"):self.send(app.history(path.split("/")[-1]))
                elif path.startswith("/api/export/"):self.send(app.export(path.split("/")[-1]))
                elif path.startswith("/api/plan/"):self.send(app.plan(int(path.split("/")[-1])))
                elif path.startswith("/preview/"):
                    index=int(path.split("/")[-1])
                    self.send(("<!doctype html><meta charset=utf-8><canvas id='snapshot-map' style='width:100%'></canvas><script>window.twinklyPlan="+dump(app.plan(index)).replace("<","\\u003c")+"</script><script src='/coverage.js'></script><script src='/guide.js'></script><script>drawMap(document.getElementById('snapshot-map'),window.twinklyPlan.scenarios[0],{showAnchors:true})</script>").encode(),"text/html; charset=utf-8")
                elif path in ("/coverage.js","/guide.js","/assets/holly-border-horizontal.svg"):
                    self.send((app.root/"site"/path[1:]).read_bytes(),"image/svg+xml" if path.endswith(".svg") else "text/javascript")
                else:self.send({"error":"Not found"},status=404)
            except Exception as exc:self.send({"error":str(exc)},status=400)
        def do_POST(self):
            try:
                if self.headers.get("X-Dashboard-Token")!=app.token:raise ValueError("Invalid local token")
                n=int(self.headers.get("Content-Length","0"))
                if not 0<n<=2000000:raise ValueError("Invalid request size")
                request=json.loads(self.rfile.read(n))
                if self.path=="/api/review":
                    _,graph=app.review(request["yaml"]);self.send(graph)
                elif self.path=="/api/start":self.send({"id":app.begin(request)})
                else:self.send({"error":"Not found"},status=404)
            except Exception as exc:self.send({"error":str(exc)},status=400)
    print(f"Local dashboard: http://127.0.0.1:{port}",flush=True)
    ThreadingHTTPServer(("127.0.0.1",port),Handler).serve_forever()
