"""災害種別、保留理由、道路点の組に対して記録できる状態。"""
EVENTS = ("flood", "slide")
HELD = {"road_conflict", "graph_gap", "station_trial_only"}
TRIAL = "mapped_avoidance_trial"
REASONS = {
    TRIAL, "origin_zone_contact", "destination_zone_contact",
    "no_departure_edge", "excluded_edges_block_route", "network_disconnected",
}
