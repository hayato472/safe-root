"""Safe Root / sagami3. Run from backend: python collectors/sagami3/collect.py init"""
import argparse
import csv
import hashlib
import io
import json
import os
import sys
import zipfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parents[2]
CONF = json.loads((HERE / "sources.json").read_text(encoding="utf-8"))
SRC = CONF["sources"]
JST = timezone(timedelta(hours=9))
CORE, OUTER = CONF["core"], CONF["outer"]


def now():
    return datetime.now(JST)


def json_write(out, payload):
    temp = out.with_name(out.name + ".tmp")
    temp.write_text(json.dumps(payload, indent=2, ensure_ascii=False, allow_nan=False) + "\n",
                    encoding="utf-8")
    temp.replace(out)


def inside(lon, lat, b):
    return b[0] <= lon <= b[2] and b[1] <= lat <= b[3]


def boxes():
    features = []
    for name, (w, s, e, n) in [("outer", OUTER), ("core", CORE)]:
        features.append({"type": "Feature", "properties": {"area": name},
                         "geometry": {"type": "Polygon", "coordinates": [
                             [[w, s], [e, s], [e, n], [w, n], [w, s]]]}})
    return {"type": "FeatureCollection", "features": features}


def csv_details(data, key):
    for encoding in ("utf-8-sig", "cp932"):
        try:
            text = data.decode(encoding)
            break
        except UnicodeError:
            pass
    else:
        raise ValueError("CSVの文字コードを確認してください")
    if text.lstrip().startswith(("<", "{", "[")) or "\0" in text:
        raise ValueError("CSVではありません")
    rows = list(csv.reader(io.StringIO(text, newline="")))
    if len(rows) < 2 or max(map(len, rows[:6])) < 3:
        raise ValueError("列数・行数が足りません")
    i = next((i for i, r in enumerate(rows[:10]) if "緯度" in "".join(r)), 0)
    headers = [x.strip() for x in rows[i]]
    body = [r for r in rows[i+1:] if any(r)]
    if not body:
        raise ValueError("データ行がありません")
    if key.startswith("gsi_") and ("洪水" in headers) != (key == "gsi_emergency"):
        raise ValueError("国土地理院の2種類のCSVが逆か、列名が変更されています")
    info = dict(encoding=encoding, records=len(body), columns=headers)
    for code, city in CONF["cities"].items():
        info[code + "_mentions"] = sum(city in "".join(r) or code in r for r in body)
    xy = [next((j for j, h in enumerate(headers) if label in h), None)
          for label in ("経度", "緯度")]
    if None not in xy:
        valid = []
        for r in body:
            try:
                lon, lat = [float(r[j]) for j in xy]
                if 120 < lon < 155 and 20 < lat < 50:
                    valid.append((lon, lat))
            except (ValueError, IndexError):
                pass
        info["missing_or_invalid_xy"] = len(body) - len(valid)
        info["outer_rows"] = sum(inside(*p, OUTER) for p in valid)
        info["core_rows"] = sum(inside(*p, CORE) for p in valid)
        if not info["outer_rows"]:
            info["warning"] = "範囲内座標が0件。列・測地系・ファイルを確認"
    else:
        info["warning"] = "緯度経度の列名を確認。住所のみの場合は別資料と照合"
    return info


def check_zip(path, key):
    with zipfile.ZipFile(path) as archive:
        names = [n for n in archive.namelist() if not n.endswith("/")]
        if not names:
            raise ValueError("空のZIP")
        if key == "boundary":
            ok = any(n.lower().endswith((".shp", ".xml", ".gml", ".geojson")) for n in names)
        else:
            ok = any(n.lower().endswith((".geojson", ".json")) for n in names)
        if not ok:
            raise ValueError("想定した形式の地物ファイルがありません")
        if archive.testzip() is not None:
            raise ValueError("ZIPのCRC不一致")
    return {"members": names}


def check_transport(path, key):
    rows = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(rows, list) or not rows or not all(isinstance(r, dict) for r in rows):
        raise ValueError("ODPTのJSON配列ではありません")
    found = set()
    count = 0
    for row in rows:
        try:
            lon, lat = float(row["geo:long"]), float(row["geo:lat"])
        except (KeyError, ValueError, TypeError):
            continue
        if not inside(lon, lat, CORE):
            continue
        kind = str(row.get("@type","")).lower()
        if kind and ("station" if key == "rail" else "busstop") not in kind:
            continue
        count += 1
        st = row.get("odpt:stationTitle", {})
        title = (st.get("ja") if isinstance(st, dict) else None) or row.get("dc:title")
        if isinstance(title, str):
            found.add(title.strip().removesuffix("駅"))
    if key == "rail" and not set(CONF["stations"]).issubset(found):
        raise ValueError("3駅を確認できません。駅名・座標・検索条件を確認")
    if not count:
        raise ValueError("範囲内に座標がありません。geo:lat / geo:long 等を確認")
    return {"core_rows": count}


def layout(root, batch, private):
    data = root / "data"
    out = data / "processed" / CONF["area_id"] / batch
    paths = {}
    for key, spec in SRC.items():
        kind, sub = spec["path"].split("/", 1)
        paths[key] = private / sub if kind == "private" else data / "raw" / kind / batch / sub
    return out, paths


def setup(root, out, paths):
    for name in ("raw", "processed", "packages"):
        d = root / "data" / name
        d.mkdir(parents=True, exist_ok=True)
        ignore = d / ".gitignore"
        if not ignore.exists():
            ignore.write_text("*\n!.gitignore\n", encoding="utf-8")
        elif "*\n!.gitignore" not in ignore.read_text(encoding="utf-8-sig"):
            print("既存のGit除外設定を確認してください", ignore)
    for p in paths.values():
        p.parent.mkdir(parents=True, exist_ok=True)
    out.mkdir(parents=True, exist_ok=True)
    json_write(out / "area.geojson", boxes())


def csv_download(k, path):
    if path.exists():
        print("既存ファイルを維持", path.name)
        return
    import requests
    src = SRC[k]
    response = requests.get(src["url"], timeout=(12, 60))
    response.raise_for_status()
    info = csv_details(response.content, k)
    with path.open("xb") as f:
        f.write(response.content)
    print(path.name, info["records"], "行")


def osm_job(k, path, out):
    import osmnx as ox
    ox.settings.use_cache = True
    ox.settings.cache_folder = path.parent / "_overpass"
    ox.settings.requests_timeout = 300
    ox.settings.log_console = True
    if k == "base":
        if path.exists():
            print("既存ファイルを維持", path.name)
            return
        tags = {"natural": "water", "waterway": ["river", "stream", "canal", "riverbank"],
                "leisure": "park", "railway": ["rail", "station"],
                "highway": ["motorway", "trunk", "primary", "secondary"]}
        g = ox.features.features_from_bbox(tuple(OUTER), tags=tags)
        cols = [c for c in ["name", "name:ja", "ref", *tags, "bridge", "tunnel", "layer"]
                if c in g.columns]
        g = g[cols + ["geometry"]].copy()
        g["osm_type"] = g.index.get_level_values(0).astype(str)
        g["osm_id"] = g.index.get_level_values(1).astype(str)
        blob = g.to_json(drop_id=True, ensure_ascii=False, default=str)
        with path.open("x", encoding="utf-8") as f:
            f.write(blob)
        print("背景地物", len(g))
        return
    if not path.exists():
        for key, values in {
            "useful_tags_way": ["foot", "foot:conditional", "sidewalk", "surface", "incline",
                                "wheelchair", "layer", "access:conditional", "ford", "covered"],
            "useful_tags_node": ["barrier", "access", "crossing", "kerb", "foot", "entrance"]
        }.items():
            setattr(ox.settings, key, sorted(set(getattr(ox.settings, key)) | set(values)))
        graph = ox.graph.graph_from_bbox(tuple(OUTER), network_type="walk",
                                        retain_all=True, simplify=False)
        temp = path.with_name("walk.tmp.graphml")
        ox.io.save_graphml(graph, filepath=temp)
        temp.replace(path)
    graph = ox.io.load_graphml(path)
    gpkg = out / "walk.gpkg"
    if not gpkg.exists():
        ox.io.save_graph_geopackage(graph, filepath=gpkg, directed=True)
    print("徒歩グラフ", graph.number_of_nodes(), "ノード", graph.number_of_edges(), "有向辺")


def inspect_file(path, k):
    if path.suffix == ".csv":
        return csv_details(path.read_bytes(), k)
    if path.suffix == ".zip":
        return check_zip(path, k)
    if k == "roads":
        import networkx as nx
        import osmnx as ox
        g = ox.io.load_graphml(path)
        if not g.number_of_edges():
            raise ValueError("辺のないグラフ")
        return dict(nodes=g.number_of_nodes(), edges=g.number_of_edges(),
                    components=nx.number_weakly_connected_components(g),
                    core_nodes=sum(inside(d["x"], d["y"], CORE) for _, d in g.nodes(data=True)))
    if k == "base":
        d = json.loads(path.read_text(encoding="utf-8"))
        if d.get("type") != "FeatureCollection" or not d.get("features"):
            raise ValueError("地物なし")
        return {"features": len(d["features"])}
    raise ValueError("未対応の種類")


def audit(out, paths):
    report = {"checked_jst": now().isoformat(), "bbox_order": CONF["bbox_order"],
              "core": CORE, "outer": OUTER, "review_required": True, "files": {}}
    issues = 0
    for k, p in paths.items():
        if k in ("rail", "bus"):
            if now().date() > date.fromisoformat(CONF["odpt_end"]):
                print("ODPT 許諾期限を確認。期限切れデータを使わず削除してください")
                issues += 1
                continue
            try:
                print(k, "限定・範囲内", check_transport(p, k)["core_rows"], "件")
            except Exception as err:
                issues += 1
                print(k, "未取得" if not p.exists() else f"要確認 {type(err).__name__}")
            continue  # no ODPT data, signatures, paths or URLs in the public inventory
        item = {**SRC[k], "path": p.relative_to(out.parents[2]).as_posix()}
        report["files"][k] = item
        if not p.is_file():
            item["status"] = "missing"
        else:
            try:
                with p.open("rb") as f:
                    item.update(sha256=hashlib.file_digest(f, "sha256").hexdigest(),
                                bytes=p.stat().st_size,
                                modified_jst=datetime.fromtimestamp(p.stat().st_mtime, JST).isoformat())
                item.update(inspect_file(p, k))
                item["status"] = "review" if "warning" in item else "readable"
            except Exception as err:
                item.update(status="error", message=str(err))
        print(k, item["status"], item.get("message", item.get("warning", "")))
        issues += item["status"] != "readable"
    json_write(out / "inventory.json", report)
    print("台帳", out / "inventory.json", "未取得・要確認", issues)
    return 1 if issues else 0


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["init", "csv", "roads", "base", "check", "clip", "review"])
    parser.add_argument("--batch", type=date.fromisoformat, default=now().date())
    args = parser.parse_args()
    if not (PROJECT / "backend" / "collectors").is_dir() or not (PROJECT / "data").is_dir():
        parser.error("safe-root/backend/collectors/sagami3 に配置してください")
    private = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".local/share")) / "SafeRoot/odpt-2026"
    if private.resolve().is_relative_to(PROJECT.resolve()):
        parser.error("ODPTの保存先がプロジェクト内です")
    out, paths = layout(PROJECT, args.batch.isoformat(), private)
    setup(PROJECT, out, paths)
    if args.action == "init":
        for k, p in paths.items():
            print(k, p)
        print("作業先", out)
    elif args.action == "check":
        return audit(out, paths)
    elif args.action == "review":
        from review import preview
        return preview(paths, out, CONF, csv_details, inside)
    elif args.action == "clip":
        from clip import clip_all
        return clip_all(paths, out, CONF)
    elif args.action == "csv":
        errors = 0
        for k in SRC:
            if "url" in SRC[k]:
                try:
                    csv_download(k, paths[k])
                except Exception as exc:
                    print(k, type(exc).__name__, "手動取得先", SRC[k]["page"])
                    errors += 1
        return int(errors > 0)
    else:
        osm_job(args.action, paths[args.action], out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
