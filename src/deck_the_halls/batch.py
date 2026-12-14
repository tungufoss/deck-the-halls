"""Sequential community experiment runner using the same local history database."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import time
import yaml

from .dashboard import Dashboard, product_scenarios
from .community_graph import config_from_submission, normalise
from .coverage import MODEL_VERSION

def discover(root, submissions, selected=None):
    """Normalise declared community graphs and enumerate their fixed scenarios."""
    paths=sorted(submissions.glob("*.json"),key=lambda p:("living-room" not in p.stem,p.name))
    if selected:paths=[p for p in paths if p.name in selected]
    if not paths:raise ValueError(f"No community submissions in {submissions}")
    for path in paths:
        data=json.loads(path.read_text(encoding="utf-8"))
        room=data.get("roomName") or path.stem.removeprefix("tungufoss-").replace("-"," ").title().replace("Tv Room","TV Room")
        native=data.get("nativeConfig")
        if native is None:
            native=config_from_submission(data)
            for sc in native["scenarios"]:normalise(native,sc)
        # Use the repo's current measured living-room configuration rather than
        # the older archived native configuration embedded in the gallery.
        if path.stem=="tungufoss-living-room":
            native=yaml.safe_load((root/"living-room.yaml").read_text(encoding="utf-8"))
            # These published alternatives use explicit controller/socket
            # assignments. They are distinct scenarios, not a purchase search.
            native["scenarios"] += [
                {"id":"gallery-one-dots400","sets":1,"branches":[2],"outlets":[1],"requireOuter":False},
                {"id":"gallery-two-dots400","sets":2,"branches":[2,2],"outlets":[1,2],"requireOuter":True},
                {"id":"gallery-three-dots400","sets":3,"branches":[2,2,2],"outlets":[1,0,2],"requireOuter":True},
            ]
        content=yaml.safe_dump(native,sort_keys=False,allow_unicode=True)
        for scenario in product_scenarios(native):
            yield {"room":room,"scenario":scenario["id"],"source":str(path),"yaml":content,"products":scenario["products"]}

def already_run(app, job, args):
    digest=hashlib.sha256(job["yaml"].encode()).hexdigest()
    for record in app.history():
        p=record["parameters"]
        if p.get("modelVersion") != MODEL_VERSION:continue
        if p.get("renderSnapshots",True)!= (not args.no_render_snapshots):continue
        if (p.get("configurationHash"),p.get("room"),p.get("scenario"),p.get("warmupSeconds"),p.get("mipSeconds"),p.get("snapshotSeconds"),p.get("seed"))!=(digest,job["room"],job["scenario"],args.warm*60,args.mip*60,args.snapshots*60,app.seed):continue
        last=app.history(record["id"])["events"]
        if last and last[-1]["stage"]=="complete":return True
    return False

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,default=Path.cwd())
    p.add_argument("--submissions",type=Path,default=Path("community/submissions"))
    p.add_argument("--database",type=Path,default=Path(".deck-the-halls/history.sqlite"))
    p.add_argument("--warm",type=float,default=15)
    p.add_argument("--mip",type=float,default=60)
    p.add_argument("--snapshots",type=float,default=10)
    p.add_argument("--no-render-snapshots",action="store_true",help="Record solver metrics and raw results without rendering any installation snapshots")
    p.add_argument("--resume",action="store_true",help="Skip matching runs already completed")
    p.add_argument("--room",action="append",help="Select room name; repeat for multiple rooms")
    p.add_argument("--submission",action="append",help="Select input JSON filename; repeatable")
    p.add_argument("--scenario",help="Select one scenario ID (optionally within a room)")
    p.add_argument("--matrix",action="store_true",help="Print GitHub Actions matrix JSON without solving")
    p.add_argument("--list",action="store_true",help="Show plan without running anything")
    p.add_argument("--allow-partial",action="store_true",help="Run validated native scenarios even when other rooms are blocked")
    args=p.parse_args()
    if args.no_render_snapshots:args.snapshots=0
    root=args.root.resolve()
    if not (0<=args.warm<=1440 and 0<args.mip<=1440 and 0<=args.snapshots<=1440):p.error("Invalid time budgets")
    jobs=list(discover(root,root/args.submissions,args.submission))
    if args.room: jobs=[j for j in jobs if j["room"].casefold() in {r.casefold() for r in args.room}]
    if args.scenario: jobs=[j for j in jobs if j["scenario"]==args.scenario]
    if not jobs:p.error("No matching room/scenario")
    if args.matrix:
        print(json.dumps({"include":[{"room":j["room"],"scenario":j["scenario"],
              "submission":Path(j["source"]).name,"key":str(i)} for i,j in enumerate(jobs) if not j.get("blocked")]}))
        return 0
    runnable=[j for j in jobs if not j.get("blocked")]
    blocked=[j for j in jobs if j.get("blocked")]
    for j in jobs:print(f"{j['room']} | {j['scenario']} | {j.get('blocked','ready')}",flush=True)
    print(f"{len(runnable)} runnable; {len(blocked)} blocked. Up to {len(runnable)*(args.warm+args.mip)/60:.2f} hours plus overhead for runnable cases.",flush=True)
    if args.list:return 0
    if blocked and not args.allow_partial:
        print("Preflight blocked: no solves started. Use --allow-partial to run only validated native inputs.",file=sys.stderr)
        return 2
    try:import highspy
    except ImportError:
        print("Install native HiGHS: pip install -e '.[highs]'",file=sys.stderr)
        return 2
    database=(root/args.database).resolve()
    # Each worker gets private mutable YAML/manifest files, even when sharing
    # the user's append-only SQLite history with another room process.
    import uuid
    worker=database.parent/"workers"/uuid.uuid4().hex
    scratch=worker/"batch-current.yaml"
    scratch.parent.mkdir(parents=True,exist_ok=True)
    # Dashboard.begin saves its active YAML. Never overwrite the source configs.
    scratch.write_text((root/"living-room.yaml").read_text(encoding="utf-8"),encoding="utf-8")
    app=Dashboard(root,scratch,database)
    # Store the exact batch manifest locally even if the batch is interrupted.
    manifest=worker/"batch-manifest.json"
    manifest.write_text(json.dumps({"warmMinutes":args.warm,"mipMinutes":args.mip,"snapshotMinutes":args.snapshots,"renderSnapshots":not args.no_render_snapshots,"seed":app.seed,"jobs":jobs},indent=2),encoding="utf-8")
    failures=0
    for job in runnable:
        if args.resume and already_run(app,job,args):
            print(f"Skipping completed {job['room']} / {job['scenario']}",flush=True);continue
        run=app.begin(dict(yaml=job["yaml"],room=job["room"],scenario=job["scenario"],warm=args.warm,mip=args.mip,interval=args.snapshots,renderSnapshots=not args.no_render_snapshots))
        print(f"Started {job['room']} / {job['scenario']} ({run})",flush=True)
        try:
            while app.active:time.sleep(1)
        except KeyboardInterrupt:
            if app.active:app.request_stop(run)
            while app.active:time.sleep(.5)
            return 130
        final=app.history(run)["events"][-1]
        print(f"Finished {run}: {final['stage']}",flush=True)
        failures+=final["stage"]!="complete"
    return 1 if failures or blocked else 0

if __name__=="__main__":raise SystemExit(main())
