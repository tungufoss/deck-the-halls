"""Archive validated experiment snapshots in SQLite."""
import argparse
import hashlib
import json
import sqlite3
from pathlib import Path
from datetime import datetime, timezone
import scipy

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--database", type=Path, required=True)
    p.add_argument("--commit", required=True)
    p.add_argument("--profile", required=True)
    p.add_argument("--run-id", required=True)
    p.add_argument("--elapsed", type=float, required=True)
    a = p.parse_args()
    a.database.parent.mkdir(parents=True, exist_ok=True)
    raw = Path("site/plan.js").read_text().split("=", 1)[1].strip().rstrip(";")
    plan = json.loads(raw)
    config = Path("living-room.yaml").read_text()
    with sqlite3.connect(a.database) as db:
        db.execute("PRAGMA foreign_keys=ON")
        db.executescript("""
        CREATE TABLE IF NOT EXISTS experiments(
          id TEXT PRIMARY KEY, commit_sha TEXT, profile TEXT, created_at TEXT,
          scipy_version TEXT, config_hash TEXT, config_yaml TEXT, elapsed_seconds REAL,
          plan_json TEXT);
        CREATE TABLE IF NOT EXISTS scenario_runs(
          experiment_id TEXT REFERENCES experiments(id), scenario TEXT,
          solver_seconds REAL, decision_variables INTEGER, constraints INTEGER,
          gap REAL, status TEXT, result_json TEXT,
          PRIMARY KEY(experiment_id, scenario));
        DROP VIEW IF EXISTS scenario_solver_stats;
        CREATE VIEW scenario_solver_stats AS
          SELECT experiment_id, scenario, solver_seconds, gap, status,
            json_extract(result_json, '$.benchmark.solver') AS solver,
            json_extract(result_json, '$.benchmark.solverVersion') AS solver_version,
            json_extract(result_json, '$.benchmark.solverInterfaceVersion') AS interface_version,
            json_extract(result_json, '$.benchmark.primaryObjective') AS objective_value,
            json_extract(result_json, '$.benchmark.bestBound') AS best_bound,
            json_extract(result_json, '$.benchmark.warmupSeconds') AS warmup_seconds,
            json_extract(result_json, '$.benchmark.warmupObjective') AS warmup_objective,
            json_extract(result_json, '$.benchmark.improvement') AS improvement,
            json_extract(result_json, '$.benchmark.incumbentSource') AS incumbent_source,
            json_extract(result_json, '$.benchmark.warmStartMode') AS warm_start_mode
          FROM scenario_runs;
        """)
        db.execute("INSERT INTO experiments VALUES (?,?,?,?,?,?,?,?,?)",
          (a.run_id,a.commit,a.profile,datetime.now(timezone.utc).isoformat(),
           scipy.__version__,hashlib.sha256(config.encode()).hexdigest(),config,a.elapsed,raw))
        for s in [plan["assumption"], *plan["scenarios"], plan["hybrid"]]:
            key = "original" if s.get("originalAssumption") else "hybrid" if s.get("curtain") else str(s.get("id") or s["sets"])
            b = s["benchmark"]
            db.execute("INSERT INTO scenario_runs VALUES (?,?,?,?,?,?,?,?)",
              (a.run_id,key,b["seconds"],b["columns"],b["rows"],b["finalGap"],b["status"],json.dumps(s)))

if __name__ == "__main__":
    main()
