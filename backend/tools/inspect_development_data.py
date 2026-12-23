"""STEP 7・8 の保存版を読み、開発者向けの接続・洪水分析一覧を標準出力する。"""
import argparse
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "backend"))

from stage8_5 import contract
from src.services.development_inventory import build_inventory

AUDIT_SHA = "41cae73057c7e763d1e2b6e23d51d6e4743d7edb2c356755f100d77eec586a48"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", type=Path, default=ROOT)
    args = parser.parse_args()
    source = contract.source(args.project.resolve())
    catalog = contract.load(source)
    files = contract.get_files(source)
    audit_path = source.parents[1] / "stage7" / contract.EDITION / "audit.json"
    audit_raw = audit_path.read_bytes()
    contract.require(contract.digest(audit_raw) == AUDIT_SHA, "STEP 7 の記録版が異なります")
    audit = contract.parse(audit_raw)
    names = {}
    for row in audit["stops"] + audit["stations"]:
        name = row["name"]
        if row.get("ref", "").isdigit():
            name += f'（{row["ref"]}番）'
        contract.require(row["id"] not in names, "起点 ID が重複しています")
        names[row["id"]] = name
    contract.require(set(names) == set(catalog.origins) | set(catalog.held), "起点一覧が不一致です")
    for key, name in catalog.origins.items():
        contract.require(names[key] == name, "起点名称が不一致です")
    inventory = build_inventory(catalog, contract.parse(files["point-audit.json"]),
                                contract.parse(files["flood-diagnostic.json"]))
    for row in inventory["origins"]:
        row["name"] = names[row["id"]]
    inventory["dataset"] = contract.DATASET
    print(json.dumps(inventory, ensure_ascii=False, indent=2, allow_nan=False))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError, TypeError) as error:
        print("一覧の作成を停止しました:", error, file=sys.stderr)
        sys.exit(1)
