"use strict";
// 図上検査の結果と画面の状態遷移を、外部パッケージなしで検査する。
// Leaflet描画の見た目と現地状況は判定しない。
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),assert=require("node:assert/strict");
const folder=process.argv[2]||path.resolve(__dirname,"../../data/processed/sagami3/2026-12-20/stage6_5/2026-12-21");
const text=f=>fs.readFileSync(path.join(folder,f),"utf8");
const page=text("review.html");
assert(!/@@[A-Z]+@@/.test(page));
const data=page.split('type="application/json" id="data">')[1].split("</script>")[0];
const {summary:s,rows,deck}=JSON.parse(data);
assert.deepEqual(JSON.parse(text("summary.json")),s);
assert.deepEqual(JSON.parse(text("stops.json")).stops,rows);
assert.deepEqual(JSON.parse(text("deck.json")),{version:s.version,...deck});
assert.equal(s.review_only,true);assert.equal(s.automatic_connections,0);
assert.equal(s.opening_status,"unknown");assert.equal(s.odpt_joined,false);
assert.equal(rows.length,274);assert.equal(new Set(rows.map(x=>x.id)).size,274);
assert.equal(rows.filter(x=>!x.candidates.length).length,90);
assert.equal(rows.filter(x=>x.candidates.length===1).length,12);
assert.equal(rows.filter(x=>x.candidates.length>1).length,172);
assert.deepEqual(s.reasons,{contact:39,disconnected:1,far:11,manual:144,other:64,segment:15});
assert.equal(rows.filter(x=>x.projections.some(z=>z.contact.length)).length,4);
assert.equal(rows.find(x=>x.id==="node/1995040767").reason,"contact");
assert.equal(rows.find(x=>x.id==="node/5442957304").reason,"disconnected");
for(const r of rows){
  assert.equal(r.automatic_connection,false);
  for(const c of r.candidates)assert(c.distance_m<=30);
  if(r.group==="segment"){
    assert(r.nearest_segment_m<=30 && r.nearest_walk_m>30);
    assert.equal(r.projections.length,1);assert.equal(r.candidates.length,0);
  }
  if(r.reason==="manual")assert(r.candidates.some(z=>z.contact.length===0 && z.reachable.flood && z.reachable.slide));
}
for(const o of deck.origins){
  assert.deepEqual(o.cases.map(c=>c.baseline.reachable),[12,12]);
  assert.deepEqual(o.cases.map(c=>c.omit_all.reachable),[0,0]);
  assert(o.outgoing.every(e=>e.structure));
  const door=o.id==="OH32-C";
  assert.deepEqual(o.cases.map(c=>c.local_only.reachable),door?[0,0]:[7,6]);
  assert.deepEqual(o.cases.map(c=>c.local_no_steps.reachable),door?[0,0]:[7,6]);
  if(door)assert.deepEqual(o.cases.map(c=>c.entry_test.reachable),[7,6]);
}
console.log("1/2 OK   STEP 6.5 静的データ・到達数・候補制限");
function el(){return {value:"",append(){},add(){},replaceChildren(){},insertRow:el,insertCell:el,files:[]}}
const dom={};for(const tag of page.matchAll(/\bid="(\w+)"/g))dom[tag[1]]=el();
dom.data.textContent=data;
const L={control:{}};
for(const k of ["map","setView","addAttribution","addTo","layerGroup","clearLayers","polyline","latLngBounds","circleMarker","circle","geoJSON","on"])L[k]=()=>L;
L.control.attribution=L.control.scale=()=>L;
L.intersects=()=>false;L.contains=()=>false;
const env=vm.createContext({document:{getElementById:id=>dom[id],createElement:el},L,Option:function(){},window:{addEventListener(){}}});
const run=code=>vm.runInContext(code,env);
run(page.split("<script>").at(-1).split("</script>")[0]);
assert.equal(run("current.length"),15);
const first=dom.list.value;
dom.state.value="hold";dom.state.onchange();dom.memo.value="道路側の確認";dom.memo.oninput();
dom.next.onclick();assert.equal(dom.memo.value,"");
dom.prev.onclick();assert.equal(dom.list.value,first);assert.equal(dom.memo.value,"道路側の確認");
dom.group.value="deck";dom.group.onchange();assert.equal(run("current.length"),3);
dom.reset.onclick();assert.equal(run("current.length"),277);
dom.query.value="node/5442957304";dom.query.oninput();assert.equal(run("r.reason"),"disconnected");
dom.query.value="no-such-id";dom.query.oninput();assert.equal(run("r"),null);assert.equal(dom.memo.disabled,true);
run('const doc={schema:"safe-root-6.5-notes-1",version:S.version,review_only:true,notes}');
assert.equal(run("Object.keys(readNotes(doc)).length"),1);
for(const patch of ['version:"old"','review_only:false','notes:{unknown:{state:"hold",memo:""}}','notes:{[rows[0].id]:{state:"confirmed",memo:"x"}}']){
  assert.throws(()=>run("readNotes({...doc,"+patch+"})"));
}
console.log("2/2 OK   画面ロジック・地点切替・版違い・不正な記録の拒否（描画は対象外）");
