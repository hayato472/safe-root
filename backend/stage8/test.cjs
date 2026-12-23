"use strict";
const path=require("node:path"),assert=require("node:assert/strict");
const root=process.argv[2]||path.resolve(__dirname,"../..");
const {RouteEngine}=require(path.join(root,"backend/routing/sagami3/engine.js"));
const {indexZones,strict}=require("./policy.cjs");
const source={id:"a",state:"possible",node:0,virtual_id:-42,checked:false,link_added:false,
    status:"split_trial",initial_closed:[]};
const target={id:"z",node:2,checked:true,events:["slide","flood"]};
function simulate(options={}){
  const edge=(u,v,d)=>[u,v,0,d,0,0,0,0];
  const g={nodes:[-42,1,2,3],schema:1,review_only:true,opening_status:"unknown",sites:[target],
    edges:[edge(0,1,5),edge(0,3,25),edge(1,2,5),edge(3,2,25)]};
  const outside={road:"outside",reference:"outside"};
  const geo={points:{a:{flood:outside,slide:outside},z:{flood:outside,slide:outside}},inside:[],interior_edges:[],exit_edges:[]};
  options.modify?.(g,geo);
  const engine=new RouteEngine(g);
  const trial=strict(engine,indexZones(engine,geo),options.missing?null:geo,options.o||source,options.event||"slide",options.opts);
  assert.equal(trial.public_guidance,false);assert.equal(trial.guidance,null);
  return trial.rows[0]||trial;
}
assert.equal(simulate().candidate.length_mm,10);
assert.equal(simulate({modify:g=>g.edges[0][5]=1}).candidate.length_mm,50);
assert.equal(simulate({modify:g=>g.edges[0][7]=16}).candidate.length_mm,50);
assert.equal(simulate({event:"flood",modify:g=>g.edges[0][7]=8}).candidate.length_mm,50);
assert.equal(simulate({modify:g=>g.edges.splice(3,0,[2,1,0,5,0,1,0,0])}).candidate.length_mm,50);
assert.equal(simulate({modify:g=>g.edges.splice(1,0,[0,1,1,3,0,1,0,0])}).candidate.length_mm,50);
assert.equal(simulate({modify:g=>g.edges[0][7]=1,opts:{noStructures:true}}).candidate.length_mm,50);
assert.equal(simulate({modify:g=>{g.edges[2][5]=1;g.edges[3][5]=2}}).status,"excluded_edges_block_route");
assert.equal(simulate({modify:g=>{g.edges[0][5]=1;g.edges[1][5]=2}}).status,"no_departure_edge");
assert.equal(simulate({opts:{closed:[2,3]}}).status,"network_disconnected");
assert.equal(simulate({o:{...source,initial_closed:[0]}}).candidate.length_mm,50);
assert.throws(()=>simulate({opts:{closed:[900]}}));
assert.equal(simulate({modify:(g,x)=>x.points.a.slide={road:"outside",reference:"inside"}}).status,"origin_zone_contact");
assert.equal(simulate({modify:(g,x)=>x.points.z.slide={road:"boundary",reference:"outside"}}).status,"destination_zone_contact");
assert.equal(simulate({event:"quake"}).state,"unknown_event");
assert.equal(simulate({modify:g=>g.sites=[]}).state,"no_eligible_site");
assert.equal(simulate({o:{...source,state:"hold"}}).state,"origin_unverified");
assert.equal(simulate({missing:true}).state,"data_unavailable");
console.log("JS 判定・並行辺・逆方向・閉鎖・点接触のテスト OK");
