"""ビルド済みの画面と許可された静的ファイルだけを配信する。"""
from flask import Flask, Response, send_from_directory

from .landslide_controller import register_layer
from ..repositories.verified_files import require


def create_web(frontend, root):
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

    register_layer(web, root)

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

    return web
