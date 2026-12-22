"""STEP 8.5 既存のSTEP 8を読むだけの応答検査とオフライン画面の生成。"""
from pathlib import Path
import argparse
from collections import Counter
import json
import shutil
import subprocess
import sys
import tempfile

if __package__:
    from . import contract as c
    from .adapter import ENDPOINT,create_app
else:
    import contract as c
    from adapter import ENDPOINT,create_app

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]


def write(p,data,pretty=True):
    p.write_text(json.dumps(data,ensure_ascii=False,allow_nan=False,indent=2 if pretty else None,
                            separators=None if pretty else (",",":")),encoding="utf-8")


def request(number,o,k,s):
    return dict(request_id=f"case-{number:04d}",dataset=c.DATASET,origin_id=o,event=k,site_id=s)


def verify_response(http,obj):
    c.require(obj["guidance"] is None and obj["public_guidance"] is False and obj["review_only"] is True
              and obj["opening_status"]=="unknown" and obj["coverage_confirmed"] is False
              and c.HTTP[obj["status"]]==http,"応答の用途または状態が一致しません")


def generate(root,tmp):
    src=c.source(root)
    catalog=c.load(src)
    stage7=src.parents[1]/"stage7"/c.EDITION
    audit_bytes=(stage7/"audit.json").read_bytes()
    c.require(c.digest(audit_bytes)=="41cae73057c7e763d1e2b6e23d51d6e4743d7edb2c356755f100d77eec586a48","STEP 7の記録版が異なります")
    audit=c.parse(audit_bytes)
    origins={}
    for row in audit["stops"]+audit["stations"]:
        o=row["id"]
        label=row["name"]
        if row.get("ref","").isdigit():
            label+=f'（{row["ref"]}番）'
        origins[o]=label
    c.require(set(origins)==set(catalog.origins)|set(catalog.held),"起点一覧に差異があります")
    print("1/3　STEP 8 の264通りと洪水分析22件を照合",flush=True)
    packets=[]
    examples={}
    totals=Counter()
    grouped=Counter()
    app=create_app(src)
    with app.test_client() as client:
        for o in origins:
            for k in c.EVENTS:
                for s in catalog.sites:
                    q=request(len(packets)+1,o,k,s)
                    r=client.post(ENDPOINT,json=q)
                    obj=r.get_json()
                    c.require(r.status_code==200 and r.cache_control.no_store,"有効な組合せのHTTP応答が不正です")
                    verify_response(r.status_code,obj)
                    c.require((r.status_code,obj)==catalog.resolve(q),"Flaskと内部処理の結果が異なります")
                    status=obj["status"]
                    totals[status]+=1
                    grouped[(k,status)]+=1
                    packet={"request":q,"http":r.status_code,"body":obj}
                    packets.append(packet)
                    label=obj["reason"] or status
                    if status=="origin_zone_contact" and obj["destination_contact"]:
                        label="both_zone_contacts"
                    examples.setdefault(label,packet)
        for key,changes in [("version_mismatch",{"dataset":"stale"}),("unknown_event",{"event":"quake"}),
                            ("unknown_origin",{"origin_id":"node/1"}),("unknown_site",{"site_id":"emergency:E1"})]:
            q={**packets[0]["request"],"request_id":"check-"+key,**changes}
            r=client.post(ENDPOINT,json=q)
            body=r.get_json()
            verify_response(r.status_code,body)
            c.require(body["status"]==key and r.cache_control.no_store,"エラー応答が不正です")
            examples[key]=dict(request=q,http=r.status_code,body=body)
    expected={"origin_zone_contact":132,"mapped_avoidance_trial":132,"site_not_eligible":22,"origin_unverified":208}
    c.require(totals==expected and len(packets)==494,"組合せ総数が不一致")
    print("2/3　Flaskテストクライアントで494通りと入力エラーを検査",flush=True)
    write(tmp/"examples.json",examples)
    fixtures={"dataset":c.DATASET,"origins":origins,"sites":catalog.sites,"packets":packets}
    write(tmp/"cases.json",fixtures,False)
    subprocess.run(["node",str(HERE/"check.mjs"),str(tmp/"cases.json")],check=True)
    write(tmp/"summary.json",{
        "stage":"8.5","dataset":c.DATASET,"batch":c.BATCH,"edition":c.EDITION,
        "review_only":True,"public_guidance":False,"guidance":None,"coverage_confirmed":False,
        "opening_status":"unknown","odpt_joined":False,**catalog.audit,
        "origins":len(origins),"held_origins":len(catalog.held),"sites":len(catalog.sites),
        "combinations":len(packets),"status_counts":dict(totals),
        "by_event":{k:{st:grouped[k,st] for st in expected} for k in c.EVENTS},
        "guidance_count":sum(p["body"]["guidance"] is not None for p in packets),
        "client_checks_passed":True})
    template=(HERE/"demo.html").read_text(encoding="utf-8")
    script=(HERE/"route-state.mjs").read_text(encoding="utf-8").replace("export ","")
    c.require("</script" not in script.lower(),"埋め込みコードに不正なタグがあります")
    payload=(tmp/"cases.json").read_text(encoding="utf-8").replace("<","\\u003c")
    page=template.replace("@@CONTROLLER@@",script).replace("@@FIXTURES@@",payload)
    (tmp/"review.html").write_text(page,encoding="utf-8")
    c.load(src)
    print("3/3　応答の取り違え・遅延・タイムアウト・通信失敗を検査",flush=True)
    write(tmp/"checksums.json",{p.name:c.digest(p.read_bytes()) for p in sorted(tmp.iterdir())})


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--project",type=Path,default=ROOT)
    ap.add_argument("--out",type=Path)
    args=ap.parse_args()
    root=args.project.resolve()
    target=(args.out or c.source(root).parents[1]/"stage8_5"/c.EDITION).resolve()
    c.require(not target.exists(),"出力先は使用済みです。--out で別の出力先を指定してください")
    target.parent.mkdir(parents=True,exist_ok=True)
    tmp=Path(tempfile.mkdtemp(prefix="s85-",dir=target.parent))
    try:
        generate(root,tmp)
        c.require(not target.exists(),"処理中に出力先が作成されました")
        tmp.rename(target)
    finally:
        if tmp.exists():
            shutil.rmtree(tmp)
    print("検査完了　応答494通り　案内出力0件",target/"review.html")


if __name__=="__main__":
    try:
        main()
    except Exception as err:
        print("生成中止",err,file=sys.stderr)
        sys.exit(1)
