const overlays=L.layerGroup().addTo(map);
  let bounds=null;
  function renderReport(s){
    $("manual").href=s.guide;
    $("manual").textContent=s.guide_name+" ↗";
    const [x,y]=s.point;
    $("photo").href="https://maps.gsi.go.jp/#19/"+y+"/"+x+"/&base=ort&ls=ort&disp=1";
    $("stats").textContent="元の点 "+s.origin_node+"　代表点から "+s.origin_gap_m.toFixed(1)+" m、進入元 "+s.inbound_count+" 点。線分への最短距離 "+s.projection.gap_m.toFixed(1)+" m。いずれも入口までの距離は不明です。";
    $("route").replaceChildren();
    s.routes.forEach((r,i)=>$("route").add(new Option(r.label+" ／ "+(r.event==="flood"?"洪水":"土砂"),String(i))));
    $("scenario").value="normal";
    $("route").onchange=draw;
    $("scenario").onchange=draw;
    $("wide").onclick=()=>{if(bounds)map.fitBounds(bounds,{padding:[40,52],maxZoom:19,animate:false});};
    $("zoom").onclick=()=>map.setView(ll(s.point),19,{animate:false});
    function draw(){
      overlays.clearLayers();
      L.circle(ll(s.projection.point),{radius:3,weight:2,color:"#78399b",fill:false,interactive:false}).addTo(overlays);
      const row=s.routes[Number($("route").value)];
      const sample=row[$("scenario").value];
      const pts=sample?.line||row.normal?.line||[];
      bounds=pts.length?L.latLngBounds(pts.map(ll)):null;
      $("wide").disabled=!bounds;
      if(pts.length){
        const ok=!!sample?.line;
        L.polyline(pts.map(ll),{color:ok?"#007a65":"#7d7e83",weight:5,opacity:.84,interactive:false}).addTo(overlays);
        L.circleMarker(ll(pts.at(-1)),{radius:9,fill:false,color:"#006b5c",weight:2,interactive:false}).addTo(overlays);
        L.circleMarker(ll(pts[0]),{radius:7,color:"#103b3c",weight:2,fillColor:"#fff",fillOpacity:1,interactive:false}).addTo(overlays);
      }
      if(sample?.blocked)L.polyline(sample.blocked.map(ll),{color:"#cf2736",dashArray:"5 3",weight:7,interactive:false}).addTo(overlays);
      const el=$("distance");
      if(row.status==="pending"){
        el.textContent="保留のためこの施設への経路は計算していません。";
      }else if(sample?.status==="ok"){
        el.textContent="計算先 "+row.node+"　"+sample.m.toFixed(1)+" m ／ 区域と重なる長さ "+sample.overlap.toFixed(1)+" m。0 m でも安全性は不明です。";
      }else{
        el.textContent="計算先 "+row.node+"　"+(sample?.status||row.status)+"。到達を確認できません。灰色の線は閉鎖前の経路です。";
      }
    }
    draw();
  }
