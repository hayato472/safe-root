"""保存された STEP 8 の5ファイルを検証し、照合済みの名簿を返す。"""
import csv
import io
from collections import Counter
from pathlib import Path

from database.review_dataset import BATCH, EDITION, MANIFEST
from ..models.route_catalog import Catalog
from ..models.route_status import EVENTS, HELD, REASONS, TRIAL
from .verified_files import digest, parse, require


def get_files(folder: Path) -> dict[str, bytes]:
    manifest = (folder / "checksums.json").read_bytes()
    require(digest(manifest) == MANIFEST, "STEP 8 の出力版が異なります")
    hashes = parse(manifest)
    files = {}
    for name in ("summary.json", "point-audit.json", "comparison8.csv", "trials.json", "flood-diagnostic.json"):
        data = (folder / name).read_bytes()
        require(digest(data) == hashes[name], f"{name} が照合値と異なります")
        files[name] = data
    return files


def read_comparison(raw: bytes):
    rows = csv.reader(io.StringIO(raw.decode("utf-8-sig")))
    header = next(rows)
    require(len(header) == 17 and header[5] == "試験状態", "CSV列が不一致")
    records, origins, sites = {}, {}, {}
    for row in rows:
        require(len(row) == len(header), "CSVの列数が不正")
        origin, name, event, site, target, status, start, end = row[:8]
        key = (origin, event, site)
        require(event in EVENTS and start in ("True", "False") and end in ("True", "False")
                and key not in records, "CSVの対象が不正")
        require(origins.setdefault(origin, name) == name and sites.setdefault(site, target) == target,
                "名称不一致")
        records[key] = (status, start == "True", end == "True")
    return records, origins, sites


def touches_zone(points, point_id, event):
    point = points["points"][point_id][event]
    require(set(point) == {"road", "reference"} and
            set(point.values()) <= {"inside", "outside", "boundary"}, "地点判定が不正")
    return any(value != "outside" for value in point.values())


def verify_pairs(trials, points, records):
    pairs = {}
    eligible = {event: set() for event in EVENTS}
    for trial in trials["trials"]:
        origin, event = trial["id"], trial["event"]
        for row in trial["rows"]:
            site, status = row["id"], row["status"]
            key = (origin, event, site)
            start = touches_zone(points, origin, event)
            end = touches_zone(points, site, event)
            require(row["origin_contact"] is start and row["destination_contact"] is end,
                    "地点判定と経路の不一致")
            require(key not in pairs and records.get(key) == (status, start, end)
                    and status in REASONS, "試験結果・比較表の不一致")
            if status == TRIAL:
                candidate = row["candidate"]
                require(not start and not end and candidate["overlap_mm"] == 0
                        and candidate["contacts"] == 0, "区域接触のある候補")
            else:
                require(row["candidate"] is None, "候補を出せない状態で候補があります")
            pairs[key] = (status, start, end)
            eligible[event].add(site)
    return pairs, eligible


def verify_flood_diagnostics(diag, pairs):
    """分析専用の結果は件数だけを残し、照会に用いない。"""
    expected = {(o, s) for (o, event, s), (_, start, end) in pairs.items()
                if event == "flood" and start and not end}
    seen = set()
    for row in diag["results"]:
        key = (row["origin"], row["site"])
        require(row["analysis_only"] is True and row["guidance"] is None
                and key in expected and key not in seen, "洪水分析と試験対象の不一致")
        require(row["status"] == "no_single_exit" or
                (row["status"] == "exposure_remains" and row["overlap_mm"] > 0), "洪水分析状態が不正")
        seen.add(key)
    require(seen == expected and len(seen) == 22, "洪水分析対象の欠落")
    return len(seen)


def load(folder: Path) -> Catalog:
    raw = get_files(folder)
    meta = parse(raw["summary.json"])
    trials = parse(raw["trials.json"])
    points = parse(raw["point-audit.json"])
    diag = parse(raw["flood-diagnostic.json"])
    require(meta["stage"] == "8" and meta["batch"] == BATCH and meta["edition"] == EDITION
            and meta["source_version"] == trials["version"], "取得版が不一致")
    for obj in (meta, trials):
        require(obj["review_only"] is True and obj["guidance"] is None and obj["public_guidance"] is False
                and obj["coverage_confirmed"] is False and obj["opening_status"] == "unknown", "用途が不一致")
    require(points["review_only"] is True and diag["review_only"] is True and diag["guidance"] is None,
            "検査用の指定がありません")

    records, origins, sites = read_comparison(raw["comparison8.csv"])
    pairs, eligible = verify_pairs(trials, points, records)
    require(len(pairs) == len(records) == meta["pairs_checked"] == 264 and len(sites) == 13
            and len(origins) == 11, "対象件数の不一致")
    for event in EVENTS:
        require(len(eligible[event]) == 12 and all((o, event, s) in pairs for o in origins
                for s in eligible[event]), "組合せの欠落")
        counts = Counter(value[0] for key, value in pairs.items() if key[1] == event)
        require(counts == meta["events"][event]["status_counts"], "状態数不一致")
    held = {row["id"]: row["reason"] for row in trials["held"] if row["guidance"] is None}
    require(len(held) == len(trials["held"]) == 8 and not set(held) & set(origins)
            and set(held.values()) <= HELD, "保留一覧の不一致")
    audit = {
        "verified_pairs": len(pairs),
        "flood_diagnostic_excluded": verify_flood_diagnostics(diag, pairs),
        "both_contact": sum(start and end for _, start, end in pairs.values()),
    }
    return Catalog(pairs, origins, sites, eligible, held, audit)
