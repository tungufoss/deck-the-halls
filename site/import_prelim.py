"""Import aggregate Actions metrics into the Pages build workspace."""
import json
from pathlib import Path
import sys

folder = Path(sys.argv[1])
repo = sys.argv[2]
run = json.loads((folder / "run.json").read_text(encoding="utf-8"))
assert run["name"] == "Prelim model test"
summary = json.loads((folder / "summary.json").read_text(encoding="utf-8"))
assert isinstance(summary, list) and {r["variant"] for r in summary} == {"no-symmetry", "with-symmetry"}
target = Path(__file__).resolve().parent / "data"
target.mkdir(exist_ok=True)
(target / "prelim-model-summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
meta = dict(runId=str(run["id"]), url=f"https://github.com/{repo}/actions/runs/{run['id']}",
            sha=run["head_sha"], profile="long" if max(r["mipSeconds"] for r in summary) > 300 else "short")
(target / "prelim-run.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
