"use strict";
const assert=require("node:assert/strict"),P=require("./policy.js"),{confirmed}=require("./build.cjs");
const scope={core:[139,35,140,36],polygons:[[[[139,35],[140,35],[140,36],[139,36],[139,35]]]]};
const pt=[139.38,35.44],now=Date.now(),fix={type:"gps",point:pt,time:now,accuracy:9};
assert(!P.checkFix(fix,scope,now));
for(const delta of [{accuracy:0},{accuracy:26},{accuracy:Infinity},{time:now+500},{time:now-61000},{point:[35,139]},{point:[140,36]},{point:[null,35]}])
  assert(P.checkFix({...fix,...delta},scope,now));
const f={properties:{osm_id:"node/123",public_transport:"platform",highway:"bus_stop"},geometry:{type:"Point",coordinates:pt}};
assert(P.isPlatform(f,scope));f.properties.public_transport="stop_position";assert(!P.isPlatform(f,scope));
const g={scope,xy:[pt.map(a=>Math.round(a*1e7)),[1394000000,354400000]],walk:[0,1],stops:[{id:"a",point:pt},{id:"b",point:pt}]};
assert(P.eligible(g,fix,0,false,now));assert(!P.eligible(g,fix,0,true,now));assert(P.eligible(g,fix,1,true,now));
assert(P.eligible(g,{type:"bus",point:pt,id:"wrong"},0,true));assert(!P.eligible(g,{type:"bus",point:pt,id:"b"},0,true));
const a={status:"confirmed",date:"2026-12-21",approach:"保留",evidence:"写真",level:true,accessible:true,entrance:true,osm_node:10};
const old={status:"confirmed",date:a.date,evidence:"写真",level:true,access:true,entrance:true,osm_node:11};
assert(confirmed(a,true,10,a.date));
assert(confirmed(old,false,11,a.date));
assert(!confirmed(a,true,11,a.date));
assert(!confirmed({...old,access:false},false,11,a.date));
assert(!confirmed({...a,access:true,accessible:false},true,10,a.date));
for(const patch of [{status:"pending"},{status:""},{entrance:false},{level:false},{accessible:false},
  {date:"2026-02-30"},{date:"2027-01-10"},{osm_node:11},{evidence:""}]){
  assert(!confirmed({...a,...patch},true,10,a.date));
}
console.log("OK　写真確認の引継ぎ、仮コメントと保留状態の区別、測位誤差・期限・対象範囲、乗降点と歩行点の選択");
