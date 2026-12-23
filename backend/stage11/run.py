"""保存済み STEP 7・8 を使う開発検査用。実際の避難案内には使用しない。"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(ROOT / "backend" / "stage8"), str(ROOT / "backend")]

import build as stage8
import geometry as geo
from stage8_5 import contract


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", default="node/4834457807")
    parser.add_argument("--site", default="emergency:E1421500001201")
    parser.add_argument("--event", choices=("slide", "flood"), default="slide")
    parser.add_argument("--out", required=True, type=Path, help="新規の出力JSON")
    args = parser.parse_args()
    if args.out.exists():
        raise ValueError("出力先は既に存在します。別の名前を指定してください")
    base = ROOT / "data/processed/sagami3" / stage8.BATCH
    old = base / "stage7" / stage8.EDITION
    locks, _, graph, sites = stage8.inputs(ROOT, base, old)
    source = contract.source(ROOT)
    catalog = contract.load(source)
    validated = contract.get_files(source)
    trials = contract.parse(validated["trials.json"])
    q = dict(origin_id=args.origin, site_id=args.site, event=args.event,
             dataset=contract.DATASET, request_id="geometry-review")
    if not contract.validate_request(q):
        raise ValueError("地点IDまたは災害の指定が不正です")
    status_code, baseline = catalog.resolve(q)
    if status_code != 200:
        raise ValueError("既存の判定が照合できません: " + baseline["status"])
    geo_data = geo.prepare(base, graph, sites)
    payload = dict(graph=graph, geo=geo_data,
                   request=dict(origin_id=args.origin, site_id=args.site, event=args.event))
    process = subprocess.run(["node", str(HERE / "recover.cjs")],
                             input=json.dumps(payload).encode("utf-8"),
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                             cwd=ROOT, timeout=120, check=False)
    if process.returncode:
        raise ValueError("経路復元に失敗: " + process.stderr.decode("utf-8", errors="replace"))
    result = json.loads(process.stdout)
    if result["status"] != baseline["status"]:
        raise ValueError("既存の検査結果と状態が一致しません")
    if result["geometry"] is not None:
        trial = next((t for t in trials["trials"] if t["id"] == args.origin and t["event"] == args.event), None)
        row = next((r for r in trial["rows"] if r["id"] == args.site), None) if trial else None
        if not row or not row["candidate"] or round(result["distance_m"] * 1000) != row["candidate"]["length_mm"]:
            raise ValueError("既存試算と距離が一致しません")
    result.update(schema="safe-root.geometry-review.v1", dataset=contract.DATASET,
                  coordinate_order="longitude,latitude", coordinate_system="WGS84",
                  scope="開発検証用。乗降点から道路点と道路点から施設入口の接続は含まない",
                  coverage_confirmed=False,
                  source="道路 © OpenStreetMap contributors (ODbL 1.0)、区域 国土数値情報の保存版")
    stage8.check_files(locks)
    with args.out.open("x", encoding="utf-8") as output:
        json.dump(result, output, ensure_ascii=False, indent=2, allow_nan=False)
        output.write("\n")
    print("開発検査用の結果を作成しました:", args.out)
    print("状態:", result["status"], "座標数:", len(result["geometry"]["coordinates"]) if result["geometry"] else 0)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError, TypeError, subprocess.SubprocessError) as error:
        print("検査を停止しました:", error, file=sys.stderr)
        sys.exit(1)
