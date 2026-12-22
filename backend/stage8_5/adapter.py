"""外部公開しない独立した検査用Flaskアプリ。ポートは開かない。"""
from flask import Flask, jsonify, request
from werkzeug.exceptions import RequestEntityTooLarge
if __package__:
    from . import contract as c
else:
    import contract as c

ENDPOINT="/api/dev/route-status"


def create_app(folder):
    app=Flask("safe_root_status_review",static_folder=None)
    app.config.update(MAX_CONTENT_LENGTH=2048)

    @app.after_request
    def protect(response):
        response.headers["Cache-Control"]="no-store"
        response.headers["X-Content-Type-Options"]="nosniff"
        return response

    def send(res):
        code,obj=res
        return jsonify(obj),code

    @app.post(ENDPOINT)
    def evaluate():
        if request.mimetype!="application/json":
            return send(c.reply("unsupported_media"))
        try:
            q=c.parse(request.get_data(cache=False))
        except RequestEntityTooLarge:
            return send(c.reply("request_too_large"))
        except (ValueError,RecursionError):
            return send(c.reply("invalid_request"))
        if not c.validate_request(q):
            return send(c.reply("invalid_request"))
        if q["dataset"]!=c.DATASET:
            return send(c.reply("version_mismatch",q))
        try:
            # 版と内容を毎回チェックし、前回の正常データを流用しない。
            return send(c.load(folder).resolve(q))
        except (ValueError,KeyError,IndexError,OSError,TypeError,StopIteration):
            return send(c.reply("data_unavailable",q))
        except Exception:
            return send(c.reply("internal_error",q))
    return app
