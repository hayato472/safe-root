"""STEP 8 出力の回帰テストと、誤案内につながる境界条件の検査。"""
import argparse
import csv
from pathlib import Path
import subprocess
import sys
import unittest

import numpy as np
import shapely as sh

import build
import diagnostic as d
import geometry as geo


class TrialTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s=build.read(dst/"summary.json")
        cls.result=build.read(dst/"trials.json")

    def test_integrity(self):
        checks=build.read(dst/"checksums.json")
        self.assertEqual(set(checks),{"inputs.json","summary.json","report.html","comparison8.csv","point-audit.json",
                                      "trials.json","flood-diagnostic.json"})
        build.check_files({dst/key:value for key,value in checks.items()})
        self.assertEqual(self.s["source_version"],build.VERSION)
        self.assertEqual(self.s["pairs_checked"],264)
        self.assertEqual(self.s["flood20_control"],dict(checked=True,source_features=266839,outer_intersections=0))
        with (dst/"comparison8.csv").open("r",encoding="utf-8-sig",newline="") as f:
            rows=list(csv.reader(f))
        self.assertEqual(len(rows),265)
        self.assertEqual(len({(x[0],x[2],x[3]) for x in rows[1:]}),264)
        self.assertEqual((dst/"report.html").read_text("utf-8").count("<details>"),11)

    def test_no_public_route(self):
        for obj in [self.s,self.result]:
            self.assertIs(obj["review_only"],True)
            self.assertIs(obj["public_guidance"],False)
            self.assertIsNone(obj["guidance"])
            self.assertEqual(obj["opening_status"],"unknown")
            self.assertIs(obj["coverage_confirmed"],False)
        self.assertEqual(len(self.result["held"]),8)
        for x in self.result["held"]:
            self.assertIsNone(x["guidance"])
        blocked={x["id"] for x in self.result["held"]}
        self.assertFalse(any(x["id"] in blocked for x in self.result["trials"]))

    def test_all_pairs(self):
        self.assertEqual(len(self.result["trials"]),22)
        for q in self.result["trials"]:
            self.assertEqual(len(q["rows"]),12)
            for x in q["rows"]:
                p=x["candidate"]
                if q["event"]=="flood":
                    self.assertTrue(x["origin_contact"])
                    self.assertIsNone(p)
                    self.assertIsNone(x["closure"])
                    self.assertEqual(x["status"],"origin_zone_contact")
                else:
                    self.assertFalse(x["origin_contact"] or x["destination_contact"])
                    self.assertEqual(x["status"],"mapped_avoidance_trial")
                    self.assertEqual(p["overlap_mm"],0)
                    self.assertEqual(p["contacts"],0)
                    self.assertGreater(x["closure"]["after_mm"],p["length_mm"])
                    if x["without_structures_mm"] is not None:
                        self.assertGreaterEqual(x["without_structures_mm"],p["length_mm"])
        self.assertEqual(self.s["events"]["slide"]["without_structures_reachable"],60)
        self.assertEqual(self.s["events"]["flood"]["site_road_contacts"],10)

    def test_changed_cases(self):
        changes=self.s["changed_cases"]
        self.assertEqual(len(changes),2)
        self.assertEqual({x["origin"] for x in changes},{"node/2097547119","node/12021416444"})
        for x in changes:
            self.assertEqual(x["event"],"slide")
            self.assertEqual(x["site"],"emergency:E1421500012201")
            self.assertEqual(x["before_overlap_mm"],14866)
            self.assertEqual(x["extra_mm"],126071)

    def test_no_reentry(self):
        f=build.read(dst/"flood-diagnostic.json")
        self.assertEqual(len(f["results"]),22)
        self.assertEqual(sum(x["status"]=="exposure_remains" for x in f["results"]),12)
        for q in f["results"]:
            self.assertIsNone(q["guidance"])
            if q["status"]=="exposure_remains":
                self.assertGreater(q["overlap_mm"],0)
                self.assertLessEqual(q["overlap_mm"],q["distance_mm"])
        # 0→1 は一度退出、1→2 は再進入、2→3 は再退出。連続する経路を作ってはいけない。
        g={"nodes":[0,1,2,3],"edges":[[0,1,0,100,30,0,2,0],[1,2,0,100,40,0,1,0],[2,3,0,100,50,0,1,0]]}
        net,_=d.flood_network(g,dict(inside=[0,2],interior_edges=[],exit_edges=[0,2]))
        self.assertEqual(net,[[0],[],[2],[]])

    def test_boundary(self):
        # 端点で内外が分かれていても穴を横断する辺を除外する。
        region=sh.Polygon([(0,0),(4,0),(4,4),(0,4)],holes=[[(1,1),(3,1),(3,3),(1,3)]])
        lines=np.asarray([sh.LineString([(.5,.5),(5,.5)]),sh.LineString([(.5,2),(5,2)])])
        e=np.asarray([[0,1,0,4500,3500],[2,3,0,4500,1500]])
        self.assertEqual(geo.exits(region,lines,e,np.array([True,False,True,False])),([0],1))
        self.assertEqual(geo.point_status(region,sh.Point(4,2)),"boundary")

    def test_rank_cost_order(self):
        # ランクの低い枝が途中まで優位でも、合流後にランクが並べば重複の短い枝を採用する。
        e=[[0,1,0,100,95,0,1,0],[0,1,1,100,10,0,2,0],[1,2,0,60,60,0,2,0],[0,2,0,25,5,0,3,0]]
        net=[[0,1,3],[2],[]]
        cap=d.peak_limits(net,e,0,set())[2]
        self.assertEqual(cap,2)
        self.assertEqual(d.exposure(net,e,0,cap,set())[0][2],(70,160))
        self.assertEqual(d.peak_limits(net,e,0,{(0,1)})[2],3)

    def test_js_logic(self):
        subprocess.run(["node",str(build.HERE/"test.cjs"),str(root)],check=True)


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--project",type=Path,default=build.HERE.parents[1])
    p.add_argument("--out",type=Path)
    opt=p.parse_args()
    root=opt.project.resolve()
    dst=(opt.out or root/"data/processed/sagami3"/build.BATCH/"stage8"/build.EDITION).resolve()
    unittest.main(argv=["test.py"],verbosity=2)
