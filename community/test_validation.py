import copy
import json
import unittest
from pathlib import Path
from validate import validate, metrics

class CommunityTests(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((Path(__file__).parent / "examples/single-window.json").read_text())
    def test_baseline(self):
        edges = validate(self.data)
        required = metrics(edges, self.data["baseline"])["required"]
        self.assertEqual(required, {"target_m": 6, "covered_m": 5.5, "repeated_m": 1})
    def test_bad_reference(self):
        self.data["baseline"]["passes"][0]["segment"] = "unknown"
        with self.assertRaises(ValueError):
            validate(self.data)
    def test_extra_field(self):
        from jsonschema import ValidationError
        self.data["address"] = "not allowed"
        with self.assertRaises(ValidationError):
            validate(self.data)
    def test_draft_missing_inventory(self):
        self.data["status"] = "draft"
        self.data["outlets"] = []
        self.data["products"] = []
        self.data.pop("baseline")
        validate(self.data)
    def test_ready_missing_inventory(self):
        from jsonschema import ValidationError
        self.data["products"] = []
        with self.assertRaises(ValidationError):
            validate(self.data)
    def test_preference(self):
        self.data["alternatives"] = [{"id":"alternative-a","layout":copy.deepcopy(self.data["baseline"])}]
        self.data["preference"] = {"choice":"alternative-a","reason":"More symmetric"}
        validate(self.data)
        self.data["preference"]["choice"] = "missing"
        with self.assertRaises(ValueError):
            validate(self.data)
    def test_duplicate_alternative(self):
        self.data["alternatives"] = [{"id":"baseline","layout":self.data["baseline"]}]
        with self.assertRaises(ValueError):
            validate(self.data)
    def test_offline_viewer(self):
        import tempfile
        from visualise import build
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory) / "preview.html"
            build([Path(__file__).parent / "examples/single-window.json"], out)
            self.assertIn("single-window", out.read_text())
            self.assertNotIn("__ROOM_DATA__", out.read_text())
