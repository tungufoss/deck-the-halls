import json
from pathlib import Path
import unittest
from deck_the_halls.community_graph import config_from_submission,normalise,render,candidates
from deck_the_halls.network import solve_network

class CommunityGraphTests(unittest.TestCase):
    def test_all_published_scenarios_use_declared_graph(self):
        root=Path(__file__).resolve().parents[1]
        for path in (root/"community/submissions").glob("*.json"):
            if "living-room" in path.name:continue
            raw=json.loads(path.read_text())
            cfg=config_from_submission(raw)
            for sc in cfg["scenarios"]:
                data=normalise(cfg,sc)
                self.assertEqual(len(data["edges"]),len(raw["segments"]))
                self.assertEqual(len(data["graphLeadDistances"]),sc["sets"])
                self.assertEqual(data["config"]["branchLength"],9.95)
                self.assertEqual([e["label"] for e in data["edges"]],[e["id"] for e in raw["segments"]])
    def test_route_and_lead_certificate(self):
        root=Path(__file__).resolve().parents[1]
        cfg=config_from_submission(json.loads((root/"community/submissions/tungufoss-foyer.json").read_text()))
        sc=cfg["scenarios"][0];data=normalise(cfg,sc)
        data.update(warmColumns=candidates(data,.5),warmupTimeLimit=3,timeLimit=5)
        result=solve_network(data);self.assertIn("routes",result)
        for r in result["routes"]:
            self.assertEqual(sum(x[3] for x in r["walk"]),9950)
            i,u,v,p=r["walk"][0];edge=data["edges"][i];dist=data["graphLeadDistances"][r["owner"]]
            self.assertLessEqual(min(dist[str(u)]+edge["d"]-p,dist[str(v)]+p),1400)
            self.assertTrue(all(not data["edges"][x[0]]["leadOnly"] for x in r["walk"]))
            self.assertTrue(all(a[2]==b[1] for a,b in zip(r["walk"],r["walk"][1:])))
        plan=render(cfg,sc,result);self.assertAlmostEqual(plan["scenarios"][0]["totalLightLength"],9.95)
