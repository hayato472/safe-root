"""画面の出発地点・施設と、検査用の名簿を突き合わせる。"""
from ..dto.route_options import RouteOptions, build_options
from ..models.route_catalog import Catalog
from ..repositories.verified_files import require


def options(cases, catalog: Catalog) -> RouteOptions:
    origins, sites = cases["origins"], cases["sites"]
    require(set(origins) == set(catalog.origins) | set(catalog.held)
            and sites == catalog.sites, "地点一覧の不一致")
    return build_options(origins, sites)


def verify_places(places, expected: RouteOptions):
    require(places["dataset"] == expected["dataset"], "施設・地点データの版が一致しません")
    for part in ("origins", "sites"):
        items = places[part]
        require(len(items) == len(expected[part]) and
                {item["id"]: item["name"] for item in items} == expected[part],
                part + " のID・名称が一致しません")
