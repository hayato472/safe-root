"""STEP 8 専用。接続点の内外と、想定区域から一度だけ出る有向辺を判定する。"""
from itertools import islice
from zipfile import ZipFile

import geopandas as gp
import numpy as np
import shapely as sh
from pyproj import Transformer

METRIC=Transformer.from_crs(4326,6677,always_xy=True)


def require(ok,message):
    if not ok:
        raise ValueError(message)


def raw_control(path,extent):
    # 照合済みの配布ZIPのみに限定。1行1地物。全行を検査して切り出しデータと独立に数える。
    outer=next(f["geometry"] for f in extent["features"] if f["properties"]["area"]=="outer")
    area=sh.transform(sh.geometry.shape(outer),Transformer.from_crs(4326,6668,always_xy=True).transform,interleaved=False)
    total=count=0
    with ZipFile(path) as archive,archive.open("20_想定最大規模/A31b-20-25_20_5339.geojson") as fd:
        head=b"".join(next(fd) for _ in range(6))
        require(b"EPSG::6668" in head and head.rstrip().endswith(b'"features": ['),"原本の座標系または構成が異なります")
        sh.prepare(area)
        while batch:=list(islice(fd,2048)):
            data=[x.strip().rstrip(b",") for x in batch if x.strip() not in (b"",b"]",b"}",b"]}")]
            if not data:
                continue
            geom=sh.from_geojson(data)
            require(not sh.is_missing(geom).any() and not sh.is_empty(geom).any(),"原本に空の形状があります")
            total+=len(geom)
            count+=int(sh.intersects(area,geom).sum())
    require(total==266839 and count==0,"flood20の切り出し件数が変わりました")
    return dict(checked=True,source_features=total,outer_intersections=count)


def project(coords):
    a=np.array(coords)
    return np.column_stack(METRIC.transform(a[:,0],a[:,1]))


def load_polygons(base,name,expected):
    layer=gp.read_file(base/(name+".geojson"),engine="pyogrio").to_crs(6677)
    require(len(layer)==expected and layer.is_valid.all() and not layer.is_empty.any(),"区域の形状または件数が不一致 "+name)
    region=sh.union_all(layer.geometry.values)
    require(sh.is_valid(region) and not sh.is_empty(region),"区域の統合に失敗")
    sh.prepare(region)
    return layer,region


def point_status(region,point):
    if sh.contains(region,point):
        return "inside"
    return "boundary" if sh.intersects(region,point) else "outside"


def exits(geom,lines,edges,inside):
    # 区域の外周と穴の輪郭を短い線分にし、交点がちょうど1点のときだけ退出辺にする。
    # 端点だけで判定すると、途中で区域に入り直す道路を誤って通す。
    rings=sh.get_rings(sh.get_parts(geom))
    p,ri=sh.get_coordinates(rings,return_index=True)
    ix=np.flatnonzero(ri[:-1]==ri[1:])
    border=sh.linestrings(np.stack([p[ix],p[ix+1]],axis=1))
    tree=sh.STRtree(border)
    a,b=edges[:,0],edges[:,1]
    candidates=np.flatnonzero(inside[a]&~inside[b]&(edges[:,4]>0)&(edges[:,4]<edges[:,3]))
    i,j=tree.query(lines[candidates],predicate="intersects")
    hit=sh.intersection(lines[candidates[i]],border[j])
    single=np.bincount(i,minlength=len(candidates))==1
    ok=single[i] & (sh.get_type_id(hit)==0)
    pick=candidates[i[ok]]
    start=sh.get_point(lines[pick],0)
    require(np.all(np.abs(sh.distance(start,hit[ok])*1000-edges[pick,4])<=1.1),"退出辺とSTEP 7の重複長が一致しません")
    return sorted(pick.tolist()),int(len(candidates)-len(pick))


def prepare(base,g,sites):
    e=np.asarray(g["edges"],dtype=np.int64)
    xy=project(np.asarray(g["xy"])/1e7)
    nodes=sh.points(xy)
    lines=sh.linestrings(xy[e[:,:2]])
    official={f["properties"]["id"]:f for f in sites["features"]}
    records={}
    for s in g["sites"]:
        ref=official[s["id"]]
        props=ref["properties"]
        require(s["checked"] is True and props["role"]=="emergency" and props["review_required"] is False
                and props["opening_status"]=="unknown" and props["name"]==s["name"],"施設情報を照合できません")
        require(all(props[pre+k] is True for k in s["events"] for pre in ("","city_","pref_")),"対象災害が不一致")
        records[s["id"]]=(s["node"],ref["geometry"]["coordinates"])
    for o in g["trial_origins"]:
        records[o["id"]]=(o["node"],o["point"])
    data={"points":{k:{} for k in records}}
    for event,name,n,col,mask in [("flood","flood10",4685,4,8),("slide","landslide",390,5,16)]:
        layer,region=load_polygons(base,name,n)
        inside=sh.contains(region,nodes)
        on=sh.intersects(region,nodes)
        touch=sh.intersects(region,lines)
        old=(e[:,col]>0)|((e[:,7]&mask)>0)
        # 検査した版で1辺でも差異があれば出力しない。未収録分は別の制約として扱う。
        require(np.array_equal(touch,old),f"{event} の区域接触がSTEP 7と相違 {np.sum(touch!=old)}本")
        for key,(node,point) in records.items():
            orig=sh.Point(*METRIC.transform(*point))
            data["points"][key][event]={"road":point_status(region,nodes[node]),"reference":point_status(region,orig)}
        if event=="flood":
            require(not (on&~inside).any(),"境界点があるため要確認")
            full=(e[:,4]==e[:,3])
            valid=np.flatnonzero(full)
            keep=valid[sh.contains_properly(region,lines[valid])]
            out,rejected=exits(region,lines,e,inside)
            data.update(inside=np.flatnonzero(inside).tolist(),interior_edges=keep.tolist(),exit_edges=out,
                        ambiguous_exits=rejected)
        data[event+"_contacts"]=int(touch.sum())
    return data
