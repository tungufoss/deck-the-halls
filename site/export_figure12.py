"""Export the two Figure 12 objectives from append-only public SQLite history."""
import argparse
import json
import sqlite3
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("history", type=Path)
parser.add_argument("--baseline-run", required=True)
parser.add_argument("--priority-run", required=True)
parser.add_argument("--priority-f-run")
parser.add_argument("--output", type=Path, default=Path(__file__).parent / "data/figure12-results.json")
args = parser.parse_args()
result = {}
with sqlite3.connect(f"file:{args.history.resolve().as_posix()}?mode=ro", uri=True) as db:
    for mode, run in (("coverage", args.baseline_run), ("priorities", args.priority_run)):
        result[mode] = {}
        for scenario in "DFG":
            selected_run = args.priority_f_run if mode == "priorities" and scenario == "F" and args.priority_f_run else run
            row = db.execute(
                "SELECT commit_sha, status, result_json FROM figure11_attempts "
                "WHERE run_id=? AND scenario=? AND mode=?",
                (selected_run, scenario, mode),
            ).fetchone()
            if not row or not row[2]:
                raise SystemExit(f"Missing route for {selected_run} {scenario} {mode}")
            commit, status, raw = row
            route = json.loads(raw)
            keys = ("solver", "solverVersion", "warmupSeconds", "seconds", "finalGap",
                    "bestBound", "status", "globallyCertified", "coverageMetrics", "incumbentSource", "primaryObjective")
            route["benchmark"] = {k: route["benchmark"][k] for k in keys if k in route["benchmark"]}
            result[mode][scenario] = {"run": selected_run, "commit": commit, "status": status, "result": route}
args.output.write_text(json.dumps(result, separators=(",", ":")), encoding="utf-8")
