"""開発者向けの地点接続と洪水分析の一覧。避難案内は行わない。"""
from collections import Counter


def build_inventory(catalog, points, diagnostic):
    """検証済みデータから、状態を変えずに一覧を組み立てる。"""
    origins = {**catalog.origins, **{key: None for key in catalog.held}}
    results = diagnostic["results"]
    rows = []
    for origin_id in sorted(origins):
        contacts = points["points"].get(origin_id)
        if origin_id in catalog.origins and contacts is None:
            raise ValueError("試算起点の区域判定がありません: " + origin_id)
        entries = [row for row in results if row["origin"] == origin_id]
        rows.append({
            "id": origin_id,
            "name": origins[origin_id],
            "graph_status": "trial_origin" if origin_id in catalog.origins else "held",
            "hold_reason": catalog.held.get(origin_id),
            "flood_contact": contacts.get("flood") if contacts else None,
            "slide_contact": contacts.get("slide") if contacts else None,
            "flood_diagnostics": [
                {
                    "site_id": row["site"],
                    "site_name": catalog.sites.get(row["site"]),
                    "status": row["status"],
                }
                for row in entries
            ],
        })
    return {
        "review_only": True,
        "public_guidance": False,
        "guidance": None,
        "scope": "保存済み分析の一覧。道路と実地点の接続や施設の開設は未確認。",
        "origins": rows,
        "diagnostic_counts": dict(Counter(row["status"] for row in results)),
        "sites": [{"id": key, "name": name} for key, name in sorted(catalog.sites.items())],
    }
