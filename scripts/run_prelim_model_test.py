"""Run paired preliminary tests. Only aggregate metrics leave the runner."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
SEED = 487005180
WARM = 60
MIP = int(os.environ.get("PRELIM_MIP_SECONDS", "300"))

def main():
    output = ROOT / "prelim-metrics"
    output.mkdir(exist_ok=True)
    summaries = []
    requested = os.environ.get("PRELIM_VARIANT")
    if requested and requested not in ("no-symmetry", "with-symmetry"):
        raise ValueError("Unknown preliminary variant")
    for variant in ((requested,) if requested else ("no-symmetry", "with-symmetry")):
        config = ROOT / "configs" / f"prelim-{variant}.yaml"
        started = time.monotonic()
        summary = dict(variant=variant, scenario="two Dots 400, sockets 1 and 2",
                       seed=SEED, warmSeconds=WARM, mipSeconds=MIP, status="failed")
        with tempfile.TemporaryDirectory(prefix="prelim-model-") as tmp:
            folder = Path(tmp)
            events = folder / "events.jsonl"
            env = {**os.environ, "DECK_RUN_DIR": tmp, "DECK_RUN_EVENTS": str(events),
                   "DECK_THE_HALLS_PYTHON": sys.executable, "SOLVER_RANDOM_SEED": str(SEED),
                   "WARMUP_TIME_LIMIT": str(WARM), "TIME_LIMIT": str(MIP)}
            command = ["node", "solve-continuous.mjs", "--config", str(config),
                       "--network", "--solver", "highs", "--scenario-only", "2"]
            try:
                proc = subprocess.run(command, cwd=ROOT, env=env, capture_output=True, text=True)
                result_file = folder / "twinkly-result-2.json"
                records = [json.loads(line) for line in events.read_text().splitlines()] if events.exists() else []
                final = next((r for r in reversed(records) if r.get("stage") in ("final", "no-incumbent")), {})
                if result_file.exists():
                    result = json.loads(result_file.read_text())
                    bench = result["benchmark"]
                    summary.update(status=bench["status"], solver=bench.get("solver"),
                        solverVersion=bench.get("solverVersion"), objective=final.get("objective"),
                        bound=bench.get("bestBound"), gap=bench.get("finalGap"),
                        coverage=bench.get("coverageMetrics"), symmetry=bench.get("symmetryMetrics"),
                        uncoveredMetres=result.get("uncovered"), overlapMetres=result.get("overlap"),
                        requiredOuter=bench.get("requiredOuter"), feasible=True)
                else:
                    summary.update(status="no-incumbent" if final else "failed",
                                   feasible=False, exitCode=proc.returncode)
            except Exception as exc:
                summary.update(status="failed", feasible=False, errorType=type(exc).__name__)
        summary["elapsedSeconds"] = round(time.monotonic() - started, 3)
        summaries.append(summary)
        print(json.dumps(summary, allow_nan=False), flush=True)
    (output / "summary.json").write_text(json.dumps(summaries, indent=2, allow_nan=False), encoding="utf-8")
    return 0 if all(s.get("feasible") for s in summaries) else 1

if __name__ == "__main__":
    sys.exit(main())
