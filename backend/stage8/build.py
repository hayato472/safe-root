"""Safe Root STEP 8 / 判定ロジックを開発データで検査。既存の試験グラフは上書きしない。"""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from collections import Counter

import diagnostic
import geometry as geo
from geometry import require

HERE=Path(__file__).resolve().parent
BATCH="2026-12-20"
EDITION="2026-12-21"
VERSION="481a9db53b7f6e87b3a4cb7808a87ef0a485d71d9900daa60b6776cc3d0a0330"
RAW_HASH="aad4be4aaf9c25e9a61381449066d94c2ccbe16e76bdedacc413eda5e19d653a"


def read(p):
    return json.loads(p.read_text("utf-8-sig"))


def dump(p,item):
    p.write_text(json.dumps(item,ensure_ascii=False,allow_nan=False,indent=2),encoding="utf-8")


def sha(p):
    with p.open("rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest()


def check_files(files):
    for p,h in files.items():
        require(p.is_file() and sha(p)==h,f"入力がないか検査した版と異なります。{p}")


def inputs(root,base,old):
    stage2=base/"stage2"
    lock={old/"checksums.json":"6a22cdc4cefad1586a859fa06bdd2e909ad5f1c0f8d618054a0c4c64c52c3cb0",
          stage2/"summary.json":"5331e4585ae18f2c146c2fc0c942691183b4e3d5e4278a0243d7f103c800bfd8",
          root/"backend/routing/sagami3/engine.js":"402f8871db864681152f5d662837b6d5e61e47c2ecc9048513f83630b03e2a7a"}
    check_files(lock)
    lock.update({old/k:v for k,v in read(old/"checksums.json").items()})
    meta=read(stage2/"summary.json")
    for name in ["flood10.geojson","flood20.geojson","landslide.geojson","area.geojson","clip_log.json"]:
        p=base/name
        lock[p]=meta["source_sha256"][p.relative_to(root).as_posix()]
    lock[stage2/"emergency_sites.geojson"]=meta["outputs_sha256"]["emergency_sites.geojson"]
    raw=root/"data/raw/flood"/BATCH/"A31b-25_20_5339_GEOJSON.zip"
    lock[raw]=RAW_HASH
    check_files(lock)
    s=read(old/"summary.json")
    g=read(old/"graph.trial.json")
    require(s["stage"]=="7" and s["version"]==g["source_version"]==VERSION and s["review_only"] is True and
            s["public_guidance"] is False and s["coverage_confirmed"] is False and g["review_only"] is True and
            g["opening_status"]=="unknown" and g["batch"]==BATCH and g["edition"]==EDITION,"版・用途を確認")
    require(len(g["trial_origins"])==11 and len(g["sites"])==13 and not g["stations"],"STEP 7のグラフが不一致")
    return lock,raw,g,read(stage2/"emergency_sites.geojson")


def aggregate(data,result,probes,raw,checks,g,old):
    with (old/"comparisons.csv").open(encoding="utf-8-sig",newline="") as f:
        items=list(csv.reader(f))[1:]
    refs={(x[0],x[2],x[3]):x for x in items}
    require(len(items)==len(refs)==264,"比較表の行数かIDが不一致")
    names={x["id"]:x["name"] for x in g["trial_origins"]+g["sites"]}
    summary=dict(stage="8",batch=BATCH,edition=EDITION,source_version=VERSION,review_only=True,
                 public_guidance=False,guidance=None,opening_status="unknown",coverage_confirmed=False,odpt_joined=False,
                 trial_origins=11,sites=13,held_origins=len(result["held"]),pairs_checked=checks,
                 flood20_control=raw,events={},changed_cases=[])
    flat=[]
    for event in ("flood","slide"):
        cases=[x for x in result["trials"] if x["event"]==event]
        rows=[y for x in cases for y in x["rows"]]
        mapped=[y for y in rows if y["candidate"]]
        exempt=[y for y in mapped if y["closure"] and y["closure"]["after_mm"] is not None]
        inside=lambda key:data["points"][key][event]["road"]!="outside"
        count=dict(tests=len(rows),status_counts=dict(Counter(x["status"] for x in rows)),
                   origin_road_contacts=sum(inside(x["id"]) for x in g["trial_origins"]),
                   origin_reference_contacts=sum(data["points"][x["id"]][event]["reference"]!="outside" for x in g["trial_origins"]),
                   site_road_contacts=sum(inside(x["id"]) for x in g["sites"] if event in x["events"]),
                   site_reference_contacts=sum(data["points"][x["id"]][event]["reference"]!="outside" for x in g["sites"] if event in x["events"]),
                   trial_candidates=len(mapped),with_steps=sum(x["candidate"]["steps"]>0 for x in mapped),
                   with_structures=sum(x["candidate"]["structures"]>0 for x in mapped),
                   without_structures_reachable=sum(x["without_structures_mm"] is not None for x in mapped),
                   closure_tests=sum(x["closure"] is not None for x in mapped),rerouted=len(exempt),
                   closure_longer=sum(x["closure"]["after_mm"]>x["candidate"]["length_mm"] for x in exempt))
        summary["events"][event]=count
        for t in cases:
            for x in t["rows"]:
                key=(t["id"],t["event"],x["id"])
                before=refs.pop(key)
                prev=round(float(before[8])*1000)
                overlap=round(float(before[9])*1000)
                new=x["candidate"]
                actual=new["length_mm"] if new else None
                expect=round(float(before[15])*1000) if before[15] else None
                require(actual==expect,"CSVの接触辺除外結果と相違があります")
                if overlap and new:
                    summary["changed_cases"].append(dict(origin=key[0],name=names[key[0]],site=key[2],target=names[key[2]],
                        event=event,before_mm=prev,before_overlap_mm=overlap,after_mm=actual,extra_mm=actual-prev))
                meters=lambda v:"" if v is None else v/1000
                flat.append([key[0],names[key[0]],event,key[2],names[key[2]],x["status"],x["origin_contact"],x["destination_contact"],
                             meters(prev),meters(overlap),meters(actual),meters(new["overlap_mm"] if new else None),
                             new["steps"] if new else "",new["structures"] if new else "",
                             meters(x["without_structures_mm"]),meters((x["closure"] or {}).get("after_mm")),
                             "開発検査のみ・案内不可"])
    require(not refs and checks==264,"重複か不足のある経路の組合せ")
    summary["flood_diagnostic"]={"tests":len(probes),"single_exit_with_overlap":sum(x["status"]=="exposure_remains" for x in probes),
        "no_single_exit":sum(x["status"]=="no_single_exit" for x in probes),"exits":len(data["exit_edges"]),
        "excluded_ambiguous":data["ambiguous_exits"],"guidance":None}
    return summary,flat


def main_build(root,tmp):
    base=root/"data/processed/sagami3"/BATCH
    old=base/"stage7"/EDITION
    print("1/5  STEP 7 の出力・道路・区域の版を照合",flush=True)
    lock,raw,g,sites=inputs(root,base,old)
    print("2/5  その他の河川の原本を検査",flush=True)
    control=geo.raw_control(raw,read(base/"area.geojson"))
    print("3/5  起終点と全道路の区域接触、退出位置を再計算",flush=True)
    data=geo.prepare(base,g,sites)
    stage=tmp/"_zones.json"
    dump(stage,data)
    print("4/5  接触辺除外・構造物除外・1区間閉鎖を比較",flush=True)
    for app,arg in [("test.cjs",[root]),("run.cjs",[root,old,tmp])]:
        subprocess.run(["node",str(HERE/app),*map(str,arg)],check=True)
    stage.unlink()
    result=read(tmp/"trials.json")
    return export_results(root,tmp,old,g,data,result,control,lock)


def export_results(root,tmp,old,g,data,result,control,lock):
    import report
    print("5/5  最短距離を独立照合し、区域からの退出条件を別に検査",flush=True)
    checks=diagnostic.cross_check(g,data,result)
    probes=diagnostic.one_exit(g,data)
    summary,flat=aggregate(data,result,probes,control,checks,g,old)
    dump(tmp/"summary.json",summary)
    dump(tmp/"point-audit.json",dict(review_only=True,points=data["points"],
        flood_contact_edges=data["flood_contacts"],slide_contact_edges=data["slide_contacts"]))
    dump(tmp/"flood-diagnostic.json",dict(review_only=True,guidance=None,results=probes))
    dump(tmp/"inputs.json",{p.relative_to(root).as_posix():v for p,v in lock.items()})
    with (tmp/"comparison8.csv").open("w",encoding="utf-8-sig",newline="") as f:
        w=csv.writer(f)
        w.writerow(["乗降点ID","乗降点名","災害","施設ID","施設名","試験状態","出発側に接触","到着側に接触","旧調整距離m",
            "旧調整重複m","接触辺除外後m","接触辺除外後の重複m","階段辺数","構造物辺数","構造物も除外m","中間1区間閉鎖後m","用途"])
        for row in flat:
            w.writerow(["'"+x if isinstance(x,str) and x.lstrip().startswith(("=","+","-","@")) else x for x in row])
    report.render(tmp,summary,g,result)
    check_files(lock)
    dump(tmp/"checksums.json",{p.name:sha(p) for p in sorted(tmp.iterdir()) if p.is_file()})
    return summary


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--project",type=Path,default=HERE.parents[1])
    parser.add_argument("--out",type=Path)
    opt=parser.parse_args()
    root=opt.project.resolve()
    dst=(opt.out or root/"data/processed/sagami3"/BATCH/"stage8"/EDITION).resolve()
    require(not dst.exists(),"出力先が存在します。再実行時は --out に未使用の保存先を指定してください")
    dst.parent.mkdir(parents=True,exist_ok=True)
    tmp=Path(tempfile.mkdtemp(prefix="step8-",dir=dst.parent))
    try:
        summary=main_build(root,tmp)
        require(not dst.exists(),"出力先が使用中です")
        tmp.rename(dst)
    finally:
        if tmp.exists():
            shutil.rmtree(tmp)
    for k,a in summary["events"].items():
        print(k,"区域接触を除いた試算",a["trial_candidates"],"/",a["tests"])
    print("照合",summary["pairs_checked"],"通り　案内出力なし",dst/"report.html")


if __name__=="__main__":
    try:
        main()
    except Exception as exc:
        print("生成を中止しました。",exc,file=sys.stderr)
        sys.exit(1)
