"""GET /dev-data/a33 の受付。照合を通らないデータを返さない。"""
from flask import Response, request

from ..services import landslide_service

LAYER = "/dev-data/a33"


def register_layer(app, root):
    @app.get(LAYER)
    def landslide_layer():
        if request.query_string:
            return Response(status=400)
        try:
            return Response(landslide_service.payload(root), mimetype="application/json")
        except (ValueError, OSError, KeyError, TypeError, IndexError):
            return Response('{"error":"data_unavailable"}', status=503, mimetype="application/json")
