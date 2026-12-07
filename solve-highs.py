#!/usr/bin/env python3
"""Optional open-source fallback for the Gurobi LP command-line interface."""
import sys
import time
import json
from pathlib import Path
import numpy as np
import highspy

args = dict(arg.split("=", 1) for arg in sys.argv[1:-1])
h = highspy.Highs()
h.setOptionValue("time_limit", float(args.get("TimeLimit", 3600)))
h.setOptionValue("mip_rel_gap", 0.0)
h.setOptionValue("threads", 4)
h.readModel(sys.argv[-1])
lp = h.getLp()
print(f"Optimize a model with {lp.num_row_} rows, {lp.num_col_} columns", flush=True)
warm = Path("warm.json")
if warm.exists():
    values=json.loads(warm.read_text())
    names={name:i for i,name in enumerate(lp.col_names_)}
    h.setSolution(len(values),np.array([names[name] for name in values],dtype=np.int32),np.array(list(values.values()),dtype=float))
start = time.monotonic()
h.run()
elapsed = time.monotonic() - start
status = h.getModelStatus()
info = h.getInfo()
if status == highspy.HighsModelStatus.kInfeasible:
    print("Model is infeasible")
    sys.exit(0)
if not h.getSolution().value_valid or info.primal_solution_status != highspy.SolutionStatus.kSolutionStatusFeasible:
    sys.exit("No feasible incumbent")
print("Optimal solution found" if status == highspy.HighsModelStatus.kOptimal else "Time limit reached")
print(f"Explored {info.mip_node_count} nodes in {elapsed:.3f} seconds")
print(f"Best objective {info.objective_function_value}, gap {100*info.mip_gap:.8f}%")
with open(args["ResultFile"], "w") as out:
    for name, value in zip(lp.col_names_, h.getSolution().col_value):
        print(name, value, file=out)
