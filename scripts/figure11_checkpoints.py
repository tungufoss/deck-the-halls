"""Extract time-stamped incumbents from one uninterrupted Figure 11 solve."""
import json
import math
from collections import defaultdict

MINUTES = (5, 10, 15, 30, 45, 60)


def number(value):
    return float(value) if value is not None and math.isfinite(float(value)) else None


def read_events(path):
    if not path.exists():
        return []
    records = []
    with path.open(encoding="utf-8") as stream:
        for line in stream:
            try:
                event = json.loads(line)
            except json.JSONDecodeError:
                continue
            if "objective" in event and "timestamp" in event:
                records.append(event)
    return records


def summarize(solution, edges):
    benchmark = solution.get("benchmark", solution)
    coverage = benchmark.get("coverageMetrics", {}).get("J1", {}).get("actualMm", 0) / 1000
    windows = defaultdict(list)
    for item in benchmark.get("edgeCoverage", []):
        edge = edges[item["index"]]
        if edge["set"] == 1:
            windows[edge["window"]].append(bool(item["accepted"]))
    return coverage, sum(all(values) for values in windows.values())


def save_checkpoints(db, run, scenario, mode, journal, start, finish, result, status, edges=None):
    events = read_events(journal)
    if edges is None:
        raise ValueError("The graph edges are required for checkpoint metrics")
    final_event = next((e for e in reversed(events) if e["stage"] == "final"), None)
    for minute in MINUTES:
        deadline = start + minute * 60
        finished = result is not None and (finish <= deadline or minute == 60)
        eligible = [e for e in events if e["timestamp"] <= deadline]
        event = final_event if finished and final_event else min(eligible, key=lambda e: e["objective"], default=None)
        solution = result if finished else event
        objective = number(event.get("objective")) if event else None
        bound = number((result.get("benchmark", {}) if finished else event or {}).get("bestBound" if finished else "bound"))
        gap = number(result.get("benchmark", {}).get("finalGap")) if finished else (
            100 * max(0, objective-bound) / max(abs(objective), 1e-10) if objective is not None and bound is not None else None)
        found = next((max(0, e["timestamp"]-start) for e in events if objective is not None and abs(e["objective"]-objective) < 1e-5), None)
        payload = None
        if solution is not None:
            coverage, windows = summarize(solution, edges)
            payload = json.dumps({"coverageM": coverage, "completeWindows": windows, "solution": solution}, separators=(",", ":"))
        checkpoint_status = status if finished else "Feasible" if solution is not None else "No incumbent"
        if result is None and finish <= deadline:
            checkpoint_status = status
        db.execute("INSERT INTO figure11_checkpoints VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                   (run, scenario, mode, minute, min(max(0, finish-start), minute*60), checkpoint_status,
                    found, objective, bound, gap, payload))
    db.commit()
