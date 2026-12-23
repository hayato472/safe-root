"""ビルド済みの4画面を Chrome で確認。通信は Flask のテストクライアント内で完結する。"""
import json
from pathlib import Path
import sys
from unittest.mock import patch
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from werkzeug.test import Client

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
from src.development import build_app
from src.models.route_catalog import Catalog
from src.repositories import route_repository

BASE = "http://127.0.0.1:5093"


def visit(page, client, site, origin):
    def respond(route):
        request = route.request
        if not request.url.startswith(BASE + "/"):
            return route.abort()
        url = urlsplit(request.url)
        with client.open(url.path, base_url=BASE, method=request.method,
                         query_string=url.query, data=request.post_data_buffer,
                         content_type=request.headers.get("content-type"),
                         environ_overrides={"REMOTE_ADDR": "127.0.0.1"}) as response:
            route.fulfill(status=response.status_code, body=response.data, headers=dict(response.headers))

    page.route("**/*", respond)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def screen(heading):
        expect(page.get_by_role("heading", name=heading, exact=True, level=1)).to_be_visible()
        expect(page.get_by_text("開発中のため、実際の避難案内には使えません。")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), heading

    page.goto(BASE + "/")
    screen("ホーム")
    expect(page.locator("canvas")).to_be_visible()
    expect(page.locator("header")).to_have_css("display", "flex")
    page.get_by_role("button", name="キーワードで施設を検索").click()

    screen("施設を探す")
    expect(page.locator('[role="status"]')).to_have_css("color", "rgb(49, 95, 82)")
    page.get_by_label("施設名・住所・施設ID").fill(site)
    page.locator(".sr-result").click()

    screen("避難施設の確認")
    expect(page.locator("fieldset")).to_have_css("padding-top", "0px")
    expect(page.get_by_role("button", name="ナビ開始（未対応）")).to_be_disabled()
    page.get_by_role("button", name="出発地点を選択").click()

    screen("出発地点を選択")
    expect(page.locator('[aria-labelledby="origin-results-title"]')).to_have_css("margin-top", "20px")
    page.get_by_label("地点名・地点ID").fill(origin)
    page.locator(".sr-result").click()

    screen("避難施設の確認")
    page.get_by_role("button", name="この条件で判定を照会").click()
    result = page.get_by_text("出発側が収録区域と重なります", exact=True)
    expect(result).to_be_visible()
    page.get_by_role("radio", name="土砂災害", exact=True).check()
    expect(result).to_have_count(0)
    expect(page.get_by_role("button", name="ナビ開始（未対応）")).to_be_disabled()
    page.get_by_role("button", name="ホームへ戻る").click()
    screen("ホーム")
    assert not errors, errors


def main():
    front = ROOT / "frontend"
    places = json.loads((front / "src/data/places.json").read_text(encoding="utf-8"))
    cases = {key: {item["id"]: item["name"] for item in places[key]} for key in ("origins", "sites")}
    origin = next(iter(cases["origins"]))
    site = next(iter(cases["sites"]))
    # このテストだけの架空の判定。ディスクに書かず、外部にポートを開かない。
    catalog = Catalog(
        origins=cases["origins"], sites=cases["sites"], held={}, audit={},
        eligible={"flood": {site}}, pairs={(origin, "flood", site): ("origin_zone_contact", True, False)},
    )
    with patch.object(route_repository, "load", return_value=catalog), sync_playwright() as playwright:
        app, _ = build_app(5093, ROOT, front, cases)
        browser = playwright.chromium.launch(channel="chrome")
        try:
            for width in (375, 1280):
                page = browser.new_page(viewport={"width": width, "height": 820})
                page.set_default_timeout(8000)
                visit(page, Client(app), site, origin)
                page.close()
                print(f"PASS 4画面・CSS・再照会時の状態破棄・案内無効（幅 {width}px）")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
