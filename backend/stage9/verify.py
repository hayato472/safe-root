"""WSGI の結合検査と任意のループバック HTTP 確認。判定処理そのものは STEP 8.5 に任せる。"""
from collections import Counter
from http.client import HTTPConnection
from itertools import product
import json
import shutil
import subprocess

from werkzeug.test import Client

from stage8_5 import contract as c
from gateway import API, OPTIONS, PAGE, HOST, HERE, DATASET, COUNTS, POLICY, create_gateway, options

HEALTH = "/api/health"
EXPECTED = {"project": "safe root", "status": "ok"}
FIELDS = {"schema", "dataset", "selection", "request_id", "reason", "status",
          "origin_contact", "destination_contact"} | set(POLICY)


def check(ok, message):
    if not ok:
        raise ValueError(message)


def dump(data):
    return json.dumps(data, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(",", ":"))


def identical(actual, expected, label):
    # bool と 0/1 を区別して比較する。
    check(dump(actual) == dump(expected), f"不一致  {label}")


def safe(obj):
    check(set(obj) == FIELDS and obj["dataset"] == DATASET and obj["schema"] == c.SCHEMA,
          "応答項目または版に異常があります")
    identical({k: obj[k] for k in POLICY}, POLICY, "用途が一致しません")


def protected(headers):
    check(headers.get("Cache-Control") == "no-store"
          and headers.get("X-Content-Type-Options") == "nosniff"
          and "Access-Control-Allow-Origin" not in headers, "ヘッダーの不一致")


def packet_check(packet, code, body):
    label = packet["request"]["request_id"]
    check(code == packet["http"], "HTTP " + label)
    safe(body)
    identical(body, packet["body"], label)


def verify(base, source, fixture, assets, port, tmp, node, project):
    cases = fixture["cases"]
    examples = fixture["examples"]
    authority = f"http://{HOST}:{port}"
    client = Client(create_gateway(base, source, cases, assets, port))

    def call(path, method="GET", who=None, url=authority, **kwargs):
        headers = {"Origin": authority} if who is None else who
        return client.open(path, method=method, base_url=url, headers=headers,
                           environ_overrides={"REMOTE_ADDR": HOST}, **kwargs)

    def evaluate(query):
        r = call(API, "POST", json=query)
        protected(r.headers)
        check(r.is_json, "JSON 応答が必要です")
        return r.status_code, r.get_json()

    print("2/4　既存 API・画面・494 通りの判定を照合", flush=True)
    original = base.test_client()
    health = call(HEALTH)
    baseline = original.get(HEALTH)
    check(health.status_code == baseline.status_code == 200 and health.data == baseline.data,
          "/api/health が変わりました")
    identical(health.get_json(), EXPECTED, "health")
    check(original.post(API, json={}).status_code == 404 and original.get(OPTIONS).status_code == 404,
          "既存アプリと検査用 URL が競合しています")
    check(call(API).status_code == 405 and call(OPTIONS, "POST").status_code == 405,
          "許可メソッドの不一致")
    check(call(OPTIONS, who={"Origin": "https://invalid.example"}).status_code == 403 and
          call(OPTIONS, who={}, url="http://invalid.example").status_code == 403 and
          call(OPTIONS, who={"Sec-Fetch-Site": "cross-site"}).status_code == 403, "接続元制限の不一致")
    for url in (PAGE+"cases.json", PAGE+"assets/trials.json", "/api/dev/trials", "/api/dev/route"):
        check(call(url).status_code == 404, f"未公開ファイルにアクセス可能です {url}")
    for name, raw in assets.items():
        r = call(PAGE + ("" if name == "index.html" else name))
        check(r.status_code == 200 and r.data == raw and "Content-Security-Policy" in r.headers,
              "画面の配信に失敗  " + name)
        protected(r.headers)
        if name != "index.html":
            check((PAGE+name).encode() in assets["index.html"], "HTML から未参照のファイル  " + name)
    response = call(OPTIONS)
    protected(response.headers)
    check(response.status_code == 200, "地点一覧を配信できません")
    names = response.get_json()
    identical(names, options(cases, c.load(source)), "地点一覧")
    counts = Counter()
    groups = {k: Counter() for k in c.EVENTS}
    reasons = Counter()
    expected = set(product(names["origins"], c.EVENTS, names["sites"]))
    seen, packets = set(), []
    for packet in cases["packets"]:
        q = packet["request"]
        key = q["origin_id"], q["event"], q["site_id"]
        check(key in expected and key not in seen, "組合せの重複または範囲外")
        seen.add(key)
        code, body = evaluate(q)
        packet_check(packet, code, body)
        check(code == 200, "有効な組合せの処理が失敗しました")
        packets.append(dict(request=q, http=code, body=body))
        counts[body["status"]] += 1
        groups[q["event"]][body["status"]] += 1
        if body["reason"]:
            reasons[body["reason"]] += 1
    check(seen == expected and len(seen) == 494 and counts == COUNTS, "件数または組合せが異なります")
    for k in c.EVENTS:
        check(groups[k] == Counter(fixture["summary"]["by_event"][k]), "災害別の件数が異なります")
    check(reasons == dict(road_conflict=104, graph_gap=26, station_trial_only=78), "保留の内訳が異なります")
    check(len(examples) == 11, "代表例の件数が異なります")
    for ex in examples.values():
        packet_check(ex, *evaluate(ex["request"]))

    print("3/4　入力不備・異なる版・データ欠損・データ変更を検査", flush=True)
    q = examples["mapped_avoidance_trial"]["request"]
    malformed = [
        (400, "invalid_request", dict(json={**q, "extra": "x"})),
        (400, "invalid_request", dict(json={**q, "site_id": None})),
        (400, "invalid_request", dict(json={**q, "event": ["slide"]})),
        (400, "invalid_request", dict(json={k:v for k,v in q.items() if k != "dataset"})),
        (400, "invalid_request", dict(data=b'\xff', content_type="application/json")),
        (400, "invalid_request", dict(data=b'{"event":"flood",'+dump(q)[1:].encode(), content_type="application/json")),
        (413, "request_too_large", dict(data=b' ' * 2049, content_type="application/json")),
        (415, "unsupported_media", dict(data=dump(q), content_type="text/plain")),
        (400, "invalid_request", dict(json=q, query_string={"old": "1"})),
    ]
    for code, status, args in malformed:
        r = call(API, "POST", **args)
        protected(r.headers)
        safe(r.get_json())
        check(r.status_code == code and r.get_json()["status"] == status, "入力異常の扱いが不正  " + status)

    # 異常状態を再現するのは一時コピーだけ。実データは読み取り専用。
    copy = tmp/"step8-copy"
    copy.mkdir()
    for name in ("checksums.json", *c.get_files(source)):
        shutil.copyfile(source/name, copy/name)
    temp_client = Client(create_gateway(base, copy, cases, assets, port))

    def probe(path):
        return temp_client.open(path, base_url=authority, environ_overrides={"REMOTE_ADDR": HOST},
                                **({"method": "POST", "json": q} if path == API else {}))

    check(probe(API).status_code == 200, "一時コピーの正常応答を確認できません")
    (copy/"trials.json").write_bytes(b"{}")
    for path in (API, OPTIONS):
        r = probe(path)
        protected(r.headers)
        safe(r.get_json())
        check(r.status_code == 503 and r.get_json()["status"] == "data_unavailable", "変更後の応答が不正")
    (copy/"checksums.json").unlink()
    r = probe(API)
    check(r.status_code == 503 and r.get_json()["status"] == "data_unavailable", "欠損後の応答が不正")
    safe(r.get_json())
    print("4/4　画面の受信処理・版違い・遅延応答・通信失敗を検査", flush=True)
    evidence = tmp/"wsgi.json"
    evidence.write_text(dump({"options": names, "packets": packets, "dataset": DATASET}), "utf-8")
    for script in (project/"backend/stage8_5/check.mjs", HERE/"client-check.mjs"):
        subprocess.run([node, str(script), str(evidence)], check=True, timeout=90, cwd=tmp)
    return dict(stage="9", dataset=DATASET, batch=c.BATCH, edition=c.EDITION, **POLICY,
                health_unchanged=True, base_dev_routes_absent=True, verified_pairs=len(c.load(source).pairs),
                origins=len(names["origins"]), sites=len(names["sites"]), matched=len(seen),
                status_counts=dict(counts), by_event={k:dict(g) for k,g in groups.items()},
                held_reason_counts=dict(reasons), examples_matched=len(examples),
                invalid_inputs_checked=len(malformed), data_failure_503=True,
                client_checks_passed=True, ui_build_passed=True,
                guidance_count=sum(p["body"]["guidance"] is not None for p in packets),
                browser_check="manual", loopback_http_checked=False, loopback_examples_matched=0)


def http_smoke(port, fixture, expected_options, assets):
    """利用者が --serve を指定したときだけ、同一マシン内で実際にHTTP通信する。"""
    def request(path, q=None):
        conn = HTTPConnection(HOST, port, timeout=8)
        try:
            params = {}
            if q is not None:
                params = dict(body=dump(q).encode("utf-8"),
                              headers={"Content-Type":"application/json", "Origin":f"http://{HOST}:{port}"})
            conn.request("GET" if q is None else "POST", path, **params)
            r = conn.getresponse()
            if path != HEALTH:
                protected(r.headers)
            return r.status, r.read()
        finally:
            conn.close()

    code, raw = request(HEALTH)
    check(code == 200, "HTTP health 失敗")
    identical(c.parse(raw), EXPECTED, "HTTP health")
    for key, data in assets.items():
        code, raw = request(PAGE + ("" if key == "index.html" else key))
        check(code == 200 and raw == data, "HTTP 画面配信が不一致")
    code, raw = request(OPTIONS)
    check(code == 200, "HTTP 地点一覧失敗")
    identical(c.parse(raw), expected_options, "HTTP 地点一覧")
    for packet in fixture["examples"].values():
        code, raw = request(API, packet["request"])
        packet_check(packet, code, c.parse(raw))
    return len(fixture["examples"])
