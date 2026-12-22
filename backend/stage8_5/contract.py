"""STEP 8.5 検査専用。STEP 8 の経路の状態だけを返す。"""
from pathlib import Path
import csv
import hashlib
import io
import json
import re
from collections import Counter
from dataclasses import dataclass

BATCH, EDITION = "2026-12-20", "2026-12-21"
MANIFEST = "5c059b8e701e61b70a4b5bd2205d5183379b85ad3b4a8acc1af02a05a4b683a5"
DATASET = "step8-" + MANIFEST[:16]
SCHEMA = "safe-root.route-status.v1"
EVENTS = ("flood", "slide")
FIELDS = {"request_id","dataset","origin_id","event","site_id"}
HELD = {"road_conflict","graph_gap","station_trial_only"}
TRIAL = "mapped_avoidance_trial"
REASONS = {TRIAL, "origin_zone_contact", "destination_zone_contact", "no_departure_edge",
           "excluded_edges_block_route", "network_disconnected"}
HTTP = {k:200 for k in REASONS | {"origin_unverified","site_not_eligible","no_eligible_site"}}
HTTP.update(invalid_request=400,unknown_origin=404,unknown_site=404,
            version_mismatch=409,request_too_large=413,unsupported_media=415,
            unknown_event=422,data_unavailable=503,internal_error=500)


class DataError(ValueError):
    pass


def require(ok,msg):
    if not ok:
        raise DataError(msg)


def digest(b):
    return hashlib.sha256(b).hexdigest()


def unique(pairs):
    obj=dict(pairs)
    if len(obj)!=len(pairs):
        raise ValueError("JSON キー重複")
    return obj


def parse(b):
    return json.loads(b.decode("utf-8-sig"),object_pairs_hook=unique)


def source(root):
    return Path(root)/"data/processed/sagami3"/BATCH/"stage8"/EDITION


def get_files(folder):
    # 先に固定版の照合値を確認。検査したバイト列からのみデコードし、直前の成功結果へ戻さない。
    blob=(folder/"checksums.json").read_bytes()
    require(digest(blob)==MANIFEST,"STEP 8 の出力版が異なります")
    hashes=parse(blob)
    files={}
    for name in ("summary.json","point-audit.json","comparison8.csv","trials.json","flood-diagnostic.json"):
        data=(folder/name).read_bytes()
        require(digest(data)==hashes[name],f"{name} が照合値と異なります")
        files[name]=data
    return files


def validate_request(q):
    return (type(q) is dict and set(q)==FIELDS and
            all(type(v) is str and 1<=len(v)<=80 for v in q.values()) and
            re.fullmatch(r"[A-Za-z0-9_-]{1,64}",q["request_id"]) is not None and
            re.fullmatch(r"[A-Za-z0-9_.-]+",q["dataset"]) is not None and
            re.fullmatch(r"(?:node/[0-9]{1,18}|OH[0-9]{2}-[A-Z]+)",q["origin_id"]) is not None and
            re.fullmatch(r"emergency:E[0-9]{1,18}",q["site_id"]) is not None and
            re.fullmatch(r"[a-z_]{1,32}",q["event"]) is not None)


def reply(status,q=None,*,origin_contact=None,destination_contact=None,reason=None):
    # 許可リストだけで組み立てる。経路・座標・距離・過去の計算結果を展開しない。
    if status not in HTTP:
        status="data_unavailable"
        origin_contact=destination_contact=reason=None
    selection={k:q[k] for k in ("origin_id","event","site_id")} if q else None
    return HTTP[status],{
        "schema":SCHEMA, "dataset":DATASET, "request_id":q["request_id"] if q else None,
        "selection":selection, "status":status, "reason":reason, "origin_contact":origin_contact,
        "destination_contact":destination_contact,"review_only":True,"coverage_confirmed":False,
        "opening_status":"unknown","public_guidance":False,"guidance":None,
    }


@dataclass
class Catalog:
    pairs: dict
    origins: dict
    sites: dict
    eligible: dict
    held: dict
    audit: dict

    def resolve(self,q):
        if not validate_request(q):
            return reply("invalid_request")
        if q["dataset"]!=DATASET:
            return reply("version_mismatch",q)
        o,k,s=q["origin_id"],q["event"],q["site_id"]
        if k not in EVENTS:
            return reply("unknown_event",q)
        if o in self.held:
            return reply("origin_unverified",q,reason=self.held[o])
        if o not in self.origins:
            return reply("unknown_origin",q)
        if s not in self.sites:
            return reply("unknown_site",q)
        if not self.eligible.get(k):
            return reply("no_eligible_site",q)
        if s not in self.eligible[k]:
            return reply("site_not_eligible",q)
        record=self.pairs.get((o,k,s))
        if record is None:
            return reply("data_unavailable",q)
        status,a,b=record
        if (status not in REASONS or type(a) is not bool or type(b) is not bool or
            ((a or b) and status!=("origin_zone_contact" if a else "destination_zone_contact")) or
            (not (a or b) and status in {"origin_zone_contact","destination_zone_contact"})):
            return reply("data_unavailable",q)
        return reply(status,q,origin_contact=a,destination_contact=b)


def load(folder):
    raw=get_files(folder)
    meta=parse(raw["summary.json"])
    trials=parse(raw["trials.json"])
    points=parse(raw["point-audit.json"])
    diag=parse(raw["flood-diagnostic.json"])
    require(meta["stage"]=="8" and meta["batch"]==BATCH and meta["edition"]==EDITION
            and meta["source_version"]==trials["version"],"取得版が不一致")
    for obj in (meta,trials):
        require(obj["review_only"] is True and obj["guidance"] is None and obj["public_guidance"] is False
                and obj["coverage_confirmed"] is False and obj["opening_status"]=="unknown","用途が不一致")
    require(points["review_only"] is True and diag["review_only"] is True and diag["guidance"] is None,"検査用の指定がありません")
    refs={}
    origins={}
    sites={}
    rows=csv.reader(io.StringIO(raw["comparison8.csv"].decode("utf-8-sig")))
    header=next(rows)
    require(len(header)==17 and header[5]=="試験状態","CSV列が不一致")
    for row in rows:
        require(len(row)==len(header),"CSVの列数が不正")
        o,name,k,s,target,status,a,b=row[:8]
        key=(o,k,s)
        require(k in EVENTS and a in ("True","False") and b in ("True","False") and key not in refs,"CSVの対象が不正")
        require(origins.setdefault(o,name)==name and sites.setdefault(s,target)==target,"名称不一致")
        refs[key]=(status,a=="True",b=="True")
    pairs={}
    eligible={k:set() for k in EVENTS}
    for trial in trials["trials"]:
        o,k=trial["id"],trial["event"]
        for x in trial["rows"]:
            s=x["id"]
            key=o,k,s
            st=x["status"]
            def contact(item):
                p=points["points"][item][k]
                require(set(p)=={"road","reference"} and set(p.values())<={"inside","outside","boundary"},"地点判定が不正")
                return any(v!="outside" for v in p.values())
            a,b=contact(o),contact(s)
            require(x["origin_contact"] is a and x["destination_contact"] is b,"地点判定と経路の不一致")
            require(key not in pairs and refs.get(key)==(st,a,b) and st in REASONS,"試験結果・比較表の不一致")
            if st==TRIAL:
                p=x["candidate"]
                require(not a and not b and p["overlap_mm"]==0 and p["contacts"]==0,"区域接触のある候補")
            else:
                require(x["candidate"] is None,"候補を出せない状態で候補があります")
            pairs[key]=(st,a,b)
            eligible[k].add(s)
    require(len(pairs)==len(refs)==meta["pairs_checked"]==264 and len(sites)==13 and len(origins)==11,"対象件数の不一致")
    for k in EVENTS:
        require(len(eligible[k])==12 and all((o,k,s) in pairs for o in origins for s in eligible[k]),"組合せの欠落")
        require(Counter(v[0] for t,v in pairs.items() if t[1]==k)==meta["events"][k]["status_counts"],"状態数不一致")
    held={x["id"]:x["reason"] for x in trials["held"] if x["guidance"] is None}
    require(len(held)==len(trials["held"])==8 and not set(held)&set(origins) and set(held.values())<=HELD,"保留一覧の不一致")
    expected={(o,s) for (o,k,s),(st,a,b) in pairs.items() if k=="flood" and a and not b}
    seen=set()
    for row in diag["results"]:
        key=row["origin"],row["site"]
        require(row["analysis_only"] is True and row["guidance"] is None and key in expected and key not in seen,
                "洪水分析と試験対象の不一致")
        require(row["status"]=="no_single_exit" or
                (row["status"]=="exposure_remains" and row["overlap_mm"]>0),"洪水分析状態が不正")
        seen.add(key)
    require(seen==expected and len(seen)==22,"洪水分析対象の欠落")
    # 洪水分析結果は照合で使い切る。応答用のカタログに距離や診断結果を保持しない。
    audit={"verified_pairs":len(pairs),"flood_diagnostic_excluded":len(seen),
           "both_contact":sum(a and b for _,a,b in pairs.values())}
    return Catalog(pairs,origins,sites,eligible,held,audit)
