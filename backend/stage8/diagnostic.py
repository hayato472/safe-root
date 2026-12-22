"""開発者向けの洪水試験。道路点から接続点までの数値だけを残し、経路や避難先は推薦しない。"""
from heapq import heappush, heappop
from math import inf


def pair(a,b):
    return min(a,b),max(a,b)


def require(ok,msg):
    if not ok:
        raise ValueError(msg)


def flood_network(g,geo):
    # 端点が両方内側でも途中で出入りする辺は利用しない。
    nodes=set(geo["inside"])
    inner=set(geo["interior_edges"])
    exits=set(geo["exit_edges"])
    touched={pair(e[0],e[1]) for e in g["edges"] if e[4]>0 or e[7]&8}
    net=[[] for _ in g["nodes"]]
    for i,e in enumerate(g["edges"]):
        u,v=e[0:2]
        if u in nodes:
            if i not in inner and i not in exits:
                continue
        elif v in nodes or pair(u,v) in touched:
            continue
        net[u].append(i)
    return net,exits


def peak_limits(net,edges,source,banned):
    # まず到達点ごとの最小の最大ランクを求める。距離との単純な重み付き和にはしない。
    best=[inf]*len(net)
    best[source]=0
    heap=[(0,source)]
    while heap:
        cap,u=heappop(heap)
        if cap!=best[u]:
            continue
        for j in net[u]:
            e=edges[j]
            v=e[1]
            if banned and pair(u,v) in banned:
                continue
            nxt=max(cap,e[6])
            if nxt<best[v]:
                best[v]=nxt
                heappush(heap,(nxt,v))
    return best


def exposure(net,edges,src,cap,banned):
    # ランク上限を固定してから、重複長、総距離の順に最小化する二段階探索。
    best=[(inf,inf)]*len(net)
    best[src]=(0,0)
    prev=[-1]*len(net)
    heap=[(0,0,src)]
    while heap:
        wet,dist,u=heappop(heap)
        if (wet,dist)!=best[u]:
            continue
        for i in net[u]:
            e=edges[i]
            v=e[1]
            if e[6]>cap or (banned and pair(u,v) in banned):
                continue
            nxt=wet+e[4],dist+e[3]
            if nxt<best[v]:
                best[v]=nxt
                prev[v]=i
                heappush(heap,(*nxt,v))
    return best,prev


def one_exit(g,geo):
    net,exits=flood_network(g,geo)
    e=g["edges"]
    trials=[]
    for o in g["trial_origins"]:
        point=geo["points"][o["id"]]["flood"]
        if point!={"road":"inside","reference":"inside"}:
            continue
        src=o["node"]
        banned={pair(*e[i][:2]) for i in o["initial_closed"]}
        limits=peak_limits(net,e,src,banned)
        cached={}
        for dest in g["sites"]:
            if not dest["checked"] or "flood" not in dest["events"]:
                continue
            if set(geo["points"][dest["id"]]["flood"].values())!={"outside"}:
                continue
            v=dest["node"]
            cap=limits[v]
            row={"origin":o["id"],"site":dest["id"],"analysis_only":True,"guidance":None}
            if cap==inf:
                trials.append(dict(row,status="no_single_exit"))
                continue
            if cap not in cached:
                cached[cap]=exposure(net,e,src,cap,banned)
            best,prev=cached[cap]
            wet,dist=best[v]
            path=[]
            while v!=src:
                j=prev[v]
                require(j>=0 and e[j][1]==v and len(path)<len(net),"退出試験の復元に失敗")
                path.append(j)
                v=e[j][0]
            path.reverse()
            cuts=[i for i,j in enumerate(path) if j in exits]
            require(len(cuts)==1 and all(e[j][4]==0 and not e[j][7]&8 for j in path[cuts[0]+1:]),
                    "再進入または複数退出を検出")
            require(max(e[j][6] for j in path)==cap and sum(e[j][4] for j in path)==wet and
                    sum(e[j][3] for j in path)==dist and wet>0,"退出条件の集計値が不一致")
            trials.append(dict(row,status="exposure_remains",max_rank=cap,overlap_mm=wet,distance_mm=dist,
                               structures=sum(bool(e[j][7]&1) for j in path),steps=sum(bool(e[j][7]&4) for j in path)))
    return trials


def cross_check(g,geo,results):
    # JSとは逆向きに、施設側から道路網を検査。点接触と同一端点の並行辺も除外する。
    n=len(g["nodes"])
    checks=0
    for event,col,bit in (("flood",4,8),("slide",5,16)):
        banned={pair(*e[:2]) for e in g["edges"] if e[col] or e[7]&bit}
        adj=[[] for _ in range(n)]
        for u,v,_,length,*_ in g["edges"]:
            if pair(u,v) not in banned:
                adj[v].append((u,length))
        lookup={(q["id"],x["id"]):x for q in results["trials"] if q["event"]==event for x in q["rows"]}
        for s in g["sites"]:
            if not s["checked"] or event not in s["events"]:
                continue
            target=s["node"]
            dist=[inf]*n
            dist[target]=0
            heap=[(0,target)]
            while heap:
                cost,v=heappop(heap)
                if dist[v]!=cost:
                    continue
                for u,d in adj[v]:
                    if cost+d<dist[u]:
                        dist[u]=cost+d
                        heappush(heap,(cost+d,u))
            for o in g["trial_origins"]:
                require(not o["initial_closed"],"検査版外の起点制限")
                actual=lookup[o["id"],s["id"]]
                expected=dist[o["node"]]
                if actual["origin_contact"] or actual["destination_contact"]:
                    expected=inf
                require((actual["candidate"] or {}).get("length_mm",inf)==expected,"JSと逆向き検査の結果が不一致")
                checks+=1
    return checks
