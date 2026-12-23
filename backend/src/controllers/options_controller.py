"""GET /api/dev/route-options の受付。"""
from flask import jsonify

from ..dto.route_response import reply
from ..repositories import route_repository
from ..services.options_service import options

OPTIONS = "/api/dev/route-options"


def register_options(app, source, cases):
    @app.get(OPTIONS)
    def choices():
        try:
            return jsonify(options(cases, route_repository.load(source)))
        except Exception:
            code, data = reply("data_unavailable")
            return jsonify(data), code
