"""ビルド済みの画面遷移を Chrome で確認。通信は Flask のテストクライアント内で完結する。"""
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
        expect(page.get_by_text("開発版です。実際の避難案内には使えません。", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), heading

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    page.goto(BASE + "/")
    screen("出発地点")
    expect(page.locator("canvas")).to_be_visible()
    expect(page.locator("header")).to_have_css("display", "flex")
    button("キーワードで施設を検索").click()

    screen("施設を探す")
    expect(page.locator('[role="status"]')).to_have_css("color", "rgb(49, 95, 82)")
    page.get_by_label("施設名・住所・施設ID").fill(site)
    page.locator(".sr-result").click()

    screen("避難施設の確認")
    expect(page.locator("fieldset")).to_have_css("padding-top", "0px")
    expect(button("この条件で判定を照会")).to_be_disabled()
    button("出発地点を選択").click()

    screen("出発地点を選択")
    expect(page.locator('[aria-labelledby="origin-results-title"]')).to_have_css("margin-top", "20px")
    page.get_by_label("地点名・地点ID").fill(origin)
    page.locator(".sr-result").click()

    screen("避難施設の確認")
    button("この条件で判定を照会").click()
    result = page.get_by_text("出発側が収録区域と重なります", exact=True)
    expect(result).to_be_visible()
    page.get_by_role("radio", name="土砂災害", exact=True).check()
    expect(result).to_have_count(0)
    button("経路を編集してデモナビへ").click()
    screen("ルート・経由地の編集")
    button("＋ 経由地を追加").click()
    button("ひだまり公園").click()
    button("この順番・ルートでデモナビを開始").click()
    screen("ひだまり公園へ")
    button("この先通行止め（迂回する）").click()
    screen("迂回ルート比較")
    button("現在のルートのまま続ける").click()
    screen("ひだまり公園へ")
    button("この先通行止め（迂回する）").click()
    button("この迂回ルートにする").click()
    screen("ひだまり公園へ")
    expect(button("この先通行止め（迂回する）")).to_have_count(0)
    button("次の経由地へ進む").click()
    screen("デモ避難所へ")
    button("到着画面へ進む").click()
    screen("デモ避難所に到着しました")
    expect(page.get_by_role("link", name="災害用伝言ダイヤル 171 に発信")).to_have_attribute("href", "tel:171")
    button("ナビを終了してホームへ戻る").click()
    screen("出発地点")

    button("キーワードで施設を検索").click()
    query = page.get_by_label("施設名・住所・施設ID")
    query.fill("横浜市")
    query.press("Enter")
    screen("このエリアのデータは未ダウンロードです")
    button("データ管理画面を確認する").click()
    screen("データ管理")
    reserve = button("通信復帰時の自動ダウンロードを予約（デモ）")
    reserve.click()
    expect(page.get_by_text("デモ予約済み", exact=True)).to_be_visible()
    page.reload()
    expect(page.get_by_text("デモ予約済み", exact=True)).to_be_visible()
    button("予約を取り消す").click()
    expect(reserve).to_be_visible()
    page.go_back()
    screen("このエリアのデータは未ダウンロードです")
    button("収録済みエリアの検索に戻る").click()
    screen("施設を探す")
    expect(query).to_have_value("")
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
                print(f"PASS 施設判定・デモナビ・データ管理の画面遷移（幅 {width}px）")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
