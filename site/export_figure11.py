"""Export one complete public Figure 11 comparison from SQLite history."""
import argparse
import json
import sqlite3
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("history", type=Path)
parser.add_argument("--run-id")
parser.add_argument("--output", type=Path, default=Path(__file__).parent / "data" / "figure11-results.json")
args = parser.parse_args()

with sqlite3.connect(f"file:{args.history.resolve().as_posix()}?mode=ro", uri=True) as db:
    run_id = args.run_id or db.execute("""
        SELECT run_id FROM figure11_attempts
        WHERE scenario IN ('D','F','G') AND mode IN ('coverage','outer')
        GROUP BY run_id HAVING COUNT(*) = 6
        ORDER BY MAX(rowid) DESC LIMIT 1
    """).fetchone()
    if isinstance(run_id, tuple):
        run_id = run_id[0]
    if not run_id:
        raise SystemExit("No complete focused comparison found")
    result = {"coverage": {}, "outer": {}}
    for mode in result:
        for letter in "DFG":
            row = db.execute("""
                SELECT commit_sha, elapsed, status, result_json FROM figure11_attempts
                WHERE run_id=? AND scenario=? AND mode=?
            """, (run_id, letter, mode)).fetchone()
            if row is None:
                raise SystemExit(f"Missing {run_id} {letter} {mode}")
            sha, elapsed, status, raw = row
            entry = {"run": run_id, "commit": sha, "elapsed": elapsed, "status": status}
            if raw:
                route = json.loads(raw)
                keys = ("solver", "solverVersion", "warmupSeconds", "seconds", "finalGap", "bestBound", "status", "globallyCertified", "symmetryBreaking", "branchOrderingRows", "controllerOrderingRows")
                route["benchmark"] = {key: route["benchmark"][key] for key in keys if key in route["benchmark"]}
                entry["result"] = route
            result[mode][letter] = entry

    # Five-inventory comparison of length and window-first objectives.
    simple_run = db.execute("""
        SELECT run_id FROM figure11_attempts
        WHERE scenario IN ('A','B','C','D','E') AND mode IN ('coverage','outer')
        GROUP BY run_id HAVING COUNT(*) = 10
        ORDER BY MAX(rowid) DESC LIMIT 1
    """).fetchone()
    if simple_run:
        result["simple"] = {"coverage": {}, "outer": {}}
        for mode in result["simple"]:
            for letter in "ABCDE":
                row = db.execute("""
                    SELECT commit_sha, elapsed, status, result_json, warm_seconds, time_seconds FROM figure11_attempts
                    WHERE run_id=? AND scenario=? AND mode=?
                """, (simple_run[0], letter, mode)).fetchone()
                sha, elapsed, status, raw, warm_seconds, time_seconds = row
                entry = {"run": simple_run[0], "commit": sha, "elapsed": elapsed, "status": status, "budgetSeconds": warm_seconds + time_seconds}
                if raw:
                    route = json.loads(raw)
                    keys = ("solver", "solverVersion", "warmupSeconds", "seconds", "finalGap", "bestBound", "status", "globallyCertified", "symmetryBreaking", "branchOrderingRows", "controllerOrderingRows")
                    route["benchmark"] = {key: route["benchmark"][key] for key in keys if key in route["benchmark"]}
                    entry["result"] = route
                result["simple"][mode][letter] = entry

    # Use the same corrected geometry and time budget for the extended comparison.
    extended_run = db.execute("""
        SELECT run_id FROM figure11_attempts WHERE scenario IN ('F','G')
          AND mode IN ('coverage','outer') AND time_seconds=3570 AND result_json IS NOT NULL
        GROUP BY run_id HAVING COUNT(*)=4 ORDER BY MAX(rowid) DESC LIMIT 1
    """).fetchone()
    if simple_run:
        for mode in ('coverage','outer'):
            result[mode]['D'] = result['simple'][mode]['D']
            if extended_run:
                for letter in 'FG':
                    row=db.execute("""SELECT commit_sha,elapsed,status,result_json,warm_seconds,time_seconds
                        FROM figure11_attempts WHERE run_id=? AND scenario=? AND mode=?""",
                        (extended_run[0],letter,mode)).fetchone()
                    sha,elapsed,status,raw,warm,seconds=row
                    entry={"run":extended_run[0],"commit":sha,"elapsed":elapsed,"status":status,"budgetSeconds":warm+seconds}
                    if raw:
                        route=json.loads(raw)
                        keys=("solver","solverVersion","warmupSeconds","seconds","finalGap","bestBound","status","globallyCertified", "symmetryBreaking", "branchOrderingRows", "controllerOrderingRows")
                        route['benchmark']={k:route['benchmark'][k] for k in keys if k in route['benchmark']}
                        entry['result']=route
                    result[mode][letter]=entry

    # Small checkpoint summaries keep the full solutions in the SQLite archive.
    if simple_run and db.execute("SELECT 1 FROM sqlite_master WHERE name='figure11_checkpoints'").fetchone():
        checkpoints = {}
        for scenario, mode, minute, elapsed, status, found, objective, bound, gap, raw in db.execute("""
            SELECT scenario, mode, minute, elapsed, status, found_seconds, objective, bound, gap, result_json
            FROM figure11_checkpoints WHERE run_id=? ORDER BY mode, scenario, minute
        """, (simple_run[0],)):
            payload = json.loads(raw) if raw else {}
            checkpoints.setdefault(mode, {}).setdefault(scenario, {})[str(minute)] = {
                "elapsed": elapsed, "status": status, "foundSeconds": found,
                "objective": objective, "bound": bound, "gap": gap,
                "coverageM": payload.get("coverageM"), "completeWindows": payload.get("completeWindows")}
        if checkpoints:
            result["simpleCheckpoints"] = checkpoints

    # The preliminary comparison maximises the window count alone.
    preliminary_run = db.execute("""
        SELECT run_id FROM figure11_attempts WHERE mode='complete'
          AND scenario IN ('A','B','C','D','E')
        GROUP BY run_id HAVING COUNT(*) = 5
        ORDER BY MAX(rowid) DESC LIMIT 1
    """).fetchone()
    if preliminary_run:
        result["preliminary"] = {}
        for letter in "ACBDE":
            row = db.execute("""
                SELECT commit_sha, elapsed, status, result_json FROM figure11_attempts
                WHERE run_id=? AND scenario=? AND mode='complete'
            """, (preliminary_run[0], letter)).fetchone()
            sha, elapsed, status, raw = row
            entry = {"run": preliminary_run[0], "commit": sha, "elapsed": elapsed, "status": status}
            if raw:
                route = json.loads(raw)
                keys = ("solver", "solverVersion", "warmupSeconds", "seconds", "finalGap", "bestBound", "status", "windowCount", "windowCountBound", "windowCountProven", "windowCoverage")
                route["benchmark"] = {key: route["benchmark"][key] for key in keys if key in route["benchmark"]}
                entry["result"] = route
            result["preliminary"][letter] = entry

args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(json.dumps(result, separators=(",", ":")), encoding="utf-8")
print(run_id)
