"use strict";
// graph.edges の1行 = [始点, 終点, OSM key, 長さmm, 洪水mm, 土砂mm, 最大ランク, flags]
// 同じ2点を結ぶ両方向・並行辺をまとめて閉鎖。重みは検証用。通行可否を予測しない。
class Queue {
  constructor(){this.heap=[];}
  push(cost,node){
    const a=this.heap;let i=a.length;
    while(i>0){
      const j=(i-1)>>1;
      if(a[j][0]<=cost)break;
      a[i]=a[j];i=j;
    }
    a[i]=[cost,node];
  }
  take(){
    const a=this.heap,first=a[0],last=a.pop();
    if(a.length){
      let i=0;
      while(i*2+1<a.length){
        let j=i*2+1;
        if(j+1<a.length && a[j+1][0]<a[j][0])j++;
        if(a[j][0]>=last[0])break;
        a[i]=a[j];i=j;
      }
      a[i]=last;
    }
    return first;
  }
}

class RouteEngine {
  constructor(graph){
    if(graph.schema!==1 || !graph.review_only)throw Error("Unsupported graph");
    this.g=graph;
    this.n=graph.nodes.length;
    this.start=new Uint32Array(this.n+1);
    let prev=-1;
    for(const [u,v,k,d,f,s] of graph.edges){
      if(u<prev || u<0 || u>=this.n || v<0 || v>=this.n ||
         ![u,v,k,d,f,s].every(Number.isSafeInteger) || d<=0 || f<0 || s<0 || f>d || s>d)
        throw Error("Invalid graph edge");
      prev=u;
      this.start[u+1]++;
    }
    for(let i=1;i<=this.n;i++)this.start[i]+=this.start[i-1];
    this.pairs=Float64Array.from(graph.edges,([u,v])=>Math.min(u,v)*this.n+Math.max(u,v));
  }
  search(source,column,weight,banned,omit,cap=null){
    const dist=new Float64Array(this.n).fill(Infinity);
    const back=new Int32Array(this.n).fill(-1);
    const heap=new Queue();
    dist[source]=0;heap.push(0,source);
    while(heap.heap.length){
      const [cost,u]=heap.take();
      if(cost!==dist[u])continue;
      for(let i=this.start[u];i<this.start[u+1];i++){
        const e=this.g.edges[i],v=e[1];
        if((omit && (e[7]&1)) || (banned.size && banned.has(this.pairs[i])))continue;
        if(cap!==null && (column===4?e[6]>cap:(e[7]&2)!==0 && cap===0))continue;
        const next=cost+e[3]+weight*e[column];
        if(next<dist[v]){
          back[v]=i;dist[v]=next;heap.push(next,v);
        }
      }
    }
    return {dist,back};
  }
  path(tree,source,target,column){
    if(!Number.isFinite(tree.dist[target]))return null;
    const edges=[];
    let length=0,overlap=0,structures=0,maxRank=0,special=0,steps=0,pointOnly=0;
    for(let v=target;v!==source;){
      const idx=tree.back[v];
      if(idx<0 || edges.length>=this.n)throw Error("Path recovery failed");
      const e=this.g.edges[idx];
      if(e[1]!==v)throw Error("Discontinuous route");
      edges.push(idx);
      length+=e[3];overlap+=e[column];
      if(e[7]&1)structures++;
      if(e[7]&2)special++;
      if(e[7]&4)steps++;
      if(e[7]&(column===4?8:16))pointOnly++;
      maxRank=Math.max(maxRank,e[6]);
      v=e[0];
    }
    return {edges:edges.reverse(),length,overlap,maxRank,structures,special,steps,pointOnly,cost:tree.dist[target]};
  }
  query({station,event,weight=3,site=null,closed=[],omit=false,checkedOnly=false}){
    const src=this.g.stations.find(s=>s.id===station);
    if(!src || !["flood","slide"].includes(event) || !Number.isInteger(weight)||weight<0||weight>100)
      throw Error("Invalid query");
    const fail=(status,choices=[])=>({status,choices,site:null,shortest:null,adjusted:null});
    if(src.node==null || (checkedOnly&&!src.checked))return fail("no_origin");
    const column=event==="flood"?4:5;
    const banned=new Set();
    for(const idx of closed){
      if(!Number.isInteger(idx)||idx<0||idx>=this.g.edges.length)throw Error("Invalid closure");
      banned.add(this.pairs[idx]);
    }
    const targets=this.g.sites.filter(s=>s.node!=null && s.events.includes(event) && (!checkedOnly||s.checked));
    if(!targets.length)return fail("no_candidates");
    const first=this.search(src.node,column,0,banned,omit);
    const choices=targets.map(s=>({id:s.id,mm:Number.isFinite(first.dist[s.node])?first.dist[s.node]:null}))
      .sort((a,b)=>(a.mm??Infinity)-(b.mm??Infinity)||a.id.localeCompare(b.id));
    const chosen=site==null?choices.find(x=>x.mm!==null):choices.find(x=>x.id===site);
    if(!chosen || chosen.mm==null)return fail(chosen?"unreachable":site==null?"unreachable":"ineligible",choices);
    const end=targets.find(s=>s.id===chosen.id);
    const shortest=this.path(first,src.node,end.node,column);
    let second=weight?this.search(src.node,column,weight,banned,omit):first;
    let adjusted=this.path(second,src.node,end.node,column);
    const guardApplied=column===4?adjusted.maxRank>shortest.maxRank:shortest.special===0 && adjusted.special>0;
    if(guardApplied){
      // 重複距離を短くするために最大ランクを上げたり、特別警戒区域に新たに入ったりしない。
      second=this.search(src.node,column,weight,banned,omit,column===4?shortest.maxRank:0);
      adjusted=this.path(second,src.node,end.node,column);
    }
    // 評価が同点なら、遠回りのない距離最短を維持する。
    if(adjusted.cost===shortest.length+weight*shortest.overlap){
      adjusted={...shortest,cost:adjusted.cost};
    }
    return {status:"ok",choices,site:end.id,shortest,adjusted,guardApplied,provisional:!(src.checked&&end.checked)};
  }
}

if(typeof module!=="undefined" && module.exports)module.exports={RouteEngine};
if(typeof self!=="undefined" && typeof document==="undefined"){
  let engine;
  self.onmessage=({data:m})=>{
    try{
      if(m.type==="init"){
        engine=new RouteEngine(m.graph);
        self.postMessage({type:"ready"});return;
      }
      const t=performance.now();
      const result=engine.query(m.query);
      self.postMessage({type:"result",id:m.id,result,ms:performance.now()-t});
    }catch(e){self.postMessage({type:"error",id:m.id,message:String(e)});}
  };
}
