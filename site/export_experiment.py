"""Render browser data from one archived standard experiment (SQLite)."""
import argparse
import html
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
    scenario = next((s for s in plan["scenarios"] if str(s.get("id") or s["sets"]) == str(plan["defaultSets"])), None)
    if scenario is None:
        raise SystemExit("Preferred scenario not found")
    floor=plan["floorY"]*1000
    xs=[x*1000 for w in plan["windows"] for x in (w["x"],w["x"]+w["width"])]+[o["x"]*1000 for o in plan["outlets"]]
    left,right=min(xs)-180,max(xs)+180
    colors=["#007f91","#527f00","#bd176e","#a65a00","#6353ae","#b73f2e"]
    parts=[]
    for w in plan["windows"]:
        parts.append(f'<rect x="{w["x"]*1000}" y="0" width="{w["width"]*1000}" height="{w["height"]*1000}" fill="none" stroke="#c8c8d0" stroke-width="2" vector-effect="non-scaling-stroke"/>')
    for edge in plan["frameSegments"]:
        a,b=edge["from"],edge["to"]
        parts.append(f'<line x1="{a["x"]}" y1="{a["y"]}" x2="{b["x"]}" y2="{b["y"]}" stroke="#b5b5bf" stroke-width="1.3" vector-effect="non-scaling-stroke"/>')
    for controller in scenario["controllers"]:
        parts.append(f'<line x1="{controller["plug"]}" y1="{floor}" x2="{controller["x"]}" y2="{floor}" stroke="#777780" stroke-width="1.5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>')
    for route in scenario["routes"]:
        if len(route.get("leadPoints",[]))>1:
            points=" ".join(f'{p["x"]},{p["y"]}' for p in route["leadPoints"])
            parts.append(f'<polyline points="{points}" fill="none" stroke="#777780" stroke-width="1.5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>')
    for i,route in enumerate(scenario["routes"]):
        for step in route["steps"]:
            if step.get("tucked") or step.get("connection"): continue
            points=" ".join(f'{p["x"]},{p["y"]}' for p in [step["from"],*step.get("via",[]),step["to"]])
            parts.append(f'<polyline points="{points}" fill="none" stroke="{colors[i%len(colors)]}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>')
    for o in plan["outlets"]:
        parts.append(f'<circle cx="{o["x"]*1000}" cy="{floor}" r="95" fill="#10099f"/>')
    index=site/"index.qmd"
    if index.exists():
        text=index.read_text()
        for ident in ("gallery-preview","gallery-large-preview"):
            svg=f'<svg xmlns="http://www.w3.org/2000/svg" id="{ident}" viewBox="{left} -160 {right-left} {floor+320}" role="img" aria-label="Preferred lighting scheme">'+ "".join(parts)+"</svg>"
            text=re.sub(r'<svg\b[^>]*\bid="'+ident+r'"[^>]*>.*?</svg>', lambda _:svg,text,flags=re.S)
        index.write_text(text)
    print(run_id)

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--database",type=Path,default=Path("results/experiments.sqlite"))
    parser.add_argument("--site",type=Path,default=Path("site"))
    args=parser.parse_args()
    export(args.database,args.site)
