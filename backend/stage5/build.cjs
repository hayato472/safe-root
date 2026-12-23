"use strict";
// node .\stage5\build.cjs [--review ファイル] [--audit] [--out 出力先] [--project ルート]
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const assert=require("node:assert/strict"),{parseArgs}=require("node:util");
const {execFileSync}=require("node:child_process"),os=require("node:os");
const {compare,eligible,WEIGHT,events}=require("./compare.cjs");
const read=p=>fs.readFileSync(p,"utf8").replace(/^\uFEFF/,"");
const json=p=>JSON.parse(read(p));
const sha=p=>crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const j=path.join;
const pairs={OH33:"emergency:E1421500033201",OH34:"emergency:E1421200008201",OH32:"emergency:E1421500012201"};
const modeNames=["normal","last","stress"];
const version=(o,batch,edition)=>{assert.equal(o.batch,batch);assert.equal(o.edition,edition);};
function load(root,opts){
  const backend=j(root,"backend"),meta=json(j(backend,"station_exits","station-exits.json"));
  const {batch,edition}=meta;
  for(const date of [batch,edition])assert(/^\d{4}-\d{2}-\d{2}$/.test(date));
  const base=j(root,"data/processed/sagami3",batch),ui=j(base,"stage3_ui",edition);
  const graphPath=j(base,"station_exits",edition,"graph.exits.json");
  const verified=j(base,"arrival_points",edition,"verify","report.json");
  const report=json(verified),exits=json(j(path.dirname(graphPath),"exit-tests.json"));
  const summary=json(j(ui,"summary.json")),prev=sha(j(ui,"graph.json"));
  assert.equal(prev,summary.graph_sha256);assert.equal(prev,exits.source_sha256);
  assert.equal(summary.edition,edition);assert.equal(summary.source_batch,batch);
  version(report,batch,edition);
  assert(report.mode==="verify" && report.review_only===true && report.selected);
  assert.equal(report.exit_sha256,sha(graphPath),"検査後に出口別グラフが変わりました。STEP 4を再実行してください");
  assert(/^[a-f0-9]{64}$/.test(report.review_sha256));
  if(opts.review){
    assert.equal(sha(opts.review),report.review_sha256,"確認記録のファイルが異なります。verify時と同じファイルを指定してください");
    const doc=json(opts.review);
    version(doc,batch,edition);assert.equal(doc.exit_sha256,report.exit_sha256);
    const confirmed=Object.keys(doc.records).filter(k=>doc.records[k].status==="confirmed");
    assert.deepEqual(confirmed.sort(),Object.keys(report.selected).sort());
    for(const k of confirmed){
      const a=doc.records[k];
      assert.equal(a.osm_node,report.selected[k].osm_node);
      assert([a.entrance,a.access,a.level].every(x=>x===true) && [a.label,a.date,a.evidence].every(x=>typeof x==="string"&&x.trim()));
    }
  }
  const temp=fs.mkdtempSync(j(os.tmpdir(),"sr5-"));
  try{
    execFileSync(process.execPath,[j(backend,"station_exits/build.cjs"),root,temp],{stdio:["ignore","ignore","inherit"]});
    assert.equal(sha(j(temp,"graph.exits.json")),report.exit_sha256,"グラフの再生成結果が一致しません");
    assert.deepEqual(json(j(temp,"exit-tests.json")),exits);
  } finally {
    // このコマンドが新規生成した一時ファイルだけを削除する。
    for(const f of ["graph.exits.json","exit-tests.json","graph.exits.json.tmp","exit-tests.json.tmp"]){
      if(fs.existsSync(j(temp,f)))fs.unlinkSync(j(temp,f));
    }
    if(!fs.readdirSync(temp).length)fs.rmdirSync(temp);
  }
  const g=json(graphPath),stage2=json(j(base,"stage2","summary.json"));
  const ep=j(base,"stage2","emergency_sites.geojson"),cp=j(ui,"facility_cards.json");
  const hp=j(root,"data/raw/basemap",batch,"features.geojson");
  assert.equal(stage2.batch,batch);
  assert.equal(sha(ep),stage2.outputs_sha256["emergency_sites.geojson"]);
  const cards=json(cp);
  assert(cards.review_only && cards.batch===batch && g.batch===batch && g.review_only===true && summary.review_only);
  const byID=new Map(cards.cards.map(c=>[c.id,c]));
  const records=new Map(json(ep).features.map(f=>[f.properties.id,f.properties]));
  const nodes=new Map(g.nodes.map((id,i)=>[id,i]));
  assert.equal(g.stations.length,7);
  assert.equal(new Set(g.stations.map(s=>s.id)).size,7);
  assert.deepEqual(g.stations.map(s=>s.parent).sort(),["OH32","OH32","OH32","OH33","OH34","OH34","OH34"]);
  assert.equal(report.rows.length,14);
  assert.equal(report.summary.pending,report.rows.filter(q=>q.status==="pending").length);
  for(const s of g.stations){
    assert(s.checked===false && s.node!=null && s.osm_node===g.nodes[s.node]);
    assert.deepEqual(s.initial_closed,exits.rule[s.id]);
  }
  const sites={},removed=[],byEvent={};
  for(const id of Object.keys(report.selected))assert(Object.values(pairs).includes(id) && g.sites.some(s=>s.id===id));
  for(const s of g.sites){
    const c=byID.get(s.id),record=records.get(s.id),a=report.selected[s.id];
    assert(!summary.policy.ids.includes(s.id) && !s.name.includes(summary.policy.withheld),"休館施設が含まれています");
    assert(c && record && c.name===s.name && record.name===s.name && c.role==="emergency");
    assert(s.checked===false);
    if(a){
      assert(a.confirmed===true && nodes.has(a.osm_node) && Number.isFinite(a.gap_m) && a.gap_m>=0 && a.gap_m<=150);
      const ix=nodes.get(a.osm_node);
      assert.deepEqual(g.xy[ix].map(v=>v/1e7),a.point);
      const adjacent=new Set(g.edges.filter(([u,v])=>v===ix && v!==u).map(([u])=>g.nodes[u]));
      assert(adjacent.size);assert.deepEqual([...adjacent].sort((a,b)=>a-b),a.incoming);
      s.node=ix;s.gap_m=a.gap_m;s.checked=true;
    }
    const ev=events.filter(e=>eligible(s,c,record,e));
    if(!ev.length){removed.push({id:s.id,reason:s.node==null?"no_road_node":"ineligible"});continue;}
    sites[s.id]={name:s.name,address:c.address,zone:s.zone,events:ev,
      osm_node:g.nodes[s.node],road_point:g.xy[s.node].map(v=>v/1e7),gap_m:s.gap_m,
      arrival_recorded:s.checked,opening_status:c.opening_status,representative_elevation_m:c.elevation_m??null,
      inbound:a?.incoming.length??null};
  }
  for(const ev of events)byEvent[ev]=g.sites.filter(s=>sites[s.id]?.events.includes(ev));
  const enginePath=j(backend,"routing/sagami3/engine.js");
  return {g,report,byEvent,sites,base,hp,enginePath,header:{schema:1,review_only:true,batch,edition,
    weight:WEIGHT,exit_sha256:report.exit_sha256,verify_sha256:sha(verified),review_sha256:report.review_sha256,
    review_file_compared:Boolean(opts.review),card_sha256:sha(cp),engine_sha256:sha(enginePath),
    hazard_rows:{flood10:stage2.roads.flood10_rows,flood20:stage2.roads.flood20_rows,slide:stage2.roads.landslide_rows},
    excluded:removed,withheld:summary.policy.withheld,
    limitations:"開発用。道路接続点までの試算。施設の開設・受け入れ、道路や構造物の通行可否、実際の安全性は未確認。重複0 mも安全を意味しない。"}};
}

function referenceCheck(row,old){
  assert.equal(row?.reachable,old.status==="ok","STEP 4 の到達結果と不一致");
  if(!row.reachable)return;
  for(const k of ["shortest","adjusted"]){
    assert.equal(row[k].distance_m,old[k].m);
    assert.equal(row[k].overlap_m,old[k].overlap_m);
    assert.deepEqual(row[k].edges,old[k].edges);
  }
}
function run(data,opts){
  const {g,report,sites,byEvent,header,enginePath}=data;
  const {RouteEngine}=require(enginePath),engine=new RouteEngine(g);
  const matrix=[],queue=new Map();
  let checks=0;
  for(const s of g.stations)for(const event of events){
    const old=report.rows.find(x=>x.station===s.id && x.event===event);
    const anchor=pairs[s.parent],dest=sites[anchor];
    assert(old && old.site===anchor && Boolean(dest?.arrival_recorded)===(old.status!=="pending"));
    const item={station:s.id,origin:s.name,origin_recorded:false,origin_osm:s.osm_node,event,reference:anchor,
      normal:compare(engine,s,event,byEvent[event]),last:null,stress:null};
    const planned=item.normal.rows.find(x=>x.id===anchor);
    if(old.status!=="pending"){
      assert.equal(old.osm_node,dest.osm_node);
      referenceCheck(planned,old.normal);
      if(planned.reachable && planned.adjusted.edges.length){
        const edge=planned.adjusted.edges.at(-1);
        assert.equal(edge,old.last.blocked_edge);
        item.block_osm=g.edges[edge].slice(0,2).map(i=>g.nodes[i]);
        assert.deepEqual(item.block_osm,old.last.block_osm);
        item.last=compare(engine,s,event,byEvent[event],[edge]);
        item.stress=compare(engine,s,event,byEvent[event],[edge],true);
        referenceCheck(item.last.rows.find(x=>x.id===anchor),old.last);
      }
    }
    for(const key of modeNames){
      const scenario=item[key];if(!scenario)continue;
      if(opts.audit)for(const row of scenario.rows){
        const q=engine.query({station:s.id,event,site:row.id,weight:WEIGHT,closed:scenario.closed,omit:scenario.omit_structure_edges});
        assert.equal(q.status,row.reachable?"ok":"unreachable");
        if(row.reachable)for(const type of ["shortest","adjusted"]){
          assert.deepEqual(q[type].edges,row[type].edges);
          assert.equal(q[type].length/1000,row[type].distance_m);
          assert.equal(q[type].overlap/1000,row[type].overlap_m);
        }
        checks++;
      }
      if(key==="stress")continue;
      for(const id of scenario.provisional.by_cost.slice(0,3)){
        const entry=queue.get(id)||{id,name:sites[id].name,osm_node:sites[id].osm_node,gap_m:sites[id].gap_m,
          normal_count:0,closure_count:0,contexts:[]};
        entry[key==="normal"?"normal_count":"closure_count"]++;
        entry.contexts.push([s.id,event,key].join("/"));queue.set(id,entry);
      }
    }
    matrix.push(item);
  }
  const review_queue=Array.from(queue.values()).sort((a,b)=>b.closure_count-a.closure_count ||
    b.normal_count-a.normal_count || a.id.localeCompare(b.id));
  const summary={cases:matrix.length,arrival_records:Object.values(sites).filter(x=>x.arrival_recorded).length,
    event_totals:Object.fromEntries(events.map(e=>[e,byEvent[e].length])),
    normal_with_recorded:matrix.filter(m=>m.normal.recorded.reachable>0).length,
    last_tests:matrix.filter(m=>m.last).length,
    last_reference_reachable:matrix.filter(m=>m.last?.rows.find(x=>x.id===m.reference)?.reachable).length,
    last_with_recorded:matrix.filter(m=>m.last?.recorded.reachable>0).length,
    stress_with_recorded:matrix.filter(m=>m.stress?.recorded.reachable>0).length,
    stress_no_exit:matrix.filter(m=>m.stress?.origin_edges_usable===0).length,
    other_recorded_when_reference_unreachable:matrix.filter(m=>m.last && !m.last.rows.find(x=>x.id===m.reference)?.reachable && m.last.recorded.reachable>0).length,
    checked_against_single_target:checks};
  return {...header,summary,sites,matrix,review_queue};
}

function html(data,result){
  const {g,hp}=data;
  const map=[];
  for(const f of json(hp).features){
    const p=f.properties,t=f.geometry?.type;
    if(!t || t.includes("Point"))continue;
    const k=p.natural==="water"||p.waterway==="river"?"water":p.railway==="rail"?"rail":p.highway?"road":p.leisure==="park"?"park":null;
    if(k)map.push({type:"Feature",properties:{k},geometry:f.geometry});
  }
  // 画面には確認記録のある施設と未照合グループの比較上位だけを読み込む。
  const coords={},segments={};
  const subset=result.matrix.map(m=>{
    const o={...m};
    for(const scenario of modeNames){
      const t=m[scenario];if(!t)continue;
      const keep=new Set([...t.provisional.by_cost.slice(0,3),t.provisional.by_distance[0],t.provisional.by_overlap[0]]);
      const rows=t.rows.filter(x=>x.arrival_recorded || keep.has(x.id));
      const indices=rows.filter(x=>x.reachable).flatMap(x=>[...x.shortest.edges,...x.adjusted.edges]);
      if(scenario!=="normal")indices.push(t.closed.at(-1));
      for(const i of indices){
        const [a,b]=g.edges[i];
        segments[i]=[a,b];
        for(const u of [a,b])coords[u]=[g.xy[u][1]/1e7,g.xy[u][0]/1e7];
      }
      o[scenario]={...t,rows};
    }
    return o;
  });
  const leaf=j(data.root,"frontend/node_modules/leaflet");
  const payload={...result,matrix:subset,coords,segments,map};
  const params={DATA:JSON.stringify(payload).replace(/</g,"\\u003c"),
    CSS:read(j(leaf,"dist/leaflet.css")),LEAF:read(j(leaf,"dist/leaflet.js")).split("//# sourceMappingURL=")[0],
    LICENSE:read(j(leaf,"LICENSE")).replaceAll("&","&amp;").replaceAll("<","&lt;")};
  return read(j(__dirname,"viewer.html")).replace(/@@([A-Z]+)@@/g,(_,k)=>params[k]);
}
function save(out,result,screen){
  const cell=x=>'"'+String(x??"").replace(/^[=+\-@]/,"'$&").replaceAll('"','""')+'"';
  const queue=[["施設ID","施設名","仮の道路点","代表点との差 m","通常上位3件の出現回数","末端閉鎖時の出現回数","対象条件"],
    ...result.review_queue.map(x=>[x.id,x.name,x.osm_node,x.gap_m,x.normal_count,x.closure_count,x.contexts.join(" | ")])];
  const files={"review-queue.csv":"\uFEFF"+queue.map(r=>r.map(cell).join(",")).join("\r\n"),
     "review.html":screen,"summary.json":JSON.stringify(result.summary,null,2),"comparison.json":JSON.stringify(result)};
  fs.mkdirSync(out,{recursive:true});
  for(const [name,body] of Object.entries(files)){
    const file=j(out,name),temp=file+"."+process.pid+".new";
    fs.writeFileSync(temp,body,{flag:"wx"});fs.renameSync(temp,file);
  }
}
function main(){
  const {values:opts}=parseArgs({options:{project:{type:"string"},out:{type:"string"},review:{type:"string"},audit:{type:"boolean"}}});
  const root=path.resolve(opts.project||j(__dirname,"../.."));
  const data=load(root,opts);data.root=root;
  const out=path.resolve(opts.out||j(data.base,"stage5",data.header.edition));
  const result=run(data,opts);
  save(out,result,html(data,result));
  const s=result.summary;
  console.log("入口の確認記録",s.arrival_records,"施設　候補数（未照合を含む） 洪水",s.event_totals.flood,"土砂",s.event_totals.slide);
  console.log("通常・記録ありの到達先あり",s.normal_with_recorded,"/",s.cases);
  console.log("末端閉鎖・元の施設へ到達",s.last_reference_reachable,"/",s.last_tests);
  console.log("末端閉鎖・記録ありの到達先あり",s.last_with_recorded,"/",s.last_tests);
  console.log("元の施設に到達不能で別施設あり",s.other_recorded_when_reference_unreachable);
  console.log("末端閉鎖＋構造物等も除外・記録ありの到達先あり",s.stress_with_recorded,"/",s.last_tests);
  console.log("うち、追加の除外条件で起点から出られないケース",s.stress_no_exit);
  if(opts.audit)console.log("単一施設検索との照合",s.checked_against_single_target,"件 一致");
  console.log("開発用・開設と安全性は未確認",j(out,"review.html"));
}
if(require.main===module){
  try{main();}catch(e){console.error("検査中止。旧出力を使わず入力と版を確認してください。",e.message);process.exitCode=1;}
}
module.exports={load,run,html,save};
