"""通常の Flask 起動時にも使える接続確認。"""
from flask import jsonify


def health():
    return jsonify({"project": "safe root", "status": "ok"})
