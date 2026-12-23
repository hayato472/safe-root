"""STEP 8.5 の照合用データを検証する。API に返す判定はここから読まない。"""
from database.review_dataset import DATASET, PIN
from .verified_files import digest, parse, require

COUNTS = dict(origin_zone_contact=132, mapped_avoidance_trial=132,
              site_not_eligible=22, origin_unverified=208)


def fixtures(folder):
    """承認した版の検査用データ。回答には使わず、名称と回帰テストの期待値に使う。"""
    raw = (folder / "checksums.json").read_bytes()
    require(digest(raw) == PIN and DATASET == "step8-5c059b8e701e61b7", "STEP 8.5 の版が異なります")
    hashes = parse(raw)
    result = {}
    for key in ("summary", "cases", "examples"):
        name = key + ".json"
        data = (folder / name).read_bytes()
        require(digest(data) == hashes[name], f"STEP 8.5 の {name} が異なります")
        result[key] = parse(data)
    s = result["summary"]
    require(s["client_checks_passed"] is True and s["guidance_count"] == 0
              and s["status_counts"] == COUNTS and s["dataset"] == DATASET
              and result["cases"]["dataset"] == DATASET, "STEP 8.5 の検査結果を確認してください")
    return result
