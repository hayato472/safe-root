"use strict";
// 既存の歩行グラフを候補点の母集団とする。OSMの追加情報だけで入口を確定しない。
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {createHash}=require("node:crypto");
const digest=data=>createHash("sha256").update(data).digest("hex");
const read=p=>fs.readFileSync(p,"utf8").replace(/^\uFEFF/,"");
const json=p=>JSON.parse(read(p));
const link=(u,v)=>Math.min(u,v)+"/"+Math.max(u,v);
const priorities=[
  ["emergency:E1421500001201","厚木駅","https://www.bousai.city.ebina.kanagawa.jp/shelter/1913/",
    "ビナスポとビナレッジを区別。現在の点は歩行路の端。北側から進む最後の約4.5 mと、そこから交流館に入れるかを確認。"],
  ["emergency:E1421200010201","本厚木駅","https://www.city.atsugi.kanagawa.jp/bousai/5/8/20214.html",
    "学校敷地の北側。一般道路と敷地への通路が接続する点。災害時に使う門と、そこへ進める道路側を確認。校内へ立ち入らない。"],
  ["emergency:E1421500019201","海老名駅","https://www.bousai.city.ebina.kanagawa.jp/shelter/1880/",
    "代表点の南側の生活道路。市の避難所運営マニュアルの全体図と1階利用図も参照し、門と塀、道路側の段差を確認。"]
];
function distance(p,q){
  // WGS84の局所曲率を使用。数百m以内の候補点の表示・照合に限る。
  const a=6378137,e2=0.00669437999014,rad=Math.PI/180,phi=(p[1]+q[1])/2*rad;
  const k=Math.sqrt(1-e2*Math.sin(phi)**2);
  return Math.hypot((p[0]-q[0])*rad*a*Math.cos(phi)/k,(p[1]-q[1])*rad*a*(1-e2)/k**3);
}
function extract(data,base){
  const {g,root}=data,places=new Map(g.sites.map(s=>[s.id,s]));
  const files=[],tags=new Map(),ways=new Map(),marks=new Map();
  const describe=(t,keys)=>keys.filter(k=>k in t).map(k=>k+"="+t[k]).join(" / ");
  for(const name of ["basemap","roads"]){
    const dir=path.join(root,"data/raw",name,base.batch,"_overpass");
    for(const name of fs.readdirSync(dir).filter(n=>n.endsWith(".json")).sort()){
      const bytes=fs.readFileSync(path.join(dir,name));files.push(digest(bytes));
      for(const x of JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/,"")).elements){
        const t=x.tags;if(!t)continue;
        if(x.type==="node"){
          tags.set(x.id,{...tags.get(x.id),...t});
          if(t.barrier||t.entrance)marks.set(x.id,[x.lon,x.lat]);
        }else if(x.type==="way"&&t.highway){
          const s=describe(t,["highway","name","footway","access","foot","layer","bridge","tunnel","level"]);
          for(let i=1;i<x.nodes.length;i++){
            const k=link(x.nodes[i-1],x.nodes[i]);
            if(!ways.has(k))ways.set(k,new Set());
            ways.get(k).add(s);
          }
        }
      }
    }
  }
  assert(ways.size>0,"道路タグのキャッシュがありません");
  const xy=g.xy.map(([x,y])=>[x/1e7,y/1e7]);
  const inbound=xy.map(()=>new Set()),adj=xy.map(()=>new Set());
  for(const [u,v] of g.edges)if(u!==v){inbound[v].add(u);adj[u].add(v);adj[v].add(u);}
  const queue=base.review_queue.map(z=>z.id);
  const ids=[...new Set([...priorities.map(x=>x[0]).filter(x=>queue.includes(x)),...queue])];
  const sections=ids.map(id=>{
    const s=places.get(id),c=base.sites[id],priority=priorities.find(x=>x[0]===id);
    assert(s && !s.checked && c && !c.arrival_recorded && s.node!=null);
    const gaps=xy.map(p=>distance(s.point,p)),points=[],roads=[];
    for(let i=0;i<xy.length;i++){
      if(gaps[i]>235)continue;
      const k=g.nodes[i],t=tags.get(k)||{},labels=new Set();
      for(const u of adj[i]){
        if(i<u||gaps[u]>235)roads.push([xy[i],xy[u]]);
        for(const str of ways.get(link(k,g.nodes[u]))||[])labels.add(str);
      }
      if(gaps[i]>150||!inbound[i].size)continue;
      if(["private","no"].includes(t.access)||["private","no"].includes(t.foot)||
        ["ticket_gate","wall","fence"].includes(t.barrier)||t.amenity==="ticket_validator")continue;
      points.push({id:k,point:xy[i],gap_m:Math.round(gaps[i]*10)/10,from:[...inbound[i]].map(j=>xy[j]),
        incoming:[...inbound[i]].map(j=>g.nodes[j]).sort((a,b)=>a-b),ways:[...labels],
        tags:describe(t,["entrance","name","barrier","highway","level","access","foot"]),current:i===s.node});
    }
    points.sort((a,b)=>Number(b.current)-Number(a.current)||a.gap_m-b.gap_m||a.id-b.id);
    const extras=[];
    for(const [k,p] of marks){
      if(distance(s.point,p)>150)continue;
      extras.push({id:k,point:p,label:describe(tags.get(k),["name","entrance","barrier"])});
    }
    const stats=base.review_queue.find(v=>v.id===id);
    return {id,name:s.name,address:c.address,point:s.point,events:s.events,points,roads,extras,
      origin:c.osm_node,source:priority?.[2]||(id.startsWith("emergency:E14215")?
        "https://www.bousai.city.ebina.kanagawa.jp/shelter/":"https://www.city.atsugi.kanagawa.jp/facility_map/8296.html"),
      station:priority?.[1]||"",hint:priority?.[3]||"避難時の入口と接続する一般の歩行路を確認。判断できない場合は保留にしてください。",
      normal:stats.normal_count,last:stats.closure_count};
  });
  const starts=g.stations.map(s=>{
    const edges=[];
    for(const [u,v,k,mm,f,l,rank,flags] of g.edges){
      if(u===s.node && u!==v)edges.push({to:g.nodes[v],structure:Boolean(flags&1),metres:mm/1000,
        tags:[...ways.get(link(g.nodes[u],g.nodes[v]))||[]]});
    }
    return {id:s.id,name:s.name,osm_node:g.nodes[s.node],edges};
  });
  const signature=digest(JSON.stringify([files,digest(JSON.stringify(sections)),starts]));
  return {sections,starts,signature};
}
function validate(doc,context){
  assert(doc && typeof doc==="object" && doc.schema==="sr5.5-road-review-v1","今回の確認画面から保存したJSONを指定してください");
  assert.equal(doc.version,context.version,"元データの版が異なります。確認画面を作り直してください");
  assert(doc.records && typeof doc.records==="object" && !Array.isArray(doc.records));
  const chosen=[];
  const now=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  for(const [id,r] of Object.entries(doc.records)){
    const s=context.sections.find(x=>x.id===id);
    assert(s && r && ["confirmed","pending"].includes(r.status),"対象外の施設または状態です");
    if(r.status!=="confirmed")continue;
    const p=s.points.find(x=>x.id===r.osm_node);
    assert(Number.isSafeInteger(r.osm_node)&&p&&p.incoming.length,s.name+" の道路点が不正です");
    assert(["entrance","accessible","level"].every(k=>r[k]===true),s.name+" の確認不足です");
    assert(["evidence","approach"].every(k=>typeof r[k]==="string"&&r[k].trim()),s.name+" の根拠または動線が未入力です");
    assert(typeof r.date==="string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date<=now &&
      Number.isFinite(Date.parse(r.date))&&new Date(r.date).toISOString().slice(0,10)===r.date,s.name+" の確認日を確認してください");
    chosen.push({id,p});
  }
  return chosen;
}
function install(data,selected){
  const idx=new Map(data.g.nodes.map((n,i)=>[n,i]));
  for(const {id,p} of selected){
    const s=data.g.sites.find(x=>x.id===id),card=data.sites[id];
    assert(card && !card.arrival_recorded && !s.checked && idx.has(p.id));
    // STEP 5の災害種別フィルターを維持したまま、ロードしたメモリ上だけで変更。
    assert(s.events.some(e=>data.byEvent[e]?.includes(s)));
    Object.assign(s,{node:idx.get(p.id),gap_m:p.gap_m,checked:true,status:"additional_record"});
    Object.assign(card,{osm_node:p.id,road_point:p.point,gap_m:p.gap_m,arrival_recorded:true,inbound:p.incoming.length});
  }
}
module.exports={extract,validate,install,read,json,digest};
