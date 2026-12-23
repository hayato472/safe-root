"""backend/sagami3_ui/run_ui.py から実行。既存の原本と Stage 3 は変更しない。"""
import argparse
import csv
import hashlib
import json
import os
from datetime import date,datetime
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

import collect

PROJECT=Path(__file__).resolve().parents[2]
HOLD={"emergency:E1421500017201","shelter:E1421500017111","shelter:E1421500017121"}
NOTICE=collect.E+"/guide/kyodo/community/1018320.html"
TEST="emergency:E1421500012201"
CHECKS={
    "国分コミュニティセンター":("1002682","市の施設案内にAED・車椅子トイレの記載あり。実際の利用可否は未確認"),
    "中新田コミュニティセンター":("1002690","市の施設案内にAED・車椅子トイレの記載あり。実際の利用可否は未確認"),
    "厚木南公民館":("","AED一覧の旭町2-14-18と施設案内の旭町2-4-18が不一致。AED位置の確定は保留"),
}

def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))

def held(name,id_):
    return id_ in HOLD or "勝瀬文化センター" in collect.norm(name)

def filter_graph(g):
    if not g.get("review_only") or g.get("schema")!=1 or g["outer"]!=collect.BBOX:
        raise ValueError("この版は sagami3 の検証グラフ専用です")
    g["sites"]=[s for s in g["sites"] if not held(s["name"],s["id"])]
    if any(held(s["name"],s["id"]) for s in g["sites"]):
        raise ValueError("保留施設の除外に失敗しました")
    return g

def get_tiles(folder):
    tiles={}
    ledger=read(folder/"inventory.json") if (folder/"inventory.json").exists() else {}
    for k,meta in ledger.items():
        if k not in collect.plan() or not k.startswith("dem/") or meta.get("status")!="checked_file":
            continue
        data=(folder/k).read_bytes()
        if hashlib.sha256(data).hexdigest()!=meta["sha256"]:
            raise ValueError("標高ファイルが取得時と異なります。別の取得日で再取得してください")
        x=int(Path(k).parent.name)
        y=int(Path(k).stem)
        tiles[x,y]=collect.parse_tile(data)
    return tiles

def sample(tiles,point):
    x,y,i,j=collect.pixel(*point)
    return tiles[x,y][j][i] if (x,y) in tiles else None

def make_cards(root,batch,folder,g,tiles,out):
    # 同じ建物でも指定避難所と指定緊急避難場所は別のIDで保持。
    by_id={}
    for key,enc in [("atsugi","utf-8-sig"),("ebina","cp932")]:
        file,=(root/"data/raw/shelters"/batch/key).glob("*_evacuation_space.csv")
        with file.open(encoding=enc,newline="") as f:
            for item in csv.DictReader(f):
                by_id[item["ID"]]=item
    candidates={s["id"]:s for s in g["sites"] if s["node"] is not None}
    cards=[]
    fields=["id","role","name","address","elevation_m","capacity_estimate","opening_status",
            "crowding_pct","routing_candidate","check_note","facility_source","aed_source",
            "aed_position","aed_hours","water","backup_power","first_aid","toilet","stock","verified_on","evidence"]
    for key in ["emergency_sites","shelters"]:
        for feat in read(folder/"stage2"/(key+".geojson"))["features"]:
            p=feat["properties"]
            name=p["name"]
            if held(name,p["id"]):
                continue
            pos=feat["geometry"]["coordinates"]
            city=by_id.get(p["city_ref"],{}) if p["city_match"]=="name_address" else {}
            cap=city.get("想定収容人数","").strip().replace(",","")
            capacity=int(cap) if (p["role"]=="shelter" and not p["review_required"] and
                                  city.get("備考")=="指定避難所" and cap.isdecimal()) else None
            fcode,note=CHECKS.get(name,("",""))
            url=collect.E+"/shisetsu/community/community/"+fcode+".html" if fcode else (
                collect.A+"/soshiki/10/6453.html" if name=="厚木南公民館" else "")
            aed_url=(collect.A_AED if name=="厚木南公民館" else collect.E_AED) if note else ""
            cards.append(dict(id=p["id"],role=p["role"],name=name,address=p["address"],point=pos,
                kana=city.get("名称_カナ") or None,opening_status="unknown",crowding_pct=None,
                capacity_estimate=capacity,review_required=p["review_required"],elevation_m=sample(tiles,pos),
                routing_candidate=p["id"] in candidates,check_note=note,facility_source=url,aed_source=aed_url,
                aed_position=None,aed_hours=None,water=None,backup_power=None,first_aid=None,toilet=None,stock=None))
    collect.dump(out/"facility_cards.json",{"review_only":True,"batch":batch,"cards":cards,
        "stations":[dict(id=x["id"],name=x["name"],elevation_m=sample(tiles,x["point"]),point=x["point"])
                    for x in g["stations"]]})
    with (out/"facility_review.csv").open("w",encoding="utf-8-sig",newline="") as f:
        w=csv.DictWriter(f,fields,extrasaction="ignore")
        w.writeheader()
        for c in sorted(cards,key=lambda x:(not bool(x["check_note"]),not x["routing_candidate"],x["name"])):
            w.writerow({k:("'"+v if isinstance(v,str) and v.startswith(("=","+","-","@")) else v) for k,v in c.items()})
    return len(cards),sum(c["elevation_m"] is not None for c in cards)

def build(root,batch,store,edition):
    sys.path.insert(0,str(root/"backend/routing/sagami3"))
    import run as stage
    import prepare
    if not shutil.which("node"):
        raise ValueError("node --version を確認してください")
    folder,_,base,_=prepare.check_inputs(root,batch)
    old=folder/"stage3"
    graph_path=old/"graph.json"
    data=graph_path.read_bytes()
    if hashlib.sha256(data).hexdigest()!=read(old/"summary.json")["graph_sha256"]:
        raise ValueError("Stage 3 のグラフと台帳が不一致です")
    g=filter_graph(json.loads(data))
    if g["batch"]!=batch:
        raise ValueError("batch が異なります")
    raw=store/"raw/sagami3_ui"/edition
    tiles=get_tiles(raw)
    out=store/"processed/sagami3"/batch/"stage3_ui"/edition
    out.mkdir(exist_ok=True,parents=True)
    print("1/3 休館施設を除外し、施設台帳と標高を整理",flush=True)
    with tempfile.TemporaryDirectory(dir=out) as temp:
        tmp=Path(temp)
        total,elevated=make_cards(root,batch,folder,g,tiles,tmp)
        counts={h:sum(x["node"] is not None and h in x["events"] for x in g["sites"])
                for h in ("flood","slide")}
        gf=tmp/"graph.json"
        compact=stage.compact(g)
        gf.write_text(compact,encoding="utf-8")
        print("2/3 すべての候補を再探索し、距離を照合",flush=True)
        verification=subprocess.run(["node",stage.HERE/"verify.js",gf],stdout=subprocess.PIPE,check=True)
        tests=json.loads(verification.stdout.decode("utf-8"))
        matches=stage.check_distances(g,tests.pop("distances"))
        print("3/3 確認用地図を生成",flush=True)
        page=stage.page(root,compact,stage.background(root,base,g))
        # 前回の初期表示だけ変更。保留施設そのものはグラフから除外済み。
        page=page.replace('x.name==="勝瀬文化センター"',f'x.id==="{TEST}"')
        page=page.replace("相模川周辺の3駅","3駅・休館情報反映版")
        page=page.replace("開発用 ｜ 実際の避難案内には使用できません",
            "開発用 ｜ 勝瀬文化センターを保留中。他の施設の開設・混雑は不明。避難案内には使用不可")
        (tmp/"review.html").write_text(page,encoding="utf-8")
        report=dict(built=collect.now(),edition=edition,source_batch=batch,review_only=True,
             policy={"withheld":"勝瀬文化センター","notice":NOTICE,"ids":sorted(HOLD),
                     "closed_from":"2025-11-17","closed_through":"2027-03-31","auto_reenable":False},
             scope=g["outer"],cards=total,cards_with_elevation=elevated,dem_tiles=len(tiles),
             candidate_counts=counts,distance_checks=matches,tests=tests,
             graph_sha256=hashlib.sha256(gf.read_bytes()).hexdigest(),graph_bytes=gf.stat().st_size)
        collect.dump(tmp/"summary.json",report)
        for key in ["graph.json","facility_cards.json","facility_review.csv","review.html","summary.json"]:
            os.replace(tmp/key,out/key)
    print("OK",counts,"distance_checks=",matches,"DEM=",len(tiles),"/ 20",
          "標高あり=",elevated,"/",total)
    print(out/"review.html")
    if len(tiles)!=20:
        print("標高の欠損は null。fetch 後に同じ edition で build を再実行してください")

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("action",choices=["build","fetch","plan"])
    parser.add_argument("--batch",default="2026-12-20",type=lambda s:date.fromisoformat(s).isoformat())
    parser.add_argument("--edition",default=datetime.now(collect.JST).date().isoformat(),
                        type=lambda s:date.fromisoformat(s).isoformat())
    parser.add_argument("--project",type=Path,default=PROJECT)
    parser.add_argument("--store",type=Path,help="テスト時の保存先。省略時はプロジェクトの data")
    args=parser.parse_args()
    root=args.project.resolve()
    store=(args.store or root/"data").resolve()
    if args.action=="plan":
        for k,(u,label) in collect.plan().items():
            print(k,u,label)
    elif args.action=="fetch":
        raw=store/"raw/sagami3_ui"/args.edition
        pending=collect.fetch(raw)
        print("未取得・要確認",pending,"件",raw/"inventory.json")
        return 2 if pending else 0
    else:
        build(root,args.batch,store,args.edition)
    return 0

if __name__=="__main__":
    raise SystemExit(main())
