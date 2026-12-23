"""Safe Root STEP 6.5 | 乗降点と海老名駅の接続検査。適用・経路公開は行わない。"""
import argparse
import csv
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import shapely as sh
from pyproj import Transformer

HERE = Path(__file__).resolve().parent
BATCH = "2026-12-20"
EDITION = "2026-12-21"
VERSION = "481a9db53b7f6e87b3a4cb7808a87ef0a485d71d9900daa60b6776cc3d0a0330"
RADIUS = 30
LOCAL = 250
# この版の照合用。入力やエンジンの変更を黙って採用しない。
LOCK = {
    "html": "e1926e6c76d118b8b9f823487c0b63e22e5d944961b962a9026a5d100dd75c25",
    "summary": "8b4898c5f0eb18a92605951a4c0f7d6db230140b7c1b088b8de797e52a8b52de",
    "audit": "6442a7f1cb333282343cfe582172dc3e0faffdc41c6408fb3a093fbdf1662907",
    "graph": "e442f1c7c041bd56e1fc0e92b6faf7fd48bd31cc94e859b6d53c973b2021f89a",
    "roads": "7b837a69cd7fb26ac037b791a8091b191a9c3108ca59499c2da4f71a4f0139f8",
    "base": "646ed30a2d2be3c192983a2b3df8b5ad29bc508064da673016ca4909260d8d6e",
    "policy": "a413ac5fcc9420a6f49abb0cc086473990059baccf336636aad33a5c9e40c16f",
    "engine": "402f8871db864681152f5d662837b6d5e61e47c2ecc9048513f83630b03e2a7a",
    "compare": "0a4e6b63567894529c73b57c83abc340db90bdde8f70f514fbc645fc5206ae9c"
}
LABEL = {"segment": "近くに歩行区間あり", "other": "ほかの道路点のみ", "far": "道路点なし",
         "single": "道路点候補1件", "multi": "道路点候補複数"}
METRIC = Transformer.from_crs(4326, 6677, always_xy=True)
LL = Transformer.from_crs(6677, 4326, always_xy=True)


def require(ok, message):
    if not ok:
        raise ValueError(message)


def load(path):
    return json.loads(path.read_text("utf-8-sig"))


def dump(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2), encoding="utf-8")


def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def project(arr):
    a = np.asarray(arr)
    return np.column_stack(METRIC.transform(a[:, 0], a[:, 1]))


def latlon(p):
    x, y = LL.transform(*p)
    return [round(x, 8), round(y, 8)]  # GeoJSON順


def pair(a, b):
    return (min(a, b), max(a, b))


def inputs(root, base):
    s6 = base/"stage6_v2"/EDITION
    raw = root/"data"/"raw"
    back = root/"backend"
    paths = dict(html=s6/"origins.html", summary=s6/"summary.json", audit=s6/"audit.json",
                 graph=base/"station_exits"/EDITION/"graph.exits.json",
                 roads=raw/"roads"/BATCH/"_overpass"/"4f0cfcbb5830fa04264ba96c7e3d13165884aff7.json",
                 base=raw/"basemap"/BATCH/"features.geojson", policy=back/"stage6_v2"/"policy.js",
                 engine=back/"routing"/"sagami3"/"engine.js", compare=back/"stage5"/"compare.cjs")
    for k, file in paths.items():
        require(digest(file) == LOCK[k], f"検証した版と異なります。再照合が必要です。{file}")
    summary, audit = load(paths["summary"]), load(paths["audit"])
    require(summary["version"] == audit["version"] == VERSION and summary["review_only"] is True and
            summary["batch"] == BATCH and summary["edition"] == EDITION and
            summary["opening_status"] == "unknown" and summary["odpt_joined"] is False, "集計の版・用途が異なります")
    html = paths["html"].read_text("utf-8")
    token = 'type="application/json" id="data">'
    require(html.count(token) == 1, "STEP 6 v2 の埋込形式が異なります")
    g = json.loads(html.split(token)[1].split("</script>")[0])
    old = load(paths["graph"])
    require(all(g[k] == old[k] for k in ["nodes","xy","edges"]) and g["review_only"] is True, "道路版が異なります")
    ids = set(summary["accepted_ids"])
    require(len(ids) == len(g["sites"]) == len(audit["records"]) == 13 and
            {s["id"] for s in g["sites"] if s["checked"] is True} == ids ==
            {s["id"] for s in audit["records"] if s["status"] == "confirmed"}, "施設が一致しません")
    for s in g["sites"]:
        a = next(a for a in audit["records"] if a["id"] == s["id"])
        require(s["events"] == a["events"] and g["nodes"][s["node"]] == a["osm_node"], "施設接続点が一致しません")
    exits = [s for s in old["stations"] if s["parent"] == "OH32"]
    require({s["id"] for s in exits} == {"OH32-C","OH32-E","OH32-W"} and len(exits) == 3, "海老名駅起点が不一致")
    return paths, g, exits


def road_data(paths, g):
    raw = load(paths["roads"])["elements"]
    idx = {n:i for i,n in enumerate(g["nodes"])}
    nodes = {n["id"]:n for n in raw if n["type"] == "node"}
    avoid = set()
    for n in nodes.values():
        t = n.get("tags", {})
        if t.get("barrier") or t.get("railway") or t.get("amenity") == "ticket_validator" or restricted(t):
            avoid.add(idx.get(n["id"]))
    tags = defaultdict(list)
    roads = []
    for w in raw:
        if w["type"] != "way":
            continue
        t = w.get("tags", {})
        h = t.get("highway","")
        for a,b in zip(w["nodes"],w["nodes"][1:]):
            if a in idx and b in idx:
                tags[pair(idx[a],idx[b])].append(t)
        if h and h not in {"footway","pedestrian","steps","path","bridleway","cycleway"}:
            roads.append(sh.LineString([(nodes[v]["lon"],nodes[v]["lat"]) for v in w["nodes"]]))
    geom = roads.copy()
    kinds = ["車道等"]*len(geom)
    for f in load(paths["base"])["features"]:
        p = f["properties"]
        if p["railway"] == "rail":
            k = "線路"
        elif p["natural"] == "water" or p["waterway"]:
            k = "水域等"
        else:
            continue
        x = sh.geometry.shape(f["geometry"])
        if x.geom_type == "Point":
            continue
        require(x.is_valid and not x.is_empty, "鉄道・水域の形状を確認してください")
        geom.append(x)
        kinds.append(k)
    obstacles = sh.transform(np.asarray(geom), METRIC.transform, interleaved=False)
    return tags, avoid, obstacles, kinds


def restricted(t):
    return t.get("access") in {"no","private","customers","destination","permit"} or t.get("foot") in {"private","no"} or t.get("indoor") == "yes" or t.get("area") == "yes"


def walk_pairs(g):
    denied = {(int(n),g["edges"][i][1]) for n,ids in g["rules"].items() for i in ids}
    valid = set(g["walk"])
    return sorted({pair(a,b) for a,b,*_ in g["edges"] if a != b and a in valid and (a,b) not in denied})


def local_edges(g, exits, xy, tags, avoid, obstacles, kinds):
    # 観察範囲は改札前から250m。両端とも範囲内で、起点とつながる歩行用の橋だけを仮に残す。
    center = next(x["node"] for x in exits if x["id"] == "OH32-C")
    close = set(np.flatnonzero(np.linalg.norm(xy-xy[center], axis=1) <= LOCAL))
    water = sh.STRtree([x for x,k in zip(obstacles,kinds) if k=="水域等"])
    groups = defaultdict(list)
    for i, (a,b,*_) in enumerate(g["edges"]):
        if a!=b and a in close and b in close:
            groups[pair(a,b)].append(i)
    adj = defaultdict(set)
    for (a,b),ids in groups.items():
        t = tags.get((a,b))
        if not t or a in avoid or b in avoid or not all(g["edges"][i][7]&1 for i in ids):
            continue
        if not all(k.get("highway") in ("footway","pedestrian","steps") and k.get("bridge")=="yes" and
                   k.get("tunnel","no")=="no" and not restricted(k) and k.get("footway")!="crossing" for k in t):
            continue
        if len(water.query(sh.LineString([xy[a],xy[b]]), predicate="intersects")):
            continue
        adj[a].add(b)
        adj[b].add(a)
    todo = [s["node"] for s in exits]
    seen = set(todo)
    while todo:
        a = todo.pop()
        for b in adj[a]-seen:
            seen.add(b)
            todo.append(b)
    allowed = sorted(i for a in seen for b in adj[a] if a<b for i in groups[a,b])
    return allowed, center


def entry_test(g, tags, center, local, paths):
    raw = load(paths["roads"])["elements"]
    hit = [n for n in raw if n["type"]=="node" and n["id"]==g["nodes"][center]]
    require(len(hit)==1 and hit[0]["id"]==4917317759 and hit[0].get("tags")=={
        "entrance":"yes","railway":"train_station_entrance"}, "駅入口のタグが変わりました")
    entry = [i for i,e in enumerate(g["edges"]) if e[0]==center]
    require(len(entry)==1 and entry[0] not in local, "駅入口の接続が変わりました")
    v = g["edges"][entry[0]][1]
    require(g["nodes"][v]==9924518151 and tags[pair(center,v)]==[
        {"bridge":"yes","highway":"footway","layer":"2"}], "駅入口の区間が変わりました")
    return entry


def engine_check(root, g, exits, local, entry):
    with tempfile.TemporaryDirectory(prefix="safe-root65-") as td:
        p = Path(td)
        (p/"in.json").write_text(json.dumps(dict(g=g,exits=exits,local=local,entry=entry),separators=(",",":")),encoding="utf-8")
        subprocess.run(["node",str(HERE/"check.cjs"),str(root),str(p/"in.json"),str(p/"result.json")],check=True)
        return load(p/"result.json")


def classify(n, section_m, node_m):
    if n:
        return "multi" if n>1 else "single"
    if section_m<=RADIUS:
        return "segment"
    return "other" if node_m<=RADIUS else "far"


def touches(index, kinds, a, b):
    line = sh.Point(a) if np.array_equal(a,b) else sh.LineString([a,b])
    return sorted({kinds[i] for i in index.query(line, predicate="intersects")})


def inspect_stops(g, xy, segments, obstacles, kinds, result):
    points = project([s["point"] for s in g["stops"]])
    pts = sh.points(points)
    all_nodes = sh.points(xy)
    node_m = sh.distance(pts,all_nodes[sh.STRtree(all_nodes).nearest(pts)])
    walks = sh.points(xy[g["walk"]])
    walk_m = sh.distance(pts,walks[sh.STRtree(walks).nearest(pts)])
    lines = sh.linestrings(xy[np.asarray(segments)])
    index = sh.STRtree(lines)
    barriers = sh.STRtree(obstacles)
    share = Counter(c["n"] for row in result["nearby"] for c in row)
    rows = []
    for i,stop in enumerate(g["stops"]):
        near = result["nearby"][i]
        p = pts[i]
        # 同距離の並びは一定にする。表示用の先頭以外も保存する。
        choices = sorted(index.query_nearest(p, all_matches=True).tolist())
        sm = float(p.distance(lines[choices[0]]))
        group = classify(len(near), sm, node_m[i])
        cand = []
        for item in near:
            n = item["n"]
            count = result["reach"][str(n)]
            cross = touches(barriers,kinds,points[i],xy[n])
            cand.append(dict(node=n, osm_node=g["nodes"][n], point=latlon(xy[n]),
                             distance_m=round(item["d"],3), label=g["labels"][str(n)],
                             shared_with=share[n]-1, contact=cross, reachable=count))
        projections = []
        if group=="segment":
            for z in choices:
                ln=lines[z]
                a,b=segments[z]
                foot=np.asarray(ln.interpolate(ln.project(p)).coords[0])
                projections.append(dict(nodes=[g["nodes"][a],g["nodes"][b]],
                    ends=[latlon(xy[a]),latlon(xy[b])], point=latlon(foot),
                    contact=touches(barriers,kinds,points[i],foot)))
        checked = [c for c in cand if min(c["reachable"].values())>0]
        clear = [c for c in checked if not c["contact"]]
        reason = group if not cand else "disconnected" if not checked else "contact" if not clear else "manual"
        rows.append(dict(**stop,group=group,reason=reason,nearest_node_m=round(float(node_m[i]),3),
                         nearest_walk_m=round(float(walk_m[i]),3),nearest_segment_m=round(sm,3),
                         candidates=cand,projections=projections,connected_count=len(checked),inspect_count=len(clear),
                         automatic_connection=False))
    return rows


def deck_report(g, exits, local, entry, result, tags):
    starts=[]
    for s in exits:
        outgoing=[]
        for i,(a,b,*_) in enumerate(g["edges"]):
            if a == s["node"] and a!=b:
                outgoing.append(dict(edge=i, to_osm=g["nodes"][b], point=[v/1e7 for v in g["xy"][b]],
                                     tags=tags[pair(a,b)],structure=bool(g["edges"][i][7]&1),
                                     local=i in local,entry_test=i in entry))
        starts.append(dict(id=s["id"],name=s["name"],point=s["point"],osm_node=s["osm_node"],
                           outgoing=outgoing,cases=[x for x in result["cases"] if x["id"]==s["id"]]))
    return dict(review_only=True,radius_m=LOCAL,center="OH32-C",local_directed_edges=local,
                entry_test=entry,origins=starts,opening_status="unknown")


def stats(rows, result, deck):
    groups=Counter(x["group"] for x in rows)
    reasons=Counter(x["reason"] for x in rows)
    require(dict(groups)==dict(segment=15,other=64,far=11,single=12,multi=172), "候補分類が変化しました")
    require(len(result["reach"])==838 and len(result["cases"])==6, "経路検査の件数不一致")
    require(all(c["omit_all"]["outgoing"]==0 and c["omit_all"]["reachable"]==0 for c in result["cases"]), "構造物除外時の結果が不一致")
    require([x["id"] for x in rows if x["reason"]=="disconnected"] == ["node/5442957304"], "孤立地点が変化しました")
    require(all(x["automatic_connection"] is False for x in rows), "未確認の接続を検出")
    return dict(batch=BATCH,edition=EDITION,version=VERSION,review_only=True,opening_status="unknown",
        odpt_joined=False,sites=13,events={"flood":12,"slide":12},platforms=len(rows),
        groups=dict(sorted(groups.items())),reasons=dict(sorted(reasons.items())),
        candidate_pairs=sum(len(x["candidates"]) for x in rows),distinct_nodes=len(result["reach"]),
        nodes_without_route=sum(max(y.values())==0 for y in result["reach"].values()),
        platforms_with_graph_route=sum(x["connected_count"]>0 for x in rows),
        platforms_for_manual_check=sum(x["inspect_count"]>0 for x in rows),
        segment_contact=sum(all(z["contact"] for z in x["projections"]) for x in rows if x["group"]=="segment"),
        station_cases=len(result["cases"]),local_directed_edges=len(deck["local_directed_edges"]),
        automatic_connections=0)


def map_data(g, xy, segments, obstacles, kinds, deck, rows):
    walks=set(segments)
    bridges={pair(*g["edges"][i][:2]) for i in deck["local_directed_edges"]}
    pairs={}
    for a,b,*t in g["edges"]:
        if a!=b:
            key=pair(a,b)
            pairs[key]=pairs.get(key,0)|t[-1]
    shape=sh.linestrings(xy[np.array(list(pairs))])
    categories=[("階段候補" if v&4 else "デッキ候補") if z in bridges else "構造物" if v&1 else
                "歩行区間" if z in walks else "道路網" for z,v in pairs.items()]
    all_shapes=np.concatenate((shape,obstacles))
    categories.extend(kinds)
    tree=sh.STRtree(all_shapes)
    windows=[]
    for r in rows+deck["origins"]:
        p=sh.Point(*METRIC.transform(*r["point"]))
        windows.append(p.buffer(105 if "group" in r else 310,quad_segs=6))
    # 表示に必要な道路・線路等だけを抽出。判定は切出し前の形状を使用する。
    selected=sorted(set(tree.query(windows,predicate="intersects")[1].tolist()))
    geom=sh.transform(all_shapes[selected],LL.transform,interleaved=False)
    def rounded(a):
        return np.round(a,7)
    geom=sh.transform(geom,rounded)
    return [[categories[i],json.loads(sh.to_geojson(t))] for i,t in zip(selected,geom)]


def cell(x):
    if isinstance(x,str) and x.lstrip().startswith(("=","+","-","@")):
        return "'"+x
    return x


def export_files(dst,summary,rows,deck,features,root):
    dump(dst/"summary.json",summary)
    dump(dst/"stops.json",dict(version=VERSION,review_only=True,stops=rows))
    dump(dst/"deck.json",dict(version=VERSION,**deck))
    dump(dst/"input-sha256.json",LOCK)
    with (dst/"stops.csv").open("w",encoding="utf-8-sig",newline="") as f:
        w=csv.writer(f)
        w.writerow(["乗降点ID","名称","経度","緯度","分類","検査結果","候補数","両災害で到達候補ありの道路点数",
                    "上記のうち接触未検出の点数","最寄り道路点m","最寄り歩行点m","最寄り歩行区間m","区間までの接触","自動接続"])
        for r in rows:
            w.writerow([r["id"],cell(r["name"]),*r["point"],LABEL[r["group"]],r["reason"],len(r["candidates"]),
                        r["connected_count"],r["inspect_count"],r["nearest_node_m"],r["nearest_walk_m"],
                        r["nearest_segment_m"]," / ".join("・".join(x["contact"]) or "未検出" for x in r["projections"]),"なし"])
    leaf=root/"frontend"/"node_modules"/"leaflet"
    template=(HERE/"review.html").read_text("utf-8")
    import html
    value=dict(summary=summary,rows=rows,deck=deck,features=features)
    parts={"CSS":(leaf/"dist"/"leaflet.css").read_text("utf-8"),
           "JS":(leaf/"dist"/"leaflet.js").read_text("utf-8").split("//# sourceMappingURL=")[0],
           "LICENSE":html.escape((leaf/"LICENSE").read_text("utf-8")),
           "DATA":json.dumps(value,ensure_ascii=False,separators=(",",":"),allow_nan=False).replace("<","\\u003c")}
    for k,v in parts.items():
        token="@@"+k+"@@"
        require(template.count(token)==1,"画面テンプレートが不正です")
        template=template.replace(token,v)
    (dst/"review.html").write_text(template,encoding="utf-8")


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--project",type=Path,default=HERE.parents[1])
    ap.add_argument("--out",type=Path)
    opt=ap.parse_args()
    root=opt.project.resolve()
    base=root/"data"/"processed"/"sagami3"/BATCH
    dst=(opt.out or base/"stage6_5"/EDITION).resolve()
    require(not dst.exists(),"出力先が既に存在します。既存結果を保護するため --out で新しいフォルダを指定してください。")
    print("1/4  入力9ファイル・施設・駅の版を照合",flush=True)
    paths,g,exits=inputs(root,base)
    xy=project(np.asarray(g["xy"])/1e7)
    tags,avoid,obstacles,kinds=road_data(paths,g)
    segments=walk_pairs(g)
    local,center=local_edges(g,exits,xy,tags,avoid,obstacles,kinds)
    entry=entry_test(g,tags,center,local,paths)
    print("2/4  既存の経路エンジンでバス乗降点と海老名駅の条件を比較",flush=True)
    result=engine_check(root,g,exits,local,entry)
    print("3/4  30m圏の歩行区間と車道・線路・水域の接触を検査",flush=True)
    rows=inspect_stops(g,xy,segments,obstacles,kinds,result)
    deck=deck_report(g,exits,local,entry,result,tags)
    summary=stats(rows,result,deck)
    features=map_data(g,xy,segments,obstacles,kinds,deck,rows)
    print("4/4  検査用の地図と台帳を出力",flush=True)
    dst.parent.mkdir(parents=True,exist_ok=True)
    tmp=Path(tempfile.mkdtemp(prefix="stage65-",dir=dst.parent))
    try:
        export_files(tmp,summary,rows,deck,features,root)
        require(all(digest(p)==LOCK[k] for k,p in paths.items()),"生成中に入力が変更されました")
        require(not dst.exists(),"出力先が生成中に作成されました")
        tmp.rename(dst)
    finally:
        if tmp.exists():
            shutil.rmtree(tmp)
    print("道路点から到達可能な候補がある乗降点",summary["platforms_with_graph_route"],"/",len(rows))
    print("開発用のみ・自動接続0件",dst/"review.html")


if __name__=="__main__":
    try:
        main()
    except Exception as e:
        print("生成中止",e,file=sys.stderr)
        sys.exit(1)

