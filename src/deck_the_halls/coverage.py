"""Threshold coverage and aesthetic symmetry, shared by both MIP stages."""
from collections import defaultdict
from fractions import Fraction
from itertools import combinations

MODEL_VERSION = "window-lexicographic-v1"


def edge_class(e):
    return "J3preferred" if e["set"] == 3 and e["preferred"] else f"J{e['set']}"


def threshold_mm(e, i, cfg):
    """Smallest integer length strictly greater than the configured fraction."""
    defaults = cfg.get("coverageThresholds", {})
    overrides = cfg.get("edgeCoverageThresholds", {})
    value = overrides.get(str(i), overrides.get(e.get("label"),
            defaults.get(edge_class(e), defaults.get(f"J{e['set']}", defaults.get("default", "1/3")))))
    fraction = Fraction(str(value))
    if not 0 <= fraction < 1:
        raise ValueError("Coverage threshold must be in [0,1)")
    return int(fraction * e["d"]) + 1


def symmetry_pairs(edges, cfg, excluded=()):
    """Match real, same-class edges by reflected or translated endpoints.

    Geometry with incompatible segmentation can use explicit edge pairs.
    Never invent an edge or pair a connection with a lighting edge.
    """
    excluded = set(excluded)
    pairs = defaultdict(set)
    sym = cfg.get("symmetry", {})
    prefs = cfg.get("communityGraph", {}).get("routingPreferences", {})
    windows = {w["name"]: (round(w["x"]*1000), round((w["x"]+w["width"])*1000))
               for w in cfg.get("windows", []) if "width" in w}
    def add(category, a, b):
        if a != b and a not in excluded and b not in excluded:
            pairs[category].add(tuple(sorted((a,b))))
    def signature(e, lo, hi, reflect=False):
        points = tuple(sorted(((hi-v["x"] if reflect else v["x"]-lo), v["y"])
                              for v in (e["from"], e["to"])))
        return edge_class(e), e["d"], points
    def match(category, left, right, reflect=False, named=False):
        alo,ahi = windows[left] if named else left
        blo,bhi = windows[right] if named else right
        if ahi-alo != bhi-blo: return
        def members(name, lo, hi):
            return [(i,e) for i,e in enumerate(edges) if e["set"] != 0 and
                    (e["window"] == name if named else all(lo <= v["x"] <= hi for v in (e["from"],e["to"])))]
        target = defaultdict(list)
        for j,e in members(right,blo,bhi): target[signature(e,blo,bhi)].append(j)
        for i,e in members(left,alo,ahi):
            matches = target.get(signature(e,alo,ahi,reflect), [])
            if len(matches) == 1: add(category,i,matches[0])
    for name in windows: match("local",name,name,True,True)
    for a,b in sym.get("wallPairs",[]):
        if a in windows and b in windows: match("global",a,b,True,True)
    for group in sym.get("typeGroups",[]):
        for a,b in combinations(group,2):
            if a in windows and b in windows: match("type",a,b,False,True)
    def bounds(r): return tuple(round(x*1000) for x in r)
    for r in prefs.get("windowRanges",[]): match("local",bounds(r),bounds(r),True)
    for group in prefs.get("typeSymmetryGroups",[]):
        for a,b in combinations(group,2): match("type",bounds(a),bounds(b))
    def index(v):
        if isinstance(v,int) and 0 <= v < len(edges): return v
        matches = [i for i,e in enumerate(edges) if e.get("label")==v]
        if len(matches)!=1: raise ValueError(f"Unknown or ambiguous symmetry edge: {v}")
        return matches[0]
    for category, entries in sym.get("edgePairs",{}).items():
        if category not in ("local","global","type"): raise ValueError(f"Unknown symmetry category: {category}")
        for a,b in entries:
            a,b = index(a), index(b)
            if edges[a]["set"]==0 or edges[b]["set"]==0: raise ValueError("Connection edges cannot be symmetry targets")
            add(category,a,b)
    weights = {"local":sym.get("localWeight",cfg.get("outerAsymmetryWeight",1)),
               "global":sym.get("wallWeight",1),
               "type":sym.get("typeWeight",prefs.get("typeSymmetryWeight",1))}
    if any(v < 0 for v in weights.values()): raise ValueError("Symmetry weights must be nonnegative")
    return {category: sorted(pairs[category]) for category in weights}, weights
