"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),crypto=require("node:crypto");
const P=require("./policy.js"), j=path.join, read=p=>fs.readFileSync(p,"utf8").replace(/^\uFEFF/,""),json=p=>JSON.parse(read(p));
const hash=x=>crypto.createHash("sha256").update(x).digest("hex"),sha=p=>hash(fs.readFileSync(p));
const {parseArgs}=require("node:util");
const key=(a,b)=>Math.min(a,b)+"/"+Math.max(a,b);
function candidates(root,batch,g,scope){
  const target=new Map(),bad=new Set(),reject=new Set();
  const dir=j(root,"data/raw/roads",batch,"_overpass");
  for(const f of fs.readdirSync(dir).filter(x=>x.endsWith(".json")).sort()){
    for(const a of json(j(dir,f)).elements){
      const t=a.tags||{};
      if(a.type==="node"){
        if(t.barrier||t.railway||t.entrance||t.highway==="crossing"||t.amenity==="ticket_validator"||
           ["no","private"].includes(t.foot)||["no","private"].includes(t.access))bad.add(a.id);
      }else if(a.type==="way"&&t.highway){
        const unsafe=t.footway==="crossing"||t.area==="yes"||t.indoor==="yes"||t.highway==="steps"||
          ["no","private","customers","destination"].includes(t.access)||["no","private"].includes(t.foot)||
          ["bridge","tunnel","layer","level"].some(k=>t[k]&&!["no","0"].includes(t[k]));
        const walk=["footway","pedestrian"].includes(t.highway);
        for(let i=1;i<a.nodes.length;i++){
          const id=key(a.nodes[i-1],a.nodes[i]);
          if(unsafe||!walk)reject.add(id);
          else target.set(id,t.footway==="sidewalk"?"歩道":t.highway==="pedestrian"?"歩行者用道路":"歩行路");
        }
      }
    }
  }
  const rows=new Map();
  g.edges.forEach(([a,b,k,len,f,s,rank,flags],i)=>{
    if(a===b)return;
    const u=g.nodes[a],v=g.nodes[b],id=key(u,v);
    if(!rows.has(a))rows.set(a,{allowed:[],labels:new Set(),blocked:[]});
    const x=rows.get(a);
    if(bad.has(u)||bad.has(v)||flags&5||!target.has(id)||reject.has(id))x.blocked.push(i);
    else{x.allowed.push(i);x.labels.add(target.get(id));}
  });
  const walk=[],rules={},labels={};
  for(const [n,x] of rows){
    const denied=new Set(x.blocked.map(i=>g.edges[i][1]));
    if(!x.allowed.some(i=>!denied.has(g.edges[i][1]))||!P.inside(g.xy[n].map(v=>v/1e7),scope))continue;
    walk.push(n);rules[n]=x.blocked;labels[n]=Array.from(x.labels).join("・");
  }
  assert(walk.length>0,"歩行点が0件です");
  return {walk,rules,labels};
}
function load(root,review,initial){
  const backend=j(root,"backend");
  const prev=require(j(backend,"stage5/build.cjs")),s55=require(j(backend,"stage5_5/points.cjs"));
  const data=prev.load(root,{review:initial});data.root=root;
  const {batch,edition}=data.header;
  const original=j(data.base,"stage5",edition,"comparison.json"),old=json(original);
  require(j(backend,"stage5_5/run.cjs")).verifyOriginal(old,prev.run(data,{}));
  const dir=j(data.base,"stage5_5",edition,"apply"),s=json(j(dir,"summary.json")),file=j(dir,"comparison.json"),beta=json(file);
  assert(s.mode==="apply"&&s.review_only&&beta.review_only&&s.base_sha256===sha(original)&&beta.exit_sha256===data.header.exit_sha256);
  assert.deepEqual(s,beta.additional_review);
  assert.equal(sha(review),s.review_sha256,"STEP 5.5で使った元の追加記録と一致しません。--source で指定してください");
  const doc=json(review),ctx=s55.extract(data,old);
  ctx.version=hash(JSON.stringify([ctx.signature,batch,edition,old.exit_sha256,old.verify_sha256,old.engine_sha256,old.card_sha256,old.review_queue]));
  assert.equal(s.version,ctx.version);
  // STEP 5.5 の適用時と同じ入力・同じ接続点を復元する。コメント本文は状態の判定に使わない。
  const selected=s55.validate(doc,ctx);assert.equal(selected.length,s.additional);
  s55.install(data,selected);
  const t2=json(j(data.base,"stage2/summary.json")),busFile=j(data.base,"stage2/osm_bus_review.geojson");
  assert.equal(sha(busFile),sha(j(root,"data/raw/osm_bus",batch,"bus_points.geojson")),"OSMの乗降点とSTEP 2が別版です");
  const boundary=j(data.base,"boundary.geojson");
  assert.equal(sha(boundary),t2.source_sha256["data/processed/sagami3/"+batch+"/boundary.geojson"]);
  const polys=json(boundary).features.filter(t=>["14212","14215"].includes(String(t.properties.N03_007)));
  assert.deepEqual([...new Set(polys.map(f=>String(f.properties.N03_007)))].sort(),["14212","14215"]);
  const scope={core:data.g.core,polygons:polys.flatMap(f=>{
    const t=f.geometry;assert(["Polygon","MultiPolygon"].includes(t.type));
    return t.type==="Polygon"?[t.coordinates]:t.coordinates;
  })};
  const raw=json(busFile).features;
  const stops=raw.filter(f=>P.isPlatform(f,scope)).map(f=>{
    const t=f.properties;
    return {id:t.osm_id,name:t["name:ja"]||t.name||"名称なし",operator:t.operator||"事業者不明",
      ref:t.local_ref||t.ref||"番号不明",point:f.geometry.coordinates};
  }).sort((a,b)=>a.name.localeCompare(b.name,"ja")||a.id.localeCompare(b.id));
  assert.equal(new Set(stops.map(b=>b.id)).size,stops.length);
  const {g}=data,extra=candidates(root,batch,g,scope);
  const graph={schema:1,review_only:true,nodes:g.nodes,edges:g.edges,xy:g.xy,scope,stops,...extra,stations:[],sites:[]};
  const firstPath=j(data.base,"arrival_points",edition,"verify","report.json");
  const first=json(firstPath),firstDoc=json(initial);
  assert.equal(firstDoc.schema,1);
  assert.equal(first.review_sha256,sha(initial),"初期3件の確認記録が異なります");
  assert.equal(firstDoc.exit_sha256,sha(j(data.base,"station_exits",edition,"graph.exits.json")));
  assert.equal(Object.keys(first.selected).length,s.original);
  const sites=[];
  for(const item of g.sites.filter(v=>v.checked)){
    const c=data.sites[item.id],ap=beta.sites[item.id];
    assert(ap?.arrival_recorded===true&&c.osm_node===ap.osm_node&&c.osm_node===g.nodes[item.node],"施設の道路点と適用記録に差があります");
    assert.deepEqual(c.events,ap.events);
    const baseRecord=first.selected[item.id],isNew=!baseRecord;
    if(baseRecord)assert.equal(baseRecord.osm_node,c.osm_node);
    const r=(isNew?doc:firstDoc).records[item.id];
    assert(confirmed(r,isNew,c.osm_node),c.name+" の状態・確認項目・日付・道路点を確認してください");
    const site={id:item.id,name:c.name,events:c.events,node:item.node,checked:true,gap:c.gap_m};
    const noteOnly=isNew&&r.approach.trim()==="保留";
    sites.push({id:item.id,name:c.name,events:c.events,osm_node:c.osm_node,gap_m:c.gap_m,
      group:isNew?"追加":"初期",status:r.status,date:r.date,method:r.evidence.trim()==="写真"?"写真":"確認記録",
      approach_note:noteOnly?"仮コメント（動線の説明なし）":isNew?"記録あり":"旧形式のため欄なし"});
    graph.sites.push(site);
  }
  assert.equal(sites.length,s.recorded);
  assert.equal(sites.filter(s=>s.group==="追加").length,s.additional);
  assert.deepEqual(sites.map(x=>x.id).sort(),Object.keys(beta.sites).filter(k=>beta.sites[k].arrival_recorded).sort());
  const version=hash([s.review_sha256,sha(file),sha(firstPath),sha(busFile),sha(boundary),data.header.exit_sha256,sha(data.enginePath)].join("|"));
  return {version,sites,graph,rawCount:raw.length,batch,edition,base:data.base,enginePath:data.enginePath};
}
// 旧版の access と追加版の accessible は同じ確認項目。明示的な保留は決して採用しない。
function confirmed(r,isNew,node,now=new Date(Date.now()+32400000).toISOString().slice(0,10)){
  if(!r||r.status!=="confirmed"||!Number.isSafeInteger(node)||r.osm_node!==node)return false;
  if(![r.entrance,r[isNew?"accessible":"access"],r.level].every(k=>k===true))return false;
  if(typeof r.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||r.date>now||
     !Number.isFinite(Date.parse(r.date))||new Date(r.date).toISOString().slice(0,10)!==r.date)return false;
  return typeof r.evidence==="string"&&r.evidence.trim().length>0;
}
function page(root,name,values){
  const leaf=j(root,"frontend/node_modules/leaflet");
  const blocks={CSS:read(j(leaf,"dist/leaflet.css")),JS:read(j(leaf,"dist/leaflet.js")).split("//# sourceMappingURL=")[0],
    LICENSE:read(j(leaf,"LICENSE")).replaceAll("&","&amp;").replaceAll("<","&lt;"),POLICY:read(j(__dirname,"policy.js")),...values};
  return read(j(__dirname,name)).replace(/@@([A-Z]+)@@/g,(_,k)=>{assert(k in blocks);return blocks[k];});
}
const embed=x=>JSON.stringify(x).replaceAll("<","\\u003c");
function main(){
  const {values:o}=parseArgs({options:{project:{type:"string"},source:{type:"string"},initial:{type:"string"},out:{type:"string"}}});
  const root=path.resolve(o.project||j(__dirname,"../.."));
  const downloads=j(require("node:os").homedir(),"Downloads");
  const initial=o.initial||j(downloads,"arrival-review.json"), additional=o.source||j(downloads,"additional-review.json");
  if(!fs.existsSync(initial)||!fs.existsSync(additional))throw Error("適用時の2つのJSONを確認してください。--initial 初期ファイル --source 追加ファイル で指定できます");
  const ctx=load(root,additional,initial);
  const {graph,sites,batch,edition,version}=ctx;
  const resultDir=path.resolve(o.out||j(ctx.base,"stage6_v2",edition));
  const counts=graph.stops.map(s=>P.candidates(graph,s.point).length);
  const n=k=>sites.filter(x=>x.events.includes(k)).length;
  const report={batch,edition,version,review_only:true,
    original:sites.filter(x=>x.group==="初期").length,additional:sites.filter(x=>x.group==="追加").length,
    imported:sites.length,reviewed:sites.length,events:{flood:n("flood"),slide:n("slide")},
    osm_source:ctx.rawCount,platforms:counts.length,without_node:counts.filter(n=>n===0).length,
    one_node:counts.filter(n=>n===1).length,multiple_nodes:counts.filter(n=>n>1).length,
    accepted_ids:sites.map(s=>s.id),thresholds:P.limits,odpt_joined:false,opening_status:"unknown"};
  const route=page(root,"origins.html",{DATA:embed(graph),ENGINE:read(ctx.enginePath)});
  const audit={version,review_only:true,initial_sha256:sha(initial),additional_sha256:sha(additional),records:sites};
  fs.mkdirSync(resultDir,{recursive:true});
  for(const [f,body] of Object.entries({"origins.html":route,"audit.json":JSON.stringify(audit,null,2),"summary.json":JSON.stringify(report,null,2)})){
    const dst=j(resultDir,f),tmp=dst+"."+process.pid+".new";
    fs.writeFileSync(tmp,body,{flag:"wx"});fs.renameSync(tmp,dst);
  }
  console.log("入口確認記録　初期",report.original,"追加",report.additional,"合計",report.reviewed);
  console.log("対象施設　洪水",report.events.flood,"土砂",report.events.slide);
  console.log("OSM乗降点",counts.length,"候補なし",report.without_node,"1点",report.one_node,"複数",report.multiple_nodes);
  console.log("開発用・開設状況と通行可否は未確認",j(resultDir,"origins.html"));
}
if(require.main===module)try{main();}catch(e){console.error("生成を中止しました。旧出力は使わず、適用した確認記録と版を確認してください。",e.message);process.exitCode=1;}
module.exports={confirmed,load};
