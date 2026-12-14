import hashlib
import json
from pathlib import Path
from types import SimpleNamespace
import time
import unittest

from deck_the_halls.batch import already_run
from deck_the_halls.coverage import MODEL_VERSION, threshold_mm
from deck_the_halls.dp import accepted_mask, allowed_edge, candidate_settings, candidates, gain, initial_reach
from deck_the_halls.network import solve_network
from test_symmetry import instance


class DynamicProgrammingTest(unittest.TestCase):
    def check_route(self, data, route):
        edges, cfg, sc = data["edges"], data["config"], data["scenario"]
        L = round(1000*(cfg["originalStrand"]["length"] if sc.get("originalAssumption") else cfg["branchLength"]))
        walk = route["walk"]
        self.assertGreaterEqual(len(walk),2)
        self.assertEqual(sum(s[3] for s in walk),L)
        for j,(i,u,v,p) in enumerate(walk):
            e=edges[i]
            self.assertTrue(allowed_edge(e,route["owner"],sc,cfg))
            self.assertIn((u,v),((e["i"],e["j"]),(e["j"],e["i"])))
            self.assertGreater(p,0)
            self.assertLessEqual(p,e["d"])
            a,b=(e["from"],e["to"]) if u==e["i"] else (e["to"],e["from"])
            if j:
                self.assertEqual(walk[j-1][2],u)
                self.assertEqual(p,e["d"])
            else:
                self.assertTrue(initial_reach(data,route["owner"],e,a,b,p))
            if j==len(walk)-1:
                self.assertNotEqual(e["set"],0)
                self.assertGreaterEqual(b["y"],a["y"])

    def test_strict_threshold_credit_and_repeated_pass(self):
        data=instance([1],[0]);e=data["edges"][0];w=data["weights"]
        T=threshold_mm(e,0,data["config"])
        self.assertEqual(T,334)
        self.assertEqual(gain(e,False,333,T,w),0)
        self.assertEqual(gain(e,False,334,T,w),10000)
        self.assertEqual(gain(e,True,334,T,w),-334*w["repeat"])
        connection=dict(e,set=0)
        self.assertEqual(gain(connection,True,500,0,w),-500*w["connection"])
        self.assertEqual(accepted_mask([[0,1,2,333],[1,2,3,1000]],[e,connection],[T,0]),0)
        self.assertEqual(accepted_mask([[0,1,2,334],[1,2,3,1000]],[e,connection],[T,0]),1)

    def test_exhaustive_tiny_labels_deterministic_and_feasible(self):
        data=instance([1],[0])
        pool,metrics=candidates(data,3)
        again,_=candidates(data,3)
        self.assertEqual(pool,again)
        self.assertTrue(pool)
        self.assertEqual(metrics["method"],"dp")
        self.assertGreater(metrics["labelsExpanded"],0)
        self.assertTrue(any(c["walk"][0][3]==500 for c in pool))
        self.assertTrue(any(c["walk"][0][0]==c["walk"][-1][0] for c in pool))
        for c in pool:self.check_route(data,c)

    def test_leads_and_prohibited_arcs(self):
        data=instance([1],[0]);cfg=data["config"];cfg.update(powerLead=0,branchLead=.5)
        cfg["outlets"][0]["x"]=0
        e=data["edges"][0];a,b=e["from"],e["to"]
        self.assertTrue(initial_reach(data,0,e,a,b,500))
        self.assertFalse(initial_reach(data,0,e,a,b,499))
        data["graphLeadDistances"]=[{"1":0,"2":1000,"3":2000}]
        data["scenario"]["splitters"]=[1]
        self.assertTrue(initial_reach(data,0,e,a,b,500))
        self.assertFalse(initial_reach(data,0,e,a,b,499))
        self.assertFalse(initial_reach(data,0,dict(e,d=1200),a,b,500))
        self.assertTrue(initial_reach(data,0,dict(e,d=1200),a,b,1200))
        pool,_=candidates(data,1)
        self.assertTrue(pool)
        for c in pool:self.check_route(data,c)
        data["edges"][1]["leadOnly"]=True
        pool,_=candidates(data,1)
        self.assertTrue(all(s[0]!=1 for c in pool for s in c["walk"]))

    def test_terminal_direction_and_owner_eligibility(self):
        data=instance([1],[0]);data["config"]["floorY"]=1
        data["edges"][0]["from"]["y"]=100
        data["edges"][0]["d"]=1100
        data["scenario"]["dedicatedG5Owner"]=0
        for e in data["edges"]:e["window"]="G5"
        pool,_=candidates(data,1)
        self.assertTrue(pool)
        for c in pool:self.check_route(data,c)
        data["edges"][1]["window"]="Other"
        pool,_=candidates(data,1)
        self.assertTrue(all(s[0]==0 for c in pool for s in c["walk"]))

    def test_caps_budget_and_warmstart_acceptance(self):
        data=instance([1],[0])
        pool,stats=candidates(data,0)
        self.assertFalse(pool)
        self.assertLess(stats["generationSeconds"],.3)
        data["config"].update(dpLabelLimit=1,dpPoolLimit=1)
        pool,stats=candidates(data,1)
        self.assertLessEqual(len(pool),1)
        self.assertTrue(stats["owners"][0]["labelLimitPruning"])
        self.assertLessEqual(stats["owners"][0]["peakLabels"],2)
        data["config"].update(dpLabelLimit=8000,dpPoolLimit=2600)
        data.update(warmupTimeLimit=3,warmupMethod="dp")
        solved=solve_network(data);cold=solve_network(dict(data,warmupMethod="cold"))
        self.assertTrue(solved["benchmark"]["warmupFeasible"])
        self.assertEqual(solved["benchmark"]["candidateGeneration"]["method"],"dp")
        self.assertEqual(solved["benchmark"]["primaryObjective"],cold["benchmark"]["primaryObjective"])
        self.assertEqual(cold["benchmark"]["candidateGeneration"]["method"],"cold")
        self.assertFalse(cold["benchmark"]["warmupFeasible"])

    def test_real_community_pool(self):
        from deck_the_halls.community_graph import config_from_submission, normalise
        root=Path(__file__).resolve().parents[1]
        raw=json.loads((root/"community/submissions/tungufoss-foyer.json").read_text())
        cfg=config_from_submission(raw);data=normalise(cfg,cfg["scenarios"][0])
        t=time.monotonic()
        pool,stats=candidates(data,.4)
        self.assertLess(time.monotonic()-t,1.5)
        self.assertTrue(pool)
        for c in pool:self.check_route(data,c)

    def test_method_config_and_resume_identity(self):
        self.assertEqual(candidate_settings({})["method"],"beam")
        with self.assertRaises(ValueError):candidate_settings({"dpLabelLimit":0},"dp")
        job=dict(yaml="warmupMethod: dp\n",room="R",scenario="S")
        args=SimpleNamespace(warm=1,mip=1,snapshots=1,warmup_method=None)
        params=dict(modelVersion=MODEL_VERSION,candidateGeneration=candidate_settings({"warmupMethod":"dp"}),
                    configurationHash=hashlib.sha256(job["yaml"].encode()).hexdigest(),room="R",scenario="S",
                    warmupSeconds=60,mipSeconds=60,snapshotSeconds=60,seed=1)
        app=SimpleNamespace(seed=1,history=lambda run=None:{"events":[{"stage":"complete"}]} if run else
                             [{"parameters":params,"id":"r"}])
        self.assertTrue(already_run(app,job,args))
        args.warmup_method="beam"
        self.assertFalse(already_run(app,job,args))
        args.warmup_method="dp";params["candidateGeneration"]["dpLabelLimit"]=9
        self.assertFalse(already_run(app,job,args))


if __name__=="__main__":unittest.main()
