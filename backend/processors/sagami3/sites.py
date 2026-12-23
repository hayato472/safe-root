"""指定の役割を残したまま、国土地理院の地点と自治体の原表を照合する。"""
import csv
import io
import json
import math
import re
import unicodedata
from collections import defaultdict

import geopandas as gpd
import shapely as sh
from pyproj import Geod
from hazards import METRIC

KINDS = {"flood":"洪水", "slide":"崖崩れ、土石流及び地滑り", "quake":"地震",
         "inland":"内水氾濫","fire":"大規模な火事","surge":"高潮","tsunami":"津波","volcano":"火山現象"}
EARTH = Geod(ellps="WGS84")


def norm(val):
    # 校庭、校舎、体育館、階数などの区別を削らない
    text=unicodedata.normalize("NFKC",str(val or ""))
    return re.sub(r"\s+","",text).translate(str.maketrans("−‐–—","----"))


def read_csv(path):
    b=path.read_bytes()
    try:
        s=b.decode("utf-8-sig")
    except UnicodeDecodeError:
        s=b.decode("cp932")
    return list(csv.reader(io.StringIO(s,newline="")))


def dict_rows(p):
    h,*rows=read_csv(p)
    for i,row in enumerate(rows,2):
        if any(row):
            if len(row)!=len(h):
                raise ValueError(f"{p.name} {i}行の列数が異なります")
            yield i,dict(zip(h,row))


def point(rec):
    try:
        x,y=float(rec["経度"]),float(rec["緯度"])
        if math.isfinite(x) and math.isfinite(y) and 120<x<155 and 20<y<50:
            return x,y
    except (ValueError,TypeError,KeyError):
        pass
    return None


def flag(raw):
    return {"1": True, "0": False, "": False}.get(norm(raw)) if raw is not None else None


def examine_sources(paths,cfg):
    city, pref = defaultdict(list),defaultdict(list)
    for tag,code in [("atsugi","14212"),("ebina","14215")]:
        for i,z in dict_rows(paths[tag]):
            if tag=="atsugi":
                role="emergency"
            else:
                role={"指定緊急避難場所":"emergency","指定避難所":"shelter",
                      "福祉避難所":"welfare"}.get(norm(z["備考"]))
            if not role:
                continue
            city[code,role,norm(z["名称"])].append(dict(row=i,ref=z["ID"],xy=point(z),
                 address=z["所在地_連結表記"],flags={k:flag(z.get("災害種別_"+v)) for k,v in KINDS.items()}))
    city_codes={v:k for k,v in cfg["cities"].items()}
    for role in ("emergency","shelter"):
        # 県の指定一般避難所CSVは住所が3列に分かれ、空の列名が重複している。
        header,*data=read_csv(paths["pref_"+role])
        if header[1]!="市町村名" or header[5] not in {"施設・場所名","施設名"} or (
            header[7]!="洪水" if role=="emergency" else header[8]!="所在地"):
            raise ValueError("県CSVの列順が変わりました。確認が必要です")
        for i,row in enumerate(data,2):
            if len(row)<9 or row[1] not in city_codes:
                continue
            z=dict(zip(header,row))
            addr=row[6] if role=="emergency" else "".join(row[6:9])
            pref[city_codes[row[1]],role,norm(row[5])].append(dict(row=i,ref=row[0],address=addr,
                 flags={k:flag(z.get(v)) for k,v in KINDS.items()},date=z.get("最終更新日","")))
    return city,pref


def match(index,key,addr):
    items=index.get(key,[])
    if not items:
        return None,"no_match"
    at_addr=[z for z in items if norm(z["address"]) and norm(z["address"])==norm(addr)]
    if len(at_addr)==1:
        return at_addr[0],"name_address"
    if len(items)==1:
        return items[0],"name_only"
    return None,"ambiguous"


def build(paths,folder,out,cfg,roads):
    city,pref=examine_sources(paths,cfg)
    core,outer=map(lambda k:sh.box(*cfg[k]),("core","outer"))
    boundary=gpd.read_file(folder/"boundary.geojson").to_crs(4326)
    bounds={k:sh.union_all(g.geometry.to_numpy()) for k,g in boundary.groupby("N03_007")}
    used=set()
    summary={}
    issues=[]
    coords=roads.geometry.to_numpy()
    tree=sh.STRtree(coords)
    for role in ["emergency","shelter"]:
        source="gsi_"+role
        fc=json.loads((folder/(source+"_review.geojson")).read_text(encoding="utf-8"))
        original=dict(dict_rows(paths[source]))
        sites=[]
        seen=set()
        for f in fc["features"]:
            z=f["properties"]
            n=z["source_row"]
            rec=original[n]
            if any(z.get(k)!=v for k,v in rec.items()):
                raise ValueError("GSIの原本と確認用データが一致しません。review を再実行してください")
            if not point(rec):
                raise ValueError(f"{source} {n} 行の座標が不正です")
            x,y=point(rec)
            pin=sh.Point(x,y)
            if not outer.covers(pin):
                raise ValueError("範囲が変わっています。review を再実行してください")
            code=z["municipality_from_address"]
            title,addr=rec["施設・場所名"],rec["住所"]
            uid=rec["共通ID"].strip()
            if not uid or uid in seen:
                raise ValueError(f"{source} 共通IDの重複または欠損 {n}")
            seen.add(uid)
            limited=bool(norm(rec.get("受入対象者")))
            key=code,"welfare" if limited else role,norm(title)
            why=[]
            if not bounds[code].covers(pin):
                why.append("市境と住所の不一致")
            note=rec.get("備考","")
            if note: why.append("備考あり")
            if limited: why.append("受入対象者の指定あり")
            props=dict(id=role+":"+uid,common_id=uid,role=role,name=title,address=addr,
                municipality_code=code,zone="core" if core.covers(pin) else "margin",
                source=source,source_row=n,notes=note,eligible_group=rec.get("受入対象者",""),
                restriction=rec.get("その他市町村長が必要と認める事項",""),opening_status="unknown")
            if props["restriction"]: why.append("市町村の条件あり")
            if role=="emergency":
                for en,ja in KINDS.items():
                    props[en]=flag(rec.get(ja))
                    if props[en] is None: why.append(ja+"不明")
            for label,index in [("city",city),("pref",pref)]:
                # 厚木市CSVは緊急避難場所のみ、県の避難所CSVは一般のみ。
                if (label=="city" and code=="14212" and role=="shelter") or (label=="pref" and limited):
                    props[label+"_match"]="out_of_scope"
                    continue
                item,state=match(index,key,addr)
                props[label+"_match"]=state
                if state!="name_address":
                    why.append(("市" if label=="city" else "県")+{"name_only":"の住所を確認","no_match":"に同名なし","ambiguous":"に同名複数"}[state])
                if item is None:
                    continue
                props[label+"_row"]=item["row"]
                props[label+"_address"]=item["address"]
                props[label+"_ref"]=item["ref"]
                if label=="city":
                    if state=="name_address":
                        used.add((code,item["row"]))
                    if item["xy"]:
                        dist=abs(EARTH.inv(x,y,*item["xy"])[2])
                        props["city_lon"],props["city_lat"]=item["xy"]
                        props["city_distance_m"]=round(dist,1)
                        if dist>50: why.append("座標差50m超")
                    else:
                        why.append("市の座標不明")
                else:
                    props["pref_date"]=item["date"]
                    if role=="emergency" and item["ref"]!=uid:
                        why.append("県と共通ID不一致")
                if role=="emergency":
                    for en,ja in KINDS.items():
                        val=item["flags"][en]
                        props[label+"_"+en]=val
                        if val is None or val!=props[en]:
                            why.append(("市" if label=="city" else "県")+"の"+ja+"を照合")
            props["review_reasons"]=" / ".join(why)
            sites.append(dict(type="Feature",geometry=sh.geometry.mapping(pin),properties=props))
        if not sites:
            raise ValueError(f"{source} の対象地点がありません")
        xy=gpd.GeoSeries.from_xy([x["geometry"]["coordinates"][0] for x in sites],
                                 [x["geometry"]["coordinates"][1] for x in sites],crs=4326).to_crs(METRIC)
        distances=sh.distance(xy.to_numpy(),coords[tree.nearest(xy.to_numpy())])
        for f,dist in zip(sites,distances):
            q=f["properties"]
            q["nearest_edge_m"]=round(float(dist),1)
            if dist>50:
                q["review_reasons"]=(q["review_reasons"]+" / 徒歩道路まで50m超").strip(" /")
            q["review_required"]=bool(q["review_reasons"])
            if q["review_required"]:
                issues.append({k:q[k] for k in ["id","role","municipality_code","name","source_row","review_reasons"]})
        name="emergency_sites" if role=="emergency" else "shelters"
        (out/(name+".geojson")).write_text(json.dumps(dict(type="FeatureCollection",features=sites),
            ensure_ascii=False,allow_nan=False),encoding="utf-8")
        summary[name]=dict(rows=len(sites),review=sum(f["properties"]["review_required"] for f in sites),
            core=sum(f["properties"]["zone"]=="core" for f in sites),
            restricted=sum(bool(f["properties"]["eligible_group"]) for f in sites))
    unmatched=[]
    for (code,role,title),lst in city.items():
        for item in lst:
            if (code,item["row"]) in used:
                continue
            xy=item["xy"]
            if xy and not outer.covers(sh.Point(*xy)):
                continue
            unmatched.append(dict(municipality_code=code,role=role,name=title,city_row=item["row"],
                                  city_id=item["ref"],address=item["address"],coordinates=xy))
    report=dict(gsi_to_review=issues,city_unmatched_or_uncertain=unmatched)
    (out/"site_review.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
    summary["city_unmatched_or_uncertain"]=len(unmatched)
    return summary
