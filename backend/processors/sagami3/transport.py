"""ODPT原本は読み取り専用。集計と注意点のみコンソールへ出す。"""
import json
from datetime import datetime, date, timezone, timedelta
import shapely as sh
import geopandas as gpd
from hazards import METRIC


def describe(folder, cfg, boundaries, roads=None):
    today = datetime.now(timezone(timedelta(hours=9))).date()
    if today >= date.fromisoformat(cfg["odpt_end"]):
        print("ODPTの設定期限に達しました。読込を停止。利用許諾と削除条件を確認してください")
        return False
    core=sh.box(*cfg["core"])
    area=boundaries.to_crs(4326).geometry.union_all()
    ok=True
    for k,expected,operator in [("rail","odpt:Station","odpt.Operator:Odakyu"),
                                ("bus","odpt:BusstopPole","odpt.Operator:Kanachu")]:
        path=folder/cfg["sources"][k]["path"].split("/")[-1]
        if not path.is_file():
            print(f"{k} 未配置。{path} を確認")
            ok=False
            continue
        try:
            arr=json.loads(path.read_text(encoding="utf-8-sig"))
            if not isinstance(arr,list) or not all(isinstance(o,dict) for o in arr):
                raise ValueError()
        except (OSError, ValueError):
            print(k, "UTF-8のJSON配列を確認")
            ok=False
            continue
        seen=set()
        points=[]
        found=set()
        skipped=duplicate=missing_xy=0
        for row in arr:
            ops=row.get("odpt:operator")
            if not isinstance(ops,list):
                ops=[ops]
            if row.get("@type")!=expected or operator not in ops:
                skipped+=1
                continue
            if row.get("geo:long") is None or row.get("geo:lat") is None:
                missing_xy+=1
                continue
            try:
                x,y=float(row["geo:long"]),float(row["geo:lat"])
                if not (120<x<155 and 20<y<50):
                    raise ValueError()
            except (KeyError,ValueError,TypeError):
                skipped+=1
                continue
            point=sh.Point(x,y)
            if not (core.covers(point) and area.covers(point)):
                continue
            record_id=row.get("owl:sameAs") or row.get("@id")
            if not isinstance(record_id,str) or not record_id:
                skipped+=1
                continue
            if record_id in seen:
                duplicate+=1
                continue
            if k=="rail":
                st=row.get("odpt:stationTitle")
                name=(st.get("ja") if isinstance(st,dict) else None) or row.get("dc:title")
                name=str(name).strip().removesuffix("駅")
                if name not in cfg["stations"]:
                    continue
                found.add(name)
            seen.add(record_id)
            points.append(point)
        if k=="rail" and (found!=set(cfg["stations"]) or len(points)!=len(cfg["stations"])):
            print("3駅を一意に確認できません。事業者、路線、駅名、位置を点検")
            ok=False
        if not points or skipped or duplicate or missing_xy:
            ok=False
        if missing_xy:
            print(f"{k} 緯度・経度の欠損 {missing_xy}/{len(arr)}件。位置不明の行は対象範囲の判定から除外")
        if missing_xy and missing_xy==len(arr):
            print(k, "全件座標なし。範囲内の件数は不明です。施設・道路の検証を続行します")
            continue
        print(f"{k} 対象ID {len(points)}件 / 全ファイルの形式・事業者等の除外 {skipped}件 / 対象ID重複 {duplicate}件")
        if points and roads is not None:
            pts=gpd.GeoSeries(points,crs=4326).to_crs(METRIC).to_numpy()
            lines=roads.geometry.to_numpy()
            dist=sh.distance(pts,lines[sh.STRtree(lines).nearest(pts)])
            print(f"{k} 徒歩道路との直線距離が50mを超える代表点 {int((dist>50).sum())}件")
    return ok
