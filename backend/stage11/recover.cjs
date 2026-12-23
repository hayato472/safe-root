"use strict";
// 検証用の道路点間だけを復元。乗降点・施設入口を結ぶ線は作らない。
const { RouteEngine } = require("../routing/sagami3/engine.js");
const { strict, indexZones } = require("../stage8/policy.cjs");

function recover(graph, geo, request) {
  const engine = new RouteEngine(graph);
  const origin = graph.trial_origins.find(x => x.id === request.origin_id);
  if (!["flood", "slide"].includes(request.event)) throw Error("unknown_event");
  const evaluated = strict(engine, indexZones(engine, geo), geo, origin, request.event);
  const row = evaluated.rows?.find(x => x.id === request.site_id);
  const state = row?.status ?? (evaluated.state === "evaluated" ? "site_not_eligible" : evaluated.state);
  const result = {
    origin_id: request.origin_id, site_id: request.site_id, event: request.event,
    status: state, review_only: true, public_guidance: false,
    opening_status: "unknown", geometry: null, distance_m: null,
    endpoints: "virtual_road_point_to_facility_road_point"
  };
  if (state !== "mapped_avoidance_trial") return result;
  const target = graph.sites.find(x => x.id === request.site_id);
  if (!origin || !target || !row.candidate) throw Error("missing_candidate");
  const banned = indexZones(engine, geo).ban[request.event];
  const denied = new Set(banned);
  for (const edge of origin.initial_closed) denied.add(engine.pairs[edge]);
  const col = request.event === "flood" ? 4 : 5;
  const tree = engine.search(origin.node, col, 0, denied, false);
  const path = engine.path(tree, origin.node, target.node, col);
  if (!path || path.length !== row.candidate.length_mm || path.overlap !== 0 || path.pointOnly !== 0)
    throw Error("candidate_mismatch");
  let current = origin.node;
  const nodeIndices = [current];
  for (const id of path.edges) {
    const edge = graph.edges[id];
    if (!edge || edge[0] !== current || denied.has(engine.pairs[id])) throw Error("invalid_path");
    current = edge[1];
    nodeIndices.push(current);
  }
  if (current !== target.node || nodeIndices.length < 2) throw Error("endpoint_mismatch");
  const coordinates = nodeIndices.map(i => {
    const xy = graph.xy[i];
    if (!Array.isArray(xy) || xy.length !== 2 || !xy.every(Number.isSafeInteger))
      throw Error("invalid_coordinate");
    const lon = xy[0] / 1e7, lat = xy[1] / 1e7;
    if (lon < 139.338 || lon > 139.417 || lat < 35.415 || lat > 35.475)
      throw Error("coordinate_outside_trial_area");
    return [lon, lat];
  });
  result.geometry = { type: "LineString", coordinates };
  result.distance_m = path.length / 1000;
  result.edge_count = path.edges.length;
  return result;
}

if (require.main === module) {
  try {
    const input = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    process.stdout.write(JSON.stringify(recover(input.graph, input.geo, input.request)));
  } catch (err) {
    console.error("経路検査を停止:", err.message);
    process.exitCode = 1;
  }
}
module.exports = { recover };
