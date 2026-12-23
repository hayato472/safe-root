"use strict";
const assert=require("node:assert/strict"),path=require("node:path");
const {eligible,compare}=require("./compare.cjs");
const root=path.resolve(process.argv[2]||path.join(__dirname,"../.."));
const {RouteEngine}=require(path.join(root,"backend/routing/sagami3/engine.js"));
const A={id:"a",events:["flood","slide"],kind:"site",node:2,checked:true};
const B={...A,id:"b",node:3,checked:false};
const card={role:"emergency",routing_candidate:true,review_required:false,opening_status:"unknown",id:"a"};
const rec={...card,flood:true,city_flood:true,pref_flood:true};
assert(eligible(A,card,rec,"flood"));
for(const update of [{role:"shelter"},{pref_flood:false},{city_flood:null},{review_required:true},
                     {notes:"要確認"},{restriction:"限定"},{opening_status:"closed"}])
  assert(!eligible(A,card,{...rec,...update},"flood"));
assert(!eligible(A,{...card,opening_status:"closed"},rec,"flood"));
assert(!eligible({...A,node:null},card,rec,"flood"));
assert(!eligible(A,card,rec,"slide"));
const origin={node:0,initial_closed:[4]};
const edges=[
  [0,1,0,100,0,0,0,1], [0,2,0,180,100,100,1,0],
  [0,2,1,190,100,100,1,0],[0,3,0,50,0,0,0,0],
  [1,0,0,100,0,0,0,1],[1,2,0,100,0,0,0,0],[2,0,0,180,100,100,1,0]
];
const engine=new RouteEngine({schema:1,review_only:true,nodes:[0,1,2,3],edges});
const normal=compare(engine,origin,"flood",[A,B]);
assert.deepEqual(normal.rows[0].adjusted.edges,[1]); // 規制の逆方向にも進まない
assert.equal(normal.recorded.first,"a");assert.equal(normal.provisional.first,"b");
const blocked=compare(engine,origin,"flood",[A,B],[6]);
assert.equal(blocked.recorded.status,"unreachable");assert.equal(blocked.recorded.first,null);
assert.equal(blocked.provisional.first,"b"); // 未照合への自動切替を禁止
const free={node:0,initial_closed:[]};
const detour=compare(engine,free,"flood",[A]);
assert.deepEqual(detour.rows[0].shortest.edges,[1]);assert.deepEqual(detour.rows[0].adjusted.edges,[0,5]);
assert.equal(compare(engine,free,"slide",[A],[1,3],true).origin_edges_usable,0);
assert.equal(compare(engine,free,"slide",[]).recorded.status,"no_candidates");
assert.throws(()=>compare(engine,free,"flood",[A],[99]));
edges[5][6]=3; edges[5][7]=2;
for(const ev of ["flood","slide"]){
  const r=compare(engine,free,ev,[A]).rows[0];
  assert(r.guard_applied);assert.deepEqual(r.adjusted.edges,[1]);
}
console.log("OK　災害別の対象判定、未照合の分離、閉鎖・逆向き・並行辺、構造物除外、ランクと特別警戒区域の制約");
