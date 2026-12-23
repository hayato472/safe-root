"""照合済みの A33 区域を参考地図の座標に変換する。"""
from collections import Counter
import json
import math

from database.review_dataset import DATASET
from ..repositories.landslide_repository import A33_SHA, AREA_SHA, read_layer
from ..repositories.verified_files import require

BOUNDS = [139.338, 35.415, 139.417, 35.475]


def payload(root):
    features = read_layer(root)
    polygons = []
    counts = Counter()
    for feature in features:
        p = feature["properties"]
        geom = feature["geometry"]
        zone = p["A33_002"]
        require(p["A33_001"] == 1 and type(zone) is int and zone in (1, 2) and
                geom and geom["type"] == "Polygon", "未対応の区域・形状です")
        rings = []
        for ring in geom["coordinates"]:
            require(len(ring) >= 4 and ring[0] == ring[-1], "区域の輪郭が閉じていません")
            projected = []
            for pair in ring:
                require(len(pair) >= 2 and all(type(v) in (int, float) and math.isfinite(v) for v in pair[:2]),
                        "座標が不正です")
                lon, lat = pair[:2]
                require(BOUNDS[0] - 1e-8 <= lon <= BOUNDS[2] + 1e-8 and
                        BOUNDS[1] - 1e-8 <= lat <= BOUNDS[3] + 1e-8, "範囲外の区域です")
                projected.append([(lon - 139.338) * 90750, (35.475 - lat) * 110955])
            rings.append(projected)
        require(rings, "区域の輪郭がありません")
        polygons.append({"zone": zone, "rings": rings})
        counts[zone] += 1
    require(counts == Counter({1: 215, 2: 175}), "区域区分の件数が不一致です")
    value = {
        "schema": "safe-root.a33-overlay.v1", "dataset": DATASET,
        "source_sha256": A33_SHA, "area_sha256": AREA_SHA, "source": "A33-25_14Polygon",
        "metadata_as_of": "2025-06-30", "phenomenon": 1,
        "bounds": [0, 0, (139.417 - 139.338) * 90750, (35.475 - 35.415) * 110955],
        "counts": {"warning": 215, "special": 175}, "polygons": polygons,
    }
    return json.dumps(value, ensure_ascii=False, allow_nan=False,
                      sort_keys=True, separators=(",", ":")).encode("utf-8")
