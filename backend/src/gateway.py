"""検査 API の組み立てとローカル接続元の制限。"""
from flask import jsonify, request
from werkzeug.wrappers import Response as WebResponse

from .controllers.options_controller import register_options
from .controllers.route_controller import create_app
from .dto.route_response import reply

HOST = "127.0.0.1"


def create_review_api(source, cases):
    review = create_app(source)
    register_options(review, source, cases)

    @review.before_request
    def query_guard():
        if request.query_string:
            code, data = reply("invalid_request")
            return jsonify(data), code
        return None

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

    return review


def local_only(app, port):
    authority = f"{HOST}:{port}"

    def dispatch(environ, start_response):
        # 公開プロキシや別ホストからの要求を受け付けない。検査画面とAPIは同じポートで動かす。
        origin = environ.get("HTTP_ORIGIN")
        if (environ.get("REMOTE_ADDR") != HOST or environ.get("HTTP_HOST") != authority
                or origin not in (None, "http://" + authority)
                or environ.get("HTTP_SEC_FETCH_SITE") not in (None, "none", "same-origin")):
            deny = WebResponse(status=403, headers={"Cache-Control": "no-store"})
            return deny(environ, start_response)
        return app(environ, start_response)

    return dispatch
