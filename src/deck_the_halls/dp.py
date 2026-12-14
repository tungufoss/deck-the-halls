"""Bounded reverse dynamic programming for direct-MIP candidate walks.

Only the candidate generator is approximate. The full arc MIP still decides
the combination, shared controller locations, union coverage and symmetry.

The resource-labeling procedure works backwards from a legal final arc.
For a suffix ending at that arc, its state is (v, l, S, t, n): current vertex
v, used length l in integer mm, completely covered lighting-edge mask S,
terminal directed arc t, and directed traversal-count vector n. Prepending a
complete arc of length d gives a new state with l+d and its updated mask
and counts. The remaining cable L-l determines a potentially partial first
arc, whose lead feasibility is checked separately.

Labels are processed in layers by number of complete traversals, not by
rounding l to distance buckets. Equal states can be deduplicated exactly for
the restricted MIP; the additional label/pool caps are heuristic. In
particular this is not an algorithm proving the optimum of the joint model.
"""
from collections import defaultdict
from dataclasses import dataclass
import os
import time

from .coverage import threshold_mm


def candidate_settings(config, method=None, warm_seconds=None):
    """Canonical, JSON-safe identity used by dashboard/batch resume.

    An explicit method overrides YAML, which defaults to beam; zero warm-up
    means cold regardless of the requested generator. The identity includes
    active limits only, so unused DP limits do not distinguish beam runs.
    The legacy native and community beam generators have different limits.
    """
    method = method or config.get("warmupMethod", "beam")
    if method not in ("beam", "dp", "cold"):
        raise ValueError("warmupMethod must be beam, dp or cold")
    if warm_seconds == 0:
        method = "cold"
    if method == "dp":
        limits = {k: config.get(k, default) for k, default in
                  (("dpLabelLimit", 8000), ("dpPoolLimit", 2600))}
        if any(type(v) is not int or not 1 <= v <= 100000 for v in limits.values()):
            raise ValueError("DP limits must be integers in [1, 100000]")
        return {"method": method, **limits}
    if method == "beam":
        if config.get("communityGraph"):
            return {"method": method, "beamWidth": 5, "poolLimit": 2600}
        return {"method": method, "beamWidth": int(os.environ.get("TWINKLY_BEAM_WIDTH", "7")),
                "poolLimit": int(os.environ.get("TWINKLY_POOL_LIMIT", "2600"))}
    return {"method": method}


def allowed_edge(e, owner, scenario, config):
    """The direct MILP's physical eligibility, also used by the DP."""
    g5 = config["curtain"]["window"]
    floor = round(config["floorY"] * 1000)
    if e.get("leadOnly"):
        return False
    if scenario.get("hybrid") and e["window"] == g5 and not (
            e["label"] == "Bottom rail" or
            (e["kind"] == "mullion-wrap" and e["from"]["y"] == floor)):
        return False
    dedicated = scenario.get("dedicatedG5Owner")
    return dedicated is None or (e["window"] == g5) == (owner == dedicated)


def initial_reach(data, owner, e, a, b, length):
    """Check the exact integer first-leg length against the MIP lead rows.

    The directed arc is a -> b; the first illuminated point is length mm
    back from b (toward a). The suffix already fixes the rest of the strand.
    This test certifies only that one branch can start here, not that all
    branches sharing a native splitter can use the same splitter location.
    """
    cfg, sc = data["config"], data["scenario"]
    original = sc.get("originalAssumption")
    lead = round(1000 * (cfg["originalStrand"]["lead"] if original else cfg["branchLead"]))
    d = e["d"]
    if not 1 <= length <= d:
        return False
    straight = abs(a["x"]-b["x"]) + abs(a["y"]-b["y"]) == d
    if "graphLeadDistances" in data:
        # Explicit community graphs have a published, fixed splitter and
        # measured shortest-path lengths to graph vertices. A lead can enter
        # the first edge through a (d-length mm more) or b (length mm more).
        # Curved wraps can be selected in full, never cut partway through.
        if not straight and length != d:
            return False
        dist = data["graphLeadDistances"][owner]
        da, db = dist.get(str(a["id"])), dist.get(str(b["id"]))
        return ((da is not None and da + d - length <= lead) or
                (db is not None and db + length <= lead))
    if not straight:
        # Direct native model only permits straight first arcs, even if full.
        return False
    socket = round(1000 * cfg["outlets"][sc["outlets"][owner]]["x"])
    power = 0 if original else round(1000 * cfg["powerLead"])
    floor = round(cfg["floorY"] * 1000)
    # Native geometry: the first illuminated point (X,Y) is B+(A-B)*p/d.
    # A splitter position C must satisfy |C-X| + floor-Y <= lead and
    # socket-power <= C <= socket+power. Store the numerators X*d and Y*d
    # so the ceil/floor intersection tests existence of an integer C without
    # rounding the illuminated point (matching the direct-MIP lead rows).
    x = b["x"] * d + (a["x"] - b["x"]) * length
    y = b["y"] * d + (a["y"] - b["y"]) * length
    reach = (lead - floor) * d + y
    lo = max(socket-power, -(-(x-reach)//d))
    hi = min(socket+power, (x+reach)//d)
    return reach >= 0 and lo <= hi


def gain(e, seen, length, threshold, weights):
    """Single-strand reward, with exact unique length and threshold credit.

    The DP extends a suffix of complete traversals. Here seen means the
    lighting edge is already covered by a full pass in that suffix. Only the
    final prepended initial traversal may be partial. A new edge receives
    weight*d exactly when its unique illuminated length reaches its strict
    threshold T=floor(fraction*d)+1, not weight*actual length. Any repeated
    illuminated mm is charged, even if the same edge is reversed. J0 always
    incurs the connection cost, never threshold credit.

    This maximization score is only for candidate ranking; the joint MIP
    minimizes its cost and accounts for coverage shared between strands
    and for aesthetic symmetry.
    """
    if e["set"] == 0:
        return -weights["connection"] * length
    reward = (weights["outer"] if e["set"] == 1 else
              weights["preferred"] if e["preferred"] else
              weights["fixed"] if e["set"] == 3 else 0)
    credit = reward * e["d"] if not seen and length >= threshold else 0
    return (credit - (weights["repeat"] * length if seen else 0)
            - (weights["sash"] * length if e["set"] == 2 else 0))


@dataclass(frozen=True)
class Label:
    """One continuous suffix plus the coefficients needed to extend it.

    Counts include the terminal arc; keeping end_arc separate means the
    master can recover the counts of the internal full arcs by removing it.
    The walk is retained to reconstruct a concrete route for transport.
    """
    at: int
    used: int
    mask: int
    end_arc: int
    counts: tuple
    score: float
    walk: tuple

    @property
    def key(self):
        # Equal keys have identical suffix traversal coefficients in the MIP,
        # terminal arc, used length, threshold credit and current vertex.
        # They also permit exactly the same predecessor arcs and first-leg
        # lengths. No transition forbids an immediate reversal, so the
        # preceding arc is not needed. A representative therefore suffices.
        # Do not infer dominance between different counts/masks/vertices:
        # a lower-scoring route can complement other strands in the master.
        return (self.at, self.used, self.mask, self.end_arc, self.counts)


def add_arc(counts, arc):
    c = dict(counts)
    c[arc] = c.get(arc, 0) + 1
    return tuple(sorted(c.items()))


def prune_labels(labels, limit):
    """Bounded, heuristic retention; prefer score but preserve distinct masks."""
    ordered = sorted(labels.values(), key=lambda x: (-x.score, -x.used, x.walk))
    if len(ordered) <= limit:
        return {x.key: x for x in ordered}
    kept, remaining, groups = [], [], set()
    for label in ordered:
        group = (label.at, label.mask)
        if group not in groups and len(kept) < limit:
            groups.add(group); kept.append(label)
        else:
            remaining.append(label)
    kept.extend(remaining[:limit-len(kept)])
    return {x.key: x for x in kept}


def prune_candidates(candidates, limit):
    """Heuristic pool selection: first one per accepted-lighting mask."""
    ordered = sorted(candidates.items(), key=lambda kv: (-kv[1]["score"], kv[0]))
    kept, remaining, groups = [], [], set()
    for key, candidate in ordered:
        group = candidate["_mask"]
        if group not in groups and len(kept) < limit:
            groups.add(group); kept.append((key, candidate))
        else:
            remaining.append((key, candidate))
    kept.extend(remaining[:limit-len(kept)])
    return dict(kept)


def accepted_mask(walk, edges, thresholds):
    """The credited-lighting mask of a single candidate (not J0).

    There is at most one partial pass and all others illuminate a full
    edge, so testing each pass independently yields the route's union mask.
    The master computes union illumination across *different* routes.
    """
    mask = 0
    for i,_,_,p in walk:
        if edges[i]["set"] and p >= thresholds[i]:
            mask |= 1<<i
    return mask


def candidates(data, seconds, settings=None):
    """Generate bounded resource labels and return (pool, diagnostic metrics).

    Wall-clock cutoff is cooperative and checked at every expansion. Sorting
    bounded data structures and final serialization may add small overhead.
    No route, including a feasible full-length strand, is guaranteed.
    """
    start = time.monotonic()
    deadline = start + max(0, seconds)
    settings = settings or candidate_settings(data["config"], "dp")
    label_limit, pool_limit = settings["dpLabelLimit"], settings["dpPoolLimit"]
    edges, cfg, sc, w = (data[k] for k in ("edges", "config", "scenario", "weights"))
    L = round(1000 * (cfg["originalStrand"]["length"] if sc.get("originalAssumption") else cfg["branchLength"]))
    thresholds = [threshold_mm(e, i, cfg) if e["set"] else 0 for i,e in enumerate(edges)]
    owners = len(sc["outlets"])
    result, owner_stats = [], []
    for owner in range(owners):
        # Divide the remaining time among the remaining controllers. If an
        # owner exhausts its labels early, the next owners inherit the slack.
        stop = time.monotonic() + max(0, deadline-time.monotonic())/(owners-owner)
        incoming = defaultdict(list)
        labels, found = {}, {}
        expanded = deduplicated = pruned = finished = peak = candidate_pruned = 0
        for i,e in enumerate(edges):
            if e["d"] <= 0:
                raise ValueError("DP requires positive integer edge lengths")
            if not allowed_edge(e, owner, sc, cfg):
                continue
            for direction,(a,b) in enumerate(((e["from"],e["to"]),(e["to"],e["from"]))):
                arc = 2*i+direction
                incoming[b["id"]].append((i, arc, a, b))
                # Initialize legal terminal arcs: the last leg is full and
                # must not end upwards or on J0. d<L reserves positive cable
                # for the required first leg (at least two legs in the MIP).
                if e["set"] == 0 or b["y"] < a["y"] or e["d"] >= L:
                    continue
                label = Label(a["id"], e["d"], 1<<i, arc, ((arc,1),),
                              gain(e,False,e["d"],thresholds[i],w),
                              ((i,a["id"],b["id"],e["d"]),))
                labels[label.key] = label
        if len(labels) > label_limit:
            pruned += len(labels)-label_limit
            labels = prune_labels(labels,label_limit)
        # Each layer adds one complete predecessor arc. Strictly positive
        # lengths ensure termination even when physical vertices are revisited.
        while labels and time.monotonic() < stop:
            peak = max(peak,len(labels))
            next_labels = {}
            for label in labels.values():
                if time.monotonic() >= stop:
                    break
                remaining = L-label.used
                for i, arc, a, b in incoming[label.at]:
                    if time.monotonic() >= stop:
                        break
                    expanded += 1
                    e = edges[i]; d = e["d"]
                    seen = bool(label.mask & (1<<i))
                    if remaining <= d:
                        # This arc must close the route. Clip only this first
                        # traversal to the exact residual length; do not
                        # continue a label with zero or negative cable left.
                        if not initial_reach(data,owner,e,a,b,remaining):
                            continue
                        score = label.score + gain(e,seen,remaining,thresholds[i],w)
                        # Two finalized walks with this key have the same
                        # first arc, length, terminal arc and internal full
                        # traversal counts: they select the same MIP column.
                        key = (arc, remaining, label.end_arc, label.counts)
                        if key not in found:
                            finished += 1
                            mask = label.mask
                            if e["set"] and remaining >= thresholds[i]:
                                mask |= 1<<i
                            found[key] = dict(owner=owner,walk=((i,a["id"],b["id"],remaining),)+label.walk,
                                              score=score,_mask=mask)
                            # Reserve temporary headroom to avoid sorting
                            # after every insertion. Final retention is at
                            # most pool_limit, but this is not a hard memory cap.
                            if len(found) >= 2*pool_limit:
                                candidate_pruned += len(found)-pool_limit
                                found = prune_candidates(found,pool_limit)
                        continue
                    next_label = Label(a["id"],label.used+d,label.mask|((1<<i) if e["set"] else 0),label.end_arc,
                        add_arc(label.counts,arc),label.score+gain(e,seen,d,thresholds[i],w),
                        ((i,a["id"],b["id"],d),)+label.walk)
                    key = next_label.key
                    if key in next_labels:
                        deduplicated += 1
                        # Same master coefficients, so any continuous walk is
                        # sufficient. Explicit tie rule avoids hash-order ties.
                        if next_label.walk < next_labels[key].walk:
                            next_labels[key] = next_label
                    else:
                        next_labels[key] = next_label
                    # This deletion is heuristic (unlike key deduplication).
                    # The transient map can reach twice the configured label
                    # limit before thinning to a bounded retained frontier.
                    if len(next_labels) >= 2*label_limit:
                        peak=max(peak,len(next_labels))
                        pruned += len(next_labels)-label_limit
                        next_labels=prune_labels(next_labels,label_limit)
            if len(next_labels)>label_limit:
                pruned += len(next_labels)-label_limit
                next_labels=prune_labels(next_labels,label_limit)
            labels=next_labels
        limit_reached=bool(labels and time.monotonic()>=stop)
        retained = prune_candidates(found,pool_limit)
        candidate_pruned += len(found)-len(retained)
        masks = {c["_mask"] for c in retained.values()}
        result.extend({**{k:v for k,v in c.items() if k!="_mask"}, "walk":[list(s) for s in c["walk"]]}
                      for c in retained.values())
        owner_stats.append(dict(owner=owner,labelsExpanded=expanded,labelsDeduplicated=deduplicated,
            labelsPruned=pruned,labelLimitPruning=pruned>0,peakLabels=peak,candidatesEncountered=finished,
            candidatesPruned=candidate_pruned,candidates=len(retained),
            distinctCoverageMasks=len(masks),timeLimitReached=limit_reached))
    metrics = dict(settings, generationSeconds=time.monotonic()-start,candidates=len(result),
                   labelsExpanded=sum(s["labelsExpanded"] for s in owner_stats),owners=owner_stats)
    return result,metrics
