"""A33 区域と地図範囲を、STEP 8 の入力記録と突き合わせて読む。"""
from pathlib import Path

from database.review_dataset import MANIFEST, source as route_source
from .verified_files import digest, parse, require

A33_SHA = "0911c7b9e9ca5fc908241c07d95e1c1760d4e46ae979b81cf267e83c30c9f5d6"
AREA_SHA = "108f3bf47c2de995a92ea2513f46339e0269fc1a60a6b685aaad8a70310ab388"
LAYER_PATH = "data/processed/sagami3/2026-12-20/landslide.geojson"
AREA_PATH = "data/processed/sagami3/2026-12-20/area.geojson"


def read_layer(root: Path):
    root = Path(root)
    source = route_source(root)
    sums = (source / "checksums.json").read_bytes()
    require(digest(sums) == MANIFEST, "STEP 8の版が一致しません")
    expected = parse(sums)
    inputs_raw = (source / "inputs.json").read_bytes()
    require(digest(inputs_raw) == expected["inputs.json"], "STEP 8の入力情報が不一致です")
    inputs = parse(inputs_raw)
    require(inputs.get(LAYER_PATH) == A33_SHA and inputs.get(AREA_PATH) == AREA_SHA,
            "APIが使用したA33または範囲の版が一致しません")
    layer_raw = (root / LAYER_PATH).read_bytes()
    area_raw = (root / AREA_PATH).read_bytes()
    require(digest(layer_raw) == A33_SHA and digest(area_raw) == AREA_SHA,
            "A33または対象範囲のファイルが変更されています")
    area = parse(area_raw)
    outer = [f for f in area["features"] if f["properties"]["area"] == "outer"]
    require(len(outer) == 1 and outer[0]["geometry"]["type"] == "Polygon" and
            outer[0]["geometry"]["coordinates"] == [[
                [139.338, 35.415], [139.417, 35.415], [139.417, 35.475],
                [139.338, 35.475], [139.338, 35.415]]], "対象範囲が不一致です")
    obj = parse(layer_raw)
    require(obj["type"] == "FeatureCollection" and len(obj["features"]) == 390,
            "A33の面データが不一致です")
    return obj["features"]
