"""ネットワーク接続せず、固定版A33と画面受信処理を検査する。"""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from unittest.mock import patch
from werkzeug.test import Client

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "backend"))
from src.services import landslide_service as a33
from src.repositories.landslide_repository import LAYER_PATH, AREA_PATH
import run  # noqa: E402


def main():
    node = shutil.which("node")
    if not node:
        raise ValueError("Node.jsが見つかりません")
    app = run.build_app(5093, ROOT, ROOT / "frontend")
    client = Client(app)
    base = "http://127.0.0.1:5093"
    env = {"REMOTE_ADDR": "127.0.0.1"}
    reply = client.get("/dev-data/a33", base_url=base, environ_overrides=env)
    assert reply.status_code == 200 and reply.headers.get("Cache-Control") == "no-store"
    assert reply.mimetype == "application/json"
    assert hashlib.sha256(reply.data).hexdigest() == "c8bcaa75d0fa8affa6caa9ce29653ea4dc0c59da6c45f653b21a1372485ca79d"
    data = json.loads(reply.data)
    assert data["dataset"] == "step8-5c059b8e701e61b7"
    assert data["counts"] == {"warning": 215, "special": 175}
    assert len(data["polygons"]) == 390
    source = json.loads((ROOT / LAYER_PATH).read_text(encoding="utf-8-sig"))
    for feature, polygon in zip(source["features"], data["polygons"], strict=True):
        assert feature["properties"]["A33_002"] == polygon["zone"]
        original = feature["geometry"]["coordinates"]
        assert len(original) == len(polygon["rings"])
        for original_ring, displayed_ring in zip(original, polygon["rings"], strict=True):
            assert len(original_ring) == len(displayed_ring)
            for point, projected in zip(original_ring, displayed_ring, strict=True):
                lon = projected[0] / 90750 + 139.338
                lat = 35.475 - projected[1] / 110955
                assert abs(lon - point[0]) < 1e-10 and abs(lat - point[1]) < 1e-10
    assert client.get("/dev-data/a33?x=1", base_url=base, environ_overrides=env).status_code == 400
    assert client.get("/dev-data/a33", base_url=base, environ_overrides=env,
                      headers={"Origin": "http://example.invalid"}).status_code == 403
    assert client.get("/dev-data/a33", base_url=base,
                      environ_overrides={"REMOTE_ADDR": "192.0.2.1"}).status_code == 403
    with patch.object(a33, "payload", side_effect=ValueError("mock")):
        failed = client.get("/dev-data/a33", base_url=base, environ_overrides=env)
        assert failed.status_code == 503 and failed.get_json() == {"error": "data_unavailable"}
    with tempfile.TemporaryDirectory(prefix="safe-root-a33-check-") as directory:
        tmp = Path(directory)
        fixture = tmp / "payload.json"
        fixture.write_bytes(reply.data)
        subprocess.run([node, str(HERE / "test-a33.mjs"), str(fixture)],
                       cwd=ROOT / "frontend", check=True, timeout=30)
        for relative in (LAYER_PATH, AREA_PATH,
                         "data/processed/sagami3/2026-12-20/stage8/2026-12-21/checksums.json",
                         "data/processed/sagami3/2026-12-20/stage8/2026-12-21/inputs.json"):
            dest = tmp / relative
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / relative, dest)
        assert a33.payload(tmp) == reply.data
        layer = tmp / LAYER_PATH
        layer.write_bytes(layer.read_bytes() + b" ")
        try:
            a33.payload(tmp)
        except ValueError:
            pass
        else:
            raise AssertionError("変更された区域データを拒否できません")
    print("PASS 494件の判定・同一接続元・区域の版・改変検出・失敗時503")


if __name__ == "__main__":
    try:
        main()
    except (AssertionError, ValueError, OSError, subprocess.SubprocessError) as exc:
        print("検査失敗:", exc, file=sys.stderr)
        sys.exit(1)
