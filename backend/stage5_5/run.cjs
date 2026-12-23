"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {parseArgs}=require("node:util");
const {extract,validate,install,read,json,digest}=require("./points.cjs");
const j=path.join;
const sha=p=>digest(fs.readFileSync(p));
function fallback(rows,ref){
  // 除外するのは施設IDだけ。通常時の経路と道路規制を引き継ぐ。
  const options=rows.filter(x=>x.id!==ref && x.reachable && x.arrival_recorded);
  return options.sort((a,b)=>a.cost_mm-b.cost_mm||a.adjusted.distance_m-b.adjusted.distance_m||a.id.localeCompare(b.id));
}
function evaluate(old,after,ctx){
  const summary=[];
  const mini=x=>!x?null:{id:x.id,name:after.sites[x.id].name,m:x.adjusted.distance_m,overlap:x.adjusted.overlap_m,
      cost_mm:x.cost_mm,structure:x.adjusted.structure_edges,osm_node:after.sites[x.id].osm_node};
  for(const m of after.matrix){
    const original=old.matrix.find(t=>t.station===m.station && t.event===m.event);
    assert(original && original.reference===m.reference);
    const previous=fallback(original.normal.rows,m.reference);
    const now=fallback(m.normal.rows,m.reference);
    assert(now.every(x=>x.id!==m.reference && after.sites[x.id].arrival_recorded && after.sites[x.id].events.includes(m.event)));
    const pending=m.normal.rows.filter(x=>x.reachable && !x.arrival_recorded && x.id!==m.reference && ctx.sections.some(s=>s.id===x.id));
    for(const s of ctx.sections){
      const row=m.normal.rows.find(z=>z.id===s.id);
      if(row && row.reachable && s.station && m.origin.startsWith(s.station)){
        s.trials.push({event:m.event,station:m.origin,previous:mini(previous[0]),point:mini(row)});
      }
    }
    const first=now[0];
    m.facility_unavailable={excluded:m.reference,source:"normal",ordered_recorded:now.map(x=>x.id),
      status:first?"ok":"no_recorded_route",first:first?.id??null};
    const item={station:m.station,origin:m.origin,event:m.event,excluded:after.sites[m.reference]?.name||m.reference,
      before:mini(previous[0]),after:mini(first),before_count:previous.length,after_count:now.length,
      pending_example:mini(pending.sort((a,b)=>a.cost_mm-b.cost_mm||a.id.localeCompare(b.id))[0]),
      changed:(previous[0]?.id??null)!==(first?.id??null)};
    summary.push(item);
  }
  return summary;
}
function table(rows){
  const data=[["起点","災害","利用不可とした施設","追加前の候補","追加前の距離m","追加前の重複m","追加後の候補","追加後の距離m","追加後の重複m","追加後の構造物等の辺数","追加前の到達施設数","追加後の到達施設数","第一候補の変化"]];
  for(const x of rows)data.push([x.origin,x.event==="slide"?"土砂":"洪水",x.excluded,
      x.before?.name,x.before?.m,x.before?.overlap,x.after?.name,x.after?.m,x.after?.overlap,x.after?.structure,
      x.before_count,x.after_count,x.changed?"変更":"同じ"]);
  const quote=x=>'"'+String(x??"").replace(/^[=+@\-]/,"'$&").replaceAll('"','""')+'"';
  return "\uFEFF"+data.map(x=>x.map(quote).join(",")).join("\r\n");
}
function page(root,ctx){
  const leaf=j(root,"frontend/node_modules/leaflet");
  const parts={CSS:read(j(leaf,"dist/leaflet.css")),LEAF:read(j(leaf,"dist/leaflet.js")).split("//# sourceMappingURL=")[0],
    LICENSE:read(j(leaf,"LICENSE")).replaceAll("&","&amp;").replaceAll("<","&lt;"),
    CONTEXT:JSON.stringify(ctx).replaceAll("<","\\u003c")};
  return read(j(__dirname,"review.html")).replace(/@@([A-Z]+)@@/g,(_,k)=>parts[k]);
}
function verifyOriginal(old,check){
  const expected=structuredClone(old);
  expected.review_file_compared=check.review_file_compared;
  expected.summary.checked_against_single_target=check.summary.checked_against_single_target;
  assert(digest(JSON.stringify(expected))===digest(JSON.stringify(check)),
    "STEP 5の結果と再計算が一致しません。STEP 5 の出力・入力版を確認してください");
}
function main(){
  const {values:opts,positionals}=parseArgs({allowPositionals:true,options:{
    project:{type:"string"},out:{type:"string"},review:{type:"string"},audit:{type:"boolean"}}});
  const mode=positionals[0];
  assert(positionals.length===1 && ["prepare","apply"].includes(mode),"prepare または apply を指定してください");
  assert((mode==="apply")===Boolean(opts.review),"apply にだけ --review で新しい確認記録を指定してください");
  const root=path.resolve(opts.project||j(__dirname,"../.."));
  const prev=require(j(root,"backend/stage5/build.cjs"));
  const data=prev.load(root,{});data.root=root;
  const base=j(data.base,"stage5",data.header.edition),src=j(base,"comparison.json");
  const old=json(src);
  assert.deepEqual(old.summary,json(j(base,"summary.json")));
  const baseline=prev.run(data,{});
  verifyOriginal(old,baseline);
  const ctx=extract(data,old);
  const version=digest(JSON.stringify([ctx.signature,old.batch,old.edition,old.exit_sha256,old.verify_sha256,old.engine_sha256,old.card_sha256,old.review_queue]));
  Object.assign(ctx,{version,mode,batch:old.batch,edition:old.edition,records:{}});
  const selected=mode==="apply"?validate({...(json(opts.review))},ctx):[];
  const reviewHash=mode==="apply"?sha(opts.review):null;
  if(mode==="apply")ctx.records=json(opts.review).records;
  install(data,selected);
  const fresh=mode==="apply"?prev.run(data,{audit:opts.audit}):baseline;
  for(const s of ctx.sections){
    s.trials=[];
    if(!s.station)continue;
    const chosen=selected.find(y=>y.id===s.id);
    s.tested_node=chosen?.p.id??s.origin;
  }
  ctx.rows=evaluate(old,fresh,ctx);
  const changes=ctx.rows.filter(x=>x.changed).length;
  const summary={mode,batch:old.batch,edition:old.edition,review_only:true,base_sha256:sha(src),version,review_sha256:reviewHash,
    original:old.summary.arrival_records,additional:selected.length,recorded:fresh.summary.arrival_records,
    queue:ctx.sections.length,facility_tests:ctx.rows.length,changed_first:changes,
    fallback_reachable:ctx.rows.filter(x=>x.after).length,
    stress_no_exit:fresh.summary.stress_no_exit,checked_against_single_target:fresh.summary.checked_against_single_target};
  ctx.summary=summary;
  assert.equal(summary.original+summary.additional,summary.recorded);
  const screen=page(root,ctx);
  const outputs={"review.html":screen,"summary.json":JSON.stringify(summary,null,2),
    "fallback.csv":table(ctx.rows),"fallback.json":JSON.stringify({summary,rows:ctx.rows},null,2),
    "station-edges.json":JSON.stringify(ctx.starts,null,2)};
  if(mode==="apply"){
    fresh.additional_review=summary;
    // 従来の3条件を比較する地図。施設利用不可試験は review.html と fallback.csv に分ける。
    outputs["comparison.html"]=prev.html(data,fresh);
    outputs["comparison.json"]=JSON.stringify(fresh);
  }
  const out=j(path.resolve(opts.out||j(data.base,"stage5_5",old.edition)),mode);
  fs.mkdirSync(out,{recursive:true});
  for(const [name,content] of Object.entries(outputs)){
    const dst=j(out,name),tmp=dst+"."+process.pid+".new";
    fs.writeFileSync(tmp,content,{flag:"wx"});fs.renameSync(tmp,dst);
  }
  console.log("入口調査の候補",summary.queue,"施設 / 元の記録",summary.original,"追加",summary.additional,"合計",summary.recorded);
  console.log("基準施設が利用不可の想定",summary.facility_tests,"件 / 記録済みの代替先あり",summary.fallback_reachable,"件 / 第一候補の変化",changes,"件");
  console.log("構造物等の一律除外で出発できないケース",summary.stress_no_exit,"件");
  if(summary.checked_against_single_target)console.log("既存の個別探索と一致",summary.checked_against_single_target,"件");
  console.log("開発用 / 開設状況・安全性は未確認",j(out,"review.html"));
}
if(require.main===module)try{main();}catch(e){console.error("中止。以前の出力を使わず入力を確認してください。",e.message);process.exitCode=1;}
module.exports={fallback,evaluate,verifyOriginal};
