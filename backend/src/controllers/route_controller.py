"""判定 API の入口。HTTP の形式とサイズを検査してから判定に進む。"""
from flask import Flask, jsonify, request
from werkzeug.exceptions import RequestEntityTooLarge

from database.review_dataset import DATASET
from ..dto.route_request import validate_request
from ..dto.route_response import reply
from ..repositories import route_repository
from ..repositories.verified_files import parse
from ..services import route_service

ENDPOINT = "/api/dev/route-status"


def create_app(folder, *, load_catalog=None):
    app = Flask("safe_root_status_review", static_folder=None)
    app.config.update(MAX_CONTENT_LENGTH=2048)

    @app.after_request
    def protect(response):
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    def send(result):
        code, body = result
        return jsonify(body), code

    @app.post(ENDPOINT)
    def evaluate():
        if request.mimetype != "application/json":
            return send(reply("unsupported_media"))
        try:
            query = parse(request.get_data(cache=False))
        except RequestEntityTooLarge:
            return send(reply("request_too_large"))
        except (ValueError, RecursionError):
            return send(reply("invalid_request"))
        if not validate_request(query):
            return send(reply("invalid_request"))
        if query["dataset"] != DATASET:
            return send(reply("version_mismatch", query))

        # 毎回データを照合する。失敗時は以前の結果を再利用しない。
        try:
            loader = load_catalog or route_repository.load
            return send(route_service.resolve(loader(folder), query))
        except (ValueError, KeyError, IndexError, OSError, TypeError, StopIteration):
            return send(reply("data_unavailable", query))
        except Exception:
            return send(reply("internal_error", query))

    return app
