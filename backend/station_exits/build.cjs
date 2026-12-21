"use strict";
// STEP 3.5の休館反映版を読み、出入口別のグラフを別フォルダへ作成する。通信なし。
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto"), assert=require("node:assert/strict");
const read = p => JSON.parse(fs.readFileSync(p,"utf8").replace(/^\uFEFF/,""));
const meta=read(path.join(__dirname,"station-exits.json"));
const root=path.resolve(process.argv[2]||path.join(__dirname,"../.."));
const {RouteEngine}=require(path.join(root,"backend/routing/sagami3/engine.js"));
const base=path.join(root,"data/processed/sagami3",meta.batch);
const src=path.join(base,"stage3_ui",meta.edition);
const out=process.argv[3]?path.resolve(process.argv[3]):path.join(base,"station_exits",meta.edition);
assert.notEqual(out.toLowerCase(),src.toLowerCase());
const data=fs.readFileSync(path.join(src,"graph.json"));
const summary=read(path.join(src,"summary.json"));
assert.equal(crypto.createHash("sha256").update(data).digest("hex"),summary.graph_sha256,"STEP 3.5 のグラフが台帳と不一致です");
const g=JSON.parse(data);
assert(g.review_only && g.batch===meta.batch && summary.edition===meta.edition);
assert(!g.sites.some(s=>s.name.includes("勝瀬文化センター") || summary.policy.ids.includes(s.id)));
const stations = new Map(g.stations.map(s=>[s.id,s]));
const byID=new Map(g.nodes.map((x,i)=>[x,i]));
const prohibited=new Set([14019002095,14019002096,9924518153,2128225174,2128217681]);
g.edges=g.edges.filter(([u,v])=>!prohibited.has(g.nodes[u])&&!prohibited.has(g.nodes[v]));
const edge=(a,b)=>g.edges.findIndex(([u,v])=>u===byID.get(a)&&v===byID.get(b));
const forbids=new Set(meta.hold.flatMap(h=>h.nodes));
const rule={};
g.stations=meta.points.map(p=>{
  const old=stations.get(p.parent),node=byID.get(p.osm_node);
  assert(old&&Number.isInteger(node)&&!forbids.has(p.osm_node));
  assert(p.point.every((x,i)=>Math.abs(g.xy[node][i]/1e7-x)<0.000002));
  assert(p.connection[0]===p.osm_node);
  let mm=0;
  for(let j=1;j<p.connection.length;j++){
    const k=edge(p.connection[j-1],p.connection[j]);
    assert(k>=0,p.id+" で歩行路が途切れています");
    mm+=g.edges[k][3];
  }
  assert.equal(mm,Math.round(p.connection_m*1000));
  const block=p.avoid_backtrack?[edge(...p.avoid_backtrack)]:[];
  assert(!block.includes(-1));
  rule[p.id]=block;
  return {id:p.id,parent:p.parent,node,osm_node:p.osm_node,point:p.point,station_point:old.point,
    kind:"station",name:old.name+" "+p.name,checked:false,status:"desk_review",role:p.role,
    gap_m:null,station_distance_m:p.distance_m,initial_closed:block};
});
assert.equal(new Set(g.stations.map(x=>x.id)).size,meta.points.length);
const engine=new RouteEngine(g);
const targets={OH32:"emergency:E1421500012201",OH33:"emergency:E1421500033201",OH34:"emergency:E1421200008201"};
const rows=[];
for(const p of g.stations)for(const event of ["flood","slide"]){
  const site=targets[p.parent],dest=g.sites.find(t=>t.id===site);
  assert(dest&&dest.node!=null);
  const q={station:p.id,event,site};
  const standard=engine.query(q);
  const active=engine.query({...q,closed:rule[p.id]});
  const row={station:p.id,event,site,target:dest.name,status:active.status,normal_m:standard.shortest?.length/1000||null};
  if(active.status==="ok"){
    assert(active.provisional && active.site===site);
    function validate(route,closed){
      let at=p.node,mm=0;
      for(const i of route.edges){
        assert(!closed.some(k=>engine.pairs[i]===engine.pairs[k]));
        const [u,v,key,len]=g.edges[i];
        assert.equal(at,u);at=v;mm+=len;
      }
      assert.equal(at,dest.node);assert.equal(mm,route.length);
    }
    validate(active.shortest,rule[p.id]);validate(active.adjusted,rule[p.id]);
    const prev=active.adjusted.edges;
    const closed=rule[p.id].concat(prev[Math.floor(prev.length/2)]);
    const detour=engine.query({...q,closed});
    assert(["ok","unreachable"].includes(detour.status));
    if(detour.status==="ok"){
      assert.equal(detour.site,site);validate(detour.shortest,closed);validate(detour.adjusted,closed);
    }
    Object.assign(row,{distance_m:active.shortest.length/1000,adjusted_m:active.adjusted.length/1000,closure:detour.status});
  }
  rows.push(row);
}
fs.mkdirSync(out,{recursive:true});
const report={review_only:true,source_sha256:summary.graph_sha256,rule,rows};
for (const [file,obj] of [["graph.exits.json",g],["exit-tests.json",report]]){
  const dst=path.join(out,file);
  fs.writeFileSync(dst+".tmp",JSON.stringify(obj)); fs.renameSync(dst+".tmp",dst);
}
console.table(rows.map(({station,event,status,normal_m,distance_m,closure})=>({station,event,status,normal_m,distance_m,closure})));
console.log("開発用・現地未確認",rows.filter(x=>x.status==="ok").length,"/",rows.length,out);
