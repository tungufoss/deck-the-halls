import tempfile
import json
import unittest
from unittest.mock import patch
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

    def test_cloud_run_does_not_render_installation_snapshots(self):
        with tempfile.TemporaryDirectory() as tmp:
            d=Dashboard(".",Path(tmp)/"config.yaml",Path(tmp)/"history.sqlite")
            folder=Path(tmp)/"run"
            folder.mkdir()
            with patch("deck_the_halls.dashboard.subprocess.check_output") as render:
                d.snapshot("r",folder,{"renderSnapshots":False},{"stage":"warmup"})
                d.snapshot("r",folder,{"renderSnapshots":False},{"stage":"final"})
                render.assert_not_called()
            d.event("r",{"stage":"complete","benchmark":{"warmupSeconds":5,"seconds":10,
                        "bestBound":12,"finalGap":2.5,"status":"Time limit"}})
            with d.db() as db:
                self.assertEqual(db.execute("SELECT count(*) FROM snapshots").fetchone()[0],0)
                record=json.loads(db.execute("SELECT payload FROM events").fetchone()[0])
                self.assertEqual(record["benchmark"]["finalGap"],2.5)
                self.assertEqual(record["benchmark"]["seconds"],10)
    def test_room_numbering_and_inventory_settings(self):
        with tempfile.TemporaryDirectory() as tmp:
            config=Path(tmp)/"config.yaml";config.write_text("{}")
            d=Dashboard(".",config,Path(tmp)/"history.sqlite")
            for n,room in enumerate(["Living room","Kitchen","Living room"]):
                with d.db() as db:
                    db.execute("INSERT INTO runs VALUES (?,?,?,?,?,?)",(str(n),n,json.dumps({"room":room,"scenario":"2","products":{"dots400":2}}),"{}","{}","{}"))
                d.event(str(n),{"stage":"complete","benchmark":{"status":"Time limit (direct formulation)"}})
            rows=d.gallery()
            self.assertEqual([r["runNumber"] for r in rows],[2,1,1])
            self.assertTrue(all(r["statusCategory"]=="time-limit" for r in rows))
            prefs={"currency":"ISK","prices":{"dots400":26000},"owned":{"dots400":2}}
            d.save_inventory_preferences(prefs)
            self.assertEqual(d.inventory_preferences()["owned"]["dots400"],2)
            self.assertEqual(d.inventory_preferences()["prices"]["dots400"],26000)
            self.assertEqual(d.gallery()[0]["parameters"]["products"]["dots400"],2)

if __name__=="__main__":unittest.main()
