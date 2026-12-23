"""検査用の選択肢に含めてよい情報。"""
from typing import Literal, TypedDict

from database.review_dataset import DATASET
from ..models.route_status import EVENTS


class RouteOptions(TypedDict):
    schema: str
    dataset: str
    origins: dict[str, str]
    sites: dict[str, str]
    events: list[str]
    review_only: Literal[True]
    public_guidance: Literal[False]
    guidance: None
    opening_status: Literal["unknown"]
    coverage_confirmed: Literal[False]


POLICY = dict(review_only=True, public_guidance=False, guidance=None,
              opening_status="unknown", coverage_confirmed=False)


def build_options(origins, sites) -> RouteOptions:
    return RouteOptions(schema="safe-root.route-options.v1", dataset=DATASET, **POLICY,
                        origins=origins, sites=sites, events=list(EVENTS))
