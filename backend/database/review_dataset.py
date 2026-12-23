"""検査に使う地域・版・保存先。既存の data を読み取り専用で利用する。"""
from pathlib import Path

BATCH, EDITION = "2026-12-20", "2026-12-21"
MANIFEST = "5c059b8e701e61b70a4b5bd2205d5183379b85ad3b4a8acc1af02a05a4b683a5"
DATASET = "step8-" + MANIFEST[:16]
PIN = "0e5eeb1d67438f33f692e90dca10e93a938a500bede0ac5aaea95b2da3b58f8a"


def source(root: Path) -> Path:
    """STEP 8 の状態判定と照合用の結果。"""
    return Path(root) / "data" / "processed" / "sagami3" / BATCH / "stage8" / EDITION


def fixtures_path(root: Path) -> Path:
    """STEP 8.5 の回帰検査用の期待値。"""
    return source(root).parents[1] / "stage8_5" / EDITION
