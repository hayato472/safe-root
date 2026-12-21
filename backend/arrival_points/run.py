"""Safe Root / 施設の道路接続点を調べる。オフライン開発用。"""
import argparse
from collections import defaultdict
from datetime import date
import html
import importlib.util
import json
import math
from pathlib import Path
import re
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
PDF = "https://www.bousai.city.ebina.kanagawa.jp/wp-content/uploads/2024/03/"
SOURCES = {
    "OH33": (PDF+"nakasindenkomisen.pdf#page=10", "避難所運営マニュアル（PDF 10〜11ページ）",
             "市道12号線の横断歩道の南端から敷地への通路を確認。対岸の歩道や駐車場の通用口を安易に選ばない。"),
    "OH34": ("https://www.city.atsugi.kanagawa.jp/soshiki/10/285.html", "公民館の施設案内",
             "代表点の南側の生活道路と西側の道路を比較。歩行者用の門、駐車場の出入口、塀の切れ目を区別する。"),
    "OH32": (PDF+"kokubukomisen.pdf#page=10", "避難所運営マニュアル（PDF 10〜11ページ）",
             "北側の歩道と南側の道路の両方を照合。代表点に近いのは南側の線分。塀や敷地の裏側に注意。")
}

def base_module(root):
    spec = importlib.util.spec_from_file_location("access_v4", root/"backend/sagami3_access/run.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod

def checked_graph(root, base, edition, tmp, old, lib):
    # 出口ごとの通行制限はエッジ番号に依存する。作り直したグラフとの同一性も比較。
    folder = base/"station_exits"/edition
    build = root/"backend/station_exits/build.cjs"
    report = lib.read(folder/"exit-tests.json")
    if report["source_sha256"] != lib.digest(old.read_bytes()):
        raise ValueError("出口別グラフとSTEP 3.5が別版です")
    subprocess.run(["node", build, root, tmp], stdout=subprocess.DEVNULL, check=True)
    src = folder/"graph.exits.json"
    data = src.read_bytes()
    fresh = (tmp/src.name).read_bytes()
    if fresh != data or lib.read(tmp/"exit-tests.json") != report:
        raise ValueError("出口別のグラフまたはテストが一致しません。station_exits の build.cjs を再実行してください")
    return json.loads(data), lib.digest(data)

def inspect_points(ctx, g, lib):
    ids = g["nodes"]
    xy = [(x/1e7,y/1e7) for x,y in g["xy"]]
    metres = list(zip(*lib.METRES.transform(*zip(*xy))))
    incoming = defaultdict(set)
    for u,v,*_ in g["edges"]:
        if u != v:
            incoming[ids[v]].add(ids[u])
    lookup = {s["id"]: s for s in ctx["sections"]}
    sections = []
    for station, ident in lib.PAIRS:
        s = lookup[ident]
        s["guide"],s["guide_name"],extra = SOURCES[station]
        s["hint"] += " " + extra
        p = lib.METRES.transform(*s["point"])
        for candidate in s["points"]:
            neighbours = sorted(incoming[candidate["id"]])
            candidate["incoming"] = neighbours
            if not neighbours:
                candidate["reason"] = "出口別グラフに進入可能な辺がありません"
        # 代表点に最も近い線分上の点。仮想ノードは追加しない。
        best = math.inf
        for u,v,*_ in g["edges"]:
            ax,ay = metres[u]
            bx,by = metres[v]
            dx,dy = bx-ax,by-ay
            den = dx*dx + dy*dy
            if not den:
                continue
            t = min(1,max(0,((p[0]-ax)*dx + (p[1]-ay)*dy)/den))
            dist = math.hypot(ax+dx*t-p[0], ay+dy*t-p[1])
            if dist < best:
                best = dist
                loc = [round(a+(b-a)*t,7) for a,b in zip(xy[u],xy[v])]
                s["projection"] = dict(point=loc, gap_m=round(dist,1), segment=[ids[u],ids[v]])
        orig = next(q for q in s["points"] if q["current"])
        s["inbound_count"] = len(orig["incoming"])
        s["origin_gap_m"] = orig["gap"]
        s["origin_node"] = orig["id"]
        s["station"] = station
        sections.append(s)
    ctx["sections"] = sections

def selection(doc, ctx, lib, mode):
    if not doc:
        if mode != "prepare":
            raise ValueError("--review で arrival-review.json を指定してください")
        return {}
    approved = lib.validate(doc,ctx)
    if doc.get("exit_sha256") != ctx["exit_sha256"] or set(doc["records"])-set(dict(lib.PAIRS).values()):
        raise ValueError("出口別グラフが異なる記録です。今回の画面で保存した arrival-review.json を使ってください")
    results = {}
    for s in ctx["sections"]:
        ident = s["id"]
        rec = doc["records"].get(ident)
        if not rec:
            continue
        node = rec.get("osm_node")
        if node is None and rec.get("status") == "pending":
            continue
        pt = next((q for q in s["points"] if q["id"]==node), None)
        if type(node) is not int or not pt or pt["reason"] or rec.get("status") not in ("pending","confirmed"):
            raise ValueError(s["name"]+" の候補を選び直してください")
        if mode=="compare" or (mode=="verify" and ident in approved):
            results[ident] = dict(osm_node=node,point=pt["point"],gap_m=pt["gap"],
                                  confirmed=mode=="verify",incoming=pt["incoming"])
    return results

def geometry(g, report, ctx):
    def loc(i):
        x,y = g["xy"][i]
        return [x/1e7,y/1e7]
    labels = {o["id"]:o["name"] for o in g["stations"]}
    features = []
    for s in ctx["sections"]:
        s["routes"] = []
        for row in report["rows"]:
            if row["site"] != s["id"]:
                continue
            item = dict(label=labels[row["station"]],event=row["event"],status=row["status"],
                        node=row.get("osm_node"))
            s["routes"].append(item)
            for scenario in ["normal","middle","last"]:
                part = row.get(scenario)
                if not part:
                    continue
                item[scenario] = dict(status=part["status"])
                if "blocked_edge" in part:
                    u,v = g["edges"][part["blocked_edge"]][:2]
                    item[scenario]["blocked"] = [loc(u),loc(v)]
                if part["status"]!="ok":
                    continue
                route = part["adjusted"]
                lines = route["edges"]
                coords = [loc(g["edges"][lines[0]][0])] + [loc(g["edges"][i][1]) for i in lines]
                item[scenario].update(line=coords,m=route["m"],overlap=route["overlap_m"])
                props = dict(mode=report["mode"],review_only=True,station=row["station"],
                             event=row["event"],site=s["id"],scenario=scenario,osm_node=row["osm_node"],
                             adjusted_m=route["m"],overlap_m=route["overlap_m"],opening_status="unknown")
                features.append(dict(type="Feature",properties=props,
                                     geometry=dict(type="LineString",coordinates=coords)))
    return dict(type="FeatureCollection",features=features,review_only=True,
                attribution="© OpenStreetMap contributors (ODbL) ・ 国土地理院 ・ 国土交通省")

def page(root, lib, ctx, records, mode):
    # 既存の確認画面を再利用する。版が合わない場合は不完全な画面を生成せず停止。
    def replace_once(s,a,b):
        if s.count(a)!=1:
            raise ValueError("sagami3_access の画面が変更されています。互換性を確認してください "+a[:32])
        return s.replace(a,b)
    template = (lib.HERE/"map.html").read_text(encoding="utf8")
    app = (lib.HERE/"app.js").read_text(encoding="utf8")
    addon = (HERE/"map.js").read_text(encoding="utf8")
    header = {"prepare":"元の仮点","compare":"選択点の試算","verify":"確認記録の検査"}[mode]
    panel = """
    <a id="manual" target="_blank" rel="noopener noreferrer"></a>
    <div class="box" id="stats"></div>
    <div class="row"><a id="photo" target="_blank" rel="noopener noreferrer">地理院地図の写真で周辺を見る ↗</a>
    <button id="zoom">到着点付近</button></div>
    <h2>経路の検査　／　"""+header+"""</h2>
    <select id="route" aria-label="起点と災害"></select>
    <select id="scenario" aria-label="通行止め条件"><option value="normal">通常</option>
    <option value="middle">中間の1区間を閉鎖</option><option value="last">最後の1区間を閉鎖</option></select>
    <div id="distance" class="box"></div>
    <button id="wide">経路全体</button>
    <p class="note">緑線は計算済みの重み付き経路、赤の破線は閉鎖区間。紫の円は道路線分上の参考点です。点を変更したら保存して compare で再計算します。地図の空白には未収録の塀や建物があり得ます。</p>
    """
    for a,b in [
        ("STEP 4　接続点の確認","施設側の接続　／　"+header),
        ("出口・入口の照合","施設入口と道路を照合"),
        ("0 / 6","0 / 3"),
        ('<p id="hint" class="warn"></p>','<p id="hint" class="warn"></p>'+panel),
        ("改札外の歩道を一般の人が通行できる","選択点から入口まで一般の歩行者が通れる"),
        ("出口名、階、道路のどちら側か","入口名、階、道路のどちら側か"),
        ("構内図のURLや現地確認の記録、接続先までの歩行動線","写真や図面の出典、道路点から入口までの動線、確認できた範囲"),
        ("タグだけでは目的の出入口か判断できません。","地図上の丸をクリックして選べます。タグだけでは目的の出入口か判断できません。"),
        ("背景は現在の道路・施設の利用可否を示しません。","経路は国土交通省のハザード情報を用いた試算。背景は現在の道路・施設の利用可否を示しません。")]:
        template = replace_once(template,a,b)
    for a,b in [
        ('n+" / 6"','n+" / 3"'),
        ('i%2===0?"駅構内図 ↗":"市の施設案内 ↗"','"市の施設案内 ↗"'),
        ('a.download="access-review.json"','a.download="arrival-review.json"'),
        ('else if(!s.points.some(p=>p.current))$("candidate").selectedIndex=-1;',
         'else { $("candidate").selectedIndex=-1; }'),
        ('"OSM "+p.id+"　"+p.flag','"OSM "+p.id+"　"+p.flag,"接続元 "+p.incoming.length+" 点"'),
        ('function show(i){',addon+'\n  function show(i){'),
        ('display(current());','renderReport(s);display(current());')]:
        app = replace_once(app,a,b)
    leaf = root/"frontend/node_modules/leaflet"
    sub = dict(CSS=(leaf/"dist/leaflet.css").read_text(encoding="utf8"),
               JS=(leaf/"dist/leaflet.js").read_text(encoding="utf8").split("//# sourceMappingURL=")[0],
               LICENSE=html.escape((leaf/"LICENSE").read_text(encoding="utf8")),
               CTX=lib.compact(ctx),SAVED=lib.compact(records),APP=app)
    return re.sub(r"@@([A-Z]+)@@",lambda m:sub[m[1]],template)

def execute(a):
    root = a.project.resolve()
    lib = base_module(root)
    base = root/"data/processed/sagami3"/a.batch
    destination = (a.out or base/"arrival_points"/a.edition).resolve()/a.mode
    ctx,_,old = lib.context(root,a.batch,a.edition)
    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        g,ctx["exit_sha256"] = checked_graph(root,base,a.edition,tmp,old,lib)
        inspect_points(ctx,g,lib)
        doc = lib.read(a.review) if a.review else None
        selected = selection(doc,ctx,lib,a.mode)
        lib.write(tmp/"config.json",dict(mode=a.mode,pairs=dict(lib.PAIRS),selected=selected))
        subprocess.run(["node",HERE/"check.cjs",root,tmp/"graph.exits.json",tmp/"config.json",tmp/"results.json"],check=True)
        report = lib.read(tmp/"results.json")
    report.update(batch=a.batch,edition=a.edition,exit_sha256=ctx["exit_sha256"],selected=selected,
                  review_sha256=lib.digest(a.review.read_bytes()) if a.review else None,
                  note="開発専用。施設代表点への直線は経路に加えない。開設状況・実地の安全は不明。")
    rows = report["rows"]
    summary = dict(total=len(rows),pending=sum(x["status"]=="pending" for x in rows))
    for key in ("normal","middle","last"):
        summary[key] = sum(x.get(key,{}).get("status")=="ok" for x in rows)
    report["summary"] = summary
    geo = geometry(g,report,ctx)
    screen = page(root,lib,ctx,doc["records"] if doc else {},a.mode)
    destination.mkdir(exist_ok=True,parents=True)
    for s in ctx["sections"]:
        print(s["name"],"元の点",s["origin_node"],"代表点から",s["origin_gap_m"],"m  接続元",s["inbound_count"],"点")
    for x in rows:
        if x["status"]!="pending" and any(x.get(k,{}).get("status")!="ok" for k in ("normal","middle","last")):
            print(x["station"],x["event"],"要点検",[(k,x[k]["status"]) for k in ("normal","middle","last") if k in x and x[k]["status"]!="ok"])
    lib.write(destination/"candidates.json",[{k:v for k,v in s.items() if k not in ("routes","lines")} for s in ctx["sections"]])
    lib.write(destination/"routes.geojson",lib.compact(geo))
    lib.write(destination/"review.html",screen)
    lib.write(destination/"report.json",report)
    print("通常 {normal}/{total}　中間閉鎖 {middle}/{total}　末端閉鎖 {last}/{total}　計算対象外 {pending}".format(**summary))
    if a.mode=="verify":
        print("記録確認済み",len(selected),"/ 3 施設。現地の安全や開設は判定しません")
    else:
        print("仮の到着点を使った試算。施設入口の確認には含めません")
    print("開発専用",destination/"review.html")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode",choices=["prepare","compare","verify"])
    parser.add_argument("--project",type=Path,default=HERE.parents[1])
    parser.add_argument("--batch",type=lambda s:date.fromisoformat(s).isoformat(),default="2026-12-20")
    parser.add_argument("--edition",type=lambda s:date.fromisoformat(s).isoformat(),default="2026-12-21")
    parser.add_argument("--review",type=Path)
    parser.add_argument("--out",type=Path)
    try:
        execute(parser.parse_args())
    except (ValueError,KeyError,TypeError,OSError,subprocess.CalledProcessError) as exc:
        parser.exit(1,"検査を中止しました。古い出力は使用しないでください。\n"+str(exc)+"\n")
