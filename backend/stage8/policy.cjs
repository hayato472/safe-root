"use strict";
// STEP 8　試験専用。ユーザー向けの案内、座標列、推薦先をこのモジュールから返さない。
const assert=require("node:assert/strict");
const guard=(state,extra={})=>({...extra,state,review_only:true,public_guidance:false,guidance:null});
const config={flood:[4,8],slide:[5,16]};
const touches=(e,k)=>e[config[k][0]]>0 || (e[7]&config[k][1])!==0;
const outside=x=>x?.road==="outside" && x?.reference==="outside";
function sourceState(g,origin,k,geo){
  if(!Object.hasOwn(config,k))return "unknown_event";
  if(!g || !geo?.points || g.review_only!==true || g.opening_status!=="unknown")return "data_unavailable";
  if(!origin || origin.status!=="split_trial" || origin.state!=="possible" || origin.checked!==false ||
     origin.link_added!==false || !Number.isSafeInteger(origin.node) || origin.virtual_id>=0 ||
     g.nodes[origin.node]!==origin.virtual_id || !Array.isArray(origin.initial_closed))return "origin_unverified";
  if(!geo.points[origin.id]?.[k])return "data_unavailable";
  if(!g.sites.some(s=>s.checked===true && s.events.includes(k)))return "no_eligible_site";
  return null;
}
function indexZones(engine,geo){
  const ban={flood:new Set(),slide:new Set()},structure=new Set();
  const inside=new Set(geo.inside),inner=new Set(geo.interior_edges),exit=new Set(geo.exit_edges);
  engine.g.edges.forEach((e,i)=>{
    const key=engine.pairs[i];
    for(const k of Object.keys(config))if(touches(e,k))ban[k].add(key);
    if(e[7]&1)structure.add(key);
    if(inner.has(i))assert(inside.has(e[0]) && inside.has(e[1]) && e[4]===e[3]);
    if(exit.has(i))assert(inside.has(e[0]) && !inside.has(e[1]) && e[4]>0 && e[4]<e[3]);
    assert(!e[4] || (e[6]>=1 && e[6]<=6));
  });
  return {ban,structure,inside,inner,exit};
}
function closure(engine,ids){
  return new Set(ids.map(i=>{
    assert(Number.isSafeInteger(i) && engine.g.edges[i],"未知の閉鎖辺");
    return engine.pairs[i];
  }));
}
function strict(engine,zones,geo,origin,k,option={}){
  const graph=engine.g;
  const problem=sourceState(graph,origin,k,geo);
  if(problem)return guard(problem,{rows:[]});
  const col=config[k][0],point=geo.points[origin.id][k];
  const blocked=closure(engine,origin.initial_closed.concat(option.closed||[]));
  const denied=new Set(zones.ban[k]);
  for(const p of blocked)denied.add(p);
  if(option.noStructures)for(const p of zones.structure)denied.add(p);
  const bannedExits=()=>{for(let i=engine.start[origin.node];i<engine.start[origin.node+1];++i)
    if(!denied.has(engine.pairs[i]) && graph.edges[i][1]!==origin.node)return false;
    return true};
  const baseState=!outside(point)?"origin_zone_contact":bannedExits()?"no_departure_edge":null;
  const tree=baseState?null:engine.search(origin.node,col,0,denied,false);
  let baseline=null;
  const rows=graph.sites.filter(x=>x.checked===true&&x.events.includes(k)).map(site=>{
    const target=geo.points[site.id]?.[k];
    if(!target)return {id:site.id,status:"data_unavailable",candidate:null};
    const reason=baseState || (!outside(target)?"destination_zone_contact":null);
    const ret={id:site.id,origin_contact:!outside(point),destination_contact:!outside(target),candidate:null};
    if(reason)return {...ret,status:reason};
    const p=engine.path(tree,origin.node,site.node,col);
    if(!p){
      if(!baseline)baseline=engine.search(origin.node,col,0,blocked,false);
      return {...ret,status:Number.isFinite(baseline.dist[site.node])?"excluded_edges_block_route":"network_disconnected"};
    }
    assert(p.overlap===0 && p.pointOnly===0 && p.edges.every(i=>!denied.has(engine.pairs[i])));
    assert(!option.noStructures || p.structures===0);
    let at=origin.node,total=0;
    for(const i of p.edges){
      const e=graph.edges[i];assert(e[0]===at);total+=e[3];at=e[1];
    }
    assert(at===site.node && p.length===total);
    return {...ret,status:"mapped_avoidance_trial",candidate:{length_mm:p.length,structures:p.structures,
      steps:p.steps,overlap_mm:p.overlap,contacts:p.pointOnly}};
  });
  return guard(baseState||"evaluated",{rows});
}

// 閉鎖試験用。通常候補の道路長中点を含む辺の両方向・並行辺を一度に閉じる。
function stress(engine,zones,geo,origin,k,original){
  const col=config[k][0],denied=new Set(zones.ban[k]);
  for(const p of closure(engine,origin.initial_closed))denied.add(p);
  const tree=engine.search(origin.node,col,0,denied,false);
  const rows=[];
  for(const row of original.rows.filter(x=>x.candidate)){
    const site=engine.g.sites.find(x=>x.id===row.id);
    const path=engine.path(tree,origin.node,site.node,col);
    if(!path.edges.length)continue;
    let length=0;
    const mid=path.edges.find(i=>{length+=engine.g.edges[i][3];return 2*length>=path.length});
    const after=strict(engine,zones,geo,origin,k,{closed:[mid]}).rows.find(x=>x.id===row.id);
    const value=after.candidate?.length_mm??null;
    assert(value===null || value>=path.length);
    rows.push({id:site.id,blocked_graph_edge:mid,after_mm:value,status:after.status});
  }
  return rows;
}
module.exports={guard,strict,stress,indexZones,sourceState,closure,touches};
