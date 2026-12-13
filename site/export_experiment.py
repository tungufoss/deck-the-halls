"""Render browser data from one archived standard experiment (SQLite)."""
import argparse
import hashlib
import subprocess
import json
import re
import sqlite3
from pathlib import Path

def stamp_assets(site, run_id):
    """Version shared browser assets from source bytes and the selected run.

    Graph files are retrieved after this exporter by Pages, so their cache
    identity is the matching run identifier rather than their old local bytes.
    """
    def stamp(match):
        name=match.group(1)
        asset=site/name
        if name in ("graph.js", "graph.svg"):
            token=run_id
        elif name == "community-gallery-data.js":
            # The Quarto pre-render regenerates this file from the submissions.
            # Stamp the generating script and source records, not old output.
            contents=[(site/"build-community-gallery-data.mjs").read_bytes()]
            contents.extend(item.read_bytes() for item in sorted((site.parent/"community"/"submissions").glob("*.json")))
            token=hashlib.sha256(b"".join(contents)).hexdigest()[:12]
        elif asset.is_file():
            token=hashlib.sha256(asset.read_bytes()).hexdigest()[:12]
        else:
            return match.group(0)
        return f'src="{name}?v={token}"'
    pattern=r'src="((?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_.-]+\.(?:js|svg))(?:\?[^"]*)?"'
    sources=[*site.glob("*.qmd"), *site.glob("*.html"), site/"_quarto.yml"]
    for source in sources:
        if source.is_file():
            text=source.read_text()
            updated=re.sub(pattern, stamp, text)
            if updated!=text:
                source.write_text(updated)

def export(database, site):
    with sqlite3.connect(f"file:{database}?mode=ro", uri=True) as db:
        row = db.execute("SELECT id, plan_json, created_at, commit_sha, config_hash FROM experiments WHERE profile='standard' ORDER BY created_at DESC, id DESC LIMIT 1").fetchone()
        if row is None:
            raise SystemExit("No standard experiment in SQLite archive")
        run_id, raw, created_at, commit_sha, config_hash = row
        plan = json.loads(raw)
        plan["experimentId"] = run_id
        plan["experimentProvenance"] = {
            "id": run_id, "createdAt": created_at, "commitSha": commit_sha,
            "configHash": config_hash
        }
        # Scenario-level rows are the canonical numerical results.
        scenarios = {}
        for key, value, seconds, columns, rows, gap, status in db.execute(
            "SELECT scenario,result_json,solver_seconds,decision_variables,constraints,gap,status FROM scenario_runs WHERE experiment_id=?", (run_id,)):
            scenario = json.loads(value)
            # Keep the solver statistics tied to the canonical scenario row.
            scenario["benchmark"].update(seconds=seconds, columns=columns,
                rows=rows, finalGap=gap, status=status)
            scenarios[key] = scenario
        def archived(s):
            key = "original" if s.get("originalAssumption") else "hybrid" if s.get("curtain") else str(s.get("id") or s["sets"])
            if key not in scenarios:
                raise SystemExit(f"Archived run {run_id} is missing scenario {key}")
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
    stamp_assets(site, run_id)
    print(run_id)

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--database",type=Path,default=Path("results/experiments.sqlite"))
    parser.add_argument("--site",type=Path,default=Path("site"))
    args=parser.parse_args()
    export(args.database,args.site)
