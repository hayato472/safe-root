"""ビルド済みの施設検索画面と STEP 9 の検査用 API を同じローカルポートで提供する。"""
import argparse
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from flask import Flask, Response, send_from_directory
from werkzeug.serving import make_server
from stage8_5 import contract
from stage9 import gateway


def create_app(port):
    dist = HERE / "dist"
    pages = Flask(__name__, static_folder=None)

    @pages.get("/")
    def home():
        # 再ビルドで変わる JS・CSS のファイル名と HTML を一致させる。
        marker = 'data-mode="standalone"'
        try:
            index = (dist / "index.html").read_text(encoding="utf-8")
        except FileNotFoundError:
            index = ""
        if index.count(marker) != 1:
            return Response("frontend/step02 で npm.cmd run build を実行してください。",
                            status=503, mimetype="text/plain", headers={"Cache-Control": "no-store"})
        return Response(index.replace(marker, 'data-mode="api"'), mimetype="text/html",
                        headers={"Cache-Control": "no-store"})

    @pages.get("/assets/<filename>")
    def asset(filename):
        return send_from_directory(dist / "assets", filename)

    source = contract.source(ROOT)
    cases = gateway.fixtures(source.parents[1] / "stage8_5" / contract.EDITION)["cases"]
    gateway.options(cases, contract.load(source))
    api = gateway.create_gateway(pages, source, cases, {}, port)

    def dispatch(environ, start_response):
        path = environ["PATH_INFO"]
        if path in ("/", gateway.API, gateway.OPTIONS) or path.startswith("/assets/"):
            return api(environ, start_response)
        return Response(status=404)(environ, start_response)

    return dispatch


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=5092)
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        parser.error("ポート番号には 1024〜65535 を指定してください。")
    with make_server(gateway.HOST, args.port, create_app(args.port), threaded=True) as server:
        print(f"http://{gateway.HOST}:{args.port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
