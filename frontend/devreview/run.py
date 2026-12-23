"""互換コマンド。新しい起動先は backend/dev_server.py。"""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))
from dev_server import build_app, main, run


if __name__ == "__main__":
    run()
