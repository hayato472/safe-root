"""プレビュー専用。frontend や backend の既存ファイルを編集せず、STEP 9 の API を同じポートで起動する。"""
import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
from http.client import HTTPConnection

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True


def require(ok, message):
    if not ok:
        raise ValueError(message)


def app_and_checks(root, port, html):
    from flask import Flask, Response
    from werkzeug.test import Client
    from app import app as base
    from stage8_5 import contract as c
    from stage9 import gateway as g

    source = c.source(root)
    fixture_dir = source.parents[1]/"stage8_5"/c.EDITION
    fixture = g.fixtures(fixture_dir)
    cases = fixture["cases"]
    expected = g.options(cases, c.load(source))
    places = json.loads((HERE/"places.json").read_text("utf-8"))
    require(places["dataset"] == g.DATASET, "地図のデータ版が一致しません")
    for part in ("origins","sites"):
        items = places[part]
        require(len(items) == len(expected[part]) and {t["id"]:t["name"] for t in items} == expected[part],
                "表示名の不一致  " + part)
    for name in ("route-state.mjs","options.mjs","route-state.d.mts","options.d.mts"):
        require((HERE/name).read_text("utf-8") == (root/"backend/stage9/ui"/name).read_text("utf-8"),
                "STEP 9 の受信コードが異なります  " + name)
    web = Flask("safe_root_front_preview", static_folder=None)
    require(b'data-mode="standalone"' in html, "単体版の初期設定が見つかりません")
    live = html.replace(b'data-mode="standalone"', b'data-mode="api"', 1)

    @web.get("/")
    def index():
        return Response(live, mimetype="text/html", headers={
            "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff", "Referrer-Policy":"no-referrer",
            "Content-Security-Policy":"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
                                      "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"})

    def pages(env, start):
        if env.get("PATH_INFO") == "/api/health":
            return base(env, start)
        return web(env, start)

    mounted = g.create_gateway(pages, source, cases, {}, port)
    def application(env, start):
        if env.get("PATH_INFO") not in ("/", "/api/health", g.API, g.OPTIONS):
            return Response(status=404)(env, start)
        return mounted(env, start)

    client = Client(application)
    def call(path, **kwargs):
        return client.open(path, base_url=f"http://{g.HOST}:{port}",environ_overrides={"REMOTE_ADDR":g.HOST},**kwargs)
    require(call("/").data == live and call("/api/health").get_json() == {"project":"safe root","status":"ok"},
            "画面または既存の health に異常があります")
    require(call(g.OPTIONS).get_json() == expected and call("/places.json").status_code == 404,
            "一覧の取得または公開範囲の検査に失敗しました")
    counts = Counter()
    seen = set()
    same = lambda x: json.dumps(x, sort_keys=True, allow_nan=False)
    for test in cases["packets"]:
        q = test["request"]
        reply = call(g.API, method="POST",json=q)
        data = reply.get_json()
        require(reply.status_code == 200 and reply.headers["Cache-Control"] == "no-store"
                and same(data) == same(test["body"]) and data["public_guidance"] is False
                and data["guidance"] is None, "判定不一致  "+q["request_id"])
        counts[data["status"]] += 1
        seen.add((q["origin_id"],q["site_id"],q["event"]))
    require(len(seen)==494 and counts==g.COUNTS,"494 件の照合に失敗しました")
    for sample in fixture["examples"].values():
        res = call(g.API,method="POST",json=sample["request"])
        require(res.status_code==sample["http"] and same(res.get_json())==same(sample["body"]), "代表例の不一致")
    return application, fixture, live, dict(
        stage="UI-1", dataset=g.DATASET, review_only=True, public_guidance=False, guidance=None,
        ui_build=True, node_checks=True, origins=19, sites=13, matched=len(seen),
        status_counts=dict(counts), examples=len(fixture["examples"]), http_examples=0,
        browser_review="manual", screen_count=10, html_sha256=hashlib.sha256(live).hexdigest())


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--project",type=Path,default=HERE.parents[1])
    mode=ap.add_mutually_exclusive_group()
    mode.add_argument("--serve",action="store_true",help="ブラウザで操作できるように起動")
    mode.add_argument("--http-test",action="store_true",help="実 HTTP 通信を確認して終了")
    ap.add_argument("--port",type=int,default=5091)
    ap.add_argument("--report",type=Path,help="未作成の JSON ファイルを指定")
    args=ap.parse_args()
    require(1024 <= args.port <= 65535, "ポートの範囲は1024〜65535です")
    if args.report:
        require(not args.report.exists(), "結果ファイルは既に存在します。別の名前にしてください")
    root=args.project.resolve()
    backend=root/"backend"
    require((backend/"stage9/gateway.py").is_file(),"frontend の直下に safe-preview を置き、STEP 9 の実装を確認してください")
    sys.path.insert(0,str(backend))
    node=shutil.which("node")
    require(node and (root/"frontend/node_modules/vite").is_dir(),"Node.js と frontend の依存関係を確認してください")
    print("1/3　表示用データ・画面操作のロジック・型・ビルドを確認",flush=True)
    with tempfile.TemporaryDirectory(prefix="sr-check-") as tmp:
        out=Path(tmp)/"preview.html"
        for cmd in ([sys.executable,"-X","utf8","-B",str(HERE/"prepare.py"),str(root)],
                    [node,str(HERE/"test.mjs")],[node,str(HERE/"build.mjs"),str(root/"frontend"),str(out)]):
            subprocess.run(cmd,cwd=tmp,env=dict(os.environ,NODE_ENV="production"),check=True,timeout=150)
        html=out.read_bytes()
    print("2/3　STEP 9 の判定を照合",flush=True)
    app,fixture,live,result=app_and_checks(root,args.port,html)
    def finish():
        print("3/3　494 / 494 一致　画面版の照会テスト合格　案内 0 件",flush=True)
        if args.report:
            with args.report.open("x",encoding="utf8") as f:
                json.dump(result,f,ensure_ascii=False,indent=2)
            print("検査結果",args.report.resolve(),flush=True)
    if not args.serve and not args.http_test:
        finish()
        return
    from werkzeug.serving import make_server, WSGIRequestHandler
    class Quiet(WSGIRequestHandler):
        def log_request(self,*args,**kwargs):
            pass
    with make_server("127.0.0.1",args.port,app,threaded=True,request_handler=Quiet) as server:
        thread=threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try:
            def send(path,payload=None):
                conn=HTTPConnection("127.0.0.1",args.port,timeout=10)
                try:
                    data=json.dumps(payload).encode() if payload else None
                    conn.request("POST" if payload else "GET",path,body=data,headers={"Content-Type":"application/json"})
                    r=conn.getresponse()
                    require(r.getheader("Cache-Control")=="no-store", "応答のキャッシュ設定に異常があります")
                    return r.status,r.read()
                finally:
                    conn.close()
            require(send("/")== (200,live), "HTML の配信に失敗しました")
            for sample in fixture["examples"].values():
                code,raw=send("/api/dev/route-status",sample["request"])
                require(code==sample["http"] and json.loads(raw)==sample["body"], "実通信の照合失敗")
                result["http_examples"]+=1
            finish()
            print(f"HTTP {result['http_examples']} / 11 一致",flush=True)
            if args.serve:
                print(f"ブラウザで http://127.0.0.1:{args.port}/ を開いてください。終了は Ctrl+C",flush=True)
                while thread.is_alive():
                    thread.join(.4)
        finally:
            server.shutdown()
            thread.join(timeout=4)


if __name__=="__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("終了しました")
    except Exception as err:
        print("検査中止",type(err).__name__,err,file=sys.stderr)
        sys.exit(1)
