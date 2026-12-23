import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {DATASET,validateResponse,createStatusController} from "./route-state.mjs";
const all=JSON.parse(readFileSync(process.argv[2],"utf8"));
assert.equal(all.dataset,DATASET);
assert.equal(all.packets.length,494);
for(const p of all.packets)assert.equal(validateResponse(p,p.request)?.status,p.body.status);
const first=all.packets.find(p=>p.body.status==="mapped_avoidance_trial");
const second=all.packets.find(p=>p.body.status==="origin_zone_contact"&&p.body.destination_contact);
const a=first.body.selection,b=second.body.selection;
for(const patch of [
  {dataset:"another"},{request_id:"stale"},{selection:b},{origin_contact:true},
  {status:"unsafe_unknown"},{guidance:{}},{public_guidance:true},{review_only:false},
  {coverage_confirmed:true},{opening_status:"open"},{route:[]},{reason:"error"}
])assert.equal(validateResponse({...first,body:{...first.body,...patch}},first.request),null);
assert.equal(validateResponse({...first,http:500},first.request),null);

const posted=[],shown=[];
let overlay="previous",clears=0;
function request(q,signal){
  // 遅い通信が中止に反応せず、後で成功するケースを意図的に再現する。
  return new Promise((ok,bad)=>posted.push({q,signal,ok,bad}));
}
const opts={send:request,clearRoute:()=>{overlay=null;clears++},
  onState:s=>{assert.equal(overlay,null);assert.equal(s.guidance,null);assert.equal(s.public_guidance,false);shown.push(s)}};
const tick=()=>new Promise(done=>setImmediate(done));
const control=createStatusController(opts);
const reply=(n,p)=>posted[n].ok({http:200,body:{...p.body,request_id:posted[n].q.request_id}});
const state=()=>shown.at(-1).status;
const r1=control.run(a);
assert.equal(state(),"pending");assert.equal(overlay,null);await tick();
const r2=control.run(b);await tick();
assert(posted[0].signal.aborted);
reply(1,second);await r2;
assert.equal(state(),"origin_zone_contact");
assert.equal(shown.at(-1).details.destination_contact,true);
const n=shown.length;
reply(0,first);await r1;await tick();
assert.equal(shown.length,n);
const r3=control.run(a);await tick();
reply(2,first);await r3;
assert.notEqual(posted[0].q.request_id,posted[2].q.request_id);
assert.equal(state(),"mapped_avoidance_trial");
const r4=control.run(a);await tick();
posted[3].ok({http:200,body:{...first.body,request_id:posted[2].q.request_id}});
await r4;assert.equal(state(),"invalid_response");assert.equal(shown.at(-1).details,null);
const r5=control.run(b);await tick();
posted[4].bad(new Error("mock network error"));await r5;
assert.equal(state(),"network_error");
const r6=control.run(b);await tick();control.reset("offline");
reply(5,second);await r6;assert.equal(state(),"offline");
const r7=control.run(a);await tick();control.reset();reply(6,first);await r7;
assert.equal(state(),"reset");
const r8=control.run(a);await tick();control.dispose();
const prev=shown.length;reply(7,first);await r8;assert.equal(prev,shown.length);
const limit=createStatusController({...opts,timeoutMs:25});
await limit.run(b);assert.equal(state(),"timeout");
assert(posted[8].signal.aborted);
reply(8,second);await tick();assert.equal(state(),"timeout");limit.dispose();
assert(clears>=11);
console.log("JS OK　494応答・条件切替・遅延応答・版違い・中断・タイムアウト・不正な案内データ");
