"use strict";
// 開発用グラフの整合性と到達性を検査する。出発点は仮想道路点で、乗降位置との間に辺を作らない。
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const [root,dir]=process.argv.slice(2);
const load=f=>JSON.parse(fs.readFileSync(path.join(dir,f),"utf8"));
const requireBackend=f=>require(path.join(root,"backend",f));
const {RouteEngine}=requireBackend("routing/sagami3/engine.js");
const {compare,events}=requireBackend("stage5/compare.cjs");
const {old,exits,deck,states}=load("_baseline.json");
const now=load("graph.trial.json"),map=load("edge-map.json").old_to_new;
const A=new RouteEngine(old),B=new RouteEngine(now);
const remap=indices=>indices.flatMap(i=>{assert(map[i]?.length);return map[i]});
assert(now.review_only===true && now.opening_status==="unknown" && now.stations.length===0);
assert.deepEqual(now.sites,old.sites);
assert.deepEqual(now.nodes.slice(0,old.nodes.length),old.nodes);
assert.deepEqual(now.xy.slice(0,old.nodes.length),old.xy);
assert.equal(map.length,old.edges.length);
const used=new Set();
for(let i=0;i<map.length;i++){
  const parent=old.edges[i],parts=map[i].map(k=>{
    assert(!used.has(k));used.add(k);return now.edges[k];
  });
  if(parts.length===1){assert.deepEqual(parts[0],parent);continue}
  assert(parts.length>=2);
  let u=parent[0];
  for(const child of parts){
    assert.equal(child[0],u);u=child[1];
    assert.equal(child[2],parent[2]);
    assert.equal(child[7]&5,parent[7]&5);
  }
  assert.equal(u,parent[1]);
  for(const j of [3,4,5])assert.equal(parts.reduce((s,x)=>s+x[j],0),parent[j]);
  assert.equal(Math.max(...parts.map(e=>e[6])),parent[6]);
}
assert.equal(used.size,now.edges.length);
for(const [a,ix] of Object.entries(old.rules))assert.deepEqual(now.rules[a],remap(ix));
const targets=k=>now.sites.filter(x=>x.checked===true && x.events.includes(k));
const changed=s=>({...s,initial_closed:remap(s.initial_closed)});
const trip=(engine,s,k,extra=[],omit=false)=>compare(engine,s,k,targets(k),extra,omit);
const values=x=>x.rows.map(r=>[r.id,r.reachable,r.shortest?.distance_m,r.cost_mm]);
let regressions=0;
for(const s of exits)for(const k of events){
  const before=trip(A,s,k),after=trip(B,changed(s),k);
  assert.deepEqual(values(before),values(after),"既存駅からの経路の距離またはコストが変わりました "+s.id);
  regressions+=before.rows.length;
}
const local=new Set(remap(deck.local_directed_edges));
const entry=new Set(remap(deck.entry_test).map(i=>B.pairs[i]));
const rest=[],steps=[];
now.edges.forEach((e,i)=>{
  if((e[7]&1) && !local.has(i))rest.push(i);
  if(e[7]&4)steps.push(i);
});
const station=[];
for(const ref of deck.origins){
  if(states[ref.id]!=="possible")continue;
  const s=changed(exits.find(x=>x.id===ref.id));
  for(const k of events){
    const row={id:s.id,event:k},expected=ref.cases.find(x=>x.event===k);
    const scenarios=[["baseline",[],false],["omit_all",[],true],["local_only",rest,false],
                     ["local_no_steps",[...rest,...steps],false]];
    if(s.id==="OH32-C")scenarios.push(["entry_test",rest.filter(i=>!entry.has(B.pairs[i])),false]);
    for(const [name,closed,omit] of scenarios){
      const res=trip(B,s,k,closed,omit);
      const ids=res.rows.filter(x=>x.reachable).map(x=>x.id);
      assert.deepEqual(ids,expected[name].ids,"海老名駅の到達先が変わりました");
      assert.equal(res.origin_edges_usable,expected[name].outgoing);
      row[name]={outgoing:res.origin_edges_usable,reachable:ids.length,ids};
    }
    station.push(row);
  }
}
const trials=[];
// 区域重複・点接触の両方を除く対照試験。未収録の区域の安全性を判断する機能は持たない。
const avoid={};
for(const k of events){
  const col=k==="flood"?4:5,mask=k==="flood"?8:16;
  const excluded=new Set();
  now.edges.forEach((e,i)=>{if(e[col]>0 || (e[7]&mask))excluded.add(B.pairs[i])});
  avoid[k]=excluded;
}
let closure_checks=0;
for(const s of now.trial_origins){
  assert(s.checked===false && s.status==="split_trial" && s.link_added===false);
  assert(now.nodes[s.node]===s.virtual_id && s.virtual_id<0);
  const out=[];
  for(let i=B.start[s.node];i<B.start[s.node+1];i++)out.push(i);
  assert.equal(out.length,2);
  // 親区間を閉じると、逆向き・同じ区間上の2つ目の仮想点も含め、出発不能になること。
  const blocked=remap([s.parent_index]);
  const banned=new Set(blocked.map(i=>B.pairs[i]));
  assert(out.every(i=>banned.has(B.pairs[i])));
  const closed=trip(B,s,"flood",blocked);
  assert.equal(closed.origin_edges_usable,0);
  assert.equal(closed.recorded.reachable,0);
  closure_checks++;
  for(const k of events){
    const result=trip(B,s,k);
    const column=k==="flood"?4:5;
    const control=B.search(s.node,column,0,avoid[k],false);
    const list=result.rows.map(y=>{
      const terminal=now.sites.find(x=>x.id===y.id).node;
      const p=B.path(control,s.node,terminal,column);
      if(p)assert(y.reachable && p.overlap===0 && p.pointOnly===0 && p.edges.every(i=>!avoid[k].has(B.pairs[i])));
      if(!y.reachable)return {id:y.id,reachable:false,zero_test_m:null};
      const short=y.shortest,alt=y.adjusted;
      for(const e of [short,alt]){
        assert(out.includes(e.edges[0]));
        assert(e.overlap_m<=e.distance_m);
      }
      return {id:y.id,reachable:true,shortest_m:short.distance_m,shortest_overlap_m:short.overlap_m,
        adjusted_m:alt.distance_m,adjusted_overlap_m:alt.overlap_m,adjusted_rank:alt.max_flood_rank,
        special_edges:alt.special_edges,steps:alt.step_edges,structures:alt.structure_edges,
        point_contacts:alt.point_contacts,cost_mm:y.cost_mm,zero_test_m:p?p.length/1000:null};
    });
    trials.push({id:s.id,event:k,eligible:list.length,reachable:result.recorded.reachable,
      zero_test_first_edges:out.filter(i=>!avoid[k].has(B.pairs[i])).length,
      zero_test_reachable:list.filter(x=>x.zero_test_m!==null).length,rows:list});
  }
}
const report={review_only:true,version:now.source_version,opening_status:"unknown",regressions,closure_checks,station,trials};
fs.writeFileSync(path.join(dir,"results.json"),JSON.stringify(report,null,2),{flag:"wx"});
console.log("既存駅の経路比較",regressions,"件・親区間の閉鎖試験",closure_checks,"件");
