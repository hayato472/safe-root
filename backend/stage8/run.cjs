"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const [root,old,dir]=process.argv.slice(2);
const {RouteEngine}=require(path.join(root,"backend/routing/sagami3/engine.js"));
const {guard,strict,stress,indexZones}=require("./policy.cjs");
const read=(d,p)=>JSON.parse(fs.readFileSync(path.join(d,p),"utf8"));
const graph=read(old,"graph.trial.json"),geo=read(dir,"_zones.json"),prev=read(old,"results.json");
const engine=new RouteEngine(graph),zones=indexZones(engine,geo);
const trials=[];
for(const origin of graph.trial_origins){
  for(const event of ["flood","slide"]){
    const prior=prev.trials.find(x=>x.id===origin.id&&x.event===event);
    const base=strict(engine,zones,geo,origin,event);
    const noStruct=strict(engine,zones,geo,origin,event,{noStructures:true});
    const changes=stress(engine,zones,geo,origin,event,base);
    assert(base.rows.length===12 && noStruct.rows.length===12);
    const rows=base.rows.map(row=>{
      const ref=prior.rows.find(x=>x.id===row.id);
      assert.equal(row.candidate?.length_mm??null,ref.zero_test_m===null?null:Math.round(ref.zero_test_m*1000),
        "STEP 7の区域除外試験と不一致");
      const alt=noStruct.rows.find(x=>x.id===row.id).candidate;
      assert(!alt || (row.candidate && alt.length_mm>=row.candidate.length_mm));
      return {...row,without_structures_mm:alt?.length_mm??null,
        closure:changes.find(x=>x.id===row.id)??null};
    });
    trials.push({id:origin.id,event,rows});
  }
}
const states=read(old,"audit.json");
const held=[...states.stops.filter(x=>x.status!=="split_trial"),...states.stations].map(o=>{
  const trial=strict(engine,zones,geo,o,"flood");
  assert(trial.state==="origin_unverified" && !trial.rows.length);
  return {id:o.id,reason:o.status||"station_trial_only",guidance:null};
});
assert.equal(held.length,8);
const out=guard("development_only",{opening_status:"unknown",coverage_confirmed:false,
  version:graph.source_version,trials,held});
fs.writeFileSync(path.join(dir,"trials.json"),JSON.stringify(out,null,2),{flag:"wx"});
