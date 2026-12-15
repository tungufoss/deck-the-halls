"""Generate the preliminary-results narrative from an Actions artifact."""
import json
from pathlib import Path

SITE = Path(__file__).resolve().parent
data = SITE / "data"
runs = json.loads((data / "prelim-model-summary.json").read_text(encoding="utf-8"))
meta = json.loads((data / "prelim-run.json").read_text(encoding="utf-8"))
lines = [
    "I compared two Dots 400 sets in the same living room, with aesthetic symmetry switched off and on. "
    f"The [Actions run {meta['runId']}]({meta['url']}) supplies the figures below.",
    "",
]
if meta.get("profile") == "long":
    lines += ["I repeated the preliminary test with a longer search budget. A zero gap would certify optimality for this formulation within the solver's tolerances.", ""]
else:
    lines += ["I am repeating this preliminary test with up to 350 minutes of full search per variant. The longer search may close the gap to zero, although the solver may still reach its time limit.", ""]
lines += ["| Measure | Without symmetry | With symmetry |", "|:--|--:|--:|"]
by_name = {r["variant"]: r for r in runs}
variants = [by_name.get("no-symmetry", {}), by_name.get("with-symmetry", {})]

def row(label, values):
    lines.append("| " + label + " | " + " | ".join(str(v) for v in values) + " |")

def cm(value):
    return f"{value:.0f} cm" if isinstance(value, (int, float)) else "Unavailable"

def outer(r):
    return cm(r.get("coverage", {}).get("J1", {}).get("actualMm", 0) / 10) if r.get("feasible") else "Unavailable"

def dark(r):
    return cm(r["uncoveredMetres"] * 100) if isinstance(r.get("uncoveredMetres"), (int, float)) else "Unavailable"

def symmetry(r):
    if not r.get("feasible"):
        return "Unavailable"
    scores = [r.get("symmetry", {}).get(k, {}).get("score") for k in ("local", "global", "type")]
    return " / ".join("Not applied" if s is None else f"{s:g}" for s in scores)

row("Actual outer frame lit", [outer(r) for r in variants])
row("Outer frame left dark", [dark(r) for r in variants])
row("Local / wall / type symmetry score", [symmetry(r) for r in variants])
row("Reported gap", [f"{r['gap']:.2f}%" if isinstance(r.get("gap"), (int, float)) else "Unavailable" for r in variants])
row("Status", [r.get("status", "Unavailable") for r in variants])
a, b = variants
if a.get("feasible") and b.get("feasible") and all(isinstance(r.get("uncoveredMetres"), (int, float)) for r in variants):
    difference = round((b["uncoveredMetres"] - a["uncoveredMetres"]) * 100)
    if difference == 0:
        comparison = "Both solutions leave the same length of outer frame dark."
    else:
        direction = "more" if difference > 0 else "less"
        comparison = f"The symmetry solution leaves {abs(difference)} cm {direction} of outer frame dark."
    lines += ["", comparison + " These are the best solutions found within the allotted time."]
lines += ["", "The scores compare qualifying edges. Coverage is the actual illuminated length, which can differ from threshold credit. "
          "A nonzero gap leaves the optimum unproven. The two objective values use different symmetry terms and cannot be compared directly. "
          "This artifact contains aggregate metrics, so it does not supply route drawings.", ""]
lines += [f"Reproduction details: source commit `{meta['sha']}`, seed {variants[0].get('seed', 'unavailable')}, "
          f"warm-up {variants[0].get('warmSeconds', 'unavailable')} s, full search {variants[0].get('mipSeconds', 'unavailable')} s per variant. "
          f"Solver: {variants[0].get('solver', 'unavailable')} {variants[0].get('solverVersion', '')}.", ""]
(SITE / "_prelim-results.md").write_text("\n".join(lines), encoding="utf-8")
