"""道路の平面上の重複長を集計する。OSMの有向辺は逆向きも含め全件保持。"""
import numpy as np
import pandas as pd
import geopandas as gpd
import shapely as sh

METRIC = 6677  # JGD2011 平面直角座標系 第IX系
KEY = ["u", "v", "key"]


def checked_zones(path, field, allowed):
    a = gpd.read_file(path, engine="pyogrio")
    if a.empty:
        return gpd.GeoDataFrame({"code": []}, geometry=[], crs=METRIC)
    if a.crs is None or field not in a:
        raise ValueError(f"{path.name}: CRS または {field} の欠落")
    code = pd.to_numeric(a[field], errors="coerce")
    if not code.isin(allowed).all():
        raise ValueError(f"{path.name}: 未対応のコードがあります")
    if not (a.is_valid & ~a.is_empty & a.geom_type.isin(["Polygon","MultiPolygon"])).all():
        raise ValueError(f"{path.name}: 面形状を再確認してください")
    a["code"] = code.astype(int)
    a = a[["code","geometry"]].to_crs(METRIC)
    if not a.is_valid.all():
        raise ValueError(f"{path.name}: 投影後に不正な形状があります")
    return a


def pieces(zones):
    """大きなポリゴンだけ分割。分割で重複し得る長さは後で統合する。"""
    for rank, geom in zip(zones.code, zones.geometry):
        if sh.get_num_coordinates(geom) < 800:
            yield rank, geom
            continue
        x0, y0, x1, y1 = geom.bounds
        xs, ys = np.meshgrid(np.arange(x0,x1,400.), np.arange(y0,y1,400.))
        cells = sh.box(xs.ravel(), ys.ravel(), xs.ravel()+400, ys.ravel()+400)
        for p in sh.intersection(geom, cells):
            if p.area > 0:
                yield rank, p


def covered_length(line, parts):
    """重なる線分を元の辺の起点からの距離に直して区間を併合する。"""
    if len(parts) == 1:
        return parts[0].length
    if line.geom_type != "LineString" or not line.is_simple or line.is_ring:
        raise ValueError("重複領域に非単純な辺があります。短い線分に分割してください")
    intervals = []
    stack = list(parts)
    while stack:
        p = stack.pop()
        if p.geom_type == "LineString" and p.length > 0:
            a = line.project(sh.get_point(p,0))
            b = line.project(sh.get_point(p,-1))
            intervals.append((min(a,b),max(a,b)))
        elif hasattr(p,"geoms"):
            stack.extend(p.geoms)
    end = total = 0.
    for a,b in sorted(intervals):
        total += max(0.,b-max(a,end))
        end = max(end,b)
    return total


def measure(lines, zones, tree=None):
    """各辺の重複長、正の重複長があるコードのビット集合、点接触を返す。"""
    n = len(lines)
    length = sh.length(lines)
    total = np.zeros(n)
    codes = np.zeros(n, dtype=np.int16)
    touched = np.zeros(n, dtype=bool)
    full = np.zeros(n, dtype=bool)
    if zones.empty:
        return total, codes, touched
    pairs = list(pieces(zones))
    if not pairs:
        raise ValueError("区域の分割に失敗しました")
    rank = np.asarray([v for v, _ in pairs], dtype=int)
    polys = np.asarray([g for _, g in pairs], dtype=object)
    if tree is None:
        tree = sh.STRtree(lines)
    sh.prepare(polys)
    p, e = tree.query(polys, predicate="intersects")
    covered = sh.covers(polys[p],lines[e])
    full[e[covered]] = True
    np.bitwise_or.at(codes, e[covered], 1 << (rank[p[covered]] - 1))
    # 境界を横切る場合は重なった線分のみを測る。点のみの接触は別フラグ。
    p, e = p[~covered], e[~covered]
    sections = sh.intersection(lines[e], polys[p])
    positive = sh.length(sections) > 0
    touched[e[~positive]] = True
    np.bitwise_or.at(codes, e[positive], 1 << (rank[p[positive]] - 1))
    partial = {}
    for idx, seg in zip(e[positive],sections[positive]):
        if not full[idx]:
            partial.setdefault(int(idx), []).append(seg)
    for idx, segs in partial.items():
        total[idx] = covered_length(lines[idx],segs)
    total[full] = length[full]
    if not np.isfinite(total).all() or (total > length + 1e-5).any():
        raise ValueError("区域重複長が道路長を超えています")
    return np.minimum(total, length), codes, touched & (codes == 0)


def read_edges(folder):
    a = gpd.read_file(folder/"walk.gpkg", layer="edges", engine="pyogrio")
    if a.crs is None or a.empty or a[KEY].isna().any().any() or a.duplicated(KEY).any():
        raise ValueError("walk.gpkg の CRS または (u,v,key) が不正です")
    if not (a.is_valid & ~a.is_empty & a.geom_type.isin(["LineString","MultiLineString"])).all():
        raise ValueError("不正な道路形状があります")
    cols = KEY+["osmid","highway","name","bridge","tunnel","layer","access","foot","length","geometry"]
    a = a[[k for k in cols if k in a.columns]].to_crs(METRIC)
    a["length_m"] = a.length
    if not (a.length_m > 0).all():
        raise ValueError("長さゼロの辺を検出しました")
    return a


def build(folder, out):
    roads = read_edges(folder)
    lines = roads.geometry.to_numpy()
    tree = sh.STRtree(lines)
    counts = {"directed_edges":len(roads)}
    for label, names, col, allowed in [
        ("flood", ["flood10","flood20"], "A31b_201", range(1,7)),
        ("slide", ["landslide"], "A33_002", range(1,5))
    ]:
        layers=[]
        for name in names:
            frame=checked_zones(folder/(name+".geojson"),col,allowed)
            counts[name+"_rows"]=len(frame)
            if frame.empty:
                print(f"注意: {name} が0件。情報の有無を別途確認してください。")
            else:
                layers.append(frame)
        if not layers:
            raise ValueError(f"{label} は全レイヤーが空です。処理を停止しました。")
        print(f"{label} を道路に重ねています", flush=True)
        merged=pd.concat(layers,ignore_index=True)
        dist, codes, touch=measure(lines,merged,tree)
        roads[label+"_m"]=dist
        roads[label+"_point_only"]=touch
        roads[label+"_codes"]=[",".join(str(v) for v in allowed if m & (1<<(v-1))) for m in codes]
        if label=="flood":
            roads["flood_max_rank"]=pd.array([int(m).bit_length() or None for m in codes],dtype="Int16")
        else:
            roads["slide_warning"]=(codes & 1)!=0
            roads["slide_special"]=(codes & 2)!=0
            roads["slide_pending"]=(codes & 12)!=0
        counts[label+"_positive_edges"]=int((dist>0).sum())
        counts[label+"_point_only"]=int(touch.sum())
    def tagged(key):
        if key not in roads:
            return np.ones(len(roads),dtype=bool)
        return ~roads[key].fillna("").str.lower().isin(["","no","false","0","none","nan"])
    roads["structure_review"]=tagged("bridge")|tagged("tunnel")|tagged("layer")
    roads["overlap_review"]=roads.structure_review & ((roads.flood_m>0)|(roads.slide_m>0))
    counts["structure_review_edges"]=int(roads.structure_review.sum())
    counts["structure_overlap_edges"]=int(roads.overlap_review.sum())
    roads.to_file(out/"edge_hazards.gpkg",layer="edges",driver="GPKG",index=False,engine="pyogrio")
    return roads, counts
