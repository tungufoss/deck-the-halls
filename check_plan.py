"""Check generated routes against the YAML source without rerunning the solver."""

import json
import argparse
import subprocess
from collections import Counter
from math import isclose
from pathlib import Path

ROOT = Path(__file__).resolve().parent
TOLERANCE = 0.001


def require(condition, message):
    if not condition:
        raise SystemExit(f"Plan check failed: {message}")


def close(actual, expected):
    return isclose(actual, expected, abs_tol=TOLERANCE, rel_tol=0)


def point(record):
    return record["x"], record["y"]


def path_length(points):
    coords = [point(p) for p in points]
    return sum(abs(x - xx) + abs(y - yy) for (x, y), (xx, yy) in zip(coords, coords[1:])) / 1000


def check_overlap(scenario):
    rails = {}
    for route in scenario["routes"]:
        for step in route["steps"]:
            if step["label"] not in {"Top rail", "Bottom rail", "Left jamb", "Right jamb"}:
                continue
            x, y = point(step["from"])
            xx, yy = point(step["to"])
            horizontal = y == yy
            key = step["window"], horizontal, y if horizontal else x
            interval = sorted((x, xx) if horizontal else (y, yy))
            rails.setdefault(key, []).append(interval)
    repeated = 0
    for ranges in rails.values():
        end = -float("inf")
        for start, stop in sorted(ranges):
            repeated += max(0, min(stop, end) - start)
            end = max(end, stop)
    require(close(repeated / 1000, scenario["overlap"]), "reported overlap disagrees with frame runs")
    require(scenario["mode"] != "disjoint" or repeated == 0, "repeated frame in a disjoint scenario")


def check_scenario(plan, scenario):
    sets = scenario["sets"]
    routes = scenario["routes"]
    controllers = scenario["controllers"]
    original = scenario.get("originalAssumption", False)
    lit_limit = plan["originalStrand"]["length"] if original else plan["branchLength"]
    lead_limit = plan["originalStrand"]["lead"] if original else plan["branchLead"]
    for source, count in Counter(c["source"] for c in controllers).items():
        require(count <= plan["outlets"][source].get("receptacles", 1), "socket capacity exceeded")
    require(len(controllers) == sets, f"{sets} sets: incorrect controller count")
    require(Counter(route["owner"] for route in routes) == {owner: count for owner, count in enumerate(scenario.get("branches", [1 if original else 2] * sets))},
            f"{sets} sets: incorrect number of strands per controller")
    require(len({route["id"] for route in routes}) == len(routes), f"{sets} sets: duplicate branch ID")
    posts = Counter(post for route in routes for post in route["posts"])
    require(sum(max(0, visits - 1) for visits in posts.values()) == scenario["repeatPosts"],
            f"{sets} sets: repeat post count disagrees with routes")
    g5 = plan["windows"][-1]["name"]
    if "dedicatedG5Owner" in scenario:
        owner = scenario["dedicatedG5Owner"]
        require(all(all((step["window"] == g5) == (route["owner"] == owner)
                        for step in route["steps"]) for route in routes),
                "the dedicated G5 controller must not share routes with G8")
        require(posts[f"{g5} left post"] and posts[f"{g5} right post"],
                "the dedicated G5 controller must light both mullions")
    for suffix in ("", " (opposite face)"):
        require(bool(posts[f"{g5} left post{suffix}"]) == bool(posts[f"{g5} right post{suffix}"]),
                f"{sets} sets: G5 post faces are asymmetric")
    for group in plan.get("postSymmetryGroups", []):
        for suffix in ("", " (opposite face)"):
            require(len({bool(posts[window + suffix]) for window in group}) == 1,
                    "G8 end-window mullion lighting must match")
    require(close(sum(gap["length"] for gap in scenario["missing"]), scenario["uncovered"]),
            f"{sets} sets: dark frame total disagrees with listed gaps")
    require(0 <= scenario["uncovered"] <= scenario["frameTotal"],
            f"{sets} sets: dark frame total is outside the frame perimeter")

    require(sum(post.endswith("(opposite face)") for post in posts)
            == scenario["oppositeFaces"], f"{sets} sets: opposite-face count disagrees with routes")
    check_overlap(scenario)
    floor = round(plan["floorY"] * 1000)
    for controller in controllers:
        outlet = round(plan["outlets"][controller["source"]]["x"] * 1000)
        require(controller["extension"] == 0 and controller["plug"] == outlet,
                f"{sets} sets: a controller assumes a mains extension")
        require(close(abs(controller["plug"] - outlet) / 1000, controller["extension"]),
                f"{sets} sets: extra mains reach disagrees with plug location")
        require(abs(controller["x"] - controller["plug"]) / 1000 <= plan["powerLead"] + TOLERANCE,
                f"{sets} sets: mains lead is too short")

    for route in routes:
        label = f"{sets} sets, branch {route['id']}"
        steps = route["steps"]
        require(bool(steps), f"{label}: empty path")
        last = next((step for step in reversed(steps) if not step["tucked"]), None)
        require(last is not None and last["to"]["y"] >= (last["via"] or [last["from"]])[-1]["y"],
                f"{label}: ends with an upward run")
        for step in steps:
            require(close(path_length([step["from"], *step["via"], step["to"]]), step["length"]),
                    f"{label}: step length disagrees with coordinates")
        require(all(point(a["to"]) == point(b["from"]) for a, b in zip(steps, steps[1:])),
                f"{label}: route is discontinuous")
        require(close(sum(step["length"] for step in steps), route["length"]),
                f"{label}: route length disagrees with steps")
        require(close(lit_limit - route["length"], route["spare"])
                and route["spare"] >= -TOLERANCE,
                f"{label}: lit cable budget exceeded")
        lead = route["leadPoints"]
        require(point(lead[0]) == (controllers[route["owner"]]["x"], floor)
                and point(lead[-1]) == point(steps[0]["from"]),
                f"{label}: unlit lead does not connect the splitter and first LED")
        require(close(path_length(lead), route["lead"]) and route["lead"] <= lead_limit + TOLERANCE,
                f"{label}: unlit cable budget exceeded")
        for reason, endpoint in (("Start", steps[0]["from"]), ("End", steps[-1]["to"])):
            require(any(reason in anchor["reasons"] and point(anchor) == point(endpoint)
                        for anchor in route["anchors"]), f"{label}: missing {reason.lower()} anchor")

    print(f"{sets} set(s): {len(routes)} branches passed | {scenario['uncovered']:.2f} m dark frame")


def check_symmetric_frames(plan, scenario):
    def merged(intervals):
        union = []
        for lo, hi in sorted(intervals):
            if union and lo <= union[-1][1]:
                union[-1] = (union[-1][0], max(hi, union[-1][1]))
            else:
                union.append((lo, hi))
        return union

    routes = scenario["routes"]
    for window in plan["windows"]:
        name = window["name"]
        if not any(post == name or post.startswith(name + " ") for route in routes for post in route["posts"]):
            continue
        intervals = {label: [] for label in ("Top rail", "Bottom rail", "Left jamb", "Right jamb")}
        for route in routes:
            for step in route["steps"]:
                label = step["label"]
                if step["window"] != name or label not in intervals:
                    continue
                axis = "x" if label.endswith(" rail") else "y"
                intervals[label].append(tuple(sorted((step["from"][axis], step["to"][axis]))))
        axis = round(1000 * (2 * window["x"] + window["width"]))
        for label in ("Top rail", "Bottom rail"):
            lit = merged(intervals[label])
            require(lit == sorted((axis - hi, axis - lo) for lo, hi in lit),
                    f"{name}: centre post on a frame with asymmetric {label.lower()} coverage")
        require(merged(intervals["Left jamb"]) == merged(intervals["Right jamb"]),
                f"{name}: centre post on a frame with asymmetric jamb coverage")


def check_continuous(plan, config, config_path):
    graph = json.loads(subprocess.check_output(
        ["node", "solve-continuous.mjs", "--config", config_path, "--graph-only"],
        cwd=ROOT, text=True))
    vertices = {v["id"]: point(v) for v in graph["vertices"]}
    edges = graph["edges"]
    frame = {s["edge"]: s for s in plan["frameSegments"]}
    for scenario in [plan["assumption"], *plan["scenarios"], plan["hybrid"]]:
        original = scenario.get("originalAssumption")
        budget = config["originalStrand"]["length"] if original else config["branchLength"]
        lead_budget = config["originalStrand"]["lead"] if original else config["branchLead"]
        ranges = {i: [] for i in frame}
        connectors = 0
        sources = Counter(c["source"] for c in scenario["controllers"])
        if scenario.get("curtain"):
            sources[scenario["curtain"]["source"]] += 1
        require(all(n <= config["outlets"][i]["receptacles"] for i, n in sources.items()), "socket capacity")
        require(Counter(r["owner"] for r in scenario["routes"]) ==
                dict(enumerate(scenario["branches"])), "branch count")
        for route in scenario["routes"]:
            c = scenario["controllers"][route["owner"]]
            require(close(c["plug"]/1000, config["outlets"][c["source"]]["x"]), "socket position")
            require(abs(c["x"]-c["plug"])/1000 <= (0 if original else config["powerLead"]) + TOLERANCE, "mains lead")
            require(close(route["length"], budget) and close(route["spare"], 0), "exact branch budget")
            require(close(path_length(route["leadPoints"]), route["lead"]) and route["lead"] <= lead_budget+TOLERANCE, "clear lead")
            require(point(route["leadPoints"][0]) == (c["x"], round(config["floorY"]*1000)), "lead starts at controller")
            require(point(route["leadPoints"][-1]) == point(route["steps"][0]["from"]), "lead reaches first LED")
            require(close(sum(s["length"] for s in route["steps"]), budget), "sum of traversals")
            previous = None
            for i, step in enumerate(route["steps"]):
                edge = edges[step["edge"]]
                a,b = vertices[edge["i"]],vertices[edge["j"]]
                end = point(step["to"])
                require(end in (a,b), "last point must be a real vertex")
                require(close(path_length([step["from"], *step["via"], step["to"]]), step["length"]), "path length")
                require(not i or (not step["partial"] and point(step["from"]) == previous), "connected full interior edges")
                require(0 < step["length"] <= edge["length"]+1e-8, "positive edge fraction")
                if not step["partial"]:
                    require(point(step["from"]) in (a,b) and point(step["from"]) != end and close(step["length"],edge["length"]), "full edge")
                require(step["connection"] == (edge["set"] == 0), "connection classification")
                if edge["set"] == 0:
                    connectors += step["length"]
                else:
                    lo,hi = (edge["length"]-step["length"],edge["length"]) if end==b else (0,step["length"])
                    ranges[step["edge"]].append((lo,hi))
                previous = end
        direct = scenario.get("routingMethod") == "direct-arc"
        actual_mm = {i: 0 for i in ranges}
        dark = covered = multiple = excess = congestion = required_dark = 0
        for i, intervals in ranges.items():
            e = edges[i]
            cuts = sorted({0,e["length"],*(v for bounds in intervals for v in bounds)})
            for lo,hi in zip(cuts,cuts[1:]):
                if hi-lo < 1e-9: continue
                n = sum(a <= lo+1e-9 and b >= hi-1e-9 for a,b in intervals)
                d=hi-lo
                if not n:
                    dark += d
                    if e["set"]==1 and not(scenario.get("curtain",{}).get("fullTop") and e["window"]==config["curtain"]["window"]): required_dark += d
                else:
                    covered += d
                    actual_mm[i] += round(d*1000)
                    if n>1: multiple += d
                    excess += max(0,n-1)*d
                    congestion += max(0,n-2)*d
        require(close(excess,scenario["overlap"]), "independent excess calculation")
        require(close(required_dark,scenario["uncovered"]), "independent required dark calculation")
        require(close(covered+excess+connectors,sum(r["length"] for r in scenario["routes"])), "independent LED balance")
        require(close(covered+dark,sum(e["length"] for e in edges if e["set"])), "independent frame balance")
        require(close(congestion,excess-multiple), "congestion is excess beyond two passes")
        if direct:
            # The direct model credits an edge strictly above its configurable
            # threshold. Validate unique coverage reconstructed from routes,
            # not the reported mask or the historical full-length criterion.
            from fractions import Fraction
            accepted = {}
            for i, e in frame.items():
                cls = "J3preferred" if e["set"] == 3 and e.get("preferred") else f"J{e['set']}"
                thresholds = config.get("coverageThresholds", {})
                overrides = config.get("edgeCoverageThresholds", {})
                alpha = Fraction(str(overrides.get(str(i), overrides.get(e["label"],
                    thresholds.get(cls, thresholds.get(f"J{e['set']}", thresholds.get("default", "1/3")))))))
                cutoff = int(alpha * round(edges[i]["length"] * 1000)) + 1
                accepted[i] = actual_mm[i] >= cutoff
            outer = [i for i, e in frame.items() if e["set"] == 1 and
                     not (scenario.get("curtain") and e["window"] == config["curtain"]["window"])]
            if scenario["benchmark"]["requiredOuter"]:
                require(all(accepted[i] for i in outer), "direct outer threshold coverage")
            if "windowCount" in scenario["benchmark"]:
                groups={frame[i]["window"] for i in outer}
                qualified={name:all(accepted[i] for i in outer if frame[i]["window"]==name) for name in groups}
                require(sum(qualified.values())==scenario["benchmark"]["windowCount"], "window count")
                require(qualified==scenario["benchmark"]["windowCoverage"], "window satisfaction")
                for i,e in frame.items():
                    if e["set"]==3 and actual_mm[i]:
                        require(qualified.get(e["window"],False), "optional lighting requires its own outer frame")
            for report in scenario["benchmark"].get("edgeCoverage", []):
                i=report["index"]
                require(report["actualMm"] == actual_mm[i] and report["accepted"] == accepted[i],
                        "independent direct coverage calculation")
            for route in scenario["routes"]:
                last=route["steps"][-1]
                require(not last["connection"] and last["to"]["y"] >= last["from"]["y"],
                        "direct terminal direction")
            print(f"{scenario.get('id') or scenario['sets']}: {covered:.2f} m covered, {multiple:.2f} m multiply lit, {required_dark:.2f} m required outer dark")
            continue
        if scenario["benchmark"]["requiredOuter"]: require(close(required_dark,0), "full required outer frame")
        # Check the conditional hard symmetry rule on original physical
        # edges, rather than imposing exact equality of interval lengths.
        for window in config["windows"]:
            name=window["name"]
            if not any(e["window"]==name and e["set"]==3 and ranges[i] for i,e in frame.items()):
                continue
            axis=round((2*window["x"]+window["width"])*1000)
            outer=[(i,e) for i,e in frame.items() if e["window"]==name and e["set"]==1]
            for pos,(i,e) in enumerate(outer):
                for j,q in outer[pos+1:]:
                    rail=e["label"]==q["label"] and e["label"].endswith(" rail")
                    jamb=all(t["label"].endswith(" jamb") for t in (e,q)) and e["label"]!=q["label"]
                    if not (rail or jamb): continue
                    a,b=sorted((axis-e["from"]["x"],axis-e["to"]["x"])) if rail else sorted((e["from"]["y"],e["to"]["y"]))
                    c,d=sorted((q["from"]["x"],q["to"]["x"])) if rail else sorted((q["from"]["y"],q["to"]["y"]))
                    if min(b,d)>max(a,c):
                        require(bool(ranges[i])==bool(ranges[j]), "physical-edge symmetry with optional internal lighting")
        print(f"{scenario.get('id') or scenario['sets']}: {covered:.2f} m covered, {multiple:.2f} m multiply lit, {required_dark:.2f} m required outer dark")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", default="living-room.yaml")
    args = parser.parse_args()
    source = (ROOT / "site" / "plan.js").read_text(encoding="utf-8").strip()
    prefix = "window.twinklyPlan = "
    require(source.startswith(prefix) and source.endswith(";"), "expected generated plan.js")
    plan = json.loads(source[len(prefix):-1])
    config_text = subprocess.check_output([
        "node", "--input-type=module", "-e",
        "import fs from 'node:fs'; import {parse} from 'yaml'; process.stdout.write(JSON.stringify(parse(fs.readFileSync(process.argv[1], 'utf8'))))",
        str(ROOT / args.config),
    ], cwd=ROOT, text=True, encoding="utf-8")
    config = json.loads(config_text)
    require(all(plan.get(key) == value for key, value in config.items() if key != "scenarios"),
            f"generated plan is stale relative to {args.config}")
    require([(entry.get("id"), entry["sets"], entry.get("branches", [2] * entry["sets"])) for entry in plan["scenarios"]] == [(entry.get("id"), entry["sets"], entry.get("branches", [2] * entry["sets"])) for entry in config["scenarios"]],
            "scenario counts disagree with measurements.json")
    if plan.get("model") == "continuous-start":
        check_continuous(plan, config, args.config)
        return
    for expected, scenario in zip(config["scenarios"], plan["scenarios"]):
        require([c["source"] for c in scenario["controllers"]] == expected["outlets"], "controller sockets disagree with configuration")
        if expected.get("requireOuter"):
            require(close(scenario["uncovered"], 0), "required outer frame is dark")
    require(plan["defaultSets"] in {scenario["sets"] for scenario in plan["scenarios"]},
            "default scenario is missing")
    corner_anchors = plan["cornerAnchors"]
    inset = plan["frameInset"]
    expected_corners = {
        (w["name"], round((w["x"] + x) * 1000), round(y * 1000))
        for w in plan["windows"]
        for x in (inset, w["width"] - inset)
        for y in (inset, w["height"] - inset)
    }
    require(len(corner_anchors) == len(expected_corners) and
            {(a["window"], a["x"], a["y"]) for a in corner_anchors} == expected_corners,
            "four planned anchors are required on every frame")
    purchase = plan.get("purchaseOptimization")
    best = purchase.get("best") if purchase else None
    extra = ([best["route"]] if best and best.get("route") else []) + plan.get("coverageAlternatives", [])
    for scenario in [*plan["scenarios"], plan["hybrid"], plan["assumption"], *extra]:
        check_symmetric_frames(plan, scenario)
        for route in scenario["routes"]:
            for anchor in route["anchors"]:
                require("existing" not in anchor and
                        anchor["corner"] == ((anchor["window"], anchor["x"], anchor["y"]) in expected_corners),
                        "branch clip must use the planned corner classification")
        curtain_length = (plan["curtain"]["drops"] * (plan["curtain"]["ledsPerDrop"] - 1)
                          * plan["curtain"]["ledSpacing"] if scenario.get("curtain") else 0)
        require(close(sum(route["length"] for route in scenario["routes"]) + curtain_length,
                      scenario["routedLEDLength"]),
                f"{scenario['sets']} sets: not all LED strand length is accounted for")
        require(close(scenario["spareLEDLength"] + scenario["routedLEDLength"], scenario["totalLightLength"]),
                f"{scenario['sets']} sets: LED allocation does not sum to the full lighted length")
    for scenario in [*plan["scenarios"], *extra]:
        check_scenario(plan, scenario)
    if best:
        package = best["package"]
        require(package["cost"] == sum(package[k] * plan["purchasePrices"][k]["isk"]
                for k in ("dots200", "dots400", "curtain400")), "incorrect purchase objective")
        winner = best.get("route") or next((s for s in [*plan["scenarios"], plan["hybrid"]]
            if ("hybrid" if s.get("curtain") else str(s.get("id", s["sets"]))) == best["routeKey"]), None)
        require(winner is not None and close(winner["uncovered"], 0), "purchase winner does not cover the required frame")
        branches = winner.get("branches", [2] * winner["sets"])
        require(branches.count(2) == plan["purchaseObjective"]["ownedDots400"] + package["dots400"]
                and branches.count(1) == package["dots200"] and bool(winner.get("curtain")) == bool(package["curtain400"]),
                "purchase count disagrees with the selected routes")
        if winner.get("curtain"):
            require(winner["curtain"]["fullTop"] and (winner["curtain"]["shortage"] <= TOLERANCE
                    or plan["purchaseObjective"]["allowCurtainExtension"]), "curtain does not meet width or lead conditions")

    check_scenario(plan, plan["assumption"])
    hybrid = plan["hybrid"]
    check_scenario(plan, hybrid)
    g5 = plan["windows"][-1]["name"]
    require(all(step["window"] != g5 or step["label"] == "Bottom rail" or
                (step.get("tucked") and "bottom end" in step["label"])
                for route in hybrid["routes"] for step in route["steps"]),
            "Curtain excludes Dots on the top rail, side jambs and mullions")
    curtain = hybrid["curtain"]
    spec = plan["curtain"]
    window = next(w for w in plan["windows"] if w["name"] == spec["window"])
    projected = window["width"] - len(window.get("optionalPosts", [])) * (window.get("postWidth", plan["postWidth"]) - plan["postProjection"])
    require(close(curtain["projectedWidth"], projected) and curtain["fullTop"] == (spec["width"] >= projected - TOLERANCE),
            "curtain top-width condition disagrees with physical width")
    if curtain["fullTop"]:
        require(close(curtain["left"] / 1000, window["x"]) and close(curtain["right"] / 1000, window["x"] + window["width"]),
                "full curtain must span the unfolded header")
    require(len(curtain["drops"]) == spec["drops"] and
            all(len(drop["leds"]) == spec["ledsPerDrop"] for drop in curtain["drops"]),
            "curtain LED count mismatch")
    require(all(close((b.get("physicalX", b["x"]) - a.get("physicalX", a["x"])) / 1000, spec["dropSpacing"])
                for a, b in zip(curtain["drops"], curtain["drops"][1:])), "curtain drop spacing mismatch")
    require(all(close((b - a) / 1000, spec["ledSpacing"])
                for drop in curtain["drops"] for a, b in zip(drop["leds"], drop["leds"][1:])), "curtain LED spacing mismatch")
    require(close(path_length(curtain["leadPath"]), curtain["required"]) and
            close(max(0, curtain["required"] - spec["lead"]), curtain["shortage"]),
            "curtain lead length mismatch")


if __name__ == "__main__":
    main()
