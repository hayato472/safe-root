"use strict";
const assert=require("node:assert/strict");
const {validate}=require("./points.cjs"),{fallback,verifyOriginal}=require("./run.cjs");
const ctx={version:"v",sections:[{id:"a",name:"A",points:[{id:42,incoming:[20]}]}]};
const rec={status:"confirmed",osm_node:42,entrance:true,level:true,accessible:true,
  evidence:"テスト用",approach:"テスト用",date:"2025-12-21"};
const doc={version:"v",schema:"sr5.5-road-review-v1",records:{a:rec}};
assert.equal(validate(doc,ctx).length,1);
assert.equal(validate({...doc,records:{a:{...rec,status:"pending"}}},ctx).length,0);
assert.throws(()=>validate({...doc,version:"wrong"},ctx));
for(const change of [{osm_node:11},{level:false},{date:"2026-02-31"},{approach:" "},{date:"2099-12-13"},{accessible:false},{evidence:""}])
  assert.throws(()=>validate({...doc,records:{a:{...rec,...change}}},ctx));
const row=(id,cost,recorded=true,reachable=true)=>({id,cost_mm:cost,arrival_recorded:recorded,reachable,adjusted:{distance_m:cost/1000}});
const rows=[row("ref",100),row("pending",101,false),row("blocked",104,true,false),row("c",204),row("b",185)];
assert.deepEqual(fallback(rows,"ref").map(x=>x.id),["b","c"]);
assert.deepEqual(fallback(rows.slice(0,3),"ref"),[]);
const sample={summary:{checked_against_single_target:2100},matrix:[1]};
assert.throws(()=>verifyOriginal(sample,{...sample,matrix:[2]}));
console.log("OK　施設の除外・優先順・候補なし・保留・記録不備・別版の拒否");
