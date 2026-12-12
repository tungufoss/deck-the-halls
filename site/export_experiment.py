"""Render browser data from one archived standard experiment (SQLite)."""
import argparse
import subprocess
import json
import re
import sqlite3
from pathlib import Path

def export(database, site):
    with sqlite3.connect(f"file:{database}?mode=ro", uri=True) as db:
        row = db.execute("SELECT id, plan_json FROM experiments WHERE profile='standard' ORDER BY created_at DESC, id DESC LIMIT 1").fetchone()
        if row is None:
            raise SystemExit("No standard experiment in SQLite archive")
        run_id, raw = row
        plan = json.loads(raw)
        # Scenario-level rows are the canonical numerical results.
        scenarios = {key: json.loads(value) for key, value in db.execute(
            "SELECT scenario,result_json FROM scenario_runs WHERE experiment_id=?", (run_id,))}
        def archived(s):
            key = "original" if s.get("originalAssumption") else "hybrid" if s.get("curtain") else str(s.get("id") or s["sets"])
            return scenarios[key]
        plan["assumption"] = archived(plan["assumption"])
        plan["hybrid"] = archived(plan["hybrid"])
        plan["scenarios"] = [archived(s) for s in plan["scenarios"]]
    (site/"plan.js").write_text("window.twinklyPlan = "+json.dumps(plan,separators=(",",":"))+";\n")
    rendered=json.loads(subprocess.check_output(["node",str(site/"render-window-map.mjs"),str(site)],text=True))
    index=site/"index.qmd"
    if index.exists():
        text=index.read_text()
        for ident in ("gallery-preview","gallery-large-preview"):
            svg=f'<svg xmlns="http://www.w3.org/2000/svg" id="{ident}" viewBox="{rendered["viewBox"]}" role="img" aria-label="Preferred lighting scheme">'+ rendered["body"]+"</svg>"
            text=re.sub(r'<svg\b[^>]*\bid="'+ident+r'"[^>]*>.*?</svg>', lambda _:svg,text,flags=re.S)
        index.write_text(text)
    print(run_id)

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--database",type=Path,default=Path("results/experiments.sqlite"))
    parser.add_argument("--site",type=Path,default=Path("site"))
    args=parser.parse_args()
    export(args.database,args.site)
