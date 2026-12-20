
"""国土数値情報の確認用レイヤー。安全判定や公開用データの生成は行わない。"""
import json
import shutil
import tempfile
import zipfile
from pathlib import Path, PurePosixPath

import geopandas as gpd
import pandas as pd
import pyogrio
from pyproj import CRS
from shapely.geometry import box


def members(archive, key):
    files = [n for n in archive.namelist() if not n.endswith("/") and "__MACOSX" not in n]
    for suffix in ([".shp", ".geojson", ".json", ".gml", ".xml"] if key == "boundary"
                   else [".geojson", ".json"]):
        found = [n for n in files if n.lower().endswith(suffix)
                 and not PurePosixPath(n).name.lower().startswith("meta")]
        if found:
            return found
    raise ValueError("地物ファイルが見つかりません")


def unpack(archive, member, folder):
    # Use local names to avoid directory traversal or filename encoding issues.
    stem, ext = member.rsplit(".", 1)
    group = {ext.lower()} if ext.lower() != "shp" else {"shp", "shx", "dbf", "prj", "cpg"}
    for n in archive.namelist():
        base, _, suffix = n.rpartition(".")
        if base == stem and suffix.lower() in group:
            file = folder / ("layer." + suffix.lower())
            with archive.open(n) as src, file.open("wb") as dst:
                shutil.copyfileobj(src, dst)
    return folder / ("layer." + ext.lower())


def select(path, key, cfg):
    info = pyogrio.read_info(path)
    names = {x.lower(): x for x in info["fields"]}
    expected = ["a31b_201"] if key.startswith("flood") else (
        ["a33_001", "a33_002"] if key == "landslide" else ["n03_007"])
    if not set(expected).issubset(names):
        return None, list(names)
    crs = info["crs"]
    if not crs or not CRS(crs).is_geographic:
        raise ValueError("緯度経度の座標参照系を特定できません。原本のメタデータを確認")
    mask = gpd.GeoSeries([box(*cfg["outer"])], crs=4326).to_crs(crs)
    frame = gpd.read_file(path, engine="pyogrio", bbox=tuple(mask.total_bounds))
    frame.rename(columns={names[c]: c.replace("a31b", "A31b").replace("n03", "N03").replace("a33", "A33")
                          for c in expected}, inplace=True)
    if key == "boundary":
        frame = frame[frame["N03_007"].astype(str).isin(cfg["cities"])].copy()
    if not frame.empty:
        # 欠損・空の形状を確認
        if frame.geometry.isna().any() or frame.geometry.is_empty.any():
            raise ValueError("欠損または空の形状があります")

        # 無効な形状を抽出
        invalid = ~frame.is_valid
        invalid_count = int(invalid.sum())

        # 無効な形状を修復
        if invalid_count > 0:
            print(f"{key}: {invalid_count}件の無効な形状を修復します")

            frame.loc[invalid, "geometry"] = (
                frame.loc[invalid, "geometry"].make_valid()
            )

        # 修復結果を確認
        if not frame.is_valid.all():
            raise ValueError("修復できない形状があります")

        if not frame.geom_type.isin(["Polygon", "MultiPolygon"]).all():
            raise ValueError("面以外の形状があります。要確認")

        # 対象範囲で切り出す
        frame = gpd.clip(
            frame,
            mask,
            keep_geom_type=True
        ).to_crs(4326)

        if not frame.is_valid.all():
            raise ValueError("切り出し後に無効な形状があります")

        # 洪水浸水深ランクを確認
        if key.startswith("flood"):
            ranks = pd.to_numeric(frame["A31b_201"], errors="coerce")

            if not ranks.isin(range(1, 7)).all():
                raise ValueError("想定最大規模のランクが1～6の範囲外です")
    return frame.to_crs(4326), list(names)

def clip_one(path, out, key, cfg):
    parts, log = [], []
    with zipfile.ZipFile(path) as archive:
        for name in members(archive, key):
            with tempfile.TemporaryDirectory() as temp:
                frame, fields = select(unpack(archive, name, Path(temp)), key, cfg)
            entry = {"file": name, "columns": fields, "matched": frame is not None}
            log.append(entry)
            if frame is None:
                continue
            entry["rows"] = len(frame)
            if not frame.empty:
                frame["source_file"] = name
                parts.append(frame)
    if not any(row["matched"] for row in log):
        raise ValueError("対象属性なし。別版や列名を確認 " + str(log)[:500])
    if parts:
        combined = gpd.GeoDataFrame(pd.concat(parts, ignore_index=True), crs=4326)
        if key == "boundary" and set(combined["N03_007"].astype(str)) != set(cfg["cities"]):
            raise ValueError("両市の行政界を確認できません")
        export = combined.to_json(drop_id=True, ensure_ascii=False, default=str)
    else:
        if key == "boundary":
            raise ValueError("行政界が0件です")
        export = '{"type":"FeatureCollection","features":[]}'
    output = out / (key + ".geojson")
    tmp = out / (key + ".tmp")
    tmp.write_text(export, encoding="utf-8")
    tmp.replace(output)
    return {"rows": sum(map(len, parts)), "layers": log}


def clip_all(paths, out, cfg):
    log = {}
    issues = 0
    for key in ("boundary", "flood10", "flood20", "landslide"):
        try:
            log[key] = clip_one(paths[key], out, key, cfg)
            print(key, log[key]["rows"], "件")
            if not log[key]["rows"]:
                print("0件は安全を意味しません。収録範囲を確認")
                issues += 1
        except Exception as err:
            issues += 1
            log[key] = {"error": str(err)}
            print(key, "処理できません。旧出力は使わないでください", err)
    (out / "clip_log.json").write_text(json.dumps(log, ensure_ascii=False, indent=2), encoding="utf-8")
    return int(issues > 0)
