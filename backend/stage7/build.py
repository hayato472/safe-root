"""STEP 7. 乗降点から道路に下ろした投影点を試験グラフに追加する。原本は読み取り専用。"""
import argparse
from collections import defaultdict, Counter
import csv
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

import numpy as np
import pandas as pd
import shapely as sh

HERE = Path(__file__).resolve().parent
BATCH, EDITION = "2026-12-20", "2026-12-21"
VERSION = "481a9db53b7f6e87b3a4cb7808a87ef0a485d71d9900daa60b6776cc3d0a0330"
EXP = "node/5442957304"
LOCK = {
    "backend/stage6_5/run.py": "eae1272b8afe195a553e128a928c32e1c5442cd2e9005d16ace02fbdcca587fb",
    "backend/processors/sagami3/hazards.py": "ff62a1d6f2ef457de835bf6b24f323d3d7c4a5cbb2b45661a475cc5e8b2f5958",
    "data/processed/sagami3/2026-12-20/stage2/summary.json": "5331e4585ae18f2c146c2fc0c942691183b4e3d5e4278a0243d7f103c800bfd8"
}
PREVIOUS = {
    "summary.json": "881b291a21921c4acb610ca0584ef342b16fa5d5473cf58c80968720ed92321f",
    "stops.json": "1546054d0e5195a2a647c03a29b03ec8543e5075865d5e7eb17ae5b34b228b6e",
    "deck.json": "7252d8ddfe66024fd46febedb2e5d015f9adbc56ead3e8c0ab63be6d423e58ea"
}


def check(condition, error):
    if not condition:
        raise ValueError(error)


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def unique(items):
    d = dict(items)
    check(len(d)==len(items), "JSONキーが重複しています")
    return d


def read(path):
    return json.loads(path.read_text("utf-8-sig"),object_pairs_hook=unique)


def write(path, doc, compact=False):
    opts = {"separators":(",",":")} if compact else {"indent":2}
    path.write_text(json.dumps(doc,ensure_ascii=False,allow_nan=False,**opts),encoding="utf-8")


def module(path):
    spec=importlib.util.spec_from_file_location("sr7_"+path.stem,path)
    mod=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def verify(files):
    for p,value in files.items():
        check(p.is_file() and sha(p)==value, f"入力がないか検査した版と異なります。{p}")


def check_notes(doc, expected):
    check(doc.get("schema")=="safe-root-6.5-notes-1" and doc.get("review_only") is True and
          doc.get("version")==VERSION,"メモの版または用途が一致しません")
    notes=doc["notes"]
    check(isinstance(notes,dict) and set(notes)==expected, "メモの対象IDが今回の19地点と異なります")
    for key,n in notes.items():
        check(isinstance(n,dict) and n.get("state") in ("possible","hold","exclude") and
              isinstance(n.get("memo"),str) and 0<len(n["memo"].strip())<=600,f"メモの状態・記録を確認してください {key}")
    return {k:v["state"] for k,v in notes.items()}


def load_data(root,base,notes):
    prev=base/"stage6_5"/EDITION
    files={root/k:v for k,v in LOCK.items()}
    files.update({prev/k:v for k,v in PREVIOUS.items()})
    verify(files)
    stage=module(root/"backend/stage6_5/run.py")
    hazards=module(root/"backend/processors/sagami3/hazards.py")
    paths,g,ex=stage.inputs(root,base)
    files.update({v:stage.LOCK[k] for k,v in paths.items()})
    src=read(base/"stage2/summary.json")["source_sha256"]
    for label in ["flood10","flood20","landslide"]:
        p=base/(label+".geojson")
        files[p]=src[p.relative_to(root).as_posix()]
    check(notes.is_file(),"connections-review.json が見つかりません。--review で保存場所を指定してください")
    files[notes]=sha(notes)
    verify(files)
    summary=read(prev/"summary.json")
    stops=read(prev/"stops.json")
    deck=read(prev/"deck.json")
    check(all(z["version"]==VERSION and z["review_only"] is True for z in (summary,stops,deck)) and
          summary["automatic_connections"]==0 and summary["odpt_joined"] is False and
          summary["opening_status"]=="unknown","STEP 6.5 の版が違います")
    selected=[x for x in stops["stops"] if x["reason"] in ("segment","disconnected")]
    expected={x["id"] for x in selected+ex}
    check(len(expected)==19 and EXP in expected,"地点IDの数が一致しません")
    states=check_notes(read(notes),expected)
    old=read(paths["graph"])
    return stage,hazards,paths,g,old["stations"],selected,states,deck,files


def classify(state, contact):
    if state!="possible":
        return "review_"+state
    return "road_conflict" if contact else "split_trial"


def plan(stage,g,paths,selected,states):
    xy=stage.project(np.asarray(g["xy"])/1e7)
    tags,avoid,obs,kinds=stage.road_data(paths,g)
    lines=stage.walk_pairs(g)
    tree=sh.STRtree(sh.linestrings(xy[np.asarray(lines)]))
    blockers=sh.STRtree(obs)
    bypair=defaultdict(list)
    for j,e in enumerate(g["edges"]):
        bypair[stage.pair(*e[:2])].append(j)
    blocked={int(a):{g["edges"][j][1] for j in ids} for a,ids in g["rules"].items()}
    jobs=defaultdict(list)
    records=[]
    graph_segments=list(bypair)
    streets=sh.STRtree(sh.linestrings(xy[np.asarray(graph_segments)]))
    for s in selected:
        sid=s["id"]
        if sid==EXP:
            continue
        p=sh.Point(*stage.METRIC.transform(*s["point"]))
        hits=tree.query_nearest(p,all_matches=True)
        check(len(hits)==len(s["projections"])==1, "最寄り区間が一意ではありません "+sid)
        z=s["projections"][0]
        a,b=lines[hits[0]]
        road=tree.geometries[hits[0]]
        d=road.project(p)
        foot=road.interpolate(d)
        check([g["nodes"][a],g["nodes"][b]]==z["nodes"] and
              foot.distance(sh.Point(*stage.METRIC.transform(*z["point"])))<0.002 and
              abs(foot.distance(p)-s["nearest_segment_m"])<=0.001 and foot.distance(p)<=30 and
              0<d<road.length, "投影位置の再現に失敗 "+sid)
        touch=stage.touches(blockers,kinds,p.coords[0],foot.coords[0])
        check(touch==z["contact"],"接触判定が一致しません "+sid)
        status=classify(states[sid],touch)
        link=sh.LineString([p,foot])
        crossings=[]
        for j in streets.query(link,predicate="intersects"):
            pair=graph_segments[j]
            if pair==(a,b):
                continue
            for t in tags[pair]:
                if t.get("highway") in ("tertiary","secondary","primary","unclassified","residential","service"):
                    crossings.append(dict(name=t.get("name:ja") or t.get("name","名称不明"),
                        road_class=t.get("highway"),osm=[g["nodes"][v] for v in pair],
                        offset_m=round(float(streets.geometries[j].intersection(link).distance(p)),3)))
        check(not crossings or touch, "車道検査の不一致 "+sid)
        rec=dict(id=sid,name=s["name"],ref=s["ref"],state=states[sid],status=status,point=s["point"],
                 projected=z["point"],distance_m=s["nearest_segment_m"],parent_osm=z["nodes"],
                 contact=touch,crossings=crossings,alternatives_30m=len(tree.query(p,predicate="dwithin",distance=30)),
                 checked=False,link_added=False)
        records.append(rec)
        if status!="split_trial":
            continue
        # 今回採用する全区間は両方向が許可された単一の歩行区間。並行辺、片方向、制限のある区間は停止。
        ids=bypair[a,b]
        check(len(ids)==2 and {(g["edges"][j][0],g["edges"][j][1]) for j in ids}=={(a,b),(b,a)}
              and g["edges"][ids[0]][2:]==g["edges"][ids[1]][2:]
              and a in blocked and b in blocked and b not in blocked[a] and a not in blocked[b]
              and not (g["edges"][ids[0]][7]&5) and not ({a,b}&avoid),
              "区間の方向・並行辺・出発制限を確認 "+sid)
        jobs[a,b].append((d,foot,rec))
    return xy,records,jobs,bypair,tags,streets,graph_segments


def expasa(g,selected,states,xy):
    s=next(x for x in selected if x["id"]==EXP)
    starts={c["node"] for c in s["candidates"]}
    adj=defaultdict(set)
    for a,b,*_ in g["edges"]:
        adj[a].add(b)
        adj[b].add(a)
    visited=set()
    todo=[min(starts)]
    while todo:
        a=todo.pop()
        if a not in visited:
            visited.add(a)
            todo.extend(adj[a]-visited)
    check(len(starts)==9 and starts<=visited and len(visited)==12 and
          not visited.intersection(t["node"] for t in g["sites"]),"EXPASAの道路網が変化しました")
    return dict(id=EXP,name=s["name"],state=states[EXP],status="graph_gap" if states[EXP]=="possible" else "review_"+states[EXP],
                point=s["point"],candidate_count=len(starts),component_osm=sorted(g["nodes"][i] for i in visited),
                checked=False,link_added=False),visited


def load_zones(h,base):
    zones={}
    counts={}
    for event,names,field,allowed in [
        ("flood",["flood10","flood20"],"A31b_201",range(1,7)),
        ("slide",["landslide"],"A33_002",range(1,5))]:
        frames=[]
        for name in names:
            frame=h.checked_zones(base/(name+".geojson"),field,allowed)
            counts[name]=len(frame)
            if len(frame):
                frames.append(frame)
        check(frames,"区域の全レイヤーが空です "+event)
        zones[event]=pd.concat(frames,ignore_index=True)
    return zones,counts


def mm(value):
    return max(1,round(value*1000)) if value>0 else 0


def measure(h,lines,zones):
    # 各子辺を実際の区域に重ねる。親辺の比率を一律には配らない。
    lines=np.asarray(lines,dtype=object)
    flood,rank,fpoint=h.measure(lines,zones["flood"])
    slide,kind,spoint=h.measure(lines,zones["slide"])
    return [(float(f),float(s),int(r).bit_length(),2*int(bool(k&2))+8*int(p)+16*int(q))
            for f,s,r,k,p,q in zip(flood,slide,rank,kind,fpoint,spoint)]


def apportion(values,target):
    # 累積長をmmで丸める。両方向で同じ子辺長を用いる。
    out=[]
    total=0.
    last=0
    for value in values:
        total+=value
        y=round(total*1000)
        out.append(y-last)
        last=y
    check(last==target and all(x>=0 for x in out),"子辺合計が元の距離と異なります")
    return out


def divide(g,xy,jobs,bypair,h,zones):
    nodes=list(g["nodes"])
    coords=list(g["xy"])
    check(min(nodes)>0, "仮想IDと衝突")
    pending=[]
    geometry=[]
    for (a,b),group in sorted(jobs.items()):
        chain=[a]
        loc=[xy[a]]
        for _,pt,row in sorted(group,key=lambda q:q[0]):
            virtual=-int(row["id"].split("/")[1])
            row.update(node=len(nodes),virtual_id=virtual)
            chain.append(len(nodes))
            nodes.append(virtual)
            coords.append([round(n*1e7) for n in row["projected"]])
            loc.append(pt.coords[0])
        chain.append(b)
        loc.append(xy[b])
        check(len({tuple(coords[k]) for k in chain})==len(chain),"丸め後の分割点が重なりました")
        parts=[sh.LineString([p,q]) for p,q in zip(loc,loc[1:])]
        check(min(e.length for e in parts)>0.001,"1mm以下の小区間")
        pending.append((a,b,chain,parts,len(geometry)))
        geometry.extend(parts)
    stats=measure(h,geometry,zones) if geometry else []
    replacements={}
    report=[]
    for a,b,chain,parts,off in pending:
        parent_indices=bypair[a,b]
        e=g["edges"][parent_indices[0]]
        hazards=stats[off:off+len(parts)]
        lengths=apportion([p.length for p in parts],e[3])
        floods=apportion([z[0] for z in hazards],e[4])
        slides=apportion([z[1] for z in hazards],e[5])
        attrs=[]
        for j,(f,s,rank,flags) in enumerate(hazards):
            d=lengths[j]
            check(d>0 and 0<=floods[j]<=d and 0<=slides[j]<=d and
                  (f>0)==(floods[j]>0) and (s>0)==(slides[j]>0),"分割後の重複長を検査してください")
            attrs.append([e[2],d,floods[j],slides[j],rank,(e[7]&5)|flags])
        check(max(z[4] for z in attrs)==e[6] and any(z[5]&2 for z in attrs)==bool(e[7]&2),
              "分割前後で洪水ランクまたは特別警戒区域フラグが異なります")
        forward=[[u,v,*attr] for u,v,attr in zip(chain,chain[1:],attrs)]
        for idx in parent_indices:
            src=g["edges"][idx]
            children=forward if src[0]==a else [[v,u,*t] for u,v,*t in reversed(forward)]
            check(children[0][0]==src[0] and children[-1][1]==src[1] and
                  [sum(x[c] for x in children) for c in (3,4,5)]==src[3:6],"親辺と子辺の不一致")
            replacements[idx]=children
        report.append(dict(parent_osm=[nodes[a],nodes[b]],old_indices=parent_indices,chain=[nodes[n] for n in chain],
                         length_mm=e[3],flood_mm=e[4],slide_mm=e[5],children=forward))
    # 既存 engine.js は始点順を要求する。旧辺番号は必ず対応表経由で変換する。
    items=[(child,j) for j,e in enumerate(g["edges"]) for child in replacements.get(j,[e])]
    items.sort(key=lambda z:z[0][:3])
    lookup=[[] for e in g["edges"]]
    edges=[]
    for i,(x,j) in enumerate(items):
        lookup[j].append(i)
        edges.append(x)
    for j,children in replacements.items():
        lookup[j].sort(key=lambda idx:children.index(edges[idx]))
    remap=lambda ids: [y for i in ids for y in lookup[i]]
    new=dict(schema=1,review_only=True,nodes=nodes,xy=coords,edges=edges,sites=g["sites"],stations=[],
             rules={a:remap(ids) for a,ids in g["rules"].items()},source_version=VERSION,opening_status="unknown")
    return new,lookup,report


def run_routes(tmp,root,g,stations,new,lookup,deck,states,records,bypair):
    node_index={v:i for i,v in enumerate(g["nodes"])}
    starts=[]
    for row in records:
        if row["status"]!="split_trial":
            continue
        ab=tuple(node_index[i] for i in row["parent_osm"])
        starts.append(dict(row,initial_closed=[],parent_index=bypair[ab][0]))
    new.update(trial_origins=starts,batch=BATCH,edition=EDITION)
    write(tmp/"graph.trial.json",new,True)
    write(tmp/"edge-map.json",dict(review_only=True,old_to_new=lookup),True)
    tmp_file=tmp/"_baseline.json"
    write(tmp_file,dict(old=g,exits=stations,deck=deck,states=states),True)
    subprocess.run(["node",str(HERE/"routes.cjs"),str(root),str(tmp)],check=True)
    tmp_file.unlink()
    return read(tmp/"results.json")


def independent(g,new,result):
    # 元のグラフに対する逆方向の最短路。投影位置から両端までの距離の小さい解と比較する。
    import heapq
    adj=[[] for _ in g["nodes"]]
    for a,b,_,length,*_ in g["edges"]:
        adj[b].append((a,length))
    trials={(x["id"],x["event"]):{z["id"]:z for z in x["rows"]} for x in result["trials"]}
    starts=new["trial_origins"]
    short={}
    for origin in starts:
        idx=origin["parent_index"]
        u,v=g["edges"][idx][:2]
        first=origin["node"]
        for towards in [u,v]:
            short[first,towards]=None
    local=defaultdict(list)
    for a,b,_,length,*_ in new["edges"]:
        if a>=len(g["nodes"]):
            local[a].append((b,length))
    for origin in starts:
        a=origin["node"]
        todo=[(a,0)]
        seen=set()
        while todo:
            at,cost=todo.pop()
            if at in seen:
                continue
            seen.add(at)
            if at<len(g["nodes"]):
                check((a,at) in short, "仮想点から異なる道路へ接続しています")
                short[a,at]=cost
            else:
                todo.extend((b,cost+d) for b,d in local[at])
    checked=0
    for site in g["sites"]:
        if not starts:
            break
        target=site["node"]
        dist={target:0}
        heap=[(0,target)]
        while heap:
            length,x=heapq.heappop(heap)
            if length!=dist[x]:
                continue
            for y,delta in adj[x]:
                nc=length+delta
                if nc<dist.get(y,float("inf")):
                    dist[y]=nc
                    heapq.heappush(heap,(nc,y))
        for o in starts:
            u,v=g["edges"][o["parent_index"]][:2]
            val=min(short[o["node"],p]+dist.get(p,float("inf")) for p in (u,v))
            for evt in site["events"]:
                row=trials[o["id"],evt][site["id"]]
                check(row["reachable"]==np.isfinite(val) and
                      (not row["reachable"] or round(row["shortest_m"]*1000)==val),
                      "別実装の最短距離と不一致 "+o["id"])
                checked+=1
    return checked



def aggregate(records,stations,states,g,new,splits,counts,result,checked,files,notes):
    summary=dict(stage="7",batch=BATCH,edition=EDITION,version=VERSION,review_only=True,
        public_guidance=False,automatic_connections=0,opening_status="unknown",odpt_joined=False,
        review_sha256=files[notes],review_states=dict(Counter(states.values())),
        stop_status=dict(Counter(x["status"] for x in records)),
        trial_origins=len(new["trial_origins"]),split_segments=len(splits),
        old_nodes=len(g["nodes"]),new_nodes=len(new["nodes"]),old_edges=len(g["edges"]),new_edges=len(new["edges"]),
        station_records=len(stations),station_trials=len(result["station"]),
        unchanged_station_pairs=result["regressions"],closure_checks=result["closure_checks"],
        independent_distance_checks=checked,zone_features=counts,coverage_confirmed=False,
        events={})
    for event in ["flood","slide"]:
        trials=[x for x in result["trials"] if x["event"]==event]
        rows=[r for entry in trials for r in entry["rows"]]
        reachable=[r for r in rows if r["reachable"]]
        summary["events"][event]=dict(tests=len(rows),reachable=len(reachable),
            adjusted_positive_overlap=sum(r["adjusted_overlap_m"]>0 for r in reachable),
            overlap_reduced=sum(r["adjusted_overlap_m"]<r["shortest_overlap_m"] for r in reachable),
            zero_test_reachable=sum(r["zero_test_m"] is not None for r in rows),
            zero_test_blocked_at_origin=sum(x["zero_test_first_edges"]==0 for x in trials))
    check(checked==sum(t["tests"] for t in summary["events"].values()),"試験組合せが一致しません")
    return summary


def export(tmp,records,stations,states,new,result,report,summary,files,root,notes):
    write(tmp/"summary.json",summary)
    write(tmp/"inputs.json",{"review_only":True,"inputs":{
        ("connections-review.json" if p==notes else p.relative_to(root).as_posix()):v for p,v in files.items()}})
    write(tmp/"audit.json",dict(review_only=True,stops=records,splits=report,
          stations=[dict(id=s["id"],state=states[s["id"]],name=s["name"],enabled=False) for s in stations]))
    names={r["id"]:r["name"] for r in new["sites"]+records}
    def cell(t):
        return "'"+t if isinstance(t,str) and t.lstrip().startswith(("=","+","-","@")) else t
    with (tmp/"comparisons.csv").open("w",encoding="utf-8-sig",newline="") as f:
        w=csv.writer(f)
        keys=["reachable","shortest_m","shortest_overlap_m","adjusted_m","adjusted_overlap_m","adjusted_rank",
              "special_edges","steps","structures","point_contacts","zero_test_m"]
        w.writerow(["乗降点ID","乗降点名","災害","施設ID","施設名","道路網で到達","最短m","最短時の区域重複m",
                    "調整後m","調整後の区域重複m","調整後の最大浸水深ランク","調整後の特別警戒区域辺数",
                    "調整後の階段辺数","調整後の構造物辺数","調整後の点接触数","区域接触辺除外後の最短m（空欄は到達不可）","用途"])
        for a in result["trials"]:
            for row in a["rows"]:
                w.writerow([a["id"],cell(names[a["id"]]),a["event"],row["id"],cell(names[row["id"]]),
                            *(row.get(k) for k in keys),"開発試験のみ"])
    with (tmp/"pending.csv").open("w",encoding="utf-8-sig",newline="") as f:
        w=csv.writer(f)
        w.writerow(["乗降点ID","名称","緯度","経度","状態","接触した道路","投影先の端点ID","追加で必要な情報"])
        for row in records:
            if row["status"]=="split_trial":
                continue
            detail={"road_conflict":"乗降側の歩道の折れ線・入口と道路網の接続位置",
                    "graph_gap":"一般道側の歩行者出入口と実際の歩行経路の折れ線"}.get(row["status"],"記録の判断を維持")
            w.writerow([row["id"],cell(row["name"]),row["point"][1],row["point"][0],row["status"],
                        cell("、".join(x["name"] for x in row.get("crossings",[]))),
                        " / ".join(map(str,row.get("parent_osm",[]))),detail])


def build(root,tmp,notes):
    base=root/"data/processed/sagami3"/BATCH
    print("1/4  版・入力ファイル・19地点のIDを照合",flush=True)
    m,h,paths,g,stations,selected,states,deck,files=load_data(root,base,notes)
    xy,records,jobs,bypair,tags,streets,seg=plan(m,g,paths,selected,states)
    exp,visited=expasa(g,selected,states,xy)
    records.append(exp)
    print("2/4  歩行区間を分割し、災害区域との重なりを再計算",flush=True)
    zones,counts=load_zones(h,base)
    new,lookup,report=divide(g,xy,jobs,bypair,h,zones)
    print("3/4  既存駅・構造物・閉鎖・区域接触辺の除外を検査",flush=True)
    result=run_routes(tmp,root,g,stations,new,lookup,deck,states,records,bypair)
    print("4/4  最短距離を別実装で照合し、開発用の検査結果を保存",flush=True)
    checked=independent(g,new,result)
    summary=aggregate(records,deck["origins"],states,g,new,report,counts,result,checked,files,notes)
    export(tmp,records,deck["origins"],states,new,result,report,summary,files,root,notes)
    module(HERE/"report.py").render(tmp,m,summary,result,records,visited,xy,g,tags,streets,seg,deck,states)
    verify(files)
    write(tmp/"checksums.json",{p.name:sha(p) for p in sorted(tmp.iterdir()) if p.is_file()})
    return summary


def main():
    cli=argparse.ArgumentParser()
    cli.add_argument("--project",type=Path,default=HERE.parents[1])
    cli.add_argument("--review",type=Path,default=Path.home()/"Downloads"/"connections-review.json")
    cli.add_argument("--out",type=Path)
    opt=cli.parse_args()
    root=opt.project.resolve()
    dst=(opt.out or root/"data"/"processed"/"sagami3"/BATCH/"stage7"/EDITION).resolve()
    check(not dst.exists(),"既存の出力は保護します。--out で未使用の出力先を指定してください")
    dst.parent.mkdir(parents=True,exist_ok=True)
    tmp=Path(tempfile.mkdtemp(prefix="step7-build-",dir=dst.parent))
    try:
        s=build(root,tmp,opt.review.resolve())
        check(not dst.exists(),"出力先が処理中に作成されました")
        tmp.rename(dst)
    finally:
        if tmp.exists():
            shutil.rmtree(tmp)
    print("仮想起点",s["trial_origins"],"分割対象区間",s["split_segments"],"最短距離の照合",s["independent_distance_checks"])
    for k,v in s["events"].items():
        print(k,"道路網で到達",v["reachable"],"区域に触れる辺を除外後",v["zero_test_reachable"])
    print("検査結果（実際の避難案内には使用不可）",dst/"report.html")


if __name__=="__main__":
    try:
        main()
    except Exception as exc:
        print("生成中止",exc,file=sys.stderr)
        sys.exit(1)

