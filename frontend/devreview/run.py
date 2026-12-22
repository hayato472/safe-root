"""STEP 9 とビルド済みフロントを同一ポートで確認するローカル専用サーバー。"""
import argparse
from collections import Counter
import json
from pathlib import Path
import sys

from flask import Flask, Response, request as flask_request, send_from_directory
from werkzeug.test import Client

HERE = Path(__file__).resolve()
ROOT = HERE.parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(HERE.parent))
from app import app as base  # noqa: E402
from stage8_5 import contract as c  # noqa: E402
from stage9 import gateway as g  # noqa: E402
import a33  # noqa: E402


def require(ok, message):
    if not ok:
        raise ValueError(message)


def build_app(port, root=ROOT, frontend=None):
    frontend = frontend or root / "frontend"
    source = c.source(root)
    fixture_dir = source.parents[1] / "stage8_5" / c.EDITION
    fixture = g.fixtures(fixture_dir)
    cases = fixture["cases"]
    expected = g.options(cases, c.load(source))
    places = json.loads((frontend / "src/data/places.json").read_text(encoding="utf-8"))
    require(places["dataset"] == g.DATASET, "施設・地点データの版が一致しません")
    for part in ("origins", "sites"):
        items = places[part]
        require(len(items) == len(expected[part]) and
                {item["id"]: item["name"] for item in items} == expected[part],
                part + " のID・名称が一致しません")
    dist = frontend / "dist"
    assets = dist / "assets"
    require((dist / "index.html").is_file() and assets.is_dir(),
            "frontend で npm.cmd run build を実行してください")
    web = Flask("safe_root_development", static_folder=None)

    @web.get("/")
    def index():
        return send_from_directory(dist, "index.html")

    @web.get("/assets/<path:name>")
    def asset(name):
        if "/" in name or "\\" in name or not name.endswith((".js", ".css", ".svg", ".png")):
            return Response(status=404)
        return send_from_directory(assets, name)

    @web.get("/dev-data/a33")
    def landslide_layer():
        if flask_request.query_string:
            return Response(status=400)
        try:
            return Response(a33.payload(root), mimetype="application/json")
        except (ValueError, OSError, KeyError, TypeError, IndexError):
            return Response('{"error":"data_unavailable"}', status=503, mimetype="application/json")

    @web.after_request
    def safe_headers(response):
        response.headers.update({
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "connect-src 'self'; img-src 'self' data:; base-uri 'none'; "
            "form-action 'none'; frame-ancestors 'none'",
        })
        return response

    def pages(env, start):
        return (base if env.get("PATH_INFO") == "/api/health" else web)(env, start)

    mounted = g.create_gateway(pages, source, cases, {}, port)
    def app(env, start):
        path = env.get("PATH_INFO", "")
        if path in ("/", "/api/health", "/dev-data/a33", g.API, g.OPTIONS) or path.startswith("/assets/"):
            return mounted(env, start)
        return Response(status=404)(env, start)
    client = Client(app)

    def call(path, **kwargs):
        return client.open(path, base_url=f"http://{g.HOST}:{port}",
                           environ_overrides={"REMOTE_ADDR": g.HOST}, **kwargs)

    require(call("/").status_code == 200, "画面を取得できません")
    require(call("/api/dev/route-options").get_json() == expected, "地点一覧の照合に失敗しました")
    require(call("/api/dev/route-options?x=1").status_code == 400, "余分なクエリを拒否できません")
    require(call("/unlisted").status_code == 404, "未定義URLが公開されています")
    forbidden = client.get("/api/dev/route-options", base_url=f"http://{g.HOST}:{port}",
                           headers={"Origin": "http://example.invalid"},
                           environ_overrides={"REMOTE_ADDR": g.HOST})
    require(forbidden.status_code == 403, "異なる接続元を拒否できません")
    counts = Counter()
    seen = set()
    for test in cases["packets"]:
        request = test["request"]
        reply = call(g.API, method="POST", json=request)
        data = reply.get_json()
        require(reply.status_code == 200 and reply.headers.get("Cache-Control") == "no-store"
                and data == test["body"] and data["public_guidance"] is False
                and data["guidance"] is None, "検査用判定が一致しません")
        counts[data["status"]] += 1
        seen.add((request["origin_id"], request["site_id"], request["event"]))
    require(len(seen) == 494 and counts == g.COUNTS, "494件の照合に失敗しました")
    for sample in fixture["examples"].values():
        reply = call(g.API, method="POST", json=sample["request"])
        require(reply.status_code == sample["http"] and reply.get_json() == sample["body"],
                "代表例の照合に失敗しました")
    return app


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--serve", action="store_true", help="ローカル検査用サーバーを起動")
    parser.add_argument("--port", type=int, default=5093)
    args = parser.parse_args()
    require(1024 <= args.port <= 65535, "ポート番号を確認してください")
    app = build_app(args.port)
    print("検査合格: 19起点・13施設、494 / 494 一致、案内出力 0 件", flush=True)
    if args.serve:
        from werkzeug.serving import run_simple
        print(f"開発検査専用 http://127.0.0.1:{args.port}/", flush=True)
        run_simple("127.0.0.1", args.port, app, use_reloader=False, use_debugger=False, threaded=True)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError, TypeError) as exc:
        print("検査を停止しました:", exc, file=sys.stderr)
        sys.exit(1)
