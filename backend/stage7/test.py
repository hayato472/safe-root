"""STEP 7 既存の19件についての回帰テスト。python -B ./stage7/test.py --out ..."""
import argparse
from pathlib import Path
import csv
import json
import re
import unittest
import xml.etree.ElementTree as ET
import build as b


class TestStage7(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s=b.read(dst/"summary.json")
        cls.g=b.read(dst/"graph.trial.json")
        cls.a=b.read(dst/"audit.json")
        cls.result=b.read(dst/"results.json")

    def test_files(self):
        files=b.read(dst/"checksums.json")
        self.assertEqual(set(files),{"summary.json","results.json","audit.json","inputs.json","graph.trial.json",
                                      "edge-map.json","report.html","comparisons.csv","pending.csv"})
        b.verify({dst/k:v for k,v in files.items()})
        self.assertEqual(self.s["version"],b.VERSION)
        self.assertEqual(self.s["review_states"],{"possible":19})
        self.assertEqual(self.s["stop_status"],{"split_trial":11,"graph_gap":1,"road_conflict":4})

    def test_denied_input(self):
        doc=dict(schema="safe-root-6.5-notes-1",review_only=True,version=b.VERSION,notes={"bus":{"state":"possible","memo":"写真"}})
        for x in ({"version":"old"},{"review_only":False},{"notes":{}},{"notes":{"bus":{"state":"confirmed","memo":"写真"}}}):
            with self.assertRaises(ValueError):
                b.check_notes({**doc,**x},{"bus"})
        with self.assertRaises(ValueError):
            json.loads('{"a":1,"a":2}',object_pairs_hook=b.unique)
        for state in ("hold","exclude"):
            self.assertNotEqual(b.classify(state,[]),"split_trial")
        self.assertNotEqual(b.classify("possible",["車道等"]),"split_trial")

    def test_review_only(self):
        self.assertIs(self.s["review_only"],True)
        self.assertIs(self.s["public_guidance"],False)
        self.assertIs(self.s["coverage_confirmed"],False)
        self.assertEqual(self.s["automatic_connections"],0)
        self.assertEqual(self.g["stations"],[])
        self.assertEqual(self.g["opening_status"],"unknown")
        self.assertEqual(self.s["zone_features"],dict(flood10=4685,flood20=0,landslide=390))
        self.assertEqual(len(self.g["sites"]),13)
        self.assertTrue(all(x["checked"] is False and x["link_added"] is False for x in self.a["stops"]))
        self.assertEqual({x["id"] for x in self.a["stops"] if x["status"]!="split_trial"},
            {"node/4525850320","node/5226549400","node/12734087005","node/5226549399",b.EXP})
        self.assertEqual(len(next(x for x in self.a["stops"] if x["id"]==b.EXP)["component_osm"]),12)

    def test_split_and_closures(self):
        self.assertEqual(len(self.g["nodes"]),52969)
        self.assertEqual(len(self.g["edges"]),120862)
        self.assertEqual(len(set(self.g["nodes"])),len(self.g["nodes"]))
        self.assertEqual(len(self.a["splits"]),10)
        self.assertEqual(self.result["closure_checks"],11)
        lookup=b.read(dst/"edge-map.json")["old_to_new"]
        for r in self.a["splits"]:
            for ix in r["old_indices"]:
                segments=[self.g["edges"][j] for j in lookup[ix]]
                chain=[self.g["nodes"][z[0]] for z in segments]+[self.g["nodes"][segments[-1][1]]]
                self.assertIn(chain,(r["chain"],r["chain"][::-1]))
                self.assertEqual([sum(z[c] for z in segments) for c in [3,4,5]],
                                 [r["length_mm"],r["flood_mm"],r["slide_mm"]])
        together=next(x for x in self.a["splits"] if -4834457807 in x["chain"])
        self.assertIn(-6110515800,together["chain"])
        self.assertEqual(len(together["children"]),3)
        self.assertEqual({z[6] for x in self.a["splits"] if -12734087006 in x["chain"] for z in x["children"]},{2,3})

    def test_reachability(self):
        self.assertEqual(self.result["regressions"],168)
        self.assertEqual(self.s["independent_distance_checks"],264)
        self.assertEqual(len(self.result["trials"]),22)
        self.assertEqual(len(self.result["station"]),6)
        for x in self.result["station"]:
            self.assertEqual(x["omit_all"]["reachable"],0)
            self.assertEqual(x.get("entry_test",x["local_only"])["reachable"],7 if x["event"]=="flood" else 6)
        for t in self.result["trials"]:
            self.assertEqual(t["reachable"],12)
            self.assertEqual(t["zero_test_reachable"],0 if t["event"]=="flood" else 12)
            self.assertEqual({x["id"] for x in t["rows"]},{x["id"] for x in self.g["sites"] if t["event"] in x["events"]})
            for row in t["rows"]:
                self.assertGreaterEqual(row["adjusted_m"],row["shortest_m"])
                self.assertLessEqual(row["adjusted_overlap_m"],row["shortest_overlap_m"])
                if t["event"]=="flood":
                    self.assertIsNone(row["zero_test_m"])
                    self.assertGreater(row["adjusted_overlap_m"],0)
                    self.assertEqual(t["zero_test_first_edges"],0)
                else:
                    self.assertGreaterEqual(row["zero_test_m"],row["shortest_m"])

    def test_output_tables(self):
        for name,expected in (("pending",5),("comparisons",264)):
            with (dst/(name+".csv")).open(encoding="utf-8-sig",newline="") as f:
                rows=list(csv.reader(f))
            self.assertEqual(len(rows),expected+1)
            self.assertTrue(all(len(row)==len(rows[0]) for row in rows))
        page=(dst/"report.html").read_text("utf-8")
        diagrams=re.findall(r"<svg.*?</svg>",page,re.S)
        self.assertEqual(len(diagrams),5)
        for fig in diagrams:
            ET.fromstring(fig)
            self.assertIn("<circle",fig)
            self.assertIn("<line",fig)
        self.assertNotIn("<script",page.lower())


if __name__=="__main__":
    cli=argparse.ArgumentParser()
    cli.add_argument("--out",type=Path,default=b.HERE.parents[1]/"data"/"processed"/"sagami3"/b.BATCH/"stage7"/b.EDITION)
    dst=cli.parse_args().out.resolve()
    unittest.main(argv=["test.py"],verbosity=2)
