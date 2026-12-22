"""STEP 10B の駅出入口別の経路探索を保存済みデータで検査する。"""
import argparse
from collections import Counter
import json
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(ROOT / "backend" / "stage8"), str(ROOT / "backend")]

import build as stage8
import geometry as geo
from stage8_5 import contract
from shapely import Point

TARGETS = ("OH33-MAIN", "OH34-S", "OH34-N")


def load_trial(targets=TARGETS):
    base = ROOT / "data/processed/sagami3" / stage8.BATCH
    _, _, graph, facilities = stage8.inputs(ROOT, base, base / "stage7" / stage8.EDITION)
    source = ROOT / "backend/station_exits/station-exits.json"
    stage8.check_files({source: "4fe0ed99d4a363da8158431735a53d31555312a4829a13cf9cef7242a0abcf23"})
    station_records = stage8.read(source)["points"]
    points = contract.parse(contract.get_files(contract.source(ROOT))["point-audit.json"])["points"]
    indices = {node: index for index, node in enumerate(graph["nodes"])}
    records = {row["id"]: row for row in station_records}
    selected = [records[key] for key in targets]
    pairs = {pair for row in selected for pair in
             [*zip(row["connection"], row["connection"][1:]), tuple(row["avoid_backtrack"])]}
    edge_indices = {}
    for index, (u, v, *_) in enumerate(graph["edges"]):
        pair = graph["nodes"][u], graph["nodes"][v]
        if pair in pairs:
            geo.require(pair not in edge_indices, f"接続区間が重複しています {pair}")
            edge_indices[pair] = index
    regions = {event: geo.load_polygons(base, layer, count)[1]
               for event, layer, count in [("flood", "flood10", 4685), ("slide", "landslide", 390)]}
    origins = []
    for row in selected:
        key, chain = row["id"], row["connection"]
        node = indices[row["osm_node"]]
        geo.require(graph["xy"][node] == [round(n * 1e7) for n in row["point"]] and
                    chain[0] == row["osm_node"], f"{key} の座標または起点が不一致")
        edges = [edge_indices[pair] for pair in zip(chain, chain[1:])]
        length = sum(graph["edges"][i][3] for i in edges)
        geo.require(length == round(row["connection_m"] * 1000), f"{key} の接続長が不一致")
        backtrack = edge_indices[tuple(row["avoid_backtrack"])]
        geo.require(backtrack not in edges, f"{key} の接続区間と戻り方向が重複")
        point = Point(*geo.METRIC.transform(*row["point"]))
        points[key] = {event: dict.fromkeys(("road", "reference"), geo.point_status(region, point))
                       for event, region in regions.items()}
        origins.append(dict(id=key, name=row["name"], chain=edges, backtrack=backtrack,
                            connection_mm=length, field_verified=row["field_verified"]))
    station_nodes = {indices[row["osm_node"]] for row in station_records}
    station_nodes.update(indices[row["avoid_backtrack"][1]] for row in station_records if row["avoid_backtrack"])
    payload = dict(graph=graph, origins=origins, points=points, stationNodes=sorted(station_nodes))
    return base, facilities, payload


def search_trials(payload, *, include_edges=False):
    payload = dict(payload, includeEdges=include_edges)
    result = subprocess.run(["node", str(HERE / "run.cjs")], input=json.dumps(payload).encode(),
                            stdout=subprocess.PIPE, check=True, timeout=90, cwd=ROOT)
    return json.loads(result.stdout)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True, help="未作成の結果 JSON のパス")
    output = parser.parse_args().out
    geo.require(not output.exists(), "この出力先は使用済みです")
    _, _, payload = load_trial()
    origins = payload["origins"]
    print("3 起点の座標・接続区間・戻り方向を照合。72 通りを探索します。", flush=True)
    rows = search_trials(payload)
    summary = {origin["id"]: {event: dict(Counter(row["status"] for row in rows if
               row["origin_id"] == origin["id"] and row["event"] == event)) for event in ("flood", "slide")}
               for origin in origins}
    report = dict(stage="10B", batch=stage8.BATCH, edition=stage8.EDITION, dataset=contract.DATASET,
                  review_only=True, public_guidance=False, guidance=None, opening_status="unknown",
                  coverage_confirmed=False, origins=origins, summary=summary, trials=rows)
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("x", encoding="utf-8") as file:
        json.dump(report, file, ensure_ascii=False, indent=2, allow_nan=False)
    print(json.dumps(summary, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
