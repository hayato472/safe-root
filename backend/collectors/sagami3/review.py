"""国土地理院2表の位置・件数の一次確認専用。ルート候補の確定には使わない。"""
import csv
import io
import json
from collections import Counter


def preview(paths, out, config, details, inside):
    counts = {}
    for key, role in [("gsi_emergency","emergency"), ("gsi_shelter","shelter")]:
        content = paths[key].read_bytes()
        fmt = details(content, key)
        records = csv.DictReader(io.StringIO(content.decode(fmt["encoding"]), newline=""))
        if not {"経度","緯度","施設・場所名","住所"}.issubset(records.fieldnames or []):
            raise ValueError("国土地理院の県別CSVの列名を確認してください")
        rows = []
        stats = Counter()
        seen = set()
        for n, r in enumerate(records, 2):
            addr = r["住所"] or ""
            code = next((k for k, city in config["cities"].items() if city in addr), None)
            try:
                pt = [float(r["経度"]), float(r["緯度"])]
                if not inside(*pt, (120,20,155,50)):
                    raise ValueError
            except (TypeError, ValueError):
                if code:
                    stats[code + "_bad_xy"] += 1
                continue
            if not inside(*pt, config["outer"]):
                continue
            if not code:
                stats["outside_target_cities_or_address_unknown"] += 1
                continue
            group = "core" if inside(*pt,config["core"]) else "margin"
            stats[code + "_" + group] += 1
            common = r.get("共通ID") or ""
            if common and common in seen:
                stats["repeated_ids"] += 1
            seen.add(common)
            props = {**r, "source_row": n, "municipality_from_address": code,
                     "role": role, "zone": group, "review_required": True}
            if role == "emergency":
                for label in ("洪水","崖崩れ、土石流及び地滑り","地震"):
                    if label not in r:
                        stats["column_not_found_" + label] += 1
                    elif (r[label] or "").strip() == "1":
                        stats[code + "_" + group + "_" + label] += 1
            rows.append(dict(type="Feature", properties=props,
                             geometry=dict(type="Point",coordinates=pt)))
        counts[key] = {**stats, "total_rows":len(rows)}
        (out / (key+"_review.geojson")).write_text(json.dumps(
            dict(type="FeatureCollection",features=rows),ensure_ascii=False),encoding="utf-8")
        print(key, counts[key])
    (out / "gsi_counts.json").write_text(json.dumps(counts,ensure_ascii=False,indent=2), encoding="utf-8")
    if any(not v.get(code+"_core", 0) and not v.get(code+"_margin", 0)
           for v in counts.values() for code in config["cities"]):
        print("一方の市の件数が0です。住所・座標・収録状況を確認してください")
        return 1
    return 0
