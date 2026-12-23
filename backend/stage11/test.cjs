"use strict";
const assert = require("node:assert/strict");
const { recover } = require("./recover.cjs");
const outside = { road: "outside", reference: "outside" };
function fixture() {
  const edge = (u,v,d,slide=0,flags=0) => [u,v,0,d,0,slide,0,flags];
  const graph = {
    schema: 1, review_only: true, opening_status: "unknown",
    nodes: [-42,1,2,3],
    xy: [[1393800000,354400000],[1393810000,354400000],[1393820000,354400000],[1393810000,354410000]],
    edges: [edge(0,1,5), edge(0,3,25), edge(1,2,5), edge(3,2,25)],
    trial_origins: [{id:"node/42", state:"possible",node:0,virtual_id:-42,checked:false,
      link_added:false,status:"split_trial",initial_closed:[]}],
    sites: [{id:"emergency:E1",node:2,checked:true,events:["slide","flood"]}]
  };
  const geo = {points:{"node/42":{slide:outside,flood:outside},
    "emergency:E1":{slide:outside,flood:outside}},inside:[],interior_edges:[],exit_edges:[]};
  const request={origin_id:"node/42",site_id:"emergency:E1",event:"slide"};
  return {graph,geo,request};
}
let f=fixture(), r=recover(f.graph,f.geo,f.request);
assert.equal(r.status,"mapped_avoidance_trial");
assert.equal(r.geometry.coordinates.length,3);
assert.deepEqual(r.geometry.coordinates[0],[139.38,35.44]);
assert.equal(r.distance_m,0.01);
f=fixture(); f.graph.edges[0][5]=1;
r=recover(f.graph,f.geo,f.request); assert.equal(r.distance_m,0.05);
f=fixture(); f.geo.points["node/42"].slide={road:"inside",reference:"inside"};
r=recover(f.graph,f.geo,f.request); assert.equal(r.status,"origin_zone_contact"); assert.equal(r.geometry,null);
f=fixture(); f.request.site_id="emergency:E2";
assert.equal(recover(f.graph,f.geo,f.request).status,"site_not_eligible");
f=fixture(); f.graph.xy[1]=[0,0];
assert.throws(()=>recover(f.graph,f.geo,f.request),/coordinate_outside/);
console.log("経路復元の模型テスト OK");
