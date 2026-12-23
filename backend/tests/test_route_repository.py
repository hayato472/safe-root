"""名簿を作る前の照合を、小さな架空の記録で検査する。"""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from src.models.route_status import TRIAL
from src.repositories.route_repository import read_comparison, verify_pairs, verify_flood_diagnostics
from src.repositories.verified_files import DataError


class RouteRepositoryTests(unittest.TestCase):
    def setUp(self):
        header = ["列"] * 17
        header[5] = "試験状態"
        row = ["node/1", "地点", "slide", "emergency:E2", "施設", TRIAL, "False", "False"] + [""] * 9
        self.csv = (",".join(header) + "\n" + ",".join(row) + "\n").encode("utf-8-sig")
        self.points = {"points": {
            key: {"slide": {"road": "outside", "reference": "outside"}}
            for key in ("node/1", "emergency:E2")
        }}
        self.row = {
            "id": "emergency:E2", "status": TRIAL, "origin_contact": False,
            "destination_contact": False, "candidate": {"overlap_mm": 0, "contacts": 0},
        }
        self.trials = {"trials": [{"id": "node/1", "event": "slide", "rows": [self.row]}]}

    def test_read_verified_pair(self):
        records, origins, sites = read_comparison(self.csv)
        pairs, eligible = verify_pairs(self.trials, self.points, records)
        self.assertEqual(origins, {"node/1": "地点"})
        self.assertEqual(sites, {"emergency:E2": "施設"})
        self.assertEqual(pairs, {("node/1", "slide", "emergency:E2"): (TRIAL, False, False)})
        self.assertEqual(eligible["slide"], {"emergency:E2"})

    def test_do_not_accept_an_unverified_candidate(self):
        records, _, _ = read_comparison(self.csv)
        with self.assertRaises(DataError):
            verify_pairs(self.trials, self.points, {})
        self.points["points"]["node/1"]["slide"]["road"] = "boundary"
        with self.assertRaises(DataError):
            verify_pairs(self.trials, self.points, records)
        self.points["points"]["node/1"]["slide"]["road"] = "outside"
        self.row["candidate"]["overlap_mm"] = 1
        with self.assertRaises(DataError):
            verify_pairs(self.trials, self.points, records)

    def test_diagnostic_is_for_audit_only(self):
        pairs = {(f"node/{n}", "flood", "emergency:E2"): ("origin_zone_contact", True, False)
                 for n in range(22)}
        rows = [{"origin": origin, "site": site, "status": "no_single_exit",
                 "analysis_only": True, "guidance": None} for origin, _, site in pairs]
        self.assertEqual(verify_flood_diagnostics({"results": rows}, pairs), 22)
        rows[0]["analysis_only"] = False
        with self.assertRaises(DataError):
            verify_flood_diagnostics({"results": rows}, pairs)
