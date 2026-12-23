"""画面と検査 API を同じポートで動かす。経路復元用の処理は登録しない。"""
import json

from werkzeug.wrappers import Response

from app import app as health_app
from database.review_dataset import source
from .controllers.landslide_controller import LAYER
from .controllers.options_controller import OPTIONS
from .controllers.route_controller import ENDPOINT
from .controllers.web_controller import create_web
from .gateway import create_review_api, local_only
from .repositories import route_repository
from .services.options_service import options, verify_places


def build_app(port, root, frontend, cases):
    folder = source(root)
    expected = options(cases, route_repository.load(folder))
    places = json.loads((frontend / "src/data/places.json").read_text(encoding="utf-8"))
    verify_places(places, expected)

    web = create_web(frontend, root)
    api = create_review_api(folder, cases)

    def dispatch(env, start):
        path = env.get("PATH_INFO", "")
        if path == "/api/health":
            return health_app(env, start)
        if path in (ENDPOINT, OPTIONS):
            return api(env, start)
        if path in ("/", LAYER) or path.startswith("/assets/"):
            return web(env, start)
        return Response(status=404)(env, start)

    return local_only(dispatch, port), expected
