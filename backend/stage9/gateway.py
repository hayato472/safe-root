"""Safe Root STEP 9. 既存アプリの登録先を変更せず、ローカルの検査用URLだけを委譲する。"""
from pathlib import Path

from flask import Response, jsonify, request
from werkzeug.wrappers import Response as WebResponse

from stage8_5 import adapter, contract as c

HERE = Path(__file__).resolve().parent
OPTIONS = "/api/dev/route-options"
API = adapter.ENDPOINT
PAGE = "/dev/step9/"
HOST = "127.0.0.1"
PIN = "0e5eeb1d67438f33f692e90dca10e93a938a500bede0ac5aaea95b2da3b58f8a"
DATASET = "step8-5c059b8e701e61b7"
POLICY = dict(review_only=True, public_guidance=False, guidance=None,
              opening_status="unknown", coverage_confirmed=False)
COUNTS = dict(origin_zone_contact=132, mapped_avoidance_trial=132,
              site_not_eligible=22, origin_unverified=208)


def fixtures(folder):
    """承認した版の検査用データ。回答には使わず、名称と回帰テストの期待値に使う。"""
    raw = (folder / "checksums.json").read_bytes()
    c.require(c.digest(raw) == PIN and c.DATASET == DATASET, "STEP 8.5 の版が異なります")
    hashes = c.parse(raw)
    result = {}
    for key in ("summary", "cases", "examples"):
        name = key + ".json"
        data = (folder / name).read_bytes()
        c.require(c.digest(data) == hashes[name], f"STEP 8.5 の {name} が異なります")
        result[key] = c.parse(data)
    s = result["summary"]
    c.require(s["client_checks_passed"] is True and s["guidance_count"] == 0
              and s["status_counts"] == COUNTS and s["dataset"] == DATASET
              and result["cases"]["dataset"] == DATASET, "STEP 8.5 の検査結果を確認してください")
    return result


def options(cases, catalog):
    origins, sites = cases["origins"], cases["sites"]
    c.require(set(origins) == set(catalog.origins) | set(catalog.held)
              and sites == catalog.sites, "地点一覧の不一致")
    return dict(schema="safe-root.route-options.v1", dataset=DATASET, **POLICY,
                origins=origins, sites=sites, events=list(c.EVENTS))


def create_gateway(base, source, cases, assets, port):
    """STEP 8.5 アダプターをそのまま利用。既存 app の設定・URL規則に書き込まない。"""
    review = adapter.create_app(source)
    authority = f"{HOST}:{port}"

    @review.get(OPTIONS)
    def choices():
        try:
            return jsonify(options(cases, c.load(source)))
        except Exception:
            code, data = c.reply("data_unavailable")
            return jsonify(data), code

    @review.before_request
    def query_guard():
        if request.query_string:
            code, data = c.reply("invalid_request")
            return jsonify(data), code
        return None

    @review.get(PAGE)
    def page():
        return Response(assets["index.html"], mimetype="text/html")

    @review.get(PAGE + "assets/<filename>")
    def asset(filename):
        key = "assets/" + filename
        if key not in assets or not filename.endswith((".js", ".css")):
            return Response(status=404)
        mime = "text/javascript" if filename.endswith(".js") else "text/css"
        return Response(assets[key], mimetype=mime)

    @review.after_request
    def limit(response):
        response.headers.update({
            "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; "
                                       "connect-src 'self'; img-src 'self' data:; base-uri 'none'; "
                                       "frame-ancestors 'none'; form-action 'none'",
            "Referrer-Policy": "no-referrer",
            "X-Frame-Options": "DENY",
            "Cross-Origin-Resource-Policy": "same-origin",
        })
        return response

    def dispatch(environ, start_response):
        # 公開プロキシや別ホストからの要求を受け付けない。検査画面とAPIは同じポートで動かす。
        origin = environ.get("HTTP_ORIGIN")
        if (environ.get("REMOTE_ADDR") != HOST or environ.get("HTTP_HOST") != authority
                or origin not in (None, "http://" + authority)
                or environ.get("HTTP_SEC_FETCH_SITE") not in (None, "none", "same-origin")):
            deny = WebResponse(status=403, headers={"Cache-Control": "no-store"})
            return deny(environ, start_response)
        path = environ.get("PATH_INFO", "")
        if path.startswith(("/api/dev/", "/dev/step9/")) or path in ("/api/dev", "/dev/step9"):
            return review(environ, start_response)
        return base(environ, start_response)

    return dispatch
