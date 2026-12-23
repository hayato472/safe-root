"""開発検査用サーバー。引数なしではオフラインで照合して終了する。"""
import argparse
from pathlib import Path
import sys

from database.review_dataset import fixtures_path
from src import development
from src.repositories.fixture_repository import fixtures
from src.repositories.verified_files import require
from src.startup_checks import verify

ROOT = Path(__file__).resolve().parents[1]


def build_app(port, root=ROOT, frontend=None):
    fixture = fixtures(fixtures_path(root))
    app, expected = development.build_app(port, root, frontend or root / "frontend", fixture["cases"])
    verify(app, port, fixture, expected)
    return app


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--serve", action="store_true", help="ローカル検査用サーバーを起動")
    parser.add_argument("--port", type=int, default=5093)
    args = parser.parse_args()
    require(1024 <= args.port <= 65535, "ポート番号を確認してください")
    app = build_app(args.port)
    print("検査合格: 19起点・13施設、494 / 494 一致、案内出力 0 件", flush=True)
    if args.serve:
        from werkzeug.serving import run_simple
        print(f"開発検査専用 http://127.0.0.1:{args.port}/", flush=True)
        run_simple("127.0.0.1", args.port, app, use_reloader=False, use_debugger=False, threaded=True)


def run():
    try:
        main()
    except (ValueError, OSError, KeyError, TypeError) as exc:
        print("検査を停止しました:", exc, file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    run()
