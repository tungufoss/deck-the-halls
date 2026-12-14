"""Local-only HiGHS runner. SQLite is the authoritative append-only run history."""
import hashlib
import json
import os
import platform
import secrets
import signal
import sqlite3
import subprocess
import sys
import threading
import time
import uuid
from contextlib import contextmanager
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import yaml
from .community_graph import config_from_submission
from .coverage import MODEL_VERSION
from .dp import candidate_settings

def community_owner(data,path):
    owner=data.get("username") or data.get("owner") or data.get("author") or data.get("githubUsername") or path.stem.split("-",1)[0]
    if isinstance(owner,dict):owner=owner.get("login") or owner.get("username") or ""
    return str(owner).strip().lstrip("@").casefold()

def dump(value):
    return json.dumps(value,allow_nan=False)

def product_scenarios(config):
    """User-selected inventory, never purchase decision variables."""
    choices=[]
    for item in [*config["scenarios"],*([dict(config["hybridScenario"],id="hybrid",hybrid=True)] if config.get("hybridScenario") else [])]:
        branches=item.get("branches",[2]*item["sets"])
        if len(branches)!=item["sets"] or len(item["outlets"])!=item["sets"] or any(n not in (1,2) for n in branches):
            raise ValueError("Each Dots controller needs one or two branches and one socket")
        products={"dots200":branches.count(1),"dots400":branches.count(2),"curtain400":int(item.get("hybrid",False))}
        label=" + ".join(f"{n} × {name}" for name,n in [("Dots 200",products["dots200"]),("Dots 400",products["dots400"]),("Curtain 400",products["curtain400"])] if n)
        choices.append(dict(id=str(item.get("id",item["sets"])),label=label,products=products,outlets=item["outlets"],branches=branches))
    if len({c["id"] for c in choices})!=len(choices):raise ValueError("Scenario IDs must be unique")
    return choices

class Dashboard:
    def __init__(self,root,config,database):
        self.root=Path(root).resolve()
        self.config=Path(config).resolve()
        self.database=Path(database).resolve()
        self.database.parent.mkdir(parents=True,exist_ok=True)
        self.lock=threading.Lock()
        self.token=secrets.token_urlsafe(32)
        settings_path=self.root/"configs/global.yaml"
        settings=yaml.safe_load(settings_path.read_text(encoding="utf-8")) if settings_path.is_file() else {}
        settings=settings or {}
        self.username=str(settings.get("username","@tungufoss")).strip().lstrip("@").casefold()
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
        self.stop_requested=threading.Event()

    @contextmanager
    def db(self):
        connection=sqlite3.connect(self.database,timeout=30)
        try:
            yield connection
            connection.commit()
        except BaseException:
            connection.rollback()
            raise
        finally:
            connection.close()

    def node(self,config,*args):
        if yaml.safe_load(Path(config).read_text(encoding="utf-8")).get("communityGraph"):
            return [sys.executable,"-m","deck_the_halls.community_graph","--config",str(config),*args]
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
        # Store effective generation identity, not just requested flags.
        # Cold runs consume no warm budget; the worker subsequently receives
        # this resolved method while the saved YAML retains its own limits.
        generation=candidate_settings(config,request.get("warmupMethod"),warm)
        if generation["method"]=="cold":warm=0
        room=str(request.get("room") or config.get("roomName") or "Unnamed room").strip()
        if not room or len(room)>100:raise ValueError("Enter a room name (1–100 characters)")
        scenario=str(request["scenario"])
        selected=next((c for c in product_scenarios(config) if c["id"]==scenario),None)
        if selected is None:raise ValueError("Unknown product scenario")
        with self.lock:
            if self.active:raise ValueError("A run is already active")
            run=uuid.uuid4().hex
            folder=self.database.parent/"runs"/run;folder.mkdir(parents=True)
            path=folder/"config.yaml";path.write_text(content,encoding="utf-8")
            params=dict(modelVersion=MODEL_VERSION,candidateGeneration=generation,warmupSeconds=warm,mipSeconds=mip,snapshotSeconds=interval,scenario=scenario,room=room,products=selected["products"],productLabel=selected["label"],socketAssignments=selected["outlets"],seed=self.seed,solver="highs",logicalCPUs=os.cpu_count(),platform=platform.system(),python=platform.python_version(),configurationHash=hashlib.sha256(content.encode()).hexdigest())
            with self.db() as db:
                previous=db.execute("SELECT configuration,graph FROM runs WHERE coalesce(json_extract(parameters,'$.room'),'Unnamed room')=? ORDER BY created DESC LIMIT 1",(room,)).fetchone()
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
            self.stop_requested.clear()
            self.active=run
            threading.Thread(target=self.worker,args=(run,folder,params),daemon=True).start()
        return run

    def snapshot(self,run,folder,params,record):
        path=folder/"snapshot.json";path.write_text(dump(record),encoding="utf-8")
        plan=json.loads(subprocess.check_output(self.node(folder/"config.yaml","--network","--scenario-only",params["scenario"],"--render-result",str(path)),cwd=self.root,text=True,timeout=30))
        with self.db() as db:
            db.execute("INSERT INTO snapshots(run_id,created,payload,plan) VALUES (?,?,?,?)",(run,time.time(),dump(record),dump(plan)))

    def request_stop(self,run):
        with self.lock:
            if self.active!=run:raise ValueError("This run is not active")
            if not self.stop_requested.is_set():
                self.event(run,{"stage":"stop-requested","reason":"user_interrupt"})
                self.stop_requested.set()
        return {"requested":True}

    def worker(self,run,folder,params):
        events=folder/"solver.jsonl";events.touch()
        env={**os.environ,"DECK_RUN_DIR":str(folder),"DECK_RUN_EVENTS":str(events),"SOLVER_RANDOM_SEED":str(self.seed),"WARMUP_TIME_LIMIT":str(params["warmupSeconds"]),"TIME_LIMIT":str(params["mipSeconds"]),"DECK_THE_HALLS_PYTHON":sys.executable}
        self.event(run,{"stage":"warming"})
        proc=None
        try:
            best=None;last=time.monotonic()
            with open(folder/"solver.log","w",encoding="utf-8") as log, events.open(encoding="utf-8") as stream:
                proc=subprocess.Popen(self.node(folder/"config.yaml","--network","--solver","highs","--scenario-only",params["scenario"],"--warmup-method",params["candidateGeneration"]["method"]),cwd=self.root,env=env,stdout=log,stderr=log,**({"start_new_session":True} if os.name!="nt" else {"creationflags":subprocess.CREATE_NEW_PROCESS_GROUP}))
                interrupted=False
                while True:
                    if self.stop_requested.is_set() and proc.poll() is None and not interrupted:
                        interrupted=True
                        # Stop the whole Node/Python solver process tree. The worker
                        # continues draining already-written incumbent events.
                        if os.name=="nt":
                            subprocess.run(["taskkill","/PID",str(proc.pid),"/T","/F"],stdout=log,stderr=log,check=False)
                        else:
                            try:os.killpg(proc.pid,signal.SIGKILL)
                            except ProcessLookupError:pass
                        proc.wait(timeout=15)
                    line=stream.readline()
                    if line and not line.endswith("\n"):
                        if proc.poll() is not None:break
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
            if interrupted:
                if best:self.snapshot(run,folder,params,best)
                self.event(run,{"stage":"user-interrupt","reason":"user_interrupt","feasible":best is not None,"optimalityProven":False,"message":"Stopped by user. Last recorded feasible solution retained." if best else "Stopped by user before a feasible solution was recorded."})
            elif proc.returncode or not result.exists():
                prior=self.history(run)["events"]
                outcome=next((e for e in reversed(prior) if e.get("stage")=="no-incumbent"),None)
                if outcome:
                    status=outcome.get("status")
                    self.event(run,{"stage":"complete","benchmark":{"status":"Time limit reached (no feasible solution)" if status==1 else "Infeasible" if status==2 else outcome.get("message","No feasible solution"),"seconds":outcome.get("seconds"),"candidateGeneration":next((e.get("candidateGeneration") for e in prior if e.get("stage")=="warmup"),None)}})
                else:self.event(run,{"stage":"failed","message":"No final solution; see local solver.log. Saved incumbents remain available."})
            else:
                item=json.loads(result.read_text());self.event(run,{"stage":"complete","benchmark":item["benchmark"]})
        except Exception as exc:
            if proc is not None and proc.poll() is None:
                if os.name=="nt":subprocess.run(["taskkill","/PID",str(proc.pid),"/T","/F"],check=False)
                else:
                    try:os.killpg(proc.pid,signal.SIGKILL)
                    except ProcessLookupError:pass
                proc.wait()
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

    def inventory_preferences(self):
        with self.db() as db:
            row=db.execute("SELECT value FROM settings WHERE key='inventory_preferences'").fetchone()
        if row:return json.loads(row[0])
        config=yaml.safe_load(self.config.read_text())
        prices=config.get("purchasePrices",{})
        return {"currency":"ISK","prices":{k:prices.get(k,{}).get("isk") for k in ("dots200","dots400","curtain400")},"owned":{k:0 for k in ("dots200","dots400","curtain400")}}

    def save_inventory_preferences(self, value):
        keys=("dots200","dots400","curtain400")
        currency=str(value["currency"]).strip().upper()
        if len(currency)!=3 or not currency.isalpha():raise ValueError("Use a three-letter currency code")
        prices,owned={},{}
        for key in keys:
            price=value["prices"].get(key)
            if price is not None and (not isinstance(price,(int,float)) or not 0<=price<=1e12):
                raise ValueError("Price must be nonnegative or blank")
            quantity=value["owned"].get(key,0)
            if type(quantity) is not int or not 0<=quantity<=100000:raise ValueError("Owned quantity must be a nonnegative integer")
            prices[key]=price;owned[key]=quantity
        data={"currency":currency,"prices":prices,"owned":owned}
        with self.db() as db:
            db.execute("INSERT INTO settings VALUES ('inventory_preferences',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",(dump(data),))
        return data

    def gallery(self):
        """Read-only, compact summaries drawn from saved events and snapshots."""
        result=[]
        with self.db() as db:
            sequence={}
            for run in reversed(self.history()):
                rid=run["id"]
                events=[(t,json.loads(p)) for t,p in db.execute(
                    "SELECT created,payload FROM events WHERE run_id=? ORDER BY id",(rid,))]
                last=events[-1][1] if events else {}
                warm=next((e for _,e in events if e.get("stage")=="warmup"),{})
                benchmark=last.get("benchmark",{})
                snapshots=[]
                for i,t,p,plan in db.execute("SELECT id,created,payload,plan FROM snapshots WHERE run_id=? ORDER BY id",(rid,)):
                    record=json.loads(p)
                    item=json.loads(plan)["scenarios"][0]
                    snapshots.append(dict(id=i,created=t,stage=record["stage"],objective=record.get("objective"),
                        requiredOuter=record.get("requiredOuter"),darkOuter=item.get("uncovered"),
                        frameTotal=item.get("frameTotal"),overlap=item.get("overlap"),lightLength=item.get("totalLightLength")))
                latest=snapshots[-1] if snapshots else None
                stage=last.get("stage","queued")
                if stage not in ("complete","failed","user-interrupt") and rid!=self.active:stage="abandoned"
                params=run["parameters"]
                room=params.get("room","Unnamed room")
                products=params.get("products")
                key=(room,dump(products) if products is not None else params.get("scenario"))
                sequence[key]=sequence.get(key,0)+1
                raw_status=benchmark.get("status",stage)
                category=("optimal" if raw_status.startswith("Optimal") else "time-limit" if raw_status.startswith("Time limit") else stage)
                result.append(dict(**run,room=room,runNumber=sequence[key],statusCategory=category,stage=stage,status=raw_status,
                    warmupSeconds=warm.get("seconds"),mipSeconds=benchmark.get("seconds"),
                    gap=benchmark.get("finalGap"),bound=benchmark.get("bestBound"),
                    objective=benchmark.get("primaryObjective",latest.get("objective") if latest else None),
                    elapsedSeconds=max(0,(events[-1][0] if events else run["created"])-run["created"]),
                    snapshots=snapshots))
        return list(reversed(result))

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
                path=self.path.split("?",1)[0]
                if path=="/":
                    self.send((app.root/"site/local-dashboard.html").read_text().replace("__TOKEN__",app.token).encode(),"text/html; charset=utf-8")
                elif path=="/api/rooms":
                    rooms=[]
                    for f in sorted((app.root/"community/submissions").glob("*.json")):
                        data=json.loads(f.read_text(encoding="utf-8")); name=data.get("roomName") or f.stem.removeprefix("tungufoss-").replace("-"," ").title()
                        if community_owner(data,f)==app.username:rooms.append({"file":f.name,"name":name})
                    self.send(rooms)
                elif path=="/api/room":
                    from urllib.parse import parse_qs,urlsplit
                    source=Path(parse_qs(urlsplit(self.path).query).get("source",[""])[0]).name;f=app.root/"community/submissions"/source
                    if f.suffix!=".json" or not f.is_file():raise ValueError("Unknown community room")
                    self.send(json.loads(f.read_text(encoding="utf-8")))
                elif path=="/api/config":
                    from urllib.parse import parse_qs,urlsplit
                    source=parse_qs(urlsplit(self.path).query).get("source",[""])[0]
                    if source:
                        f=(app.root/"community/submissions"/Path(source).name)
                        if f.suffix!=".json" or not f.is_file():raise ValueError("Unknown community room")
                        data=json.loads(f.read_text(encoding="utf-8"));config=config_from_submission(data);config["roomName"]=data.get("roomName") or f.stem.removeprefix("tungufoss-").replace("-"," ").title()
                        content=yaml.safe_dump(config,sort_keys=False,allow_unicode=True)
                    else:content=app.config.read_text(encoding="utf-8");config=yaml.safe_load(content)
                    self.send({"yaml":content,"roomName":config.get("roomName","Unnamed room"),"seed":app.seed,"scenarios":product_scenarios(config)})
                elif path=="/history":self.send((app.root/"site/run-history.html").read_text().replace("__TOKEN__",app.token).encode(),"text/html; charset=utf-8")
                elif path=="/api/inventory":self.send(app.inventory_preferences())
                elif path=="/api/gallery":self.send(app.gallery())
                elif path=="/api/history":self.send(app.history())
                elif path.startswith("/api/run/"):self.send(app.history(path.split("/")[-1]))
                elif path.startswith("/api/export/"):self.send(app.export(path.split("/")[-1]))
                elif path.startswith("/api/plan/"):self.send(app.plan(int(path.split("/")[-1])))
                elif path.startswith("/preview/"):
                    index=int(path.split("/")[-1])
                    plan=app.plan(index)
                    if "communityGraph" in plan:
                        payload=dump(plan).replace("<","\\u003c")
                        self.send(("<!doctype html><meta charset=utf-8><svg id='map' style='width:100%;height:auto'></svg><script src='/community-layout.js'></script><script>const plan="+payload+";drawCommunityLayout(document.getElementById('map'),{submission:plan.communityGraph,choice:{layout:plan.layout},title:'Saved installation'})</script>").encode(),"text/html; charset=utf-8")
                        return
                    self.send(("<!doctype html><meta charset=utf-8><canvas id='snapshot-map' style='width:100%'></canvas><script>window.twinklyPlan="+dump(app.plan(index)).replace("<","\\u003c")+"</script><script src='/coverage.js'></script><script src='/guide.js'></script><script>drawMap(document.getElementById('snapshot-map'),window.twinklyPlan.scenarios[0],{showAnchors:true})</script>").encode(),"text/html; charset=utf-8")
                elif path in ("/coverage.js","/guide.js","/community-layout.js","/assets/holly-border-horizontal.svg","/assets/sjonabok-edging.svg","/img/hi/favicon.svg","/img/hi/hi_named_logo-en.svg","/assets/pallas-athena-watermark.png"):
                    self.send((app.root/"site"/path[1:]).read_bytes(),"image/svg+xml" if path.endswith(".svg") else "image/png" if path.endswith(".png") else "text/javascript")
                else:self.send({"error":"Not found"},status=404)
            except Exception as exc:self.send({"error":str(exc)},status=400)
        def do_POST(self):
            try:
                if self.headers.get("X-Dashboard-Token")!=app.token:raise ValueError("Invalid local token")
                n=int(self.headers.get("Content-Length","0"))
                if not 0<n<=2000000:raise ValueError("Invalid request size")
                request=json.loads(self.rfile.read(n))
                if self.path=="/api/review":
                    source=Path(request.get("source","")).name
                    if source:
                        f=app.root/"community/submissions"/source
                        if f.suffix!=".json" or not f.is_file():raise ValueError("Unknown community room")
                        data=json.loads(f.read_text(encoding="utf-8"));config=config_from_submission(data);config["roomName"]=data.get("roomName") or f.stem.removeprefix("tungufoss-").replace("-"," ").title();content=yaml.safe_dump(config,sort_keys=False,allow_unicode=True)
                    else:content=request["yaml"]
                    config,graph=app.review(content);raw=config.get("communityGraph",{});raw_vertices=raw.get("vertices",[]);sockets=[]
                    for idx,o in enumerate(raw.get("outlets",[])):
                        vi=next((i+1 for i,v in enumerate(raw_vertices) if v["id"]==o["vertex"]),None)
                        if vi is not None:sockets.append({"vertex":vi,"name":o.get("name",f"S{idx+1}"),"receptacles":o.get("receptacles",0)})
                    self.send({**graph,"yaml":content,"roomName":config.get("roomName","Unnamed room"),"scenarios":product_scenarios(config),"outlets":config.get("outlets",[]),"sockets":sockets,"windows":raw.get("windows",config.get("windows",[])),"cornerX":config.get("cornerX"),"corners":raw.get("corners",[]),"labels":raw.get("labels",[]),"doors":raw.get("doors",[]),"floorY":config.get("floorY")})
                elif self.path=="/api/save-room":
                    source=Path(request.get("source","")).name;f=app.root/"community/submissions"/source
                    if f.suffix!=".json" or not f.is_file():raise ValueError("Unknown community room")
                    data=json.loads(request["json"]);config=config_from_submission(data);config["roomName"]=data.get("roomName") or f.stem.removeprefix("tungufoss-").replace("-"," ").title();app.review(yaml.safe_dump(config,sort_keys=False,allow_unicode=True))
                    tmp=f.with_suffix(".json.tmp");tmp.write_text(json.dumps(data,indent=2,ensure_ascii=False)+"\n",encoding="utf-8");tmp.replace(f);self.send({"saved":True})
                elif self.path=="/api/start":self.send({"id":app.begin(request)})
                elif self.path=="/api/stop":self.send(app.request_stop(request["id"]))
                elif self.path=="/api/inventory":self.send(app.save_inventory_preferences(request))
                else:self.send({"error":"Not found"},status=404)
            except Exception as exc:self.send({"error":str(exc)},status=400)
    print(f"Local dashboard: http://127.0.0.1:{port}",flush=True)
    ThreadingHTTPServer(("127.0.0.1",port),Handler).serve_forever()
