"use strict";
(() => {
  const $=id=>document.getElementById(id);
  const {sections,geography,...version}=JSON.parse($("ctx").textContent);
  const records=JSON.parse($("saved").textContent);
  const fields=["label","date","evidence","entrance","access","level"];
  const bools=fields.slice(3);
  const ll=([x,y])=>[y,x];
  const map=L.map("map",{zoomAnimation:false,minZoom:15,maxZoom:21,preferCanvas:true});
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution("© OpenStreetMap contributors ・ 国土地理院 ・ Leaflet");
  L.control.scale({imperial:false}).addTo(map);
  map.setView(ll(sections[0].point),17);
  L.geoJSON(geography,{style:f=>f.geometry.type.includes("Line")?
    {color:"#746372",weight:3,dashArray:"6 5"}:
    {color:"#6aa7c7",fillOpacity:.48,weight:1},interactive:false}).addTo(map);
  const roads=L.layerGroup().addTo(map),active=L.layerGroup().addTo(map);
  let index=0,dirty=false;
  const page=()=>sections[index];
  const desc=p=>(p.current?"元の点 · ":"")+p.flag+"　"+p.gap.toFixed(1)+" m　"+p.id;
  const current=()=>page().points.find(p=>String(p.id)===$("candidate").value);
  function refresh(){
    $("place").replaceChildren();
    let n=0;
    sections.forEach((s,i)=>{
      const ok=records[s.id]?.status==="confirmed";
      n+=Number(ok);
      $("place").add(new Option((ok?"✓ ":"○ ")+(i+1)+"　"+s.name,String(i)));
    });
    $("place").value=String(index);
    $("state").textContent=records[page().id]?.status==="confirmed"?"確認済み":"保留";
    $("progress").textContent=n+" / 6"+(dirty?" ・ 未保存":"");
  }
  function capture(approve){
    const rec={status:approve?"confirmed":"pending",osm_node:current()?.id??null};
    for(const id of fields)rec[id]=bools.includes(id)?$(id).checked:$(id).value.trim();
    records[page().id]=rec;
    dirty=true;refresh();
    $("message").textContent="";
  }
  function display(p){
    active.clearLayers();
    $("openNode").hidden=!p;
    if(!p){$("detail").textContent="地図か一覧で接続点を選択してください。";return;}
    const [x,y]=p.point;
    $("openNode").href="https://www.openstreetmap.org/node/"+p.id;
    $("detail").textContent=["OSM "+p.id+"　"+p.flag,"緯度 "+y+" ／ 経度 "+x,p.tags,...p.ways,p.reason].filter(Boolean).join("\n");
    L.circleMarker(ll(p.point),{interactive:false,radius:12,color:"#ba3645",weight:3,fill:false}).addTo(active);
  }
  function select(p,pan=false){
    if(!p)return;
    const prev=current();
    $("candidate").value=String(p.id);
    if(prev?.id!==p.id){
      for(const id of bools)$(id).checked=false;
      capture(false);
    }
    display(p);
    if(pan)map.setView(ll(p.point),19,{animate:false});
  }
  function fit(){
    map.fitBounds(L.latLng(ll(page().point)).toBounds(355),{padding:[22,22],animate:false});
  }
  function show(i){
    index=i;
    const s=page(),r=records[s.id]||{};
    refresh();
    $("source").href=s.url;
    $("source").textContent=i%2===0?"駅構内図 ↗":"市の施設案内 ↗";
    $("hint").textContent=s.hint;
    $("message").textContent="";
    $("prev").disabled=i===0;$("next").disabled=i===sections.length-1;
    for(const f of fields){
      if(bools.includes(f))$(f).checked=r[f]===true;
      else $(f).value=r[f]||"";
    }
    $("candidate").replaceChildren();
    const order=s.points.slice().sort((a,b)=>
      Number(b.current)-Number(a.current)||Number(b.flag.includes("出入口"))-Number(a.flag.includes("出入口"))||a.gap-b.gap);
    for(const p of order)$("candidate").add(new Option(desc(p),String(p.id)));
    if(r.osm_node)$("candidate").value=String(r.osm_node);
    else if(!s.points.some(p=>p.current))$("candidate").selectedIndex=-1;
    roads.clearLayers();active.clearLayers();fit();
    const centre=ll(s.point);
    L.circle(centre,{radius:150,color:"#7499ac",weight:1,fillOpacity:.045,dashArray:"5 4",interactive:false}).addTo(roads);
    L.polyline(s.lines.map(l=>l.map(ll)),{color:"#819792",weight:2,interactive:false}).addTo(roads);
    for(const [x,y] of s.extras)L.circleMarker([y,x],{radius:4,color:"#8f979c",weight:2,fillColor:"#fff",fillOpacity:1,interactive:false}).addTo(roads);
    L.circleMarker(centre,{radius:9,color:"#354782",weight:3,fillOpacity:.15,interactive:false}).addTo(roads);
    for(const p of order.slice().reverse()){
      const entry=p.flag.includes("出入口");
      const m=L.circleMarker(ll(p.point),{radius:p.current?7:entry?5.5:3.5,weight:1,color:"#fff",
        fillColor:p.current?"#c37a08":entry?"#00796f":"#3d5458",fillOpacity:1});
      m.bindTooltip(desc(p));m.on("click",()=>select(p));m.addTo(roads);
    }
    display(current());
    document.querySelector("aside").scrollTop=0;
  }
  $("prev").onclick=()=>show(index-1);
  $("next").onclick=()=>show(index+1);
  $("place").onchange=()=>show(Number($("place").value));
  $("reset").onclick=fit;
  $("candidate").onchange=()=>{
    for(const f of bools)$(f).checked=false;
    capture(false);select(current(),true);
  };
  for(const id of fields)$(id).oninput=()=>capture(false);
  $("approve").onclick=()=>{
    const p=current();
    let error="";
    if(!p)error="接続点を選択してください。";
    else if(p.reason)error=p.reason;
    else if(fields.slice(0,3).some(k=>!$(k).value.trim()))error="出入口の位置、確認日、根拠を記入してください。";
    else if(bools.some(k=>!$(k).checked))error="確認できていない事項は保留できます。";
    if(error){$("message").textContent=error;return;}
    capture(true);
    $("message").textContent="記録しました。JSONを保存してください。";
  };
  $("hold").onclick=()=>{capture(false);$("message").textContent="保留にしました。";};
  $("save").onclick=()=>{
    const a=document.createElement("a");
    const url=URL.createObjectURL(new Blob([JSON.stringify({...version,records},null,2)],{type:"application/json"}));
    a.href=url;a.download="access-review.json";document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
    dirty=false;refresh();$("message").textContent="ダウンロード先のファイルを確認してください。";
  };
  $("load").onclick=()=>$("file").click();
  $("file").onchange=async ev=>{
    const f=ev.target.files[0];if(!f)return;
    try{
      const obj=JSON.parse(await f.text());
      if(Object.keys(version).some(k=>obj[k]!==version[k])||!obj.records)throw Error("別の版です。");
      if(dirty&&!confirm("未保存の変更を破棄して読み込みますか？"))return;
      for(const s of sections){
        const rec=obj.records[s.id];
        if(rec?.osm_node!=null&&!s.points.some(p=>p.id===rec.osm_node))throw Error("不明な道路点があります。");
      }
      for(const s of sections){delete records[s.id];if(obj.records[s.id])records[s.id]=obj.records[s.id];}
      dirty=false;show(0);
    }catch(error){$("message").textContent="読み込み失敗 "+error.message;}
    finally{ev.target.value="";}
  };
  window.addEventListener("beforeunload",e=>{if(dirty){e.preventDefault();e.returnValue="";}});
  show(0);
})();
