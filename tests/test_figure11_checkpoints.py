import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from figure11_checkpoints import save_checkpoints


class CheckpointTests(unittest.TestCase):
    def test_incumbents_are_selected_at_each_deadline(self):
        with tempfile.TemporaryDirectory() as folder, sqlite3.connect(":memory:") as db:
            db.execute("CREATE TABLE figure11_checkpoints (run_id, scenario, mode, minute, elapsed, status, found_seconds, objective, bound, gap, result_json)")
            path=Path(folder)/"events.jsonl"
            edges=[{"set":1,"window":"A"}]
            events=[dict(stage="mip",timestamp=100+t,objective=o,bound=-20,
                         coverageMetrics={"J1":{"actualMm":-o*1000}},edgeCoverage=[{"index":0,"accepted":True}])
                    for t,o in [(60,-5),(500,-8),(1800,-10)]]
            path.write_text("\n".join(map(json.dumps,events)),encoding="utf-8")
            save_checkpoints(db,"run","D","coverage",path,100,3700,None,"failed",edges)
            rows=db.execute("SELECT minute,objective,found_seconds FROM figure11_checkpoints ORDER BY minute").fetchall()
            self.assertEqual(rows[:4],[(5,-5,60),(10,-8,500),(15,-8,500),(30,-10,1800)])

    def test_early_optimum_is_carried_forward(self):
        with tempfile.TemporaryDirectory() as folder, sqlite3.connect(":memory:") as db:
            db.execute("CREATE TABLE figure11_checkpoints (run_id, scenario, mode, minute, elapsed, status, found_seconds, objective, bound, gap, result_json)")
            path=Path(folder)/"events.jsonl"
            b=dict(coverageMetrics={"J1":{"actualMm":1000}},edgeCoverage=[{"index":0,"accepted":True}],finalGap=0,bestBound=-1000)
            path.write_text("\n".join(map(json.dumps,[dict(stage="mip",timestamp=110,objective=-1000),dict(stage="final",timestamp=120,objective=-1000)])),encoding="utf-8")
            save_checkpoints(db,"run","A","coverage",path,100,121,{"benchmark":b},"Optimal",[{"set":1,"window":"A"}])
            self.assertEqual(db.execute("SELECT DISTINCT status,found_seconds FROM figure11_checkpoints").fetchall(),[("Optimal",10)])


if __name__ == "__main__": unittest.main()
