"use strict";
const Policy=(()=>{
  const limits={age:60000,accuracy:25,radius:30};
  const valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
  function ring(p,r){
    const [x,y]=p;let ok=false;
    for(let i=0,j=r.length-1;i<r.length;j=i++){
      const [a,b]=r[i],[c,d]=r[j];
      if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)ok=!ok;
    }
    return ok;
  }
  function inside(p,scope){
    if(!valid(p))return false;
    const [w,s,e,n]=scope.core;
    return w<=p[0]&&p[0]<=e&&s<=p[1]&&p[1]<=n&&scope.polygons.some(q=>ring(p,q[0])&&!q.slice(1).some(h=>ring(p,h)));
  }
  function distance(p,q){
    const k=Math.PI/180;
    return Math.hypot((p[0]-q[0])*111320*Math.cos((p[1]+q[1])*k/2),(p[1]-q[1])*110950);
  }
  function checkFix(f,scope,now=Date.now()){
    if(!f||!inside(f.point,scope))return "対象範囲外または座標不正";
    if(!Number.isFinite(f.accuracy)||f.accuracy<=0||f.accuracy>limits.accuracy)return "測位精度が不足しています";
    if(!Number.isFinite(f.time)||f.time>now||now-f.time>limits.age)return "測位時刻が無効です。再取得してください";
    const [x,y]=f.point;
    for(const a of [0,1,2,3,4,5,6,7]){
      const t=a*Math.PI/4;
      if(!inside([x+Math.cos(t)*f.accuracy/90500,y+Math.sin(t)*f.accuracy/110950],scope))return "測位範囲が対象地域の境界付近です";
    }
    return "";
  }
  function isPlatform(f,scope){
    const t=f.properties;
    return f.geometry.type==="Point"&&inside(f.geometry.coordinates,scope)&&t.public_transport==="platform"&&
      (t.bus==="yes"||t.highway==="bus_stop")&&typeof t.osm_id==="string"&&!!t.osm_id;
  }
  function candidates(g,pt){
    const out=[];
    for(const n of g.walk){
      const xy=g.xy[n],d=distance(pt,[xy[0]/1e7,xy[1]/1e7]);
      if(d<=limits.radius)out.push({n,d});
    }
    return out.sort((a,b)=>a.d-b.d||a.n-b.n);
  }
  function eligible(g,fix,selected,agreed,now=Date.now()){
    if(!fix||!inside(fix.point,g.scope))return "地点を選んでください";
    if(fix.type==="gps"){
      const why=checkFix(fix,g.scope,now);if(why)return why;
    }else if(fix.type==="bus"){
      const b=g.stops.find(x=>x.id===fix.id);
      if(!b||distance(b.point,fix.point)>.01)return "乗降点が一致しません";
    }else return "不正な起点です";
    if(!Number.isInteger(selected)||!candidates(g,fix.point).some(x=>x.n===selected))return "付近に適切な歩行点がないか、未選択です";
    if(!agreed)return "道路側と通行経路の確認が必要です";
    return "";
  }
  return {limits,valid,inside,distance,checkFix,isPlatform,candidates,eligible};
})();
if(typeof module!=="undefined")module.exports=Policy;
