"""Safe Root: 第2段階の点検用。例 python processors/sagami3/run.py build --batch 2026-12-20"""
import argparse
from datetime import date,datetime,timezone,timedelta
import hashlib
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import time

import geopandas as gpd

import hazards
import sites
import transport
import mapview


def dump(path,data):
    tmp=path.with_suffix(".new")
    tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2,allow_nan=False),encoding="utf-8")
    tmp.replace(path)


def osm_bus(cfg,dirpath,folder,out):
    """OSMの点は照合候補。ODPTのレコードには結合しない。"""
    import osmnx as ox
    import shapely as sh
    ox.settings.use_cache=True
    ox.settings.cache_folder=dirpath/"_overpass"
    ox.settings.requests_timeout=300
    ox.settings.log_console=True
    if not dirpath.exists():
        dirpath.mkdir(parents=True)
    src=dirpath/"bus_points.geojson"
    if not src.exists():
        df=ox.features.features_from_bbox(tuple(cfg["core"]),
             tags={"highway":"bus_stop","public_transport":["platform","stop_position"]})
        # 鉄道ホームを除外。OSM node だけを位置候補とする。
        keep=df.geom_type=="Point"
        transit=(df["highway"]=="bus_stop").fillna(False) if "highway" in df else keep & False
        if "bus" in df:
            transit |= df["bus"].eq("yes").fillna(False)
        sub=df.loc[keep & transit].to_crs(4326)
        if sub.empty:
            raise ValueError("バス停候補の点が0件です。OSMタグを確認してください")
        cols=[k for k in ["name","name:ja","operator","network","ref","local_ref","highway","public_transport","bus"] if k in sub]
        sub=sub[cols+["geometry"]].copy()
        sub["osm_id"]=[f"{a}/{b}" for a,b in sub.index]
        sub["match_status"]="unverified"
        dump(src,json.loads(sub.to_json(drop_id=True,default=str)))
    a=gpd.read_file(src).to_crs(4326)
    cities=gpd.read_file(folder/"boundary.geojson").to_crs(4326).geometry.union_all()
    a=a[sh.covered_by(a.geometry,sh.box(*cfg["core"])) & sh.covered_by(a.geometry,cities)]
    dump(out/"osm_bus_review.geojson",json.loads(a.to_json(drop_id=True,default=str)))
    print(f"OSMのバス停候補 {len(a)} 点。運行会社・方向・乗り場は未照合。")


def check_log(folder):
    log=mapview.read(folder/"clip_log.json")
    for key in ["boundary","flood10","flood20","landslide"]:
        if key not in log or "error" in log[key] or "rows" not in log[key]:
            raise ValueError(f"{key} の切り出しに未解決のエラーがあります。先に clip を実行してください")
        f=mapview.read(folder/(key+".geojson"))
        if len(f["features"])!=log[key]["rows"]:
            raise ValueError(f"{key} の件数が clip_log.json と一致しません")
    return log


def digest(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream,"sha256").hexdigest()


def main():
    parser=argparse.ArgumentParser(description="3駅の施設・道路の開発用点検")
    parser.add_argument("step",choices=["build","check","map","bus"],nargs="?",default="build")
    parser.add_argument("--batch",type=date.fromisoformat,default=date(2026,12,20))
    parser.add_argument("--project",type=Path,default=Path(__file__).resolve().parents[3])
    parser.add_argument("--out",type=Path,help="検証専用の別出力フォルダ")
    parser.add_argument("--odpt-dir",type=Path,default=Path(os.environ.get("LOCALAPPDATA",Path.home()/".local/share"))/"SafeRoot/odpt-2026")
    parser.add_argument("--no-map",action="store_true")
    args=parser.parse_args()
    root=args.project.resolve()
    batch=args.batch.isoformat()
    cfgfile=root/"backend/collectors/sagami3/sources.json"
    cfg=mapview.read(cfgfile)
    folder=root/"data/processed/sagami3"/batch
    raw=root/"data/raw"
    out=(args.out or folder/"stage2").resolve()
    if out==folder.resolve() or out.is_relative_to(raw.resolve()) or out.is_relative_to((root/"data/packages").resolve()):
        parser.error("点検専用の出力フォルダを指定してください")
    paths={}
    for k,entry in cfg["sources"].items():
        kind,name=entry["path"].split("/",1)
        if kind!="private":
            paths[k]=raw/kind/batch/name
    if not (folder/"area.geojson").exists():
        parser.error(f"バッチが存在しません: {folder}")
    import shapely as sh
    for feature in mapview.read(folder/"area.geojson")["features"]:
        name=feature["properties"]["area"]
        if list(sh.geometry.shape(feature["geometry"]).bounds)!=cfg[name]:
            raise ValueError("範囲設定と area.geojson の不一致を確認してください")
    if args.step=="check":
        check_log(folder)
        transport.describe(args.odpt_dir,cfg,gpd.read_file(folder/"boundary.geojson"))
        return
    out.mkdir(parents=True,exist_ok=True)
    if args.step in ("bus","map"):
        if not (out/"summary.json").exists():
            parser.error("先に build を実行してください")
        if args.step=="bus":
            osm_bus(cfg,raw/"osm_bus"/batch,folder,out)
        roads=gpd.read_file(out/"edge_hazards.gpkg",layer="edges")
        if mapview.build(root,folder,paths["base"],out,roads,cfg):
            print(out/"review.html")
        return
    check_log(folder)
    start=time.monotonic()
    inputs=[cfgfile]+[folder/name for name in ("area.geojson","walk.gpkg","boundary.geojson",
            "landslide.geojson","flood10.geojson","flood20.geojson","clip_log.json",
            "gsi_emergency_review.geojson","gsi_shelter_review.geojson")]
    inputs.extend(paths[k] for k in ("atsugi","ebina","pref_emergency","pref_shelter","gsi_emergency","gsi_shelter"))
    if not args.no_map:
        inputs.append(paths["base"])
    missing=[str(p) for p in inputs if not p.is_file()]
    if missing:
        raise FileNotFoundError("入力不足: "+", ".join(missing))
    report=dict(batch=batch,review_only=True,metric_crs="EPSG:6677",core=cfg["core"],outer=cfg["outer"],
                source_sha256={p.relative_to(root).as_posix():digest(p) for p in inputs})
    # 完成まで既存の結果を触らない。summary.json は各出力の検証が終わってから更新する。
    with TemporaryDirectory(dir=out) as tmp:
        stage=Path(tmp)
        roads,report["roads"]=hazards.build(folder,stage)
        print("施設照合中",flush=True)
        report["sites"]=sites.build(paths,folder,stage,cfg,roads)
        transport.describe(args.odpt_dir,cfg,gpd.read_file(folder/"boundary.geojson"),roads)
        report["map"]=False
        if not args.no_map:
            if (out/"osm_bus_review.geojson").exists():
                import shutil
                shutil.copyfile(out/"osm_bus_review.geojson",stage/"osm_bus_review.geojson")
            report["map"]=mapview.build(root,folder,paths["base"],stage,roads,cfg)
        report["built_jst"]=datetime.now(timezone(timedelta(hours=9))).isoformat()
        report["outputs_sha256"]={p.name:digest(p) for p in stage.iterdir() if p.is_file() and p.suffix!=".html" and p.name!="osm_bus_review.geojson"}
        for p in stage.iterdir():
            if p.is_file() and p.name!="osm_bus_review.geojson":
                p.replace(out/p.name)
        dump(out/"summary.json",report)
    print(json.dumps({"roads":report["roads"],"sites":report["sites"]},indent=2,ensure_ascii=False))
    print(f"完了 {time.monotonic()-start:.1f}秒  出力先 {out}")
    if report["map"]:
        print(out/"review.html")
    else:
        print("地図は未更新です。前回の地図を今回の出力として使わないでください。")


if __name__=="__main__":
    main()
