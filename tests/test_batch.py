from pathlib import Path
import unittest
from deck_the_halls.batch import discover

class BatchTest(unittest.TestCase):
    def test_community_cases(self):
        root=Path(__file__).resolve().parents[1]
        jobs=list(discover(root,root/"community/submissions"))
        self.assertEqual(jobs[0]["room"],"Living Room")
        self.assertEqual(len({(j["room"],j["scenario"]) for j in jobs}),len(jobs))
        self.assertEqual(len([j for j in jobs if j.get("blocked")]),0)
        self.assertEqual(len([j for j in jobs if not j.get("blocked")]),27)
        self.assertIn("gallery-one-dots400",{j["scenario"] for j in jobs})
