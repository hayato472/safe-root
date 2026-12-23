"use strict";
// STEP 5 | 既存 RouteEngine の探索木を同じ起点・規制条件の全目的地で共有。
const assert = require("node:assert/strict");
const m = mm => mm / 1000;
const WEIGHT = 3;
const events = ["flood","slide"];

function eligible(site, card, record, event) {
  return events.includes(event) && site.kind==="site" && site.events.includes(event) &&
    Number.isInteger(site.node) && card?.role==="emergency" && record?.role==="emergency" &&
    site.id===card.id && site.id===record.id && card.routing_candidate===true &&
    card.review_required===false && record.review_required===false &&
    ["","city_","pref_"].every(prefix=>record[prefix+event]===true) &&
    ["notes","restriction","eligible_group","review_reasons"].every(k=>!record[k]) &&
    [record.opening_status,card.opening_status].every(v=>v==="unknown" || v==="open");
}

function compare(engine, origin, event, sites, extraClosed=[], omit=false) {
  const graph=engine.g;
  assert(events.includes(event) && Number.isInteger(origin.node) && Array.isArray(origin.initial_closed));
  const col=event==="flood"?4:5;
  const closed=Array.from(new Set([...origin.initial_closed,...extraClosed]));
  const banned=new Set(closed.map(i=>{
    assert(Number.isSafeInteger(i) && graph.edges[i],"不正な閉鎖辺");
    return engine.pairs[i];
  }));
  const seen=new Set(), trees=new Map();
  function tree(w,cap=null){
    const key=String(w)+"/"+String(cap);
    if(!trees.has(key))trees.set(key,engine.search(origin.node,col,w,banned,omit,cap));
    return trees.get(key);
  }
  function metrics(p,target){
    let at=origin.node,length=0,overlap=0;
    for(const i of p.edges){
      const e=graph.edges[i];
      assert(!banned.has(engine.pairs[i]),"閉鎖区間が混入");
      assert(!omit || !(e[7]&1),"除外した構造物が混入");
      assert.equal(e[0],at,"経路の途切れ");
      at=e[1];length+=e[3];overlap+=e[col];
    }
    assert.equal(at,target);assert.equal(length,p.length);assert.equal(overlap,p.overlap);
    return {distance_m:m(length),overlap_m:m(overlap),
      overlap_pct:length?Math.round(1000*overlap/length)/10:null,
      max_flood_rank:col===4?p.maxRank:null,special_edges:col===5?p.special:null,
      structure_edges:p.structures,step_edges:p.steps,point_contacts:p.pointOnly,edges:p.edges};
  }
  const rows=[];
  for(const site of sites){
    assert(!seen.has(site.id));seen.add(site.id);
    assert(site.events.includes(event) && Number.isInteger(site.node) && site.node>=0 && site.node<graph.nodes.length);
    const row={id:site.id,arrival_recorded:site.checked===true,reachable:false};
    rows.push(row);
    const path=(w,cap=null)=>engine.path(tree(w,cap),origin.node,site.node,col);
    const base=path(0);
    if(base===null)continue;
    let alt=path(WEIGHT);
    const guard=col===4 ? alt.maxRank>base.maxRank : base.special===0 && alt.special>0;
    if(guard)alt=path(WEIGHT,col===4?base.maxRank:0);
    assert(alt,"ガード条件の再探索に失敗");
    const baseCost=base.length+WEIGHT*base.overlap;
    if(alt.cost===baseCost)alt=base;
    const cost=alt.length+WEIGHT*alt.overlap;
    assert(cost<=baseCost && alt.length>=base.length && alt.overlap<=base.overlap);
    assert(col===4 ? alt.maxRank<=base.maxRank : base.special>0 || !alt.special);
    Object.assign(row,{reachable:true,guard_applied:guard,cost_mm:cost,
      shortest:metrics(base,site.node),adjusted:metrics(alt,site.node)});
  }
  let outgoing=0,usable=0;
  for(let i=engine.start[origin.node];i<engine.start[origin.node+1];i++){
    if(graph.edges[i][1]===origin.node)continue;
    outgoing++;
    if(!banned.has(engine.pairs[i]) && !(omit && (graph.edges[i][7]&1)))usable++;
  }
  return {closed,omit_structure_edges:omit,origin_edges:outgoing,origin_edges_usable:usable,
    rows,recorded:summarize(rows,true),provisional:summarize(rows,false)};
}

// 比較の視点ごとに集計する。未照合の候補への自動切替はしない。
function summarize(rows,recorded){
  const all=rows.filter(x=>x.arrival_recorded===recorded);
  const reachable=all.filter(x=>x.reachable);
  const sort=(fn)=>reachable.slice().sort((a,b)=>fn(a)-fn(b) ||
      a.adjusted.distance_m-b.adjusted.distance_m || a.id.localeCompare(b.id)).map(x=>x.id);
  const byCost=sort(x=>x.cost_mm);
  return {eligible:all.length,reachable:reachable.length,
    status:!all.length?"no_candidates":!reachable.length?"unreachable":"ok",
    by_cost:byCost,by_distance:sort(x=>x.shortest.distance_m),by_overlap:sort(x=>x.adjusted.overlap_m),
    first:byCost[0]??null};
}
module.exports={compare,eligible,summarize,WEIGHT,events};
