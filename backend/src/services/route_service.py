"""地点と災害種別から、検査用に返せる判定を一つ選ぶ。"""
from typing import TYPE_CHECKING

from database.review_dataset import DATASET
from ..dto.route_request import validate_request
from ..dto.route_response import RouteResponse, reply
from ..models.route_status import EVENTS, REASONS

if TYPE_CHECKING:
    from ..models.route_catalog import Catalog


def resolve(catalog: "Catalog", request: object) -> tuple[int, RouteResponse]:
    if not validate_request(request):
        return reply("invalid_request")
    if request["dataset"] != DATASET:
        return reply("version_mismatch", request)

    origin = request["origin_id"]
    event = request["event"]
    site = request["site_id"]

    if event not in EVENTS:
        return reply("unknown_event", request)
    if origin in catalog.held:
        return reply("origin_unverified", request, reason=catalog.held[origin])
    if origin not in catalog.origins:
        return reply("unknown_origin", request)
    if site not in catalog.sites:
        return reply("unknown_site", request)
    if not catalog.eligible.get(event):
        return reply("no_eligible_site", request)
    if site not in catalog.eligible[event]:
        return reply("site_not_eligible", request)

    record = catalog.pairs.get((origin, event, site))
    if record is None:
        return reply("data_unavailable", request)
    status, start, end = record

    # 両端で接触したら出発側の状態を優先し、到着側のフラグも返す。
    if status not in REASONS or type(start) is not bool or type(end) is not bool:
        return reply("data_unavailable", request)
    if (status == "origin_zone_contact") != start:
        return reply("data_unavailable", request)
    if (status == "destination_zone_contact") != (end and not start):
        return reply("data_unavailable", request)
    return reply(status, request, origin_contact=start, destination_contact=end)
