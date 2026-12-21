"""Build route columns from a public Figure 12 baseline for a priority warm start."""
import argparse
import json
import sqlite3
import subprocess
from pathlib import Path

parser=argparse.ArgumentParser()
parser.add_argument("history",type=Path)
parser.add_argument("output",type=Path)
parser.add_argument("--run",required=True)
parser.add_argument("--scenario",default="F")
args=parser.parse_args()
graph=json.loads(subprocess.check_output(
    ["node","solve-continuous.mjs","--config","configs/figure12-priorities.yaml","--graph-only"],text=True))
vertices={v["id"]:v for v in graph["vertices"]}
with sqlite3.connect(f"file:{args.history.resolve().as_posix()}?mode=ro",uri=True) as db:
    row=db.execute("SELECT result_json FROM figure11_attempts WHERE run_id=? AND scenario=? AND mode='coverage'",
                   (args.run,args.scenario)).fetchone()
if not row or not row[0]:
    raise SystemExit("Baseline route unavailable")
route=json.loads(row[0])
columns=[]
for strand in route["routes"]:
    walk=[]
    for step in strand["steps"]:
        edge=graph["edges"][step["edge"]]
        i,j=edge["i"],edge["j"]
        end=step["to"]
        if (vertices[i]["x"],vertices[i]["y"])==(end["x"],end["y"]):
            u,v=j,i
        elif (vertices[j]["x"],vertices[j]["y"])==(end["x"],end["y"]):
            u,v=i,j
        else:
            raise ValueError("A route step does not end at a graph vertex")
        walk.append([step["edge"],u,v,round(step["length"]*1000)])
    columns.append({"owner":strand["owner"],"walk":walk,"score":1e9})
args.output.mkdir(parents=True,exist_ok=True)
(args.output/(args.scenario+"-priorities.json")).write_text(json.dumps(columns),encoding="utf-8")
