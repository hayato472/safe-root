"use strict";
// 出口別の規制を維持し、経路の連続性・集計値・通行止めを独立に検算する。
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const [root, input, config, output] = process.argv.slice(2);
const {RouteEngine} = require(path.join(root,"backend/routing/sagami3/engine.js"));
const read = f => JSON.parse(fs.readFileSync(f,"utf8"));
const g = read(input);
const {pairs,selected,mode} = read(config);
assert(g.review_only === true);
const byNode = new Map(g.nodes.map((id,j)=>[id,j]));
const sites = new Map(g.sites.map(s=>[s.id,s]));
assert.deepEqual(g.stations.map(p=>p.id).sort(),
  ["OH32-C","OH32-E","OH32-W","OH33-MAIN","OH34-C","OH34-N","OH34-S"]);
for (const [id,record] of Object.entries(selected)){
  const s = sites.get(id);
  assert(s && byNode.has(record.osm_node));
  // このプロセス内の検査に限って差し替える。元ファイルを書き換えない。
  s.node = byNode.get(record.osm_node);
  s.checked = mode === "verify";
}
const engine = new RouteEngine(g);
const rows = [];
for (const origin of g.stations){
  const id = pairs[origin.parent], site = sites.get(id);
  assert(site && !origin.checked && Array.isArray(origin.initial_closed));
  const closed = origin.initial_closed.slice();
  for (const event of ["flood","slide"]){
    const row = {station:origin.id,site:id,event,target:site.name};
    rows.push(row);
    if (mode!=="prepare" && !selected[id]){
      row.status = "pending";
      continue;
    }
    assert(Number.isInteger(site.node));
    row.osm_node = g.nodes[site.node];
    row.facility_confirmed = mode==="verify";
    function query(blocked){
      const q=engine.query({station:origin.id,event,site:id,closed:blocked,weight:3});
      if (q.status!=="ok")return {status:q.status};
      assert.equal(q.site,id);
      assert(q.provisional);
      const banned=new Set(blocked.map(i=>engine.pairs[i]));
      function measure(route){
        let at=origin.node, length=0, overlap=0;
        assert(route.edges.length>0);
        for(const i of route.edges){
          const e=g.edges[i];
          assert(!banned.has(engine.pairs[i]),"規制区間が混入");
          assert.equal(e[0],at);
          at=e[1];
          length+=e[3];
          overlap+=e[event==="flood"?4:5];
        }
        assert.equal(at,site.node);
        assert.equal(length,route.length);
        assert.equal(overlap,route.overlap);
        return {m:length/1000,overlap_m:overlap/1000,edges:route.edges};
      }
      return {status:q.status,shortest:measure(q.shortest),adjusted:measure(q.adjusted)};
    }
    const normal=query(closed);
    row.status=normal.status;
    row.normal=normal;
    if(row.status!=="ok") continue;
    const steps=normal.adjusted.edges;
    for(const [key,i] of [["middle",steps[Math.floor(steps.length/2)]],["last",steps.at(-1)]]){
      const [u,v]=g.edges[i];
      row[key]={blocked_edge:i,block_osm:[g.nodes[u],g.nodes[v]],...query([...closed,i])};
    }
  }
}
assert.equal(rows.length,14);
fs.writeFileSync(output,JSON.stringify({review_only:true,mode,rows}));
