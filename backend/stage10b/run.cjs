"use strict";

const assert = require("node:assert/strict");
const { RouteEngine } = require("../routing/sagami3/engine.js");
const { touches } = require("../stage8/policy.cjs");

const { graph, origins, points, stationNodes, includeEdges } = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
const engine = new RouteEngine(graph);
const rows = [];
const outside = point => point.road === "outside" && point.reference === "outside";

for (const event of ["flood", "slide"]) {
  const column = event === "flood" ? 4 : 5;
  const hazardPairs = new Set();
  graph.edges.forEach((edge, index) => {
    if (touches(edge, event)) hazardPairs.add(engine.pairs[index]);
  });
  const sites = graph.sites.filter(site => site.checked && site.events.includes(event));
  assert.equal(sites.length, 12);

  for (const origin of origins) {
    const { id, chain, backtrack } = origin;
    const departure = graph.edges[chain.at(-1)][1];
    const interior = new Set([...stationNodes, ...chain.map(i => graph.edges[i][0])]);
    assert(!interior.has(departure));
    const excluded = new Set(hazardPairs);
    excluded.add(engine.pairs[backtrack]);
    graph.edges.forEach(([u, v], index) => {
      if (interior.has(u) || interior.has(v)) excluded.add(engine.pairs[index]);
    });
    const originContact = !outside(points[id][event]) || chain.some(i => hazardPairs.has(engine.pairs[i]));
    const prefixLength = chain.reduce((sum, i) => sum + graph.edges[i][3], 0);
    function search(closed) {
      if (chain.some(i => closed.has(engine.pairs[i]))) return { status: "no_departure_edge", tree: null };
      if (originContact) return { status: "origin_zone_contact", tree: null };
      return { status: null, tree: engine.search(departure, column, 0, new Set([...excluded, ...closed]), false) };
    }
    const base = search(new Set());
    const closedEntry = new Set([engine.pairs[chain[0]]]);
    const blocked = search(closedEntry);
    assert.equal(blocked.status, "no_departure_edge");
    assert.equal(blocked.tree, null);

    for (const site of sites) {
      const destinationContact = !outside(points[site.id][event]);
      const path = base.tree && !destinationContact ? engine.path(base.tree, departure, site.node, column) : null;
      if (path) {
        assert.equal(path.overlap, 0);
        assert.equal(path.pointOnly, 0);
        assert.equal(path.length, path.cost);
        assert(path.edges.every(i => !excluded.has(engine.pairs[i])));
      }
      const status = base.status ?? (destinationContact ? "destination_zone_contact"
        : path ? "mapped_avoidance_trial" : "no_route_under_trial_constraints");
      rows.push({
        origin_id: id, event, site_id: site.id, site_name: site.name,
        origin_contact: originContact, destination_contact: destinationContact, status,
        candidate_mm: path ? prefixLength + path.length : null,
        steps: path ? path.steps + chain.filter(i => graph.edges[i][7] & 4).length : null,
        structures: path ? path.structures + chain.filter(i => graph.edges[i][7] & 1).length : null,
        first_connection_closed: blocked.status,
        ...(includeEdges && path ? { edges: chain.concat(path.edges) } : {}),
      });
    }
  }
}
assert.equal(new Set(rows.map(row => [row.origin_id, row.event, row.site_id].join("|"))).size, origins.length * 24);
process.stdout.write(JSON.stringify(rows));
