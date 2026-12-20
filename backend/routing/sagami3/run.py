"""Safe Root Step 3. python -B run.py build --batch 2026-12-20"""
import argparse
from datetime import date, datetime, timezone, timedelta
import hashlib
import heapq
import html
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

import shapely as sh
from shapely.geometry import mapping, shape
from prepare import build, read

HERE=Path(__file__).resolve().parent


def compact(obj):
    return json.dumps(obj,ensure_ascii=False,allow_nan=False,separators=(",",":")).replace("<",r"\u003c")


def dump(file,obj):
    file.write_text(json.dumps(obj,ensure_ascii=False,allow_nan=False,indent=2)+"\n",encoding="utf-8")


def background(root,base,graph):
    # 描画用にだけ結合・簡略化する。探索では Stage 2 が計算した辺の属性を使う。
    folder=root/"data/processed/sagami3"/graph["batch"]
    extent=sh.box(*graph["outer"])
    layers={"water":[],"rail":[]}
    for f in read(base)["features"]:
        p=f["properties"]
        kind="water" if p.get("natural")=="water" else "rail" if p.get("railway")=="rail" else ""
        if not kind or f["geometry"]["type"]=="Point":
            continue
        geom=sh.intersection(sh.make_valid(shape(f["geometry"])),extent)
        if not geom.is_empty:
            layers[kind].append(mapping(geom.simplify(0.000005)))
    for kind,files in [("flood",("flood10","flood20")),("slide",("landslide",))]:
        polys=[shape(f["geometry"]) for key in files for f in read(folder/(key+".geojson"))["features"]]
        if not all(x.is_valid and not x.is_empty for x in polys):
            raise ValueError("表示用区域の形状を確認してください")
        layers[kind]=[mapping(sh.union_all(polys).simplify(0.000006))] if polys else []
    return layers


def check_distances(graph,records):
    # JavaScript の距離最短の解を、別実装の Python heapq で照合する。
    adj=[[] for _ in graph["nodes"]]
    for u,v,_,d,*_ in graph["edges"]:
        adj[u].append((v,d))
    total=0
    for station in graph["stations"]:
        source=station["node"]
        if source is None:
            continue
        dist={source:0}
        heap=[(0,source)]
        while heap:
            cost,u=heapq.heappop(heap)
            if cost!=dist[u]:
                continue
            for v,length in adj[u]:
                alt=cost+length
                if alt<dist.get(v,float("inf")):
                    dist[v]=alt
                    heapq.heappush(heap,(alt,v))
        for event in ("flood","slide"):
            result=next(x for x in records if x["station"]==station["id"] and x["event"]==event)
            expected={s["id"]:dist.get(s["node"]) for s in graph["sites"]
                      if s["node"] is not None and event in s["events"]}
            if result["values"]!=expected:
                raise ValueError(f"{station['name']} {event}: Python と JS の距離に相違があります")
            total+=len(expected)
    return total


def page(root,graph_json,layers):
    leaf=root/"frontend/node_modules/leaflet"
    template=(HERE/"template.html").read_text(encoding="utf-8")
    replacements={
        "LEAF_CSS":(leaf/"dist/leaflet.css").read_text(encoding="utf-8"),
        "LICENSE":html.escape((leaf/"LICENSE").read_text(encoding="utf-8")),
        "LEAF_JS":(leaf/"dist/leaflet.js").read_text(encoding="utf-8").split("//# sourceMappingURL=")[0],
        "ENGINE":(HERE/"engine.js").read_text(encoding="utf-8"),
        "VIEW":(HERE/"review.js").read_text(encoding="utf-8"),
        "LAYERS":compact(layers),
        "GRAPH":graph_json,
    }
    # 置換は一回。地物名などに同じ記号が含まれても再解釈しない。
    import re
    return re.sub(r"@@([A-Z_]+)@@",lambda m:replacements[m.group(1)],template)


def generate(root,batch,edits,tmp,node):
    print("1/4  Stage 2 の入力・出力と道路の検査",flush=True)
    graph,report,held,base=build(root,batch,edits)
    graph_json=compact(graph)
    graph_file=tmp/"graph.json"
    graph_file.write_text(graph_json,encoding="utf-8")
    points=[]
    for item in graph["stations"]+graph["sites"]:
        i=item["node"]
        points.append({**item,"osm_node":None if i is None else graph["nodes"][i],
                      "node_lonlat":None if i is None else [n/1e7 for n in graph["xy"][i]]})
    dump(tmp/"connections_review.json",{"batch":batch,"points":points,"held":held,"manual":edits})
    print("2/4  探索エンジンの回帰テストと全候補の比較",flush=True)
    for program in ("review.js","engine.js"):
        subprocess.run([node,"--check",HERE/program],check=True)
    tested=subprocess.run([node,HERE/"verify.js",graph_file],check=True,stdout=subprocess.PIPE)
    verified=json.loads(tested.stdout.decode("utf-8"))
    print("3/4  距離を Python でも照合",flush=True)
    report["distance_checks"]=check_distances(graph,verified.pop("distances"))
    report["validation"]=verified
    report["review_only"]=True
    report["built_jst"]=datetime.now(timezone(timedelta(hours=9))).isoformat(timespec="seconds")
    report["graph_sha256"]=hashlib.sha256(graph_file.read_bytes()).hexdigest()
    print("4/4  地図の生成",flush=True)
    (tmp/"review.html").write_text(page(root,graph_json,background(root,base,graph)),encoding="utf-8")
    dump(tmp/"summary.json",report)
    return report


def main():
    cli=argparse.ArgumentParser(description="Safe Root 開発用の経路比較")
    cli.add_argument("command",choices=["build"])
    cli.add_argument("--batch",required=True,type=lambda s:date.fromisoformat(s).isoformat())
    cli.add_argument("--project",type=Path,default=HERE.parents[2])
    cli.add_argument("--out",type=Path,help="検証時の出力先。既定は該当バッチ下の stage3")
    cli.add_argument("--connections",type=Path,help="手作業で確認した接続点の JSON")
    a=cli.parse_args()
    root=a.project.resolve()
    node=shutil.which("node")
    if not node:
        cli.error("Node.js が必要です。node --version を確認してください")
    if not (root/"frontend/node_modules/leaflet/dist/leaflet.js").is_file():
        cli.error("frontend の依存関係を復元してください。Leaflet が見つかりません")
    edits=read(a.connections) if a.connections else {}
    if not isinstance(edits,dict) or any(not isinstance(v,dict) for v in edits.values()):
        cli.error("接続点は ID をキーとする JSON オブジェクトで指定してください")
    out=(a.out or root/"data/processed/sagami3"/a.batch/"stage3").resolve()
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out,prefix="build-") as td:
        tmp=Path(td)
        report=generate(root,a.batch,edits,tmp,node)
        # 検証が終わるまで既存の出力には触れない。完了印の summary は最後に置く。
        for name in ("graph.json","connections_review.json","review.html","summary.json"):
            os.replace(tmp/name,out/name)
    print(f"OK  nodes={report['nodes']:,}  edges={report['usable_directed_edges']:,}  "
          f"distance_checks={report['distance_checks']}  checked_points={report['checked_points']}")
    for row in report["validation"]["rows"]:
        print(row["station"],row["event"],"到達",str(row["reachable"])+"/"+str(row["candidates"]),
              "区域内距離が減少",row["reduced"],"追加制約",row["guarded"],"閉鎖試験",row["closure_test"])
    print("開発用・避難案内には使用不可",out/"review.html")


if __name__=="__main__":
    main()
