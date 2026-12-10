"""Validate neutral benchmark instances and report observed coverage (no solver)."""
import argparse
import json
from pathlib import Path
from jsonschema import Draft202012Validator

SCHEMA = json.loads(Path(__file__).with_name("scenario.schema.json").read_text())


def validate(data):
    Draft202012Validator(SCHEMA).validate(data)
    def index(rows):
        result = {row["id"]: row for row in rows}
        if len(result) != len(rows):
            raise ValueError("Duplicate identifier")
        return result
    vertices = index(data["vertices"])
    segments = index(data["segments"])
    products = index(data["products"])
    for s in segments.values():
        if s["from"] not in vertices or s["to"] not in vertices or s["from"] == s["to"]:
            raise ValueError("Invalid segment endpoints")
    if any(o["vertex"] not in vertices for o in data["outlets"]):
        raise ValueError("Unknown outlet vertex")
    layouts = {key: data[key] for key in ("baseline", "proposed") if key in data}
    for alternative in data.get("alternatives", []):
        key = alternative["id"]
        if key in ("baseline", "proposed", "geometry") or key in layouts:
            raise ValueError("Duplicate or reserved alternative identifier")
        layouts[key] = alternative["layout"]
    if "preference" in data and data["preference"]["choice"] not in layouts:
        raise ValueError("Preference must name an available layout")
    if set(data.get("preference", {}).get("assessments", {})) - layouts.keys():
        raise ValueError("Assessment must name an available layout")
    for layout in layouts.values():
        for p in layout["passes"]:
            if p["segment"] not in segments or p["start"] == p["end"]:
                raise ValueError("Invalid coverage pass")
        if not set(layout.get("productCounts", {})) <= products.keys():
            raise ValueError("Unknown product in productCounts")
    return segments


def metrics(segments, layout):
    totals = {k: {"target_m": 0., "covered_m": 0., "repeated_m": 0.} for k in ("required", "optional", "avoid", "connection")}
    for id_, s in segments.items():
        t = totals[s["target"]]
        intervals = sorted(sorted((p["start"], p["end"])) for p in layout["passes"] if p["segment"] == id_)
        union = total = end = 0.
        for a, b in intervals:
            total += b-a
            union += max(0, b-max(a,end))
            end = max(end,b)
        t["target_m"] += s["length"]
        t["covered_m"] += union*s["length"]
        t["repeated_m"] += (total-union)*s["length"]
    return totals


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="+", type=Path)
    args = parser.parse_args()
    for path in args.files:
        data = json.loads(path.read_text(), parse_constant=lambda x: (_ for _ in ()).throw(ValueError(x)))
        segments = validate(data)
        print(json.dumps({"file": str(path), "valid": True, **{k: metrics(segments,data[k]) for k in ("baseline","proposed") if k in data}}, indent=2))


if __name__ == "__main__":
    main()
