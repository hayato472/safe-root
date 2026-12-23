"""開発用の一覧が保留・未確認の情報を保持するか検査する。"""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from src.models.route_catalog import Catalog
from src.services.development_inventory import build_inventory


class InventoryTests(unittest.TestCase):
    def setUp(self):
        self.catalog = Catalog(
            pairs={}, origins={"node/1": "地点"}, sites={"emergency:E2": "施設"},
            eligible={}, held={"node/3": "road_conflict"}, audit={},
        )
        self.points = {"points": {"node/1": {
            "flood": {"road": "inside", "reference": "inside"},
            "slide": {"road": "outside", "reference": "outside"},
        }}}
        self.diagnostic = {"results": [
            {"origin": "node/1", "site": "emergency:E2", "status": "exposure_remains"},
        ]}

    def test_preserves_hold_contact_and_no_guidance(self):
        result = build_inventory(self.catalog, self.points, self.diagnostic)
        self.assertFalse(result["public_guidance"])
        self.assertIsNone(result["guidance"])
        first, held = result["origins"]
        self.assertEqual(first["flood_contact"]["road"], "inside")
        self.assertEqual(first["flood_diagnostics"][0]["site_name"], "施設")
        self.assertEqual(held["hold_reason"], "road_conflict")
        self.assertIsNone(held["flood_contact"])
        self.assertEqual(result["diagnostic_counts"], {"exposure_remains": 1})

    def test_missing_trial_point_fails(self):
        with self.assertRaises(ValueError):
            build_inventory(self.catalog, {"points": {}}, self.diagnostic)


if __name__ == "__main__":
    unittest.main()
