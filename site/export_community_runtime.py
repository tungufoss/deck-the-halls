"""Extract public run metrics from available versioned SQLite artifacts."""
import json
import sqlite3
import sys
from pathlib import Path
from html import escape
from datetime import datetime, timezone


def fmt(v):
    if v is None:return "—"
    if isinstance(v,float):return f"{v:.2f}"
    return escape(str(v)).replace("|","&#124;").replace("\n"," ")


def export(root, destination):
    latest={}
    for file in Path(root).rglob("community-history.sqlite"):
        run_id=file.parent.name
        if not run_id.isdigit():continue
        with sqlite3.connect(file) as db:
            if db.execute("PRAGMA integrity_check").fetchone()[0]!="ok":
                raise ValueError(f"Invalid runtime archive {file}")
            for rid,created,p in db.execute("SELECT id,created,parameters FROM runs"):
                params=json.loads(p)
                events=[json.loads(row[0]) for row in db.execute("SELECT payload FROM events WHERE run_id=? ORDER BY id",(rid,))]
                last=events[-1] if events else {}
                b=last.get("benchmark",{})
                warm=next((e for e in events if e.get("stage")=="warmup"),{})
                final=next((e for e in reversed(events) if e.get("stage")=="final"),{})
                key=(params.get("solverRelease") or params.get("modelVersion"),params.get("room"),params.get("scenario"))
                if key in latest and latest[key][0]>=created:continue
                latest[key]=(created,run_id,params,last,b,warm,final)
    output=Path(destination)
    if not latest:
        output.write_text("No versioned community runtime artifact has been retrieved yet. The numerical examples in the walkthrough still use the earlier validated SQLite archive.\n")
        return
    lines=["Latest available attempt per solver version, room and product scenario. Build timestamp: "+
           datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")+".", "",
           "| Version | Room | Inventory scenario | Warm-up (s) | MIP (s) | Windows | Count bound | Gap (%) | Termination | Actions run |",
           "|:--|:--|:--|--:|--:|--:|--:|--:|:--|:--|"]
    for key,(created,run_id,p,last,b,w,f) in sorted(latest.items(),key=lambda r:tuple(str(v) for v in r[0])):
        count=b.get("windowCount",f.get("windowCount"))
        bound=b.get("windowCountBound",f.get("windowCountBound"))
        vals=[*key,b.get("warmupSeconds",w.get("seconds")),b.get("seconds",f.get("seconds")),count,bound,b.get("finalGap"),b.get("status",last.get("stage","no recorded event"))]
        lines.append("| "+" | ".join(map(fmt,vals))+f" | [{run_id}](https://github.com/tungufoss/deck-the-halls/actions/runs/{run_id}) |")
    output.write_text("\n".join(lines)+"\n",encoding="utf-8")

if __name__=="__main__":
    export(*sys.argv[1:])
