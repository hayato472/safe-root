"use strict";
// 経路の存在だけを検査する。バス乗降点と道路点の間には辺を作らない。
const fs=require("node:fs"), path=require("node:path"), assert=require("node:assert/strict");
const [root,input,output]=process.argv.slice(2);
const {g,exits,local,entry}=JSON.parse(fs.readFileSync(input,"utf8"));
const backend=file=>require(path.join(root,"backend",file));
const P=backend("stage6_v2/policy.js");
const {RouteEngine}=backend("routing/sagami3/engine.js");
const {compare,events}=backend("stage5/compare.cjs");
const engine=new RouteEngine(g), byEvent=Object.fromEntries(events.map(k=>[k,g.sites.filter(s=>s.checked===true && s.events.includes(k))]));
assert.equal(P.limits.radius,30);
const nearby=g.stops.map(stop=>P.candidates(g,stop.point));
const reach={};
for(const n of new Set(nearby.flat().map(x=>x.n))){
  const ban=new Set(g.rules[n].map(i=>engine.pairs[i]));
  // 重み0の探索では洪水・土砂の列を変えても接続関係は同じ。
  const tree=engine.search(n,4,0,ban,false);
  reach[n]={};
  for(const k of events){
    reach[n][k]=byEvent[k].filter(x=>Number.isFinite(tree.dist[x.node])).length;
  }
}
const permit=new Set(local);
const rest=[], noSteps=[];
g.edges.forEach((e,i)=>{
  if((e[7]&1) && !permit.has(i))rest.push(i);
  if(e[7]&4)noSteps.push(i);
});
const scenarios=[
  ["baseline",[],false],
  ["omit_all",[],true],
  ["local_only",rest,false],
  ["local_no_steps",[...rest,...noSteps],false]
];
const cases=[];
for(const s of exits){
  for(const k of events){
    const row={id:s.id,event:k,eligible:byEvent[k].length};
    for(const [name,extra,omit] of scenarios){
      const x=compare(engine,s,k,byEvent[k],extra,omit);
      const found=x.rows.filter(t=>t.reachable);
      for(const t of found)for(const route of [t.shortest,t.adjusted]){
        for(const i of route.edges){
          const flags=g.edges[i][7];
          if(name.startsWith("local_")&&(flags&1))assert(permit.has(i));
          if(name==="local_no_steps")assert.equal(flags&4,0);
        }
      }
      row[name]={outgoing:x.origin_edges_usable,reachable:found.length,ids:found.map(y=>y.id)};
    }
    for(const [a,b] of [["omit_all","local_only"],["local_only","baseline"],["local_no_steps","local_only"]]){
      assert(row[a].ids.every(id=>row[b].ids.includes(id)),"条件を厳しくすると到達先が増えました");
    }
    if(s.id==="OH32-C"){
      assert.equal(entry.length,1);
      assert.equal(g.edges[entry[0]][0],s.node);
      // 改札前から出る1区間だけを例外にする独立試験。ほかの起点は対象外。
      const allowPair=engine.pairs[entry[0]];
      const y=compare(engine,s,k,byEvent[k],rest.filter(i=>engine.pairs[i]!==allowPair),false);
      const found=y.rows.filter(x=>x.reachable);
      for(const t of found)for(const route of [t.shortest,t.adjusted]){
        assert.equal(route.edges[0],entry[0]);
        for(const i of route.edges.slice(1))if(g.edges[i][7]&1)assert(permit.has(i));
      }
      row.entry_test={outgoing:y.origin_edges_usable,reachable:found.length,ids:found.map(t=>t.id)};
    }
    cases.push(row);
  }
}
fs.writeFileSync(output,JSON.stringify({nearby,reach,cases}),{flag:"wx"});
