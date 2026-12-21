"""Step 4 / 既存のデータを変更せず、駅と３施設の接続を点検する。"""
import argparse
from collections import defaultdict
from datetime import date, datetime, timezone, timedelta
import hashlib
import html
import json
import math
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from pyproj import Transformer

HERE=Path(__file__).resolve().parent
JST=timezone(timedelta(hours=9))
METRES=Transformer.from_crs(4326,6677,always_xy=True)
OD="https://www.odakyu.jp/station/"
EB="https://www.city.ebina.kanagawa.jp/shisetsu/community/community/"
PAIRS=[
    ("OH33","emergency:E1421500033201"),
    ("OH34","emergency:E1421200008201"),
    ("OH32","emergency:E1421500012201"),
]
INFO={
    "OH33":("厚木駅",OD+"atsugi/homeview/","改札機と駅外の歩道を区別。小田急側の一般通行できる出入口を確認。"),
    PAIRS[0][1]:("中新田コミュニティセンター",EB+"1002690.html","海老名市中新田2-16-14。横断歩道のどちら側が敷地か、入口までつながるか確認。"),
    "OH34":("本厚木駅",OD+"hon_atsugi/homeview/","厚木市の施設案内は南口を案内。現在の仮点が南口に対応するか確認。"),
    PAIRS[1][1]:("厚木南公民館","https://www.city.atsugi.kanagawa.jp/soshiki/10/6453.html","厚木市旭町2-4-18。敷地の出入口に通じる道路側を確認。AEDの掲載住所は別途要照合。"),
    "OH32":("海老名駅",OD+"ebina/homeview/","小田急側の出口を確認。デッキ・階段・地上歩道の接続に注意。"),
    PAIRS[2][1]:("国分コミュニティセンター",EB+"1002682.html","海老名市国分南4-14-1。正面の歩道と裏側の道を区別。"),
}

def read(p):
    return json.loads(p.read_text(encoding="utf-8-sig"))

def compact(o):
    return json.dumps(o,ensure_ascii=False,separators=(",",":"),allow_nan=False).replace("<",r"\u003c")

def digest(b):
    return hashlib.sha256(b).hexdigest()

def write(p,v):
    tmp=p.with_suffix(p.suffix+".new")
    tmp.write_text(v if isinstance(v,str) else json.dumps(v,ensure_ascii=False,allow_nan=False,indent=2),encoding="utf-8")
    tmp.replace(p)

def osm_context(root,batch):
    # 取得済みのOverpass応答だけを参照。新規通信はしない。
    tags=defaultdict(dict)
    edge_tags=defaultdict(set)
    marks=[]
    paths=[]
    for category in ("basemap","roads"):
        base=root/"data/raw"/category/batch
        for p in sorted((base/"_overpass").glob("*.json")):
            paths.append(p)
            for rec in read(p)["elements"]:
                t=rec.get("tags",{})
                if not t:
                    continue
                if rec["type"]=="node":
                    tags[rec["id"]].update(t)
                    if any(k in t for k in ("entrance","barrier","amenity","railway","highway")):
                        marks.append((rec["id"],rec["lon"],rec["lat"]))
                elif rec["type"]=="way" and t.get("highway"):
                    a=rec["nodes"]
                    desc=" / ".join(k+"="+str(t[k]) for k in
                        ["highway","footway","name","bridge","tunnel","layer","level","indoor","covered","foot","access","steps"]
                        if k in t)
                    for u,v in zip(a,a[1:]):
                        edge_tags[min(u,v),max(u,v)].add(desc)
    if not paths or not edge_tags:
        raise ValueError("roads の _overpass キャッシュがありません。元データの配置を確認してください")
    return tags,edge_tags,marks,paths

def context(root,batch,edition):
    folder=root/"data/processed/sagami3"/batch/"stage3_ui"/edition
    path=folder/"graph.json"
    graph_bytes=path.read_bytes()
    report=read(folder/"summary.json")
    g=json.loads(graph_bytes)
    if (digest(graph_bytes)!=report["graph_sha256"] or batch!=g["batch"] or edition!=report["edition"]
        or g.get("review_only") is not True or g["schema"]!=1):
        raise ValueError("STEP 3.5の版と台帳が一致しません")
    if any("勝瀬文化センター" in s["name"] or s["id"] in report["policy"]["ids"] for s in g["sites"]):
        raise ValueError("休館中の施設が含まれています。STEP 3.5を再実行してください")
    tags,attrs,marks,paths=osm_context(root,batch)
    pts={s["id"]:s for s in g["stations"]+g["sites"]}
    loc=[(x/1e7,y/1e7) for x,y in g["xy"]]
    xy=list(zip(*METRES.transform(*zip(*loc))))
    ids=g["nodes"]
    graph_ids=set(ids)
    adj=defaultdict(set)
    directed=set()
    for u,v,*_ in g["edges"]:
        directed.add((u,v))
        adj[u].add(v)
        adj[v].add(u)
    base=root/"data/raw/basemap"/batch/"features.geojson"
    geography=[]
    for feat in read(base)["features"]:
        prop=feat["properties"]
        if prop.get("railway")=="rail" or prop.get("natural")=="water":
            geography.append(feat["geometry"])
    sections=[]
    for ident,(name,url,hint) in INFO.items():
        if ident not in pts or pts[ident]["name"]!=name:
            raise ValueError("駅・施設IDの更新を確認してください "+ident)
        s=pts[ident]
        p=METRES.transform(*s["point"])
        gaps=[math.dist(q,p) for q in xy]
        points=[]
        lines=[]
        for i,gap in enumerate(gaps):
            if gap>245:
                continue
            links=set()
            for j in adj[i]:
                if i<j or gaps[j]>245:
                    lines.append([loc[i],loc[j]])
                key=min(ids[i],ids[j]),max(ids[i],ids[j])
                links.update(attrs.get(key,()))
            if gap>150:
                continue
            t=tags[ids[i]]
            rail=t.get("railway") in {"train_station_entrance","subway_entrance","station_entrance"}
            machine=t.get("amenity")=="ticket_validator" or t.get("barrier")=="ticket_gate"
            valid_direction=any(((i,j) if ident.startswith("OH") else (j,i)) in directed for j in adj[i])
            flag="機器" if machine else "駅出入口タグ" if rail else "出入口タグ" if t.get("entrance") else "道路"
            tagtext=" / ".join(k+"="+str(t[k]) for k in
                ["railway","entrance","name","amenity","highway","barrier","access","foot","level","ref"] if k in t)
            points.append(dict(id=ids[i],point=loc[i],gap=round(gap,1),current=i==s["node"],
                flag=flag,tags=tagtext,ways=sorted(links),
                reason="改札関連機器。屋外の接続点を選び直す" if machine else
                       "接続方向が不適合" if not valid_direction else ""))
        extras={}
        for k,x,y in marks:
            if k in graph_ids or abs(x-s["point"][0])>.003 or abs(y-s["point"][1])>.003:
                continue
            t=tags[k]
            if ("barrier" in t or "entrance" in t or t.get("railway")=="train_station_entrance") and math.dist(p,METRES.transform(x,y))<=180:
                extras[k]=[x,y,t.get("name") or t.get("barrier") or t.get("entrance") or "出入口"]
        sections.append(dict(id=ident,name=name,point=s["point"],url=url,hint=hint,
                             points=sorted(points,key=lambda x:(not x["current"],x["gap"],x["id"])),
                             lines=lines,extras=list(extras.values())))
    key=digest((digest(graph_bytes)+digest(base.read_bytes())+"".join(digest(p.read_bytes()) for p in paths)
                +compact(INFO)).encode())
    payload=dict(schema=1,batch=batch,edition=edition,fingerprint=key,sections=sections,geography=geography)
    return payload,g,path

def validate(doc,ctx):
    if any(doc.get(k)!=ctx[k] for k in ("schema","batch","edition","fingerprint")):
        raise ValueError("別の版の照合記録です。最新の確認画面で選択してください")
    records=doc.get("records",{})
    if not isinstance(records,dict) or set(records)-set(INFO):
        raise ValueError("未知の施設ID")
    approved={}
    for s in ctx["sections"]:
        rec=records.get(s["id"])
        if not rec or rec.get("status")=="pending":
            continue
        if rec.get("status")!="confirmed":
            raise ValueError("不明な状態 "+s["name"])
        node=rec.get("osm_node")
        pt=next((p for p in s["points"] if p["id"]==node),None)
        if type(node) is not int or not pt or pt["reason"]:
            raise ValueError(s["name"]+"のノードが対象外です")
        if not all(rec.get(k) is True for k in ("entrance","access","level")):
            raise ValueError(s["name"]+"の確認項目が不足しています")
        if not all(isinstance(rec.get(k),str) and rec[k].strip() for k in ("label","evidence","date")):
            raise ValueError(s["name"]+"の根拠が不足しています")
        day=date.fromisoformat(rec["date"])
        if day>datetime.now(JST).date():
            raise ValueError("確認日に未来の日付が指定されています")
        approved[s["id"]]={"osm_node":node,"evidence":" ｜ ".join(rec[k].strip() for k in ("date","label","evidence"))}
    return approved

def restrict_graph(g,approved):
    idx={k:i for i,k in enumerate(g["nodes"])}
    for s in g["stations"]+g["sites"]:
        rec=approved.get(s["id"])
        s.update(node=None,gap_m=None,checked=False,status="pending")
        if rec:
            i=idx[rec["osm_node"]]
            x,y=g["xy"][i]
            p=METRES.transform(x/1e7,y/1e7)
            gap=math.dist(p,METRES.transform(*s["point"]))
            if gap>150:
                raise ValueError("接続点が150mを超えています")
            s.update(node=i,gap_m=round(gap,1),checked=True,status="manual")
    g["sites"]=[s for s in g["sites"] if s["checked"]]
    return g

def check_routes(root,graph,mode):
    engine=root/"backend/routing/sagami3/engine.js"
    if not shutil.which("node"):
        raise ValueError("node --version を確認してください")
    with tempfile.TemporaryDirectory() as td:
        report=Path(td)/"result.json"
        subprocess.run(["node",HERE/"routes.cjs",engine,graph,compact(PAIRS),report,mode],check=True)
        return read(report)

def page(root,ctx,records):
    leaf=root/"frontend/node_modules/leaflet"
    replacements={"CSS":(leaf/"dist/leaflet.css").read_text(encoding="utf-8"),
       "JS":(leaf/"dist/leaflet.js").read_text(encoding="utf-8").split("//# sourceMappingURL=")[0],
       "LICENSE":html.escape((leaf/"LICENSE").read_text(encoding="utf-8")),
       "CTX":compact(ctx),"SAVED":compact(records),
       "APP":(HERE/"app.js").read_text(encoding="utf-8")}
    return re.sub(r"@@([A-Z]+)@@",lambda m:replacements[m.group(1)],(HERE/"map.html").read_text(encoding="utf-8"))

def main():
    arg=argparse.ArgumentParser()
    arg.add_argument("command",choices=["prepare","verify"])
    arg.add_argument("--project",type=Path,default=HERE.parents[1])
    arg.add_argument("--batch",type=lambda s:date.fromisoformat(s).isoformat(),default="2026-12-20")
    arg.add_argument("--edition",type=lambda s:date.fromisoformat(s).isoformat(),default="2026-12-21")
    arg.add_argument("--review",type=Path)
    arg.add_argument("--out",type=Path)
    a=arg.parse_args()
    root=a.project.resolve()
    out=(a.out or root/"data/processed/sagami3"/a.batch/"stage4"/a.edition).resolve()
    out.mkdir(exist_ok=True,parents=True)
    ctx,g,path=context(root,a.batch,a.edition)
    doc=read(a.review) if a.review else None
    approved=validate(doc,ctx) if doc else {}
    if a.command=="prepare":
        tests=check_routes(root,path,"provisional")
        write(out/"baseline.json",{"provisional":True,"rows":tests["rows"]})
        write(out/"review.html",page(root,ctx,doc["records"] if doc else {}))
        for s in ctx["sections"]:
            print(s["name"],"150m以内",len(s["points"]),"点")
        print("比較用の仮経路",sum(t["status"]=="ok" for t in tests["rows"]),"/ 6")
        print(out/"review.html")
        return
    if not doc:
        arg.error("verify には --review と保存した JSON を指定してください")
    version=digest(compact(doc).encode())[:12]
    dst=out/("review-"+version)
    dst.mkdir(exist_ok=True)
    restricted=restrict_graph(g,approved)
    with tempfile.TemporaryDirectory() as td:
        tmp=Path(td)/"graph.json"
        write(tmp,compact(restricted))
        tests=check_routes(root,tmp,"checked")
    rows=tests["rows"]
    complete=sum(all(any(t["station"]==s and t["event"]==h and t["status"]=="ok" for t in rows)
                         for h in ("flood","slide")) for s,d in PAIRS)
    status="review_complete" if complete==3 else "pending"
    write(dst/"record.json",doc)
    write(dst/"connections.local.json",{k:approved.get(k,{"disabled":True}) for k in INFO})
    write(dst/"routes.geojson",tests["lines"])
    write(dst/"summary.json",dict(status=status,review_only=True,checked=len(approved),pairs=complete,
          pending=[INFO[k][0] for k in INFO if k not in approved],rows=rows))
    if complete==3:
        write(dst/"graph.review.json",compact(restricted))
    for row in rows:
        print(row["station"],row["event"],row["status"],"閉鎖後",row.get("closure","-"))
    print("確認済み",len(approved),"/ 6  接続ペア",complete,"/ 3",status)
    print(dst)
    if not complete:
        print("仮接続への自動復帰はしません。最初に駅と目的地の1組を確認してください。")

if __name__=="__main__":
    main()
