"""POST /api/dev/route-status の入力。未知のキーや余分な形状は受け付けない。"""
import re
from typing import TypedDict, TypeGuard


class RouteRequest(TypedDict):
    request_id: str
    dataset: str
    origin_id: str
    event: str
    site_id: str


FIELDS = set(RouteRequest.__required_keys__)


def validate_request(q: object) -> TypeGuard[RouteRequest]:
    # 形式と値の判定は別。形式が正しく未対応の災害は後で 422 にする。
    return (
        type(q) is dict and set(q) == FIELDS
        and all(type(v) is str and 1 <= len(v) <= 80 for v in q.values())
        and re.fullmatch(r"[A-Za-z0-9_-]{1,64}", q["request_id"]) is not None
        and re.fullmatch(r"[A-Za-z0-9_.-]+", q["dataset"]) is not None
        and re.fullmatch(r"(?:node/[0-9]{1,18}|OH[0-9]{2}-[A-Z]+)", q["origin_id"]) is not None
        and re.fullmatch(r"emergency:E[0-9]{1,18}", q["site_id"]) is not None
        and re.fullmatch(r"[a-z_]{1,32}", q["event"]) is not None
    )
