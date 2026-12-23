r"""python -B .\stage8_5\test.py --out <出力先>"""
import argparse
import copy
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

if __package__:
    from . import contract as c
    from .adapter import create_app,ENDPOINT
    from .build import HERE,ROOT,request
else:
    import contract as c
    from adapter import create_app,ENDPOINT
    from build import HERE,ROOT,request


class ResponseTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder=c.source(root)
        cls.cat=c.load(cls.folder)
        cls.q=request(1,"node/4834457807","flood","emergency:E1421500001201")
        cls.client=create_app(cls.folder).test_client()

    def assertBlocked(self,r,status,code):
        self.assertEqual(r.status_code,code)
        self.assertTrue(r.cache_control.no_store)
        obj=r.get_json()
        self.assertEqual(obj["status"],status)
        self.assertIs(obj["public_guidance"],False)
        self.assertIs(obj["review_only"],True)
        self.assertIsNone(obj["guidance"])
        self.assertFalse({"candidate","route","geometry","distance","steps","results"} & set(obj))

    def test_files(self):
        hashes=c.parse((dst/"checksums.json").read_bytes())
        self.assertEqual(set(hashes),{"cases.json","examples.json","summary.json","review.html"})
        for k,h in hashes.items():
            self.assertEqual(c.digest((dst/k).read_bytes()),h)
        summary=c.parse((dst/"summary.json").read_bytes())
        self.assertEqual(summary["guidance_count"],0)
        self.assertEqual(summary["both_contact"],110)
        self.assertEqual(summary["status_counts"],{"origin_zone_contact":132,"mapped_avoidance_trial":132,
                                                 "site_not_eligible":22,"origin_unverified":208})

    def test_494(self):
        rows=c.parse((dst/"cases.json").read_bytes())["packets"]
        seen=set()
        for p in rows:
            q=p["request"]
            key=(q["origin_id"],q["event"],q["site_id"])
            self.assertNotIn(key,seen)
            seen.add(key)
            self.assertEqual((p["http"],p["body"]),self.cat.resolve(q))
            self.assertIsNone(p["body"]["guidance"])
            self.assertIs(p["body"]["public_guidance"],False)
        self.assertEqual(len(seen),494)

    def test_both_contacts(self):
        x=self.client.post(ENDPOINT,json=self.q)
        self.assertBlocked(x,"origin_zone_contact",200)
        self.assertTrue(x.get_json()["destination_contact"])
        y=self.client.post(ENDPOINT,json={**self.q,"site_id":"emergency:E1421500007201"})
        self.assertBlocked(y,"origin_zone_contact",200)
        self.assertFalse(y.get_json()["destination_contact"])

    def test_diagnostic_never_promoted(self):
        doc=c.parse((self.folder/"flood-diagnostic.json").read_bytes())
        self.assertEqual(len(doc["results"]),22)
        self.assertEqual(sum(q["status"]=="exposure_remains" for q in doc["results"]),12)
        for x in doc["results"]:
            code,obj=self.cat.resolve(request(10,x["origin"],"flood",x["site"]))
            self.assertEqual(obj["status"],"origin_zone_contact")
            self.assertIsNone(obj["guidance"])
            self.assertFalse({"distance_mm","overlap_mm","max_rank","candidate","analysis_only"} & set(obj))

    def test_ineligible_and_held(self):
        for k,s in [("flood","emergency:E1421200009201"),("slide","emergency:E1421500020201")]:
            self.assertBlocked(self.client.post(ENDPOINT,json={**self.q,"event":k,"site_id":s}),"site_not_eligible",200)
        for o,reason in self.cat.held.items():
            r=self.client.post(ENDPOINT,json={**self.q,"origin_id":o})
            self.assertBlocked(r,"origin_unverified",200)
            self.assertEqual(r.get_json()["reason"],reason)

    def test_untrusted_request(self):
        for value in [None,[],42,{},dict(self.q,route=True),dict(self.q,event=["slide"]),
                       dict(self.q,site_id=""),dict(self.q,request_id="../invalid")]:
            self.assertBlocked(self.client.post(ENDPOINT,data=json.dumps(value),content_type="application/json"),
                              "invalid_request",400)
        for raw in [b'{"event":"flood","event":"slide"}',b'{',b'\xff']:
            self.assertBlocked(self.client.post(ENDPOINT,data=raw,content_type="application/json"),"invalid_request",400)
        self.assertBlocked(self.client.post(ENDPOINT,data="data",content_type="text/plain"),"unsupported_media",415)
        self.assertBlocked(self.client.post(ENDPOINT,data=b'X'*3000,content_type="application/json"),"request_too_large",413)

    def test_unknown_or_wrong_version(self):
        for change,reason,code in [({"dataset":"old"},"version_mismatch",409),({"event":"quake"},"unknown_event",422),
                                   ({"site_id":"emergency:E0"},"unknown_site",404),({"origin_id":"node/0"},"unknown_origin",404)]:
            self.assertBlocked(self.client.post(ENDPOINT,json={**self.q,**change}),reason,code)

    def test_data_loss_after_success(self):
        # 必ず一時コピーで故障を再現。元ファイルには触れない。
        with tempfile.TemporaryDirectory() as td:
            relative=Path(td)/"snapshot"
            shutil.copytree(self.folder,relative)
            client=create_app(relative).test_client()
            q={**self.q,"event":"slide"}
            self.assertBlocked(client.post(ENDPOINT,json=q),"mapped_avoidance_trial",200)
            data=relative/"trials.json"
            data.write_bytes(b'{"trials":[]}')
            self.assertBlocked(client.post(ENDPOINT,json=q),"data_unavailable",503)
            data.unlink()
            self.assertBlocked(client.post(ENDPOINT,json=q),"data_unavailable",503)
        with patch.object(c,"load",side_effect=RuntimeError("not disclosed")):
            r=self.client.post(ENDPOINT,json=self.q)
            self.assertBlocked(r,"internal_error",500)
            self.assertNotIn("not disclosed",r.get_data(as_text=True))

    def test_remaining_states(self):
        cat=copy.deepcopy(self.cat)
        key=(self.q["origin_id"],self.q["event"],self.q["site_id"])
        for status in ["no_departure_edge","excluded_edges_block_route","network_disconnected","destination_zone_contact"]:
            cat.pairs[key]=(status,False,status=="destination_zone_contact")
            self.assertEqual(cat.resolve(self.q)[1]["status"],status)
        cat.pairs[key]=(c.TRIAL,True,False)
        self.assertEqual(cat.resolve(self.q)[1]["status"],"data_unavailable")
        del cat.pairs[key]
        self.assertEqual(cat.resolve(self.q)[1]["status"],"data_unavailable")
        cat.eligible["flood"].clear()
        self.assertEqual(cat.resolve(self.q)[1]["status"],"no_eligible_site")

    def test_client_logic(self):
        subprocess.run(["node",str(HERE/"check.mjs"),str(dst/"cases.json")],check=True)

    def test_demo_handlers(self):
        subprocess.run(["node",str(HERE/"demo-test.cjs"),str(dst/"review.html")],check=True)


if __name__=="__main__":
    ap=argparse.ArgumentParser()
    ap.add_argument("--project",type=Path,default=ROOT)
    ap.add_argument("--out",type=Path)
    args=ap.parse_args()
    root=args.project.resolve()
    dst=(args.out or c.source(root).parents[1]/"stage8_5"/c.EDITION).resolve()
    unittest.main(argv=["test.py"],verbosity=2)
