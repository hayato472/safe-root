"""固定版A33面データを検査し、ローカル描画用の座標へ変換する。"""
from collections import Counter
import json
import math
from pathlib import Path
from stage8_5 import contract as c

A33_SHA = "0911c7b9e9ca5fc908241c07d95e1c1760d4e46ae979b81cf267e83c30c9f5d6"
AREA_SHA = "108f3bf47c2de995a92ea2513f46339e0269fc1a60a6b685aaad8a70310ab388"
LAYER_PATH = "data/processed/sagami3/2026-12-20/landslide.geojson"
AREA_PATH = "data/processed/sagami3/2026-12-20/area.geojson"
BOUNDS = [139.338, 35.415, 139.417, 35.475]


def require(ok, message):
    if not ok:
        raise ValueError(message)


def payload(root):
    root = Path(root)
    source = c.source(root)
    sums = (source / "checksums.json").read_bytes()
    require(c.digest(sums) == c.MANIFEST, "STEP 8の版が一致しません")
    expected = c.parse(sums)
    inputs_raw = (source / "inputs.json").read_bytes()
    require(c.digest(inputs_raw) == expected["inputs.json"], "STEP 8の入力情報が不一致です")
    inputs = c.parse(inputs_raw)
    require(inputs.get(LAYER_PATH) == A33_SHA and inputs.get(AREA_PATH) == AREA_SHA,
            "APIが使用したA33または範囲の版が一致しません")
    layer_raw = (root / LAYER_PATH).read_bytes()
    area_raw = (root / AREA_PATH).read_bytes()
    require(c.digest(layer_raw) == A33_SHA and c.digest(area_raw) == AREA_SHA,
            "A33または対象範囲のファイルが変更されています")
    area = c.parse(area_raw)
    outer = [f for f in area["features"] if f["properties"]["area"] == "outer"]
    require(len(outer) == 1 and outer[0]["geometry"]["type"] == "Polygon" and
            outer[0]["geometry"]["coordinates"] == [[
                [139.338, 35.415], [139.417, 35.415], [139.417, 35.475],
                [139.338, 35.475], [139.338, 35.415]]], "対象範囲が不一致です")
    obj = c.parse(layer_raw)
    require(obj["type"] == "FeatureCollection" and len(obj["features"]) == 390,
            "A33の面データが不一致です")
    polygons = []
    counts = Counter()
    for feature in obj["features"]:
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
        "schema": "safe-root.a33-overlay.v1", "dataset": c.DATASET,
        "source_sha256": A33_SHA, "area_sha256": AREA_SHA, "source": "A33-25_14Polygon",
        "metadata_as_of": "2025-06-30", "phenomenon": 1,
        "bounds": [0, 0, (139.417 - 139.338) * 90750, (35.475 - 35.415) * 110955],
        "counts": {"warning": 215, "special": 175}, "polygons": polygons,
    }
    return json.dumps(value, ensure_ascii=False, allow_nan=False,
                      sort_keys=True, separators=(",", ":")).encode("utf-8")
