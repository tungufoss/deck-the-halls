"""Public HiGHS comparison for Figure 11."""
import json, os, sqlite3, subprocess, sys, time
from pathlib import Path
import yaml
from figure11_checkpoints import save_checkpoints

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/".local-figure11"
OUT.mkdir(exist_ok=True)
HISTORY=Path(os.environ["FIGURE11_HISTORY"])
BASE=ROOT/os.environ.get("FIGURE11_CONFIG","configs/figure11-public.yaml")
SCENARIOS = dict((c["id"], c["branches"]) for c in yaml.safe_load(BASE.read_text(encoding="utf-8"))["scenarios"])
SEED=487005180
WARM=int(os.environ.get("FIGURE11_WARM_SECONDS","30"))
TIME=int(os.environ.get("FIGURE11_SEARCH_SECONDS","3570"))

def main():
    source=BASE
    graph=json.loads(subprocess.check_output(["node","solve-continuous.mjs","--config",str(source),"--graph-only"],cwd=ROOT,text=True))
    vertices={v["id"]:v for v in graph["vertices"]}
    references={}
    sha=subprocess.check_output(["git","rev-parse","HEAD"],cwd=ROOT,text=True).strip()
    run_id=os.environ.get("FIGURE11_RUN_ID","figure11-"+time.strftime("%Y%m%dT%H%M%SZ",time.gmtime()))
    HISTORY.parent.mkdir(parents=True,exist_ok=True)
    db=sqlite3.connect(HISTORY,timeout=60)
    db.execute("""CREATE TABLE IF NOT EXISTS figure11_attempts (
      run_id TEXT, scenario TEXT, mode TEXT, commit_sha TEXT, seed INTEGER,
      warm_seconds REAL, time_seconds REAL, elapsed REAL, status TEXT, input_yaml TEXT,
      result_json TEXT, PRIMARY KEY(run_id,scenario,mode))""")
    db.execute("""CREATE TABLE IF NOT EXISTS figure11_checkpoints (
      run_id TEXT, scenario TEXT, mode TEXT, minute INTEGER, elapsed REAL,
      status TEXT, found_seconds REAL, objective REAL, bound REAL, gap REAL,
      result_json TEXT, PRIMARY KEY(run_id,scenario,mode,minute))""")
    summary=[]
    for key,branches in SCENARIOS.items():
      if key not in os.environ.get('FIGURE11_SCENARIOS',''.join(SCENARIOS)): continue
      for mode in os.environ.get("FIGURE11_MODES","feasible,coverage,outer").split(","):
        folder=OUT/(key+"-"+mode)
        folder.mkdir(exist_ok=True)
        result_file=folder/("twinkly-result-"+key+".json")
        if result_file.exists(): result_file.unlink()
        env={**os.environ,"DECK_RUN_DIR":str(folder),"DECK_THE_HALLS_PYTHON":sys.executable,
             "PYTHONPATH":str(ROOT/"src"),"SOLVER_RANDOM_SEED":str(SEED),
             "WARMUP_TIME_LIMIT":str(WARM),"TIME_LIMIT":str(TIME),"TWINKLY_OBJECTIVE_MODE":mode,"HIGHS_THREADS":os.environ.get("HIGHS_THREADS","2")}
        env.pop("FIGURE11_REFERENCE",None)
        if key in ("D","E") and mode in references: env["FIGURE11_REFERENCE"]=str(references[mode])
        if key in ("F","G") and os.environ.get("FIGURE11_REFERENCE_DIR"):
          ref=Path(os.environ["FIGURE11_REFERENCE_DIR"])/(key+"-"+mode+".json")
          if ref.exists(): env["FIGURE11_REFERENCE"]=str(ref)
        journal=folder/"events.jsonl"
        if journal.exists(): journal.unlink()
        env["DECK_RUN_EVENTS"]=str(journal)
        started_wall=time.time()
        started=time.monotonic()
        try:
          proc=subprocess.run(["node","solve-continuous.mjs","--config",str(source),
            "--network","--solver","highs",*([] if os.environ.get("FIGURE11_SYMMETRY_BREAKING","0")=="1" else ["--no-symmetry-breaking"]),"--scenario-only",key],
            cwd=ROOT,env=env,capture_output=True,text=True,timeout=WARM+TIME+120)
          elapsed=time.monotonic()-started
          result=json.loads(result_file.read_text()) if proc.returncode==0 and result_file.exists() else None
          status=result["benchmark"]["status"] if result else "failed / no incumbent"
          (folder/"log.txt").write_text(proc.stdout+"\n"+proc.stderr,encoding="utf-8")
        except subprocess.TimeoutExpired:
          elapsed=time.monotonic()-started;result=None;status="process timeout"
        finished_wall=time.time()
        save_checkpoints(db,run_id,key,mode,journal,started_wall,finished_wall,result,status,graph["edges"])
        if result and journal.exists(): journal.unlink()
        if key=="B" and result:
          columns=[]
          for route in result["routes"]:
            walk=[]
            for step in route["steps"]:
              edge=graph["edges"][step["edge"]]; i,j=edge["i"],edge["j"]; end=step["to"]
              if (vertices[i]["x"],vertices[i]["y"])==(end["x"],end["y"]): u,v=j,i
              elif (vertices[j]["x"],vertices[j]["y"])==(end["x"],end["y"]): u,v=i,j
              else: raise ValueError("Route endpoint is not a vertex")
              walk.append([step["edge"],u,v,round(step["length"]*1000)])
            columns.append(dict(owner=route["owner"],walk=walk,score=1e9))
          reference=OUT/("reference-"+mode+".json");reference.write_text(json.dumps(columns),encoding="utf-8");references[mode]=reference
        record=dict(scenario=key,mode=mode,status=status,elapsed=round(elapsed,3),
                    benchmark=result.get("benchmark") if result else None)
        db.execute("INSERT INTO figure11_attempts VALUES (?,?,?,?,?,?,?,?,?,?,?)",
          (run_id,key,mode,sha,SEED,WARM,TIME,elapsed,status,source.read_text(encoding="utf-8"),
           json.dumps(result) if result else None))
        db.commit()
        summary.append(record)
        print(key,mode,status,round(elapsed,2),flush=True)
    db.close()
    (OUT/"summary.json").write_text(json.dumps(summary,indent=2),encoding="utf-8")

if __name__=="__main__": main()
