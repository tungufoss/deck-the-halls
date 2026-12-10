"""Build a self-contained, offline community layout comparison HTML file."""
import argparse
import json
from pathlib import Path
from validate import validate, metrics
from route_audit import audit_routes
from symmetry import wall_planes, symmetry_metrics, type_symmetry_metrics

ROOT = Path(__file__).resolve().parent

def load_rooms(paths):
    rooms = []
    for path in paths:
        data = json.loads(path.read_text())
        segments = validate(data)
        layouts = {k: data[k] for k in ("baseline", "proposed") if k in data}
        layouts.update({a["id"]: a["layout"] for a in data.get("alternatives", [])})
        rooms.append({"name": path.stem, "data": data,
                      "metrics": {k: metrics(segments, v) for k, v in layouts.items()},
                      "typeMetrics": {k:type_symmetry_metrics(data,v) for k,v in layouts.items()},
                      "routeAudits": {k:audit_routes(data,v) for k,v in layouts.items()},
                      "walls": [{ "edges": list(e), "target_m": sum(s["length"] for s in e.values() if s["target"]=="required")} for e in wall_planes(data)],
                      "wallMetrics": {k: [{"coverage":metrics(e,v)["required"], **sym} for e,sym in zip(wall_planes(data),symmetry_metrics(data,v))] for k,v in layouts.items()}})
    return rooms

def build(paths, output):
    rooms = load_rooms(paths)
    if not rooms:
        raise ValueError("No scenario JSON files found")
    payload = json.dumps(rooms, allow_nan=False).replace("<", "\\u003c")
    template = ROOT.joinpath("visualiser.html").read_text()
    output.write_text(template.replace("__ROUTE_RENDER__", (ROOT.parent / "site/route-render.js").read_text()).replace("__ROOM_DATA__", payload), encoding="utf-8")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="*", type=Path)
    parser.add_argument("-o", "--output", type=Path, default=Path("community-preview.html"))
    args = parser.parse_args()
    build(args.files or sorted(ROOT.joinpath("submissions").glob("*.json")), args.output)
    print(f"Open {args.output.resolve()} in your browser (no server needed).")

if __name__ == "__main__":
    main()
