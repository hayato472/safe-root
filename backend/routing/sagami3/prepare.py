"""Safe Root / sagami3: Stage 2 から検証用の有向グラフを構築する。"""
from pathlib import Path
import hashlib
import json

import geopandas as gpd
import numpy as np
import pandas as pd
import shapely as sh
from pyproj import Transformer

CRS=6677
TO_M=Transformer.from_crs(4326,CRS,always_xy=True)
STATIONS={"OH34":("本厚木","281366192"),"OH33":("厚木","3893393985"),"OH32":("海老名","6131491522")}
ALLOW={"","yes","permissive","designated","official","public"}


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def check_inputs(root,batch):
    folder=root/"data/processed/sagami3"/batch
    sub=folder/"stage2"
    base=root/"data/raw/basemap"/batch/"features.geojson"
    summary=read(sub/"summary.json")
    if summary["batch"]!=batch or summary["metric_crs"]!="EPSG:6677":
        raise ValueError("バッチまたは座標系が異なります")
    for path in (sub/"edge_hazards.gpkg",sub/"emergency_sites.geojson",
                 *(root/k for k in summary["source_sha256"])):
        if not path.resolve().is_relative_to(root.resolve()):
            raise ValueError("入力台帳にプロジェクト外のパスがあります")
        if path.parent==sub:
            expected=summary["outputs_sha256"][path.name]
        else:
            expected=summary["source_sha256"][path.relative_to(root).as_posix()]
        with path.open("rb") as f:
            actual=hashlib.file_digest(f,"sha256").hexdigest()
        if actual!=expected:
            raise ValueError(f"{path.name} が前回と違います。Stage 2 の build を再実行してください")
    return folder,sub,base,summary


def permitted(frame):
    def tags(k):
        return frame[k].fillna("").astype(str).str.lower().str.strip()
    a=tags("access")
    f=tags("foot")
    return f.isin(ALLOW) & (a.isin(ALLOW) | f.isin({"yes","designated","official","public"}))


def extract_graph(folder,sub,summary):
    nodes=gpd.read_file(folder/"walk.gpkg",layer="nodes",engine="pyogrio").to_crs(CRS)
    e=gpd.read_file(sub/"edge_hazards.gpkg",layer="edges",engine="pyogrio")
    if e.crs.to_epsg()!=CRS or len(e)!=summary["roads"]["directed_edges"]:
        raise ValueError("Stage 2 道路の座標系または件数が一致しません")
    if e.duplicated(["u","v","key"]).any() or nodes.osmid.duplicated().any():
        raise ValueError("有向辺キーまたはノードIDの重複")
    m=e[["length_m","flood_m","slide_m"]].to_numpy()
    if not np.isfinite(m).all() or (m[:,0]<=0).any() or (m[:,1:]<0).any() or (m[:,1:]>m[:,0:1]+1e-5).any():
        raise ValueError("道路長・災害区域の重複長を確認")
    if not e.loc[e.flood_m>0,"flood_max_rank"].isin(range(1,7)).all():
        raise ValueError("浸水深ランクを確認")
    # 閉鎖中や実際の徒歩通行を判定するものではない。通行条件が不明瞭なゲート等は除外。
    ok_node=permitted(nodes)&nodes.barrier.fillna("").isin(["","bollard","cycle_barrier","kerb","entrance"])
    allowed_nodes=nodes.loc[ok_node,"osmid"]
    ok=permitted(e)&e.u.isin(allowed_nodes)&e.v.isin(allowed_nodes)
    # 両市の対象範囲内であることを辺の全形状で判定
    city=gpd.read_file(folder/"boundary.geojson").to_crs(CRS).geometry.union_all()
    sh.prepare(city)
    local=sh.covers(city,e.geometry.to_numpy())
    report={"source_edges":len(e),"excluded_access_or_barrier":int((~ok).sum()),
            "excluded_boundary_after_access":int((ok&~local).sum())}
    e=e.loc[ok&local].sort_values(["u","v","key"]).reset_index(drop=True)
    if not len(e):
        raise ValueError("探索できる辺がありません")
    if not (e.geom_type.eq("LineString") & (sh.get_num_points(e.geometry.to_numpy())==2)).all():
        raise ValueError("この版は未簡略化の2点直線辺専用です。roads を simplify=False で取得してください")
    ids=np.unique(e[["u","v"]].to_numpy())
    nodes=nodes.set_index("osmid").loc[ids]
    xy=nodes.geometry.to_numpy()
    u=np.searchsorted(ids,e.u.to_numpy())
    v=np.searchsorted(ids,e.v.to_numpy())
    if (sh.distance(xy[u],sh.get_point(e.geometry.to_numpy(),0))>0.1).any() or (
          sh.distance(xy[v],sh.get_point(e.geometry.to_numpy(),-1))>0.1).any():
        raise ValueError("道路端とノードが一致しません。元のバッチを確認")
    rank=e.flood_max_rank.fillna(0).astype(int)
    flags=(e.structure_review.astype(int)+2*e.slide_special.astype(int)+4*(e.highway=="steps").astype(int)
           +8*e.flood_point_only.astype(int)+16*e.slide_point_only.astype(int))
    if (ids>=2**53).any():
        raise ValueError("JavaScriptの安全な整数範囲外です")
    ll=nodes.to_crs(4326).geometry
    def mm(series):
        return np.where(series>0,np.maximum(1,np.rint(series*1000)),0).astype(np.int64)
    rows=np.column_stack((u,v,e.key,mm(e.length_m),mm(e.flood_m),mm(e.slide_m),rank,flags)).astype(np.int64)
    graph={"nodes":ids.tolist(),"xy":np.rint(np.column_stack((ll.x,ll.y))*1e7).astype(np.int64).tolist(),
           "edges":rows.tolist()}
    report.update(nodes=len(ids),usable_directed_edges=len(rows))
    return graph,xy,report


def station_points(base):
    features=read(base)["features"]
    result=[]
    for code,(name,osm_id) in STATIONS.items():
        matches=[f for f in features if f["properties"].get("railway")=="station" and
                 str(f["properties"].get("osm_id"))==osm_id and f["geometry"]["type"]=="Point" and
                 f["properties"].get("name")==name]
        if len(matches)!=1:
            raise ValueError(f"{name}: OSM駅IDが変更された可能性があります。事業者を確認してください")
        result.append(dict(id=code,name=name+"駅",kind="station",point=matches[0]["geometry"]["coordinates"],
                           osm_id=osm_id))
    return result


def eligible(props,scenario):
    return (props.get("role")=="emergency" and props.get("review_required") is False
            and all(props.get(prefix+scenario) is True for prefix in ("","city_","pref_"))
            and not any(props.get(k) for k in ("notes","restriction","eligible_group","review_reasons")))


def attach(points,graph,xy,manual):
    tree=sh.STRtree(xy)
    ids={x:i for i,x in enumerate(graph["nodes"])}
    known={s["id"] for s in points}
    if set(manual)-known:
        raise ValueError("connections.json に未知のIDがあります: "+str(set(manual)-known))
    for item in points:
        p=sh.Point(*TO_M.transform(*item["point"]))
        hits=tree.query(p,predicate="dwithin",distance=150.)
        sorted_hits=sorted((float(p.distance(xy[i])),int(i)) for i in hits)
        item["nearby"]=[{"osm_node":graph["nodes"][i],"gap_m":round(dist,1)} for dist,i in sorted_hits[:8]]
        edit=manual.get(item["id"])
        item["checked"]=False
        item["node"]=None
        item["gap_m"]=None
        if edit is not None:
            if edit.get("disabled") is True:
                item["status"]="manual_hold"
                continue
            if not str(edit.get("evidence") or "").strip() or not isinstance(edit.get("osm_node"),int):
                raise ValueError(f"{item['id']} の接続根拠と整数の osm_node が必要です")
            i=ids.get(edit["osm_node"])
            if i is None or p.distance(xy[i])>150:
                raise ValueError(f"{item['id']} のノードが範囲外か候補点から150m超です")
            item.update(node=i,gap_m=round(float(p.distance(xy[i])),1),checked=True,status="manual")
        elif sorted_hits and sorted_hits[0][0]<=50:
            dist,i=sorted_hits[0]
            item.update(node=i,gap_m=round(dist,1),status="provisional")
        else:
            item["status"]="no_node_in_50m"


def build(root,batch,manual):
    folder,sub,base,summary=check_inputs(root,batch)
    graph,xy,report=extract_graph(folder,sub,summary)
    starts=station_points(base)
    sites=[]
    held=[]
    for f in read(sub/"emergency_sites.geojson")["features"]:
        q=f["properties"]
        events=[h for h in ("flood","slide") if eligible(q,h)]
        s=dict(id=q["id"],name=q["name"],kind="site",point=f["geometry"]["coordinates"],
               events=events,zone=q["zone"],city=q["municipality_code"])
        if events:
            sites.append(s)
        else:
            held.append(dict(id=s["id"],name=s["name"],reason=q["review_reasons"] or "対象災害の一致なし"))
    attach(starts+sites,graph,xy,manual)
    report["emergency_rows"]=len(sites)+len(held)
    report["eligible_before_snap"]=len(sites)
    report["candidate_nodes"]={h:sum(h in z["events"] and z["node"] is not None for z in sites)
                               for h in ("flood","slide")}
    report["area"]=summary["outer"]
    report["batch"]=batch
    report["checked_points"]=sum(s["checked"] for s in starts+sites)
    graph.update(schema=1,batch=batch,outer=summary["outer"],core=summary["core"],
                 stations=starts,sites=sites,review_only=True)
    return graph,report,held,base
