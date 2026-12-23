"""データ照合後の名簿。経路の座標や距離を保持しない。"""
from dataclasses import dataclass

from ..services.route_service import resolve

# キーは（出発地点 ID、災害種別、施設 ID）、値は（状態、出発側接触、到着側接触）。
PairKey = tuple[str, str, str]
PairResult = tuple[str, bool, bool]


@dataclass
class Catalog:
    pairs: dict[PairKey, PairResult]
    origins: dict[str, str]       # 照合できた出発地点 ID → 地点名
    sites: dict[str, str]         # 施設 ID → 名称
    eligible: dict[str, set[str]] # 災害種別 → 対象施設 ID
    held: dict[str, str]          # 保留中の出発地点 ID → 保留理由
    audit: dict[str, int]         # 検査件数

    def resolve(self, request):
        """従来の STEP 8.5 と STEP 11 の呼び方も維持する。"""
        return resolve(self, request)
