"use strict";
(function(){
  const $=id=>document.getElementById(id);
  const g=JSON.parse($("graph").textContent),layers=JSON.parse($("layers").textContent);
  const siteById=new Map(g.sites.map(s=>[s.id,s]));
  const point=s=>[s.point[1],s.point[0]];
  const ll=g.xy.map(([x,y])=>[y/1e7,x/1e7]);
  const names={no_origin:"利用できる駅の接続点がありません。",no_candidates:"条件を満たす施設がありません。",
    ineligible:"選択した施設は対象外です。",unreachable:"条件内で到達できません。閉鎖や除外条件を確認してください。"};
  const metres=mm=>(mm/1000).toLocaleString("ja-JP",{minimumFractionDigits:1,maximumFractionDigits:1})+" m";
  const map=L.map("map",{preferCanvas:true,minZoom:13,maxZoom:20,zoomAnimation:false,fadeAnimation:false});
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution("© OpenStreetMap contributors ・ 国土数値情報 ・ 国土地理院 ・ Leaflet");
  const [w,s,e,n]=g.outer;
  map.fitBounds([[s,w],[n,e]]);
  L.control.scale({imperial:false}).addTo(map);
  const draw=(features,style)=>L.geoJSON(features,{style,interactive:false});
  draw(layers.water,{fillColor:"#91c8dc",fillOpacity:.72,color:"#82bace",weight:1}).addTo(map);
  draw(layers.rail,{color:"#56686d",weight:2,dashArray:"5 4"}).addTo(map);
  const zones={};
  for(const h of ["flood","slide"])zones[h]=draw(layers[h],{color:"#be6095",weight:1,fillOpacity:.23});
  // 常時表示用の道路は一本の Canvas に描き、DOM や Worker に複製しない。
  const canvas=L.DomUtil.create("canvas","",map.createPane("roads"));
  canvas.parentElement.style.zIndex=405;
  canvas.parentElement.style.pointerEvents="none";
  const coords=ll.map(p=>map.project(p,18));
  let screen=[],visible=[];
  function roads(){
    const size=map.getSize(),dpr=Math.min(window.devicePixelRatio||1,2),ctx=canvas.getContext("2d");
    canvas.width=size.x*dpr;canvas.height=size.y*dpr;
    canvas.style.width=size.x+"px";canvas.style.height=size.y+"px";
    L.DomUtil.setPosition(canvas,map.containerPointToLayerPoint([0,0]));
    ctx.scale(dpr,dpr);
    const o=map.getPixelBounds().min,k=2**(map.getZoom()-18);
    screen=coords.map(p=>[p.x*k-o.x,p.y*k-o.y]);
    ctx.beginPath();visible=[];
    for(let i=0;i<g.edges.length;i++){
      const [u,v]=g.edges[i],[x,y]=screen[u],[a,b]=screen[v];
      if(Math.max(x,a)<0||Math.min(x,a)>size.x||Math.max(y,b)<0||Math.min(y,b)>size.y)continue;
      visible.push(i);ctx.moveTo(x,y);ctx.lineTo(a,b);
    }
    ctx.lineWidth=map.getZoom()>=17?2:1;
    ctx.strokeStyle="#85939888";ctx.stroke();
    if(map.getZoom()>=18){
      ctx.fillStyle="#586a76";
      for(const [x,y] of screen)if(x>=0&&y>=0&&x<size.x&&y<size.y){
        ctx.beginPath();ctx.arc(x,y,3,0,Math.PI*2);ctx.fill();
      }
    }
  }
  map.on("moveend resize",roads);roads();
  map.createPane("paths").style.zIndex=420;
  const route=L.layerGroup().addTo(map),closures=L.layerGroup().addTo(map);
  const style={pane:"paths",interactive:false};
  const marker=(p,tag)=>{
    const node=document.createElement("span");node.className="badge";node.textContent=tag;
    L.marker(p,{interactive:false,icon:L.divIcon({html:node,className:"",iconAnchor:[13,41],iconSize:[28,28]})}).addTo(route);
  };
  const line=path=>path.edges.length?[ll[g.edges[path.edges[0]][0]],...path.edges.map(i=>ll[g.edges[i][1]])]:[];
  let seq=0,ready=false,busy=true,current=null,selecting=false,closed=[],fitPoints=[];
  let target=g.sites.find(x=>x.name==="勝瀬文化センター"&&x.node!=null&&x.events.includes("flood"))?.id??null;
  const origin=()=>g.stations.find(t=>t.id===$("station").value);
  const redrawBlock=()=>{
    $("block").classList.toggle("active",selecting);
    $("block").textContent=selecting?"指定を終了":"地図で指定";
    map.getContainer().style.cursor=selecting?"crosshair":"";
    $("action").textContent=selecting?"道路を拡大して閉鎖する辺をクリックしてください。":
      "指定した区間を両方向とも除き、同じ目的地で再計算します。";
  };
  function buttons(){
    $("mid").disabled=busy||!current?.adjusted?.edges.length;
    $("block").disabled=busy;
    $("reset").disabled=busy||closed.length===0;
    $("from").disabled=busy; $("to").disabled=busy||!siteById.has(target);
    $("fit").disabled=busy||!fitPoints.length;
    $("site").disabled=busy||!$("site").options.length;
    $("count").textContent=closed.length+" 区間";
  }
  function renderClosures(){
    closures.clearLayers();
    for(const i of closed){
      const [u,v]=g.edges[i],a=ll[u],b=ll[v];
      L.polyline([a,b],{...style,color:"#861832",weight:8}).addTo(closures);
      const icon=L.divIcon({className:"",html:'<b style="color:#a1002c;font-size:25px;background:#fff;border-radius:14px;line-height:24px">×</b>',iconSize:[22,24]});
      L.marker([(a[0]+b[0])/2,(a[1]+b[1])/2],{icon,interactive:false,zIndexOffset:500}).addTo(closures);
    }
  }
  function fit(){
    if(fitPoints.length)map.fitBounds(fitPoints,{padding:[48,70],maxZoom:17,animate:false});
  }
  function connect(item,tag){
    const p=point(item);
    fitPoints.push(p);
    L.circleMarker(p,{...style,radius:6,color:"#143d44",weight:2,fillColor:"#fff",fillOpacity:1}).addTo(route);
    marker(p,tag+" "+item.name);
    if(item.node!=null){
      const q=ll[item.node];fitPoints.push(q);
      L.circleMarker(q,{...style,radius:5,color:"#fff",weight:1,fillColor:"#173841",fillOpacity:1}).addTo(route);
    }
    return tag+" "+(item.node==null?"未接続":(item.checked?"手動確認":"仮接続")+" "+item.gap_m+" m ／ OSM "+g.nodes[item.node]);
  }
  function addRow(label,cls,p,flood){
    const row=$("metric").tBodies[0].insertRow();
    const peak=flood?(p.maxRank||"―"):(p.special+" 辺");
    for(const value of [label,metres(p.length),metres(p.overlap),peak])row.insertCell().textContent=value;
    row.cells[0].className=cls;
  }
  function render(result,ms){
    current=result;busy=false;
    const ok=result.status==="ok",flood=$("event").value==="flood";
    if(ok)target=result.site;
    $("site").replaceChildren();
    for(const c of result.choices){
      const dest=siteById.get(c.id);
      $("site").add(new Option(dest.name+"  ·  "+(c.mm==null?"到達不可":metres(c.mm))+(dest.zone==="core"?"":"［周辺］"),c.id));
    }
    $("site").value=target??"";
    const start=origin(),end=siteById.get(target);
    route.clearLayers();fitPoints=[];
    $("results").hidden=!ok;
    $("status").textContent=ok?"到達可能 "+result.choices.filter(x=>x.mm!==null).length+" / "+result.choices.length+" 件　探索 "+ms.toFixed(1)+" ms":names[result.status];
    $("detail").textContent="";
    if(ok){
      const a=result.shortest,b=result.adjusted,pa=line(a),pb=line(b);
      $("metric").tBodies[0].replaceChildren();
      $("peak").textContent=flood?"最大ランク":"特別警戒";
      addRow("距離最短","blue",a,flood);addRow("比較案","orange",b,flood);
      $("delta").textContent=b.overlap===a.overlap?"今回の条件では区域内距離に差がありません。":
        "総距離 ＋"+metres(b.length-a.length)+"　区域内 −"+metres(a.overlap-b.overlap);
      $("detail").textContent="橋・トンネル等 "+a.structures+" / "+b.structures+" 辺、階段 "+a.steps+" / "+b.steps+
        " 辺（最短 / 比較）。"+(result.guardApplied?"追加制約を適用して再探索しました。":"");
      fitPoints.push(...pa,...pb);
      if(pa.length)L.polyline(pa,{...style,color:"#204989",weight:7}).addTo(route);
      if(pb.length)L.polyline(pb,{...style,color:"#b23e16",weight:4,dashArray:"9 6"}).addTo(route);
    }
    const desc=[connect(start,"A")];
    if(end)desc.push(connect(end,"B"));
    $("connections").textContent=desc.join("　")+"。代表点と計算点の間は距離に含めません。";
    $("notice").textContent=(ok?(result.provisional?"出口・入口に仮接続を含みます。":"両端とも手動設定済みです。"):"")+
      "区域内 0 m でも安全性や通行可否は判断できません。";
    renderClosures();buttons();fit();
  }
  function fail(msg){
    current=null;busy=false;route.clearLayers();fitPoints=[];$("results").hidden=true;
    $("detail").textContent="";$("connections").textContent="";
    $("status").textContent="処理に失敗しました。"+msg;buttons();
  }
  function query(){
    busy=true;current=null;selecting=false;redrawBlock();buttons();
    $("status").textContent="探索中…";$("results").hidden=true;
    $("detail").textContent="";$("connections").textContent="";route.clearLayers();
    const event=$("event").value;
    $("legend").textContent=event==="flood"?"浸水想定区域":"土砂災害区域";
    for(const [key,zone] of Object.entries(zones)){
      if(key===event)zone.addTo(map);else zone.remove();
    }
    if(ready)worker.postMessage({id:++seq,query:{station:origin().id,event,site:target,closed,
      checkedOnly:$("checked").checked,omit:$("omit").checked,weight:3}});
  }
  function closeEdge(idx){
    const [u,v]=g.edges[idx];
    if(!closed.some(i=>{const [a,b]=g.edges[i];return (u===a&&v===b)||(v===a&&u===b);}))closed.push(idx);
    query();
  }
  map.on("click",ev=>{
    if(busy)return;
    const {x,y}=ev.containerPoint;
    let best=12**2,id=null;
    for(const i of visible){
      const [u,v]=g.edges[i],[a,b]=screen[u],[c,d]=screen[v];
      if(selecting){
        const dx=c-a,dy=d-b;
        const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
        const dist=(x-a-t*dx)**2+(y-b-t*dy)**2;
        if(dist<best){best=dist;id=i;}
      }else for(const j of [u,v]){
        const [px,py]=screen[j],dist=(x-px)**2+(y-py)**2;
        if(dist<best){best=dist;id=j;}
      }
    }
    if(selecting){
      if(id!=null)closeEdge(id);else $("action").textContent="道路の近くを選んでください。";
    }else if(map.getZoom()>=18&&id!=null){
      $("picked").textContent="選択した OSM ノード "+g.nodes[id]+" ／ 緯度・経度 "+ll[id].join(", ");
      L.popup().setLatLng(ll[id]).setContent("OSM "+g.nodes[id]).openOn(map);
    }
  });
  $("batch").textContent=g.batch;
  for(const st of g.stations)$("station").add(new Option(st.name,st.id));
  $("station").value="OH32";
  for(const id of ["station","event","checked"])$(id).onchange=()=>{target=null;closed=[];query();};
  $("site").onchange=()=>{target=$("site").value;query();};
  $("omit").onchange=query;
  $("mid").onclick=()=>{const a=current.adjusted.edges;closeEdge(a[Math.floor(a.length/2)]);};
  $("block").onclick=()=>{selecting=!selecting;redrawBlock();};
  $("reset").onclick=()=>{closed=[];query();};
  $("from").onclick=()=>map.setView(point(origin()),19,{animate:false});
  $("to").onclick=()=>map.setView(point(siteById.get(target)),19,{animate:false});
  $("fit").onclick=fit;buttons();
  let worker;
  try{
    const url=URL.createObjectURL(new Blob([$("engine").textContent],{type:"text/javascript"}));
    worker=new Worker(url);
    worker.onerror=()=>fail("ブラウザの Worker 設定を確認してください。");
    worker.onmessage=({data:m})=>{
      if(m.type==="ready"){URL.revokeObjectURL(url);ready=true;query();return;}
      if(m.id!=null&&m.id!==seq)return;
      if(m.type==="error")fail(m.message);else render(m.result,m.ms);
    };
    worker.postMessage({type:"init",graph:g});
  }catch(error){fail(String(error));}
})();
