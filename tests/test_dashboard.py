import tempfile
import json
import unittest
from pathlib import Path
from deck_the_halls.dashboard import Dashboard, product_scenarios

class DashboardTest(unittest.TestCase):
    def test_inventory_and_single_database(self):
        cfg={"scenarios":[{"id":"single","sets":1,"branches":[1],"outlets":[0]},
                          {"id":"double","sets":2,"outlets":[0,1]}],
             "hybridScenario":{"sets":1,"outlets":[0]}}
        choices=product_scenarios(cfg)
        self.assertEqual(choices[0]["products"],{"dots200":1,"dots400":0,"curtain400":0})
        self.assertEqual(choices[1]["products"]["dots400"],2)
        self.assertEqual(choices[2]["products"]["curtain400"],1)
        with tempfile.TemporaryDirectory() as tmp:
            db=Path(tmp)/"history.sqlite"
            d=Dashboard(".",Path(tmp)/"config.yaml",db)
            self.assertEqual(d.seed,Dashboard(".",Path(tmp)/"other.yaml",db).seed)
            d.active="run1"
            d.request_stop("run1")
            d.request_stop("run1")
            with d.db() as conn:
                self.assertEqual(conn.execute("SELECT count(*) FROM events").fetchone()[0],1)
            self.assertTrue(d.stop_requested.is_set())
            with self.assertRaises(ValueError):d.request_stop("run2")

    def test_gallery_reads_only_saved_results(self):
        with tempfile.TemporaryDirectory() as tmp:
            d=Dashboard(".",Path(tmp)/"config.yaml",Path(tmp)/"history.sqlite")
            with d.db() as db:
                db.execute("INSERT INTO runs VALUES (?,?,?,?,?,?)",("r",1,json.dumps({"scenario":"2"}),"{}","{}","{}"))
                db.execute("INSERT INTO snapshots(run_id,created,payload,plan) VALUES (?,?,?,?)",("r",2,json.dumps({"stage":"warmup","objective":12}),json.dumps({"scenarios":[{"uncovered":1,"frameTotal":10,"overlap":0}]})))
            d.event("r",{"stage":"user-interrupt"})
            gallery=d.gallery()
            self.assertEqual(gallery[0]["stage"],"user-interrupt")
            self.assertEqual(gallery[0]["snapshots"][0]["darkOuter"],1)
            self.assertEqual(gallery[0]["objective"],12)
            self.assertIsNone(gallery[0]["gap"])

if __name__=="__main__":unittest.main()
