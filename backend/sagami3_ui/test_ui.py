import contextlib
import io
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

import collect
import run_ui

class Checks(unittest.TestCase):
    def test_dem(self):
        pts=collect.pixel(139.338,35.475)[:2],collect.pixel(139.417,35.415)[:2]
        self.assertEqual(pts,((14533,6463),(14537,6466)))
        self.assertEqual(len(collect.plan()),27)
        row=",".join(["e","0","-1.3"]+["15.0"]*253)+"\n"
        self.assertEqual(collect.parse_tile((row*256).encode())[0][:3],[None,0,-1.3])
        with self.assertRaises(ValueError):
            collect.parse_tile(b"<html>no</html>")
        self.assertIsNone(run_ui.sample({},[139.37,35.44]))

    def test_holds(self):
        graph={"schema":1,"review_only":True,"outer":collect.BBOX,
               "sites":[{"name":"勝瀬文化センター","id":"new"},
                        {"name":"rename","id":"emergency:E1421500017201"},{"name":"test","id":"ok"}]}
        self.assertEqual([r["id"] for r in run_ui.filter_graph(graph)["sites"]],["ok"])
        self.assertTrue(run_ui.held("勝瀬文化センター内要配慮者居住エリア","x"))

    def test_local_fetch(self):
        docs={}
        for k,(url,name) in collect.DOCS.items():
            docs[url]=docs.get(url,"")+f'<a href="/a/{k}"><b>{name}</b> （資料）</a>'
        row=",".join(["12.5"]*256)+"\n"
        fake_tile=(row*256).encode()
        def fake(url):
            if url in docs:
                return docs[url].encode()
            if url.endswith(".txt"):
                return fake_tile
            if url.endswith(".pdf"):
                return b"%PDF-1.5\n%%EOF"
            if url.endswith(".xlsx"):
                buf=io.BytesIO()
                with ZipFile(buf,"w") as z:
                    z.writestr("xl/workbook.xml","test")
                return buf.getvalue()
            if url.endswith(".csv"):
                return "番号,名称,種別\n1,test,test\n".encode("cp932")
            raise AssertionError("unexpected request")
        with TemporaryDirectory() as folder,contextlib.redirect_stdout(io.StringIO()):
            root=Path(folder)
            self.assertEqual(collect.fetch(root,request=fake),0)
            self.assertEqual(collect.fetch(root,request=lambda url:self.fail("cache miss")),0)
            tiles=run_ui.get_tiles(root)
            self.assertEqual(len(tiles),20)
            self.assertEqual(run_ui.sample(tiles,[139.38,35.44]),12.5)
            (root/"dem/14/14533/6463.txt").write_bytes(b"bad-data")
            with self.assertRaises(ValueError):
                run_ui.get_tiles(root)

    def test_link(self):
        with self.assertRaises(ValueError):
            collect.find_url(collect.A,'<a href="https://invalid.test/f.pdf">AED</a>'.encode(),"AED","f.pdf")
        with self.assertRaises(ValueError):
            collect.find_url(collect.E,b'<a href="/a.pdf">a</a><a href="/b.pdf">a</a>',"a","a.pdf")

if __name__=="__main__":
    unittest.main()
