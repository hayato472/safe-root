"""通常起動では接続確認だけを提供。開発用の画面と判定は dev_server.py で起動する。"""
from flask import Flask

if __package__:
    from .src.controllers.health_controller import health
else:
    from src.controllers.health_controller import health

app = Flask(__name__)
app.add_url_rule("/api/health", view_func=health, methods=["GET"])
