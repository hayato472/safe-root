"""検査用サーバーは起動する前に、ポートを開かずに全件を照合する。"""
from collections import Counter

from werkzeug.test import Client

from .controllers.route_controller import ENDPOINT
from .gateway import HOST
from .repositories.fixture_repository import COUNTS
from .repositories.verified_files import require


def verify(app, port, fixture, expected):
    cases = fixture["cases"]
    client = Client(app)

    def call(path, **kwargs):
        return client.open(path, base_url=f"http://{HOST}:{port}",
                           environ_overrides={"REMOTE_ADDR": HOST}, **kwargs)

    require(call("/").status_code == 200, "画面を取得できません")
    require(call("/api/dev/route-options").get_json() == expected, "地点一覧の照合に失敗しました")
    require(call("/api/dev/route-options?x=1").status_code == 400, "余分なクエリを拒否できません")
    require(call("/unlisted").status_code == 404, "未定義URLが公開されています")
    forbidden = client.get("/api/dev/route-options", base_url=f"http://{HOST}:{port}",
                           headers={"Origin": "http://example.invalid"},
                           environ_overrides={"REMOTE_ADDR": HOST})
    require(forbidden.status_code == 403, "異なる接続元を拒否できません")
    counts = Counter()
    seen = set()
    for test in cases["packets"]:
        request = test["request"]
        reply = call(ENDPOINT, method="POST", json=request)
        data = reply.get_json()
        require(reply.status_code == 200 and reply.headers.get("Cache-Control") == "no-store"
                and data == test["body"] and data["public_guidance"] is False
                and data["guidance"] is None, "検査用判定が一致しません")
        counts[data["status"]] += 1
        seen.add((request["origin_id"], request["site_id"], request["event"]))
    require(len(seen) == 494 and counts == COUNTS, "494件の照合に失敗しました")
    for sample in fixture["examples"].values():
        reply = call(ENDPOINT, method="POST", json=sample["request"])
        require(reply.status_code == sample["http"] and reply.get_json() == sample["body"],
                "代表例の照合に失敗しました")
