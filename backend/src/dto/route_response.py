"""応答に含める項目を限定し、保存データそのものは返さない。"""
from typing import Literal, TypedDict

from database.review_dataset import DATASET
from ..models.route_status import REASONS
from .route_request import RouteRequest

SCHEMA = "safe-root.route-status.v1"
HTTP = {key: 200 for key in REASONS | {"origin_unverified", "site_not_eligible", "no_eligible_site"}}
HTTP.update(
    invalid_request=400, unknown_origin=404, unknown_site=404, version_mismatch=409,
    request_too_large=413, unsupported_media=415, unknown_event=422,
    data_unavailable=503, internal_error=500,
)


class Selection(TypedDict):
    origin_id: str
    event: str
    site_id: str


class RouteResponse(TypedDict):
    schema: str
    dataset: str
    request_id: str | None
    selection: Selection | None
    status: str
    reason: str | None
    origin_contact: bool | None
    destination_contact: bool | None
    review_only: Literal[True]
    coverage_confirmed: Literal[False]
    opening_status: Literal["unknown"]
    public_guidance: Literal[False]
    guidance: None


def reply(status: str, q: RouteRequest | None = None, *,
          origin_contact: bool | None = None, destination_contact: bool | None = None,
          reason: str | None = None) -> tuple[int, RouteResponse]:
    if status not in HTTP:
        status = "data_unavailable"
        origin_contact = destination_contact = reason = None

    selection = None
    if q:
        selection = Selection(origin_id=q["origin_id"], event=q["event"], site_id=q["site_id"])
    return HTTP[status], RouteResponse(
        schema=SCHEMA, dataset=DATASET, request_id=q["request_id"] if q else None,
        selection=selection, status=status, reason=reason, origin_contact=origin_contact,
        destination_contact=destination_contact, review_only=True, coverage_confirmed=False,
        opening_status="unknown", public_guidance=False, guidance=None,
    )
