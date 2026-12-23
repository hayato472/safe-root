"""従来の STEP 9 検査画面だけを追加する。API と接続元制限は本体と共有。"""
from pathlib import Path

from flask import Response

from database.review_dataset import DATASET, PIN
from src.controllers.options_controller import OPTIONS
from src.controllers.route_controller import ENDPOINT as API
from src.dto.route_options import POLICY
from src.gateway import HOST, create_review_api, local_only
from src.repositories.fixture_repository import COUNTS, fixtures
from src.services.options_service import options

HERE = Path(__file__).resolve().parent
PAGE = "/dev/step9/"


def create_gateway(base, source, cases, assets, port):
    review = create_review_api(source, cases)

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

    def dispatch(environ, start_response):
        path = environ.get("PATH_INFO", "")
        if path.startswith(("/api/dev/", "/dev/step9/")) or path in ("/api/dev", "/dev/step9"):
            return review(environ, start_response)
        return base(environ, start_response)

    return local_only(dispatch, port)
