"use strict";
// 既存の探索エンジンを対象に、駅と施設の組を固定した検査を行う。
const fs = require("node:fs"), assert = require("node:assert/strict");
const [engine, data, pairs, output, mode] = process.argv.slice(2);
const { RouteEngine } = require(engine);
const g = JSON.parse(fs.readFileSync(data, "utf8"));
const e = new RouteEngine(g);
const checkedOnly = mode === "checked";
const rows = [], features = [];
for (const [station,site] of JSON.parse(pairs)){
  const src=g.stations.find(s=>s.id===station);
  const dst=g.sites.find(s=>s.id===site);
  for(const event of ["flood","slide"]){
    const q={station,site,event,checkedOnly};
    const row={station,site,event,status:"pending"};
    rows.push(row);
    if(!src||!dst||src.node==null||dst.node==null||!dst.events.includes(event)) continue;
    if(src.node===dst.node) throw Error("出発点と到着点が同じです");
    const a=e.query(q);
    if(a.status!=="ok"){row.status=a.status;continue;}
    assert.equal(a.site,site);
    if(checkedOnly)assert.equal(a.provisional,false);
    function check(p,blocked=-1){
      let u=src.node,mm=0,overlap=0,coords=[g.xy[u].map(n=>n/1e7)];
      for(const j of p.edges){
        const edge=g.edges[j];
        assert.equal(u,edge[0]);
        if (blocked!==-1)assert.notEqual(e.pairs[j],e.pairs[blocked]);
        u=edge[1];mm+=edge[3];overlap+=edge[event==="flood"?4:5];
        coords.push(g.xy[u].map(n=>n/1e7));
      }
      assert.equal(u,dst.node);assert.equal(mm,p.length);assert.equal(overlap,p.overlap);
      return coords;
    }
    const block=a.adjusted.edges[Math.floor(a.adjusted.edges.length/2)];
    const b=e.query({...q,closed:[block]});
    assert.ok(["ok","unreachable"].includes(b.status));
    if(b.status==="ok"){assert.equal(b.site,site);check(b.shortest,block);}
    row.status="ok";row.closure=b.status;row.blocked_edge=block;
    for(const [key,path] of [["shortest",a.shortest],["adjusted",a.adjusted],["detour",b.adjusted]]){
      if(!path)continue;
      const coords=check(path,key==="detour"?block:-1);
      const stats={length_m:path.length/1000,overlap_m:path.overlap/1000,structures:path.structures,steps:path.steps};
      row[key]=stats;
      if(checkedOnly)features.push({type:"Feature",geometry:{type:"LineString",coordinates:coords},
        properties:{station,site,event,kind:key,review_only:true,...stats}});
    }
  }
}
fs.writeFileSync(output,JSON.stringify({rows,lines:{type:"FeatureCollection",features}}));
