"""本厚木駅の出入口別の経路試算を既存の実地図に重ねる。"""
import argparse
from collections import Counter
from math import inf
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from stage10b.run import geo, load_trial, search_trials, stage8
from stage8 import diagnostic
from processors.sagami3 import mapview
import geopandas as gpd
from pyproj.enums import TransformDirection
from shapely import LineString, get_type_id

TARGETS = ("OH34-N", "OH34-S")


def test_flood(payload, zones):
    graph = payload["graph"]
    edges = graph["edges"]
    net, exits = diagnostic.flood_network(graph, zones)
    interior_edges = set(zones["interior_edges"])
    rows = {}
    for origin in payload["origins"]:
        chain = origin["chain"]
        departure = edges[chain[-1]][1]
        # 試験対象は区域の内側にあり、駅からの固定接続も区域内で完結する。
        geo.require(payload["points"][origin["id"]]["flood"] ==
                    {"road": "inside", "reference": "inside"} and
                    all(index in interior_edges for index in chain), "駅接続の洪水条件が変わりました")
        blocked_nodes = set(payload["stationNodes"]) | {edges[index][0] for index in chain}
        geo.require(departure not in blocked_nodes, "道路接続点が除外対象に含まれます")
        banned = {diagnostic.pair(u, v) for u, v, *_ in edges if u in blocked_nodes or v in blocked_nodes}
        limits = diagnostic.peak_limits(net, edges, departure, banned)
        prefix_rank = max(edges[index][6] for index in chain)
        cache = {}
        for site in graph["sites"]:
            if not site["checked"] or "flood" not in site["events"]:
                continue
            key = origin["id"], site["id"]
            if set(zones["points"][site["id"]]["flood"].values()) != {"outside"}:
                rows[key] = {"status": "destination_zone_contact"}
                continue
            target = site["node"]
            if limits[target] == inf:
                rows[key] = {"status": "no_single_exit"}
                continue
            cap = max(prefix_rank, limits[target])
            if cap not in cache:
                cache[cap] = diagnostic.exposure(net, edges, departure, cap, banned)
            best, previous = cache[cap]
            end, path = target, []
            while end != departure:
                index = previous[end]
                geo.require(index >= 0 and edges[index][1] == end and len(path) < len(net), "退出経路の復元に失敗")
                path.append(index)
                end = edges[index][0]
            path.reverse()
            cuts = [offset for offset, index in enumerate(path) if index in exits]
            geo.require(len(cuts) == 1 and all(
                edges[index][4] == 0 and not edges[index][7] & 8 for index in path[cuts[0]+1:]
            ), "区域の再進入を検出")
            geo.require(tuple(best[target]) == (sum(edges[i][4] for i in path), sum(edges[i][3] for i in path))
                        and not any(diagnostic.pair(*edges[i][:2]) in banned for i in path), "退出の探索結果が不一致")
            rows[key] = dict(status="single_exit_trial", edges=chain + path, crossing=len(chain) + cuts[0])
    return rows


def route_geometry(graph, origin, site, row, region):
    edges = graph["edges"]
    path = row.get("edges")
    if not path:
        return {}
    def coord(index):
        return [n / 1e7 for n in graph["xy"][index]]

    node = edges[origin["chain"][0]][0]
    coords = [coord(node)]
    for index in path:
        u, v = edges[index][:2]
        geo.require(u == node, "表示用の経路座標が不連続です")
        coords.append(coord(v))
        node = v
    geo.require(node == site["node"] and path[:len(origin["chain"])] == origin["chain"], "表示用経路の起終点が不一致")
    result = dict(line=coords, distance_mm=sum(edges[i][3] for i in path))
    if "crossing" in row:
        offset = row["crossing"]
        hit = LineString(geo.project(coords[offset:offset+2])).intersection(region.boundary)
        geo.require(get_type_id(hit) == 0 and not hit.is_empty, "表示用の洪水境界の交点が一意ではありません")
        crossing = geo.METRIC.transform(hit.x, hit.y, direction=TransformDirection.INVERSE)
        result.update(in_zone=coords[:offset+1] + [crossing], overlap_mm=sum(edges[i][4] for i in path))
    else:
        geo.require(result["distance_mm"] == row["candidate_mm"], "土砂の経路長が不一致です")
    return result


def build(destination):
    geo.require(not destination.exists(), "未作成の出力フォルダを指定してください")
    base, facilities, payload = load_trial(TARGETS)
    graph = payload["graph"]
    step2 = base / "stage2"
    cfgfile = ROOT / "backend/collectors/sagami3/sources.json"
    summary = stage8.read(step2 / "summary.json")
    cfg = stage8.read(cfgfile)
    basemap = ROOT / "data/raw/basemap" / stage8.BATCH / "features.geojson"
    stage8.check_files({
        **{p: summary["source_sha256"][p.relative_to(ROOT).as_posix()]
           for p in (cfgfile, basemap, base / "boundary.geojson")},
        **{step2 / name: summary["outputs_sha256"][name] for name in ("shelters.geojson", "edge_hazards.gpkg")},
    })
    # 対象版では別河川の洪水レイヤーが範囲と交差しないことを STEP 8 で確認済み。
    geo.require(not stage8.read(base / "flood20.geojson")["features"], "追加の洪水区域を経路判定に含めてください")
    print("北口・南口の接続を照合。洪水境界と道路の接触を再計算します。", flush=True)
    zones = geo.prepare(base, graph, facilities)
    _, flood_region = geo.load_polygons(base, "flood10", 4685)
    trials = search_trials(payload, include_edges=True)
    floods = test_flood(payload, zones)
    origins = {record["id"]: record for record in payload["origins"]}
    sites = {site["id"]: site for site in graph["sites"]}
    rows = []
    for record in trials:
        origin_id, site_id, event = (record[k] for k in ("origin_id", "site_id", "event"))
        source = floods[origin_id, site_id] if event == "flood" else record
        geometry = route_geometry(graph, origins[origin_id], sites[site_id], source, flood_region)
        rows.append(dict(origin_id=origin_id, site_id=site_id, event=event,
                         status=source["status"], **geometry))
    geo.require(len(floods) == 24 and len(rows) == 48, "試験の組み合わせが不足しています")
    records = {f["properties"]["id"]: f for f in facilities["features"]}
    data = dict(review_only=True, public_guidance=False, opening_status="unknown",
                origins=[dict(id=id, name="本厚木駅 " + o["name"],
                              point=[v / 1e7 for v in graph["xy"][graph["edges"][o["chain"][0]][0]]])
                         for id, o in origins.items()],
                sites=[dict(id=id, name=s["name"], point=records[id]["geometry"]["coordinates"])
                       for id, s in sites.items()], trials=rows)
    print("経路試算完了。既存の Leaflet 地図と災害レイヤーを出力します。", flush=True)
    roads = gpd.read_file(step2 / "edge_hazards.gpkg", layer="edges")
    destination.mkdir(parents=True, exist_ok=False)
    geo.require(mapview.build(ROOT, base, basemap, step2, roads, cfg, route_review=data,
                              destination=destination / "review.html"), "Leaflet の依存関係を確認してください")
    stage8.dump(destination / "trials.json", data)
    for id in origins:
        print(id, dict(Counter((r["event"], r["status"]) for r in rows if r["origin_id"] == id)), flush=True)
    print(destination / "review.html", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    build(parser.parse_args().out)
